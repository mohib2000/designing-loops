import re

import pytest


def _add(client, pid, times=1):
    for _ in range(times):
        client.post("/cart/add", data={"product_id": str(pid)})


def _coupon(client, code):
    client.post("/cart/coupon", data={"coupon_code": code})


def _shown(client):
    html = client.get("/").get_data(as_text=True)
    vals = {}
    for key in ("subtotal", "discount", "total"):
        m = re.search(rf'id="{key}">Rs\. (-?\d+(?:\.\d+)?)</span>', html)
        vals[key] = float(m.group(1))
    return vals


def test_save10_on_1000_subtotal(client):
    _add(client, 2, 20)  # 20 * 50 = 1000
    _coupon(client, "SAVE10")
    v = _shown(client)
    assert v["subtotal"] == 1000
    assert v["discount"] == 100
    assert v["total"] == 900


def test_save10_on_200_subtotal(client):
    _add(client, 2, 4)  # 200
    _coupon(client, "SAVE10")
    v = _shown(client)
    assert v["subtotal"] == 200
    assert v["discount"] == 20
    assert v["total"] == 180


@pytest.mark.parametrize("pid,qty,subtotal", [(2, 1, 50), (1, 2, 300), (3, 2, 2400)])
def test_discount_scales_with_subtotal(client, pid, qty, subtotal):
    _add(client, pid, qty)
    _coupon(client, "SAVE10")
    v = _shown(client)
    assert v["subtotal"] == subtotal
    assert v["discount"] == pytest.approx(subtotal * 0.10)


def test_coupon_case_and_whitespace_insensitive(client):
    _add(client, 2, 20)
    _coupon(client, "  save10 ")
    v = _shown(client)
    assert v["discount"] == 100
    assert v["total"] == 900


def test_discount_never_exceeds_subtotal_and_total_not_negative(client):
    _add(client, 2, 1)  # 50
    _coupon(client, "SAVE10")
    v = _shown(client)
    assert v["discount"] <= v["subtotal"]
    assert v["total"] >= 0
    assert v["discount"] == pytest.approx(5)


def test_empty_cart_gives_zero_discount(client):
    _coupon(client, "SAVE10")
    v = _shown(client)
    assert v["discount"] == 0
    assert v["total"] == 0


def test_invalid_coupon_gives_zero_discount(client):
    _add(client, 2, 20)
    _coupon(client, "BOGUS")
    v = _shown(client)
    assert v["discount"] == 0
    assert v["total"] == 1000


def test_page_totals_match_order_total_at_placement(client):
    _add(client, 2, 20)
    _coupon(client, "SAVE10")
    v = _shown(client)
    cart = client.application.cart
    assert v["total"] == 900
    assert cart.total() == v["total"]
    assert cart.discount() == v["discount"] == 100


def test_remove_item_recalculates_discount(client):
    _add(client, 3, 1)  # 1200
    _add(client, 2, 4)  # 200 -> 1400
    _coupon(client, "SAVE10")
    data = client.post("/cart/remove", json={"index": 0}).get_json()
    assert data["subtotal"] == 200
    assert data["discount"] == 20
    assert data["total"] == 180
    assert _shown(client)["discount"] == 20
