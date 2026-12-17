import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from shop.cart import Cart  # noqa: E402


def make_cart(subtotal, code=None):
    cart = Cart()
    cart.lines = [{"product_id": 0, "name": "X", "price": subtotal, "qty": 1}]
    if code is not None:
        cart.apply_coupon(code)
    return cart


@pytest.mark.parametrize("subtotal,discount,total", [(100, 10, 90), (1000, 100, 900), (500, 50, 450)])
def test_save10_is_ten_percent(subtotal, discount, total):
    cart = make_cart(subtotal, "SAVE10")
    assert cart.discount() == discount
    assert cart.total() == total


@pytest.mark.parametrize("code", ["save10", "  SAVE10  ", " SaVe10\t"])
def test_code_case_insensitive_and_trimmed(code):
    cart = make_cart(1000, code)
    assert cart.discount() == 100
    assert cart.total() == 900


@pytest.mark.parametrize("code", [None, "", "   ", "BOGUS"])
def test_no_or_invalid_coupon_means_no_discount(code):
    cart = make_cart(1000, code)
    assert cart.discount() == 0
    assert cart.total() == 1000


def test_total_never_negative():
    cart = make_cart(0, "SAVE10")
    assert cart.total() >= 0
    cart = make_cart(5, "SAVE10")
    assert cart.total() >= 0


def test_cart_page_discount_matches_total_on_big_cart(client):
    # Backpack (id 1) x several to build a large subtotal
    for _ in range(5):
        client.post("/cart/add", data={"product_id": "1"})
    app_cart = client.application.cart
    subtotal = app_cart.subtotal()
    client.post("/cart/coupon", data={"coupon_code": " save10 "})
    expected_discount = subtotal / 10
    assert app_cart.discount() == expected_discount
    page = client.get("/").data.decode()
    assert f"Rs. {subtotal - expected_discount:g}</span>" in page
