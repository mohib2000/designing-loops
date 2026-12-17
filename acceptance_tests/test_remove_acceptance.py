from playwright.sync_api import sync_playwright


def test_removing_two_items_in_a_row_removes_the_right_ones(app_base_url):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page()
        page.goto(app_base_url)

        page.click("[data-product-id='1'] .add-btn")  # Notebook
        page.wait_for_selector(".line-name")
        page.click("[data-product-id='2'] .add-btn")  # Pen Pack
        page.click("[data-product-id='4'] .add-btn")  # Water Bottle
        page.wait_for_timeout(200)

        # Remove the first row shown, then remove the (new) first row shown
        # again, exactly as a real shopper clicking twice would.
        page.locator(".remove-btn").first.click()
        page.wait_for_timeout(200)
        page.locator(".remove-btn").first.click()
        page.wait_for_timeout(200)

        # Reload to see the server's true state, not just what the DOM
        # happens to still display.
        page.reload()
        page.wait_for_timeout(200)
        remaining = page.locator(".line-name").all_inner_texts()

        browser.close()

    assert remaining == ["Water Bottle"], (
        "after removing the first two rows shown, the cart that survives on "
        f"the server should be just Water Bottle, but it was {remaining}"
    )
