import re

import pytest


def _add(client, product_id, times=1):
    for _ in range(times):
        client.post("/cart/add", data={"product_id": str(product_id)})


def _state(client):
    """Cart state via the remove endpoint with an invalid index (no-op)."""
    return client.post("/cart/remove", json={"index": 999}).get_json()


def _build(client, items):
    for pid, n in items:
        _add(client, pid, n)
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})


def test_subtotal_1000_discount_100(client):
    _build(client, [(5, 1), (2, 4)])  # 800 + 200
    s = _state(client)
    assert s["subtotal"] == 1000
    assert s["discount"] == 100
    assert s["total"] == 900


def test_subtotal_5000_discount_500(client):
    _build(client, [(3, 4), (2, 4)])  # 4800 + 200
    s = _state(client)
    assert s["subtotal"] == 5000
    assert s["discount"] == 500
    assert s["total"] == 4500


def test_small_cart_discount_is_5(client):
    _build(client, [(2, 1)])  # Rs 50
    s = _state(client)
    assert s["discount"] == 5
    assert s["total"] == 45


@pytest.mark.parametrize(
    "items", [[(1, 1)], [(3, 1)], [(3, 2), (4, 3)], [(5, 5), (1, 2), (2, 3)]]
)
def test_discount_is_ten_percent_for_any_cart(client, items):
    _build(client, items)
    s = _state(client)
    assert s["discount"] == pytest.approx(s["subtotal"] * 0.10)


def test_cart_view_shows_ten_percent_and_matches_total(client):
    _build(client, [(3, 1)])  # Rs 1200 -> discount 120, total 1080
    html = client.get("/").get_data(as_text=True)
    assert "Rs. 1080</span>" in html
    s = _state(client)
    assert s["discount"] == 120
    assert s["total"] == s["subtotal"] - s["discount"]


def test_removing_items_recalculates_discount(client):
    _build(client, [(3, 1), (2, 2)])  # 1200 + 100 = 1300
    assert _state(client)["discount"] == 130
    s = client.post("/cart/remove", json={"index": 0}).get_json()  # remove backpack
    assert s["subtotal"] == 100
    assert s["discount"] == 10
    assert s["total"] == 90
    s = client.post("/cart/remove", json={"index": 0}).get_json()
    assert s["subtotal"] == 0 and s["discount"] == 0
