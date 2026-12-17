"""Runs the independent, agent-invisible acceptance suite against a throwaway
instance of the app as it currently sits on disk (before commit), to prove a
fix is real and not just fitted to the tests the agents could see."""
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


def run_acceptance_suite(app_dir):
    """Runs each acceptance test file against its own fresh app instance.
    Returns (all_passed: bool, report: str)."""
    test_files = sorted(ACCEPTANCE_DIR.glob("test_*.py"))
    reports = []
    all_passed = True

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
            all_passed = all_passed and passed
            reports.append(f"{test_file.name}: {'PASSED' if passed else 'FAILED'}\n{result.stdout[-2000:]}")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    return all_passed, "\n\n".join(reports)
