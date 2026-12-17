import json
import urllib.request


def _add_all(page, url, ids=(1, 2, 4)):
    page.goto(url)
    for pid in ids:
        page.click(f"[data-product-id='{pid}'] .add-btn")
        page.wait_for_load_state("load")
        page.wait_for_selector(".line-name")
    page.wait_for_function(f"document.querySelectorAll('.line-name').length === {len(ids)}")


def _names(page):
    return [e.inner_text() for e in page.query_selector_all(".line-name")]


def _remove_row(page, row, expected_count):
    page.locator(".remove-btn").nth(row).click()
    page.wait_for_function(
        f"document.querySelectorAll('.line-name').length === {expected_count}"
    )


def _server_names(url):
    import re
    return re.findall(r'class="line-name">([^<]+)<', _server_cart(url))


def _server_cart(url):
    # index -1 is not used; query state by re-rendering the page
    with urllib.request.urlopen(url) as r:
        return r.read().decode()


def test_remove_first_twice_leaves_water_bottle(page, live_server_url):
    _add_all(page, live_server_url)
    _remove_row(page, 0, 2)
    assert _names(page) == ["Pen Pack", "Water Bottle"]
    _remove_row(page, 0, 1)
    assert _names(page) == ["Water Bottle"]
    assert _server_names(live_server_url) == ["Water Bottle"]


def test_remove_middle_then_rest_keeps_order(page, live_server_url):
    _add_all(page, live_server_url)
    _remove_row(page, 1, 2)
    assert _names(page) == ["Notebook", "Water Bottle"]
    _remove_row(page, 1, 1)  # last row
    assert _names(page) == ["Notebook"]
    assert _server_names(live_server_url) == ["Notebook"]


def test_ui_and_total_match_server_after_consecutive_removals(page, live_server_url):
    _add_all(page, live_server_url)
    _remove_row(page, 0, 2)
    _remove_row(page, 0, 1)
    # No reload: DOM state must match the server's rendered state.
    dom_names = _names(page)
    dom_total = page.inner_text("#total")
    html = _server_cart(live_server_url)
    assert dom_names == ["Water Bottle"]
    assert "Rs. 300</span>" in html
    assert dom_total == "Rs. 300"
    page.reload()
    assert _names(page) == dom_names
    assert page.inner_text("#total") == dom_total


def test_remove_buttons_target_their_own_row(page, live_server_url):
    _add_all(page, live_server_url)
    _remove_row(page, 0, 2)
    indexes = [b.get_attribute("data-index") for b in page.query_selector_all(".remove-btn")]
    assert indexes == ["0", "1"]


def test_remove_only_item_still_empties_cart(page, live_server_url):
    _add_all(page, live_server_url, ids=(2,))
    page.click(".remove-btn")
    page.wait_for_selector("#empty-row")
    assert page.inner_text("#empty-row") == "Your cart is empty."
