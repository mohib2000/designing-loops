import pytest

PRODUCTS = {1: ("Notebook", 150), 2: ("Pen Pack", 50), 4: ("Water Bottle", 300)}


def _setup(page, url):
    page.goto(url)
    for pid in (1, 2, 4):
        page.click(f"[data-product-id='{pid}'] .add-btn")
        page.wait_for_selector(".line-name")


def _names(page):
    return page.locator("#cart-body .line-name").all_inner_texts()


def _remove(page, position, expected_count):
    page.locator("#cart-body .remove-btn").nth(position).click()
    page.wait_for_function(
        "n => document.querySelectorAll('#cart-body .line-name').length === n",
        arg=expected_count,
    )


def _money(page, sel):
    return int(page.inner_text(sel).replace("Rs.", "").strip())


def _check_consistent(page, expected_names):
    shown = _names(page)
    shown_sub, shown_total = _money(page, "#subtotal"), _money(page, "#total")
    price = {n: p for n, p in PRODUCTS.values()}
    expected_sub = sum(price[n] for n in expected_names)
    assert shown == expected_names
    assert shown_sub == expected_sub
    assert shown_total == expected_sub
    # Server-side state (fresh render) must match what is displayed
    page.reload()
    assert _names(page) == expected_names
    assert _money(page, "#subtotal") == expected_sub
    assert _money(page, "#total") == expected_sub


def test_remove_first_leaves_pen_pack_and_water_bottle(page, live_server_url):
    _setup(page, live_server_url)
    _remove(page, 0, 2)
    _check_consistent(page, ["Pen Pack", "Water Bottle"])


def test_remove_first_twice_leaves_water_bottle(page, live_server_url):
    _setup(page, live_server_url)
    _remove(page, 0, 2)
    _remove(page, 0, 1)
    _check_consistent(page, ["Water Bottle"])


def test_remove_middle_line(page, live_server_url):
    _setup(page, live_server_url)
    _remove(page, 1, 2)
    _check_consistent(page, ["Notebook", "Water Bottle"])


def test_remove_last_line(page, live_server_url):
    _setup(page, live_server_url)
    _remove(page, 2, 2)
    _check_consistent(page, ["Notebook", "Pen Pack"])


def test_remove_all_leaves_empty_cart(page, live_server_url):
    _setup(page, live_server_url)
    _remove(page, 0, 2)
    _remove(page, 0, 1)
    page.locator("#cart-body .remove-btn").first.click()
    page.wait_for_selector("#empty-row")
    assert _money(page, "#subtotal") == 0
    assert _money(page, "#total") == 0
    page.reload()
    assert page.locator("#empty-row").count() == 1
    assert _names(page) == []
