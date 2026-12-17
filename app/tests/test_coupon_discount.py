import re

import pytest


def add(client, pid, n=1):
    for _ in range(n):
        client.post("/cart/add", data={"product_id": str(pid)})


def page_values(client):
    html = client.get("/").data.decode()
    out = {}
    for key in ("subtotal", "discount", "total"):
        m = re.search(rf'id="{key}">Rs\. (-?\d+(?:\.\d+)?)</span>', html)
        out[key] = float(m.group(1))
    return out


def coupon(client, code):
    client.post("/cart/coupon", data={"coupon_code": code})


def build_1000(client):  # Lamp 800 + Notebook 150 + Pen Pack 50
    add(client, 5)
    add(client, 1)
    add(client, 2)


def build_5000(client):  # 3*1200 + 800 + 2*300
    add(client, 3, 3)
    add(client, 5)
    add(client, 4, 2)


def test_save10_on_1000(client):
    build_1000(client)
    coupon(client, "SAVE10")
    v = page_values(client)
    assert v == {"subtotal": 1000, "discount": 100, "total": 900}


def test_save10_on_5000(client):
    build_5000(client)
    coupon(client, "SAVE10")
    v = page_values(client)
    assert v == {"subtotal": 5000, "discount": 500, "total": 4500}


def test_discount_scales_with_cart_changes(client):
    build_1000(client)
    coupon(client, "SAVE10")
    add(client, 4)  # +300 -> 1300
    assert page_values(client)["discount"] == 130
    data = client.post("/cart/remove", json={"index": 0}).get_json()  # remove Lamp
    assert data["subtotal"] == 500
    assert data["discount"] == 50
    assert data["total"] == 450


@pytest.mark.parametrize("code", ["save10", " save10 ", "  SaVe10\t"])
def test_coupon_case_and_whitespace_insensitive(client, code):
    build_1000(client)
    coupon(client, code)
    assert page_values(client)["discount"] == 100


@pytest.mark.parametrize("code", [None, "", "BOGUS"])
def test_no_or_unknown_coupon_no_discount(client, code):
    build_1000(client)
    if code is not None:
        coupon(client, code)
    v = page_values(client)
    assert v["discount"] == 0
    assert v["total"] == v["subtotal"] == 1000


def test_empty_cart_with_save10(client):
    coupon(client, "SAVE10")
    v = page_values(client)
    assert v["discount"] == 0
    assert v["total"] == 0
    assert v["total"] >= 0


def test_total_never_negative_small_cart(client):
    add(client, 2)  # Rs 50
    coupon(client, "SAVE10")
    v = page_values(client)
    assert v["total"] >= 0
    assert v["discount"] == 5


def test_cart_page_discount_matches_order_total(client):
    build_5000(client)
    coupon(client, "SAVE10")
    v = page_values(client)
    assert v["total"] == v["subtotal"] - v["discount"]
    assert v["discount"] == 500
    data = client.post("/cart/remove", json={"index": 2}).get_json()
    assert data["total"] == data["subtotal"] - data["discount"]
    assert data["discount"] == data["subtotal"] * 0.1
