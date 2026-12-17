import re

import requests


def test_save10_gives_true_ten_percent_off_on_uneven_cart(app_base_url):
    session = requests.Session()
    session.post(f"{app_base_url}/cart/add", data={"product_id": "1"})  # Notebook Rs 150
    session.post(f"{app_base_url}/cart/add", data={"product_id": "4"})  # Water Bottle Rs 300
    session.post(f"{app_base_url}/cart/coupon", data={"coupon_code": "SAVE10"})

    page = session.get(f"{app_base_url}/").text
    match = re.search(r'Total: <span id="total">Rs\. (\d+)</span>', page)
    assert match, "could not find total on the page"

    total = int(match.group(1))
    assert total == 405, (
        f"subtotal is Rs 450, SAVE10 should take exactly 10% off (Rs 405), "
        f"but the app shows Rs {total}"
    )
