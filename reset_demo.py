"""One command back to the buggy starting state: python reset_demo.py
Restores app/ from the app-baseline tag, deletes case/* branches, stops nothing else.
Evidence under evidence/ is kept (pass --wipe-evidence to clear it)."""
import shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def git(*a, check=False):
    r = subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True)
    return r.stdout.strip()

git("checkout", "main")
for b in git("branch", "--list", "case/*").split():
    if b != "*":
        git("branch", "-D", b)
git("rm", "-rf", "-q", "--ignore-unmatch", "app")
shutil.rmtree(ROOT / "app", ignore_errors=True)
git("checkout", "app-baseline", "--", "app")
subprocess.run(["git", "-c", "user.name=Demo Reset", "-c", "user.email=reset@example.local",
                "commit", "-q", "-m", "Reset app/ to buggy baseline"], cwd=ROOT, capture_output=True)
if "--wipe-evidence" in sys.argv:
    shutil.rmtree(ROOT / "evidence", ignore_errors=True)
    (ROOT / "evidence").mkdir()
print("Reset done. app/ is back to the two-bugs baseline.")
