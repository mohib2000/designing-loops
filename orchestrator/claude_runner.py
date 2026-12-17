"""Thin wrapper around the standalone `claude` CLI for one headless stage call."""
import json
import os
import re
import shutil
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path

ORCH_DIR = Path(__file__).resolve().parent
AGENTS_DIR = ORCH_DIR / ".claude" / "agents"
ENV_FILE = ORCH_DIR / ".env"

CLAUDE_EXE = shutil.which("claude") or "claude"


def load_env():
    env = os.environ.copy()
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip()
    return env


@dataclass
class AgentSpec:
    name: str
    description: str
    tools: str
    model: str
    max_budget_usd: float
    timeout_sec: int
    prompt_template: str


_FRONTMATTER_RE = re.compile(r"^---\n(.*?)\n---\n(.*)$", re.DOTALL)


def load_agent(name):
    path = AGENTS_DIR / f"{name}.md"
    text = path.read_text(encoding="utf-8")
    match = _FRONTMATTER_RE.match(text)
    if not match:
        raise ValueError(f"Agent file {path} has no frontmatter")
    front, body = match.groups()
    meta = {}
    for line in front.splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        meta[key.strip()] = value.strip()
    return AgentSpec(
        name=meta.get("name", name),
        description=meta.get("description", ""),
        tools=meta.get("tools", ""),
        model=meta.get("model", "sonnet"),
        max_budget_usd=float(meta.get("max_budget_usd", 0.5)),
        timeout_sec=int(meta.get("timeout_sec", 180)),
        prompt_template=body.strip(),
    )


@dataclass
class StageRun:
    agent: str = ""
    prompt: str = ""
    allowed_tools: str = ""
    events: list = field(default_factory=list)
    final_text: str = None
    structured: dict = None
    cost_usd: float = None
    duration_ms: int = None
    num_turns: int = None
    is_error: bool = False
    error_message: str = None
    timed_out: bool = False

    def files_read(self):
        return sorted({e["input"].get("file_path") for e in self.events
                       if e["kind"] == "tool_use" and e["tool"] == "Read" and e["input"].get("file_path")})

    def files_written(self):
        return sorted({e["input"].get("file_path") for e in self.events
                       if e["kind"] == "tool_use" and e["tool"] in ("Write", "Edit") and e["input"].get("file_path")})

    def commands_run(self):
        return [e["input"].get("command") for e in self.events
                if e["kind"] == "tool_use" and e["tool"] == "Bash" and e["input"].get("command")]

    def to_evidence(self):
        return {
            "agent": self.agent,
            "prompt": self.prompt,
            "allowed_tools": self.allowed_tools,
            "files_read": self.files_read(),
            "files_written": self.files_written(),
            "commands_run": self.commands_run(),
            "events": self.events,
            "final_text": self.final_text,
            "structured": self.structured,
            "cost_usd": self.cost_usd,
            "duration_ms": self.duration_ms,
            "num_turns": self.num_turns,
            "is_error": self.is_error,
            "error_message": self.error_message,
            "timed_out": self.timed_out,
        }


def _handle_message(run, d):
    t = d.get("type")
    if t == "assistant":
        for block in d.get("message", {}).get("content", []):
            if block.get("type") == "tool_use":
                run.events.append({"kind": "tool_use", "tool": block.get("name"), "input": block.get("input")})
            elif block.get("type") == "text" and block.get("text"):
                run.events.append({"kind": "text", "text": block.get("text")})
    elif t == "user":
        for block in d.get("message", {}).get("content", []):
            if block.get("type") == "tool_result":
                content = block.get("content")
                if isinstance(content, list):
                    content = "\n".join(c.get("text", "") for c in content if isinstance(c, dict))
                if isinstance(content, str) and len(content) > 4000:
                    content = content[:4000] + "...(truncated)"
                run.events.append({"kind": "tool_result", "is_error": bool(block.get("is_error")), "content": content})
    elif t == "result":
        run.final_text = d.get("result")
        run.cost_usd = d.get("total_cost_usd")
        run.duration_ms = d.get("duration_ms")
        run.num_turns = d.get("num_turns")
        run.is_error = bool(d.get("is_error"))
        if run.is_error and not run.error_message:
            run.error_message = run.final_text
        if run.final_text:
            try:
                run.structured = json.loads(run.final_text)
            except (json.JSONDecodeError, TypeError):
                run.structured = None


def run_agent(agent_name, prompt, cwd, json_schema=None, extra_timeout=0):
    spec = load_agent(agent_name)
    env = load_env()
    cmd = [
        CLAUDE_EXE, "-p",
        "--output-format", "stream-json",
        "--verbose",
        "--permission-mode", "bypassPermissions",
        "--safe-mode",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--tools", spec.tools,
        "--model", spec.model,
        "--max-budget-usd", str(spec.max_budget_usd),
        "--add-dir", str(cwd),
    ]
    if json_schema:
        cmd += ["--json-schema", json.dumps(json_schema)]

    run = StageRun(agent=agent_name, prompt=prompt, allowed_tools=spec.tools)
    timeout_sec = spec.timeout_sec + extra_timeout
    start = time.time()
    popen = subprocess.Popen(
        cmd, cwd=str(cwd), env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
    )
    timed_out = False
    try:
        out, err = popen.communicate(input=prompt, timeout=timeout_sec)
    except subprocess.TimeoutExpired:
        timed_out = True
        # On Windows the .CMD shim spawns the real process as a grandchild; kill the whole tree
        # or the pipes stay open and we would wait for the grandchild to finish on its own.
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(popen.pid)], capture_output=True)
        try:
            out, err = popen.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            popen.kill()
            out, err = "", ""

    class _P:  # keep the code below unchanged
        stdout, stderr, returncode = out, err, popen.returncode

    proc = _P()
    if timed_out:
        for line in (proc.stdout or "").splitlines():
            try:
                _handle_message(run, json.loads(line.strip()))
            except Exception:
                pass
        run.timed_out = True
        run.is_error = True
        run.error_message = f"Stage timed out after {timeout_sec}s"
        run.duration_ms = int((time.time() - start) * 1000)
        return run

    for line in (proc.stdout or "").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except json.JSONDecodeError:
            continue
        _handle_message(run, d)

    if proc.returncode != 0 and run.final_text is None:
        run.is_error = True
        run.error_message = (proc.stderr or "").strip()[:2000] or f"claude exited with code {proc.returncode}"

    return run
