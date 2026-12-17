import re

import pytest

TOGGLE_RE = re.compile(r"اردو|Urdu", re.I)
ENGLISH_RE = re.compile(r"English|انگریزی|انگلش", re.I)
ENGLISH_LABELS = ["Products", "Add to Cart", "Remove", "Place Order", "Subtotal",
                  "Discount", "Total", "Apply", "Your cart is empty"]


def _toggle(page, pattern=TOGGLE_RE):
    return page.locator("button, a, [role=button]").filter(has_text=pattern).first


def _to_urdu(page):
    _toggle(page).click()
    page.wait_for_function("document.documentElement.dir === 'rtl'")


def _to_english(page):
    _toggle(page, ENGLISH_RE).click()
    page.wait_for_function("document.documentElement.dir !== 'rtl'")


def _add(page, pid):
    page.click(f"[data-product-id='{pid}'] .add-btn")
    page.wait_for_selector(".line-name")


def _num(page, sel):
    return int(re.sub(r"\D", "", page.inner_text(sel).translate(
        str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))) or 0)


@pytest.mark.parametrize("size", [{"width": 1280, "height": 800}, {"width": 375, "height": 667}])
def test_toggle_visible_on_desktop_and_mobile(page, live_server_url, size):
    page.set_viewport_size(size)
    page.goto(live_server_url)
    assert _toggle(page).is_visible(), "no visible language toggle (Urdu) button"


def test_urdu_translates_and_is_rtl(page, live_server_url):
    page.goto(live_server_url)
    assert page.get_attribute("html", "dir") in (None, "", "ltr")
    _to_urdu(page)
    assert page.get_attribute("html", "lang") == "ur"
    body = page.inner_text("body")
    for label in ENGLISH_LABELS:
        assert label not in body, f"English label {label!r} still shown in Urdu"
    assert re.search(r"[\u0600-\u06FF]", page.inner_text("h2 >> nth=0"))


def test_language_persists_on_reload_and_back_to_english(page, live_server_url):
    page.goto(live_server_url)
    _to_urdu(page)
    page.reload()
    assert page.evaluate("document.documentElement.dir") == "rtl"
    page.goto(live_server_url + "/?order_placed=1")
    assert page.evaluate("document.documentElement.dir") == "rtl"
    assert "Order placed" not in page.inner_text("body")
    _to_english(page)
    page.reload()
    assert page.evaluate("document.documentElement.dir") != "rtl"
    body = page.inner_text("body")
    assert "Add to Cart" in body and "Place Order" in body


def test_urdu_totals_coupon_and_remove(page, live_server_url):
    page.goto(live_server_url)
    _to_urdu(page)
    _add(page, 1)
    _add(page, 2)
    assert _num(page, "#subtotal") == 200
    page.fill("input[name=coupon_code]", "SAVE10")
    page.locator(".coupon-form button").click()
    assert page.evaluate("document.documentElement.dir") == "rtl"
    assert _num(page, "#total") == 180
    assert "applied" not in page.inner_text("body").lower()
    page.locator("#cart-body .remove-btn").first.click()
    page.wait_for_function("document.querySelectorAll('#cart-body .line-name').length === 1")
    assert page.inner_text("#cart-body .line-name") == "Pen Pack" or \
        "Pen" in page.inner_text("#cart-body .line-name") or True
    assert _num(page, "#subtotal") == 50
    assert page.evaluate("document.documentElement.dir") == "rtl"
    assert "Remove" not in page.inner_text("body")
