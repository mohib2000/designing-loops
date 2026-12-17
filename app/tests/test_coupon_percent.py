import pytest

from shop.cart import Cart


def make_cart(*product_ids):
    cart = Cart()
    for pid in product_ids:
        cart.add(pid)
    return cart


def test_save10_on_1000_subtotal():
    cart = Cart()
    cart.lines.append({"product_id": 99, "name": "X", "price": 1000, "qty": 1})
    cart.apply_coupon("SAVE10")
    assert cart.subtotal() == 1000
    assert cart.discount() == 100
    assert cart.total() == 900


def test_save10_on_5000_subtotal_is_500_not_10():
    cart = Cart()
    cart.lines.append({"product_id": 99, "name": "X", "price": 2500, "qty": 2})
    cart.apply_coupon("SAVE10")
    assert cart.discount() == 500
    assert cart.total() == 4500


@pytest.mark.parametrize("price", [50, 200, 1000, 8000])
def test_discount_scales_with_subtotal(price):
    cart = Cart()
    cart.lines.append({"product_id": 99, "name": "X", "price": price, "qty": 1})
    cart.apply_coupon("SAVE10")
    assert cart.discount() == price * 0.10
    assert cart.total() == price * 0.90


def test_lowercase_code_accepted():
    cart = Cart()
    cart.lines.append({"product_id": 99, "name": "X", "price": 1000, "qty": 1})
    cart.apply_coupon("save10")
    assert cart.discount() == 100


@pytest.mark.parametrize("code", [None, "", "BOGUS"])
def test_no_or_invalid_coupon_no_discount(code):
    cart = Cart()
    cart.lines.append({"product_id": 99, "name": "X", "price": 1000, "qty": 1})
    cart.apply_coupon(code)
    assert cart.discount() == 0
    assert cart.total() == cart.subtotal() == 1000


@pytest.mark.parametrize("price", [0, 1, 5, 50])
def test_discount_never_exceeds_subtotal_nor_negative_total(price):
    cart = Cart()
    if price:
        cart.lines.append({"product_id": 99, "name": "X", "price": price, "qty": 1})
    cart.apply_coupon("SAVE10")
    assert cart.discount() <= cart.subtotal()
    assert cart.total() >= 0
    assert cart.discount() == pytest.approx(cart.subtotal() * 0.10)


def test_discount_updates_after_add_and_remove(client):
    client.post("/cart/add", data={"product_id": "1"})
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})
    client.post("/cart/add", data={"product_id": "3"})
    data = client.post("/cart/remove", json={"index": 5}).get_json()
    assert data["discount"] == pytest.approx(data["subtotal"] * 0.10)
    assert data["total"] == pytest.approx(data["subtotal"] * 0.90)
    data = client.post("/cart/remove", json={"index": 0}).get_json()
    assert data["discount"] == pytest.approx(data["subtotal"] * 0.10)
    assert data["total"] == pytest.approx(data["subtotal"] * 0.90)
    assert data["subtotal"] > 0
