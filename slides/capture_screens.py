"""Captures real before/after screenshots of the shop for the slides.
Before = app-baseline tag (both bugs). After = the commit the loop deployed for that case.
Saves into evidence/<case>/screens/. Run: python slides/capture_screens.py"""
import io
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CASES = {  # case id -> commit the loop deployed
    "20261217-192439-b3c609": "87a0ecb",   # coupon
    "20261217-193215-37c536": "4338b5f",   # remove
    "20261217-195242-05a174": "0cac581",   # urdu
}


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def export(ref, dest):
    data = subprocess.run(["git", "archive", ref, "app"], cwd=ROOT, capture_output=True, check=True).stdout
    tarfile.open(fileobj=io.BytesIO(data)).extractall(dest)
    return Path(dest) / "app"


class Shop:
    def __init__(self, ref):
        self.tmp = tempfile.mkdtemp(prefix="shopshot_")
        self.dir = export(ref, self.tmp)
        self.port = free_port()
        import os
        env = {**os.environ, "MINI_SHOP_PORT": str(self.port)}
        self.p = subprocess.Popen([sys.executable, "app.py"], cwd=self.dir, env=env,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.url = f"http://127.0.0.1:{self.port}"
        for _ in range(60):
            try:
                urllib.request.urlopen(self.url, timeout=1)
                break
            except Exception:
                time.sleep(0.25)

    def close(self):
        self.p.terminate()
        try:
            self.p.wait(5)
        except Exception:
            self.p.kill()
        shutil.rmtree(self.tmp, ignore_errors=True)


def add(page, pid):
    page.click(f"[data-product-id='{pid}'] .add-btn")
    page.wait_for_load_state()


def snap(page, path, full=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(path), full_page=full)
    print("saved", path.relative_to(ROOT))


def coupon_scene(page, url, out):
    page.goto(url)
    add(page, 1)
    add(page, 4)
    page.fill("input[name=coupon_code]", "SAVE10")
    page.click(".coupon-form button")
    page.wait_for_load_state()
    snap(page, out)


def remove_scene(page, url, out):
    page.goto(url)
    for pid in (1, 2, 4):
        add(page, pid)
    page.locator(".remove-btn").first.click()
    page.wait_for_timeout(300)
    page.locator(".remove-btn").first.click()
    page.wait_for_timeout(300)
    page.reload()
    page.wait_for_timeout(300)
    snap(page, out)


def remove_start(page, url, out):
    page.goto(url)
    for pid in (1, 2, 4):
        add(page, pid)
    snap(page, out)


def run_scene(b, ref, fn, *a, w=1180, h=760, **kw):
    shop = Shop(ref)
    c = b.new_context(viewport={"width": w, "height": h}, **kw)
    p = c.new_page()
    try:
        fn(p, shop.url, *a)
    finally:
        c.close()
        shop.close()


def english_cart(page, url, out):
    page.goto(url); add(page, 1); add(page, 3)
    snap(page, out)


def urdu_desktop(page, url, out):
    page.goto(url); add(page, 1); add(page, 3)
    page.click("#lang-toggle"); page.wait_for_timeout(400)
    snap(page, out)


def urdu_mobile(page, url, out):
    page.goto(url); add(page, 1)
    page.click("#lang-toggle"); page.wait_for_timeout(400)
    snap(page, out)


def main():
    E = ROOT / "evidence"
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="msedge", headless=True)
        run_scene(b, "app-baseline", coupon_scene, E / "20261217-192439-b3c609/screens/before.png")
        run_scene(b, "87a0ecb", coupon_scene, E / "20261217-192439-b3c609/screens/after.png")
        run_scene(b, "app-baseline", remove_start, E / "20261217-193215-37c536/screens/start.png")
        run_scene(b, "app-baseline", remove_scene, E / "20261217-193215-37c536/screens/before.png")
        run_scene(b, "4338b5f", remove_scene, E / "20261217-193215-37c536/screens/after.png")
        run_scene(b, "app-baseline", english_cart, E / "20261217-195242-05a174/screens/before_english.png")
        run_scene(b, "app-baseline", english_cart, E / "20261217-192755-74ad31/screens/page_as_is.png")
        run_scene(b, "0cac581", urdu_desktop, E / "20261217-195242-05a174/screens/after_urdu_desktop.png")
        run_scene(b, "0cac581", urdu_mobile, E / "20261217-195242-05a174/screens/after_urdu_mobile.png",
                  w=390, h=800, device_scale_factor=2, is_mobile=True)
        b.close()


main()
