"""Starts/stops/restarts the deployed mini-shop Flask app as a subprocess."""
import subprocess
import sys
import time
import urllib.request


class AppProcess:
    def __init__(self, app_dir, port=5000):
        self.app_dir = app_dir
        self.port = port
        self.proc = None

    def start(self):
        if self.proc and self.proc.poll() is None:
            return
        self.proc = subprocess.Popen(
            [sys.executable, "app.py"],
            cwd=str(self.app_dir),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        self._wait_until_up()

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.proc = None

    def restart(self):
        self.stop()
        time.sleep(0.3)
        self.start()

    def _wait_until_up(self, timeout=10):
        deadline = time.time() + timeout
        url = f"http://127.0.0.1:{self.port}/"
        while time.time() < deadline:
            try:
                urllib.request.urlopen(url, timeout=1)
                return True
            except Exception:
                time.sleep(0.25)
        return False

    @property
    def url(self):
        return f"http://127.0.0.1:{self.port}"
