import re

import pytest


def _fill(client, items):
    for pid, qty in items:
        for _ in range(qty):
            client.post("/cart/add", data={"product_id": str(pid)})


def _amounts(client):
    html = client.get("/").get_data(as_text=True)
    out = {}
    for key in ("subtotal", "discount", "total"):
        m = re.search(rf'id="{key}">Rs\. (\d+)</span>', html)
        out[key] = int(m.group(1)) if m else None
    return out


# (product_id, qty) lists -> subtotal
CART_1000 = [(5, 1), (2, 4)]  # 800 + 200
CART_5000 = [(3, 4), (2, 4)]  # 4800 + 200
CART_100 = [(2, 2)]


@pytest.mark.parametrize(
    "items,subtotal,discount,total",
    [
        (CART_1000, 1000, 100, 900),
        (CART_5000, 5000, 500, 4500),
        (CART_100, 100, 10, 90),
    ],
)
def test_save10_is_ten_percent(client, items, subtotal, discount, total):
    _fill(client, items)
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})
    assert _amounts(client) == {"subtotal": subtotal, "discount": discount, "total": total}


def test_save10_case_insensitive_large_cart(client):
    _fill(client, CART_5000)
    client.post("/cart/coupon", data={"coupon_code": "save10"})
    a = _amounts(client)
    assert a["discount"] == 500 and a["total"] == 4500


def test_total_never_negative(client):
    client.post("/cart/add", data={"product_id": "2"})  # Rs 50
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})
    a = _amounts(client)
    assert a["total"] >= 0
    assert a["discount"] == 5 and a["total"] == 45


@pytest.mark.parametrize("code", [None, "BOGUS"])
def test_no_or_invalid_coupon_no_discount(client, code):
    _fill(client, CART_1000)
    if code:
        client.post("/cart/coupon", data={"coupon_code": code})
    assert _amounts(client) == {"subtotal": 1000, "discount": 0, "total": 1000}


def test_cart_model_discount_matches_before_order_placement(client):
    _fill(client, CART_5000)
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})
    a = _amounts(client)
    assert a["discount"] == 500
    r = client.post("/cart/place_order")
    assert r.status_code == 302
