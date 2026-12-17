"""Runs the independent, agent-invisible acceptance suite against a throwaway
instance of the app as it currently sits on disk (before commit), to prove a
fix is real and not just fitted to the tests the agents could see."""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ACCEPTANCE_DIR = Path(__file__).resolve().parent.parent / "acceptance_tests"


def _free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait_until_up(url, timeout=10):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            urllib.request.urlopen(url, timeout=1)
            return True
        except Exception:
            time.sleep(0.25)
    return False


def _relevant(test_name, context_text, manifest):
    keywords = manifest.get(test_name, [])
    text = context_text.lower()
    return any(k.lower() in text for k in keywords)


def run_acceptance_suite(app_dir, context_text=""):
    """Runs each hidden acceptance file against its own fresh app instance.
    Only files whose manifest keywords match this case gate the result; the
    others are still run and reported (e.g. the other planted bug).
    Returns (gating_passed: bool, report: str)."""
    manifest_path = ACCEPTANCE_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    test_files = sorted(ACCEPTANCE_DIR.glob("test_*.py"))
    reports = []
    all_passed = True
    gating_count = 0

    for test_file in test_files:
        port = _free_port()
        app_env = os.environ.copy()
        app_env["MINI_SHOP_PORT"] = str(port)
        proc = subprocess.Popen(
            [sys.executable, "app.py"],
            cwd=str(app_dir),
            env=app_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        base_url = f"http://127.0.0.1:{port}"
        up = _wait_until_up(base_url)
        try:
            if not up:
                proc.poll()
                startup_output = ""
                try:
                    startup_output = proc.stdout.read() if proc.stdout else ""
                except Exception:
                    pass
                reports.append(
                    f"{test_file.name}: FAILED to start app instance for acceptance check "
                    f"(returncode={proc.returncode})\n{startup_output[-1000:]}"
                )
                if _relevant(test_file.name, context_text, manifest):
                    all_passed = False
                continue

            env = os.environ.copy()
            env["APP_BASE_URL"] = base_url
            result = subprocess.run(
                [sys.executable, "-m", "pytest", str(test_file), "-v"],
                cwd=str(ACCEPTANCE_DIR),
                env=env,
                capture_output=True,
                text=True,
                timeout=60,
            )
            passed = result.returncode == 0
            gating = _relevant(test_file.name, context_text, manifest)
            if gating:
                gating_count += 1
                all_passed = all_passed and passed
            label = ("PASSED" if passed else "FAILED") + (" [gating]" if gating else " [not related to this case - informational]")
            reports.append(f"{test_file.name}: {label}\n{result.stdout[-2000:]}")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    if gating_count == 0:
        reports.insert(0, "No hidden acceptance test is relevant to this case; nothing gated.")
    return all_passed, "\n\n".join(reports)
