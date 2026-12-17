def test_add_product_shows_in_cart(page, live_server_url):
    page.goto(live_server_url)
    page.click("[data-product-id='1'] .add-btn")
    page.wait_for_selector(".line-name")
    assert page.inner_text(".line-name") == "Notebook"


def test_remove_only_item_empties_cart(page, live_server_url):
    page.goto(live_server_url)
    page.click("[data-product-id='2'] .add-btn")
    page.wait_for_selector(".remove-btn")
    page.click(".remove-btn")
    page.wait_for_selector("#empty-row")
    assert page.inner_text("#empty-row") == "Your cart is empty."


def test_place_order_shows_banner(page, live_server_url):
    page.goto(live_server_url)
    page.click("[data-product-id='4'] .add-btn")
    page.wait_for_selector(".place-order-btn")
    page.click(".place-order-btn")
    page.wait_for_selector("#order-banner")
    assert "Order placed" in page.inner_text("#order-banner")
