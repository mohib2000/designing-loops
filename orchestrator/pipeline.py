"""The actual loop: Triage -> QA -> Planning -> Coding <-> Verify -> Approve -> Deploy."""
import json
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import claude_runner
import git_ops
from acceptance_check import run_acceptance_suite

ORCH_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = ORCH_DIR.parent
APP_DIR = PROJECT_ROOT / "app"
EVIDENCE_ROOT = PROJECT_ROOT / ("evidence_stub" if __import__("os").environ.get("LOOP_STUB") else "evidence")

TRIAGE_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"type": "string", "enum": ["bug", "feature", "needs_human"]},
        "likely_area": {"type": "string"},
        "acceptance_criteria": {"type": "array", "items": {"type": "string"}},
        "reason": {"type": "string"},
    },
    "required": ["type"],
}

MAX_CODING_ATTEMPTS = 3

# case_id -> (threading.Event, {"decision": "approve"|"reject"|None})
_approvals = {}


def now():
    return datetime.now(timezone.utc).isoformat()


def _save_json(path, data):
    path.write_text(json.dumps(data, indent=2, default=str), encoding="utf-8")


class CaseContext:
    def __init__(self, case_id, emit, app_process):
        self.case_id = case_id
        self.emit = emit
        self.app_process = app_process
        self.dir = EVIDENCE_ROOT / case_id
        self.dir.mkdir(parents=True, exist_ok=True)
        self.timeline = []

    def record(self, stage, status, summary, detail=None, attempt=None, duration_ms=None):
        entry = {
            "stage": stage,
            "status": status,
            "summary": summary,
            "attempt": attempt,
            "duration_ms": duration_ms,
            "ts": now(),
        }
        self.timeline.append(entry)
        _save_json(self.dir / "timeline.json", self.timeline)
        if detail is not None:
            fname = f"{len(self.timeline):02d}_{stage}" + (f"_attempt{attempt}" if attempt else "") + ".json"
            _save_json(self.dir / fname, detail)
        self.emit({**entry, "detail": detail})

    def save_report(self, report_text, screenshot_path):
        _save_json(self.dir / "report.json", {
            "case_id": self.case_id,
            "text": report_text,
            "screenshot": screenshot_path,
            "ts": now(),
        })


def new_case_id():
    return f"{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"


def start_case(case_id, report_text, screenshot_path, emit, app_process):
    thread = threading.Thread(
        target=_run_case, args=(case_id, report_text, screenshot_path, emit, app_process), daemon=True
    )
    thread.start()
    return case_id


def decide_approval(case_id, decision):
    event, state = _approvals.get(case_id, (None, None))
    if event is None:
        return False
    state["decision"] = decision
    event.set()
    return True


def _run_case(case_id, report_text, screenshot_path, emit, app_process):
    ctx = CaseContext(case_id, emit, app_process)
    ctx.save_report(report_text, screenshot_path)
    ctx.record("report", "passed", "Bug report received.", {"text": report_text, "screenshot": screenshot_path})

    try:
        _pipeline_body(ctx, report_text, screenshot_path)
    except Exception as exc:  # keep the live page informed even on an orchestrator bug
        ctx.record("error", "failed", f"Orchestrator error: {exc}")
        ctx.emit({"stage": "done", "status": "failed", "summary": str(exc), "ts": now()})


def _screenshot_note(screenshot_path):
    if not screenshot_path:
        return "No screenshot was attached."
    return f"A screenshot was attached; use Read on this path to view it: {screenshot_path}"


def _pipeline_body(ctx, report_text, screenshot_path):
    # ---- Stage: Triage (read-only) ----
    ctx.record("triage", "running", "Reading the report and the codebase to classify it.")
    spec = claude_runner.load_agent("triage")
    prompt = (
        spec.prompt_template
        .replace("{{REPORT_TEXT}}", report_text)
        .replace("{{SCREENSHOT_NOTE}}", _screenshot_note(screenshot_path))
    )
    t0 = time.time()
    run = claude_runner.run_agent("triage", prompt, APP_DIR, json_schema=TRIAGE_SCHEMA)
    duration_ms = int((time.time() - t0) * 1000)

    if run.is_error or not run.structured:
        ctx.record("triage", "failed", f"Triage stage errored: {run.error_message}", run.to_evidence(), duration_ms=duration_ms)
        ctx.emit({"stage": "done", "status": "failed", "summary": "Triage failed", "ts": now()})
        return

    classification = run.structured.get("type")
    likely_area = run.structured.get("likely_area", "")
    acceptance_criteria = run.structured.get("acceptance_criteria") or []

    ctx.record(
        "triage", "passed",
        f"Classified as '{classification}'" + (f" — likely area: {likely_area}" if likely_area else ""),
        run.to_evidence(), duration_ms=duration_ms,
    )

    if classification == "needs_human":
        reason = run.structured.get("reason", "Triage judged this too vague/subjective to act on automatically.")
        ctx.record("needs_human", "waiting_human", reason)
        ctx.emit({"stage": "done", "status": "needs_human", "summary": reason, "ts": now()})
        return

    ctx.record(
        "acceptance_criteria", "passed",
        "Acceptance criteria proposed by Triage (shown, not gated on approval):",
        {"acceptance_criteria": acceptance_criteria},
    )

    # ---- Git branch for this case ----
    # All git commands run from PROJECT_ROOT (not APP_DIR): git's relative-path
    # display for `status --porcelain` is not reliably cwd-relative across
    # branch checkouts, so we always reason in root-relative paths ("app/...")
    # instead of fighting that.
    branch = f"case/{ctx.case_id}"
    git_ops.create_branch(PROJECT_ROOT, branch)

    criteria_text = "\n".join(f"- {c}" for c in acceptance_criteria) or "(none proposed)"

    # ---- Stage: QA (new test files only) ----
    ctx.record("qa", "running", "Writing a new, currently-failing test for the reported behavior.")
    qa_spec = claude_runner.load_agent("qa")
    qa_prompt = (
        qa_spec.prompt_template
        .replace("{{ACCEPTANCE_CRITERIA}}", criteria_text)
        .replace("{{REPORT_TEXT}}", report_text)
    )
    t0 = time.time()
    qa_run = claude_runner.run_agent("qa", qa_prompt, APP_DIR)
    duration_ms = int((time.time() - t0) * 1000)

    changed = git_ops.changed_files_with_status(PROJECT_ROOT)
    app_changed = [(status, p) for status, p in changed if p.startswith("app/")]
    violations = [p for status, p in app_changed if not (status.strip() == "??" and p.startswith("app/tests/"))]
    if violations:
        git_ops.discard_changes(PROJECT_ROOT, violations)

    new_test_files = [p[len("app/"):] for status, p in app_changed if status.strip() == "??" and p.startswith("app/tests/")]

    if qa_run.is_error or not new_test_files:
        reason = qa_run.error_message or "QA did not create any new test file under tests/."
        ctx.record("qa", "failed", reason, qa_run.to_evidence(), duration_ms=duration_ms)
        ctx.emit({"stage": "done", "status": "failed", "summary": "QA stage failed", "ts": now()})
        return

    test_output = _run_pytest(new_test_files)
    pre_fix_failed = test_output["returncode"] != 0

    evidence = qa_run.to_evidence()
    evidence["new_test_files"] = new_test_files
    evidence["violations_reverted"] = violations
    evidence["pre_fix_test_output"] = test_output["output"]

    if not pre_fix_failed:
        ctx.record(
            "qa", "failed",
            "QA's new test(s) passed immediately — they don't reproduce the reported bug.",
            evidence, duration_ms=duration_ms,
        )
        ctx.emit({"stage": "done", "status": "failed", "summary": "QA test did not reproduce the bug", "ts": now()})
        return

    git_ops.stage_and_commit(PROJECT_ROOT, f"Add failing test(s) for case {ctx.case_id}", pathspec="app")
    ctx.record(
        "qa", "passed",
        f"Wrote {', '.join(new_test_files)} — confirmed it FAILS before any fix.",
        evidence, duration_ms=duration_ms,
    )

    # ---- Stage: Planning (read-only) ----
    ctx.record("planning", "running", "Reading the failing test and the code to propose the smallest fix.")
    plan_spec = claude_runner.load_agent("planning")
    plan_prompt = (
        plan_spec.prompt_template
        .replace("{{TEST_OUTPUT}}", test_output["output"][-3000:])
        .replace("{{ACCEPTANCE_CRITERIA}}", criteria_text)
        .replace("{{REPORT_TEXT}}", report_text)
        .replace("{{RETRY_CONTEXT}}", "")
    )
    t0 = time.time()
    plan_run = claude_runner.run_agent("planning", plan_prompt, APP_DIR)
    duration_ms = int((time.time() - t0) * 1000)

    if plan_run.is_error or not plan_run.final_text:
        ctx.record("planning", "failed", plan_run.error_message or "Planning produced no plan.", plan_run.to_evidence(), duration_ms=duration_ms)
        ctx.emit({"stage": "done", "status": "failed", "summary": "Planning failed", "ts": now()})
        return

    plan_text = plan_run.final_text
    ctx.record("planning", "passed", "Plan proposed.", plan_run.to_evidence(), duration_ms=duration_ms)

    # ---- Stages: Coding <-> Verify, up to MAX_CODING_ATTEMPTS ----
    retry_context = ""
    verify_passed = False
    last_test_output = test_output["output"]

    for attempt in range(1, MAX_CODING_ATTEMPTS + 1):
        ctx.record("coding", "running", f"Implementing the fix (attempt {attempt}/{MAX_CODING_ATTEMPTS}).", attempt=attempt)
        coding_spec = claude_runner.load_agent("coding")
        coding_prompt = (
            coding_spec.prompt_template
            .replace("{{PLAN}}", plan_text)
            .replace("{{ACCEPTANCE_CRITERIA}}", criteria_text)
            .replace("{{RETRY_CONTEXT}}", retry_context)
        )
        t0 = time.time()
        coding_run = claude_runner.run_agent("coding", coding_prompt, APP_DIR)
        duration_ms = int((time.time() - t0) * 1000)

        changed = git_ops.changed_files_with_status(PROJECT_ROOT)
        test_violations = [p for _, p in changed if p.startswith("app/tests/")]
        if test_violations:
            git_ops.discard_changes(PROJECT_ROOT, test_violations)

        evidence = coding_run.to_evidence()
        evidence["test_violations_reverted"] = test_violations
        ctx.record(
            "coding", "passed" if not coding_run.is_error else "failed",
            coding_run.final_text or coding_run.error_message or "Coding attempt finished.",
            evidence, attempt=attempt, duration_ms=duration_ms,
        )

        ctx.record("verify", "running", f"Running the full test suite (attempt {attempt}/{MAX_CODING_ATTEMPTS}).", attempt=attempt)
        t0 = time.time()
        verify_output = _run_pytest(["tests"])
        duration_ms = int((time.time() - t0) * 1000)
        last_test_output = verify_output["output"]
        verify_passed = verify_output["returncode"] == 0

        ctx.record(
            "verify", "passed" if verify_passed else "failed",
            "All tests pass." if verify_passed else "Tests still failing.",
            {"output": verify_output["output"]}, attempt=attempt, duration_ms=duration_ms,
        )

        if verify_passed:
            break

        if attempt < MAX_CODING_ATTEMPTS:
            retry_context = (
                f"This is retry attempt {attempt + 1}. A previous attempt did not make the tests pass. "
                f"Here is the test output after that attempt:\n{verify_output['output'][-3000:]}"
            )
        else:
            ctx.record(
                "verify", "failed",
                f"Still failing after {MAX_CODING_ATTEMPTS} attempts — handing off to a human.",
            )
            ctx.emit({"stage": "done", "status": "needs_human", "summary": "Exhausted retries; needs a human.", "ts": now()})
            return

    # ---- Independent acceptance check ----
    ctx.record("acceptance_check", "running", "Running the hidden acceptance suite the agents never saw.")
    acc_passed, acc_report = run_acceptance_suite(APP_DIR, f"{report_text} {likely_area} {criteria_text}")
    ctx.record(
        "acceptance_check", "passed" if acc_passed else "failed",
        "Independent check confirms the fix is real." if acc_passed else "Independent check did not confirm the fix.",
        {"output": acc_report},
    )
    if not acc_passed:
        ctx.emit({"stage": "done", "status": "needs_human", "summary": "Independent acceptance check failed.", "ts": now()})
        return

    # ---- Human approval ----
    diff = git_ops.diff_patch(PROJECT_ROOT, pathspec="app")
    event = threading.Event()
    state = {"decision": None}
    _approvals[ctx.case_id] = (event, state)
    ctx.record("approve", "waiting_human", "Waiting for a human to approve the diff before deploying.", {"diff": diff})

    event.wait()
    decision = state["decision"]

    if decision != "approve":
        ctx.record("approve", "rejected", "A human rejected this change.")
        ctx.emit({"stage": "done", "status": "rejected", "summary": "Change rejected by human.", "ts": now()})
        return

    ctx.record("approve", "passed", "Approved by a human.")

    # ---- Deploy ----
    ctx.record("deploy", "running", "Committing, merging, and restarting the app.")
    git_ops.stage_and_commit(PROJECT_ROOT, f"Fix for case {ctx.case_id}: {likely_area or classification}", pathspec="app")
    git_ops.merge_into(PROJECT_ROOT, branch)
    ctx.app_process.restart()
    ctx.record("deploy", "passed", "App restarted with the fix live.")
    ctx.emit({"stage": "done", "status": "fixed", "summary": "Fix deployed.", "ts": now()})


def _run_pytest(targets):
    import subprocess
    import sys

    result = subprocess.run(
        [sys.executable, "-m", "pytest", *targets, "-v"],
        cwd=str(APP_DIR),
        capture_output=True,
        text=True,
        timeout=120,
    )
    return {"returncode": result.returncode, "output": (result.stdout or "") + "\n" + (result.stderr or "")}
