def test_homepage_lists_products(client):
    response = client.get("/")
    assert response.status_code == 200
    assert b"Notebook" in response.data
    assert b"Backpack" in response.data


def test_add_to_cart_appears_on_page(client):
    client.post("/cart/add", data={"product_id": "2"})
    response = client.get("/")
    assert b"Pen Pack" in response.data


def test_adding_same_product_twice_merges_quantity(client):
    client.post("/cart/add", data={"product_id": "2"})
    client.post("/cart/add", data={"product_id": "2"})
    response = client.get("/")
    assert b">2<" in response.data


def test_coupon_save10_on_round_cart(client):
    client.post("/cart/add", data={"product_id": "2"})  # Pen Pack Rs 50
    client.post("/cart/add", data={"product_id": "2"})  # qty 2 -> subtotal 100
    client.post("/cart/coupon", data={"coupon_code": "save10"})
    response = client.get("/")
    assert b'Rs. 90</span>' in response.data


def test_remove_single_item_from_cart(client):
    client.post("/cart/add", data={"product_id": "1"})
    response = client.post("/cart/remove", json={"index": 0})
    assert response.status_code == 200
    assert response.get_json()["lines"] == []


def test_place_order_clears_cart(client):
    client.post("/cart/add", data={"product_id": "3"})
    response = client.post("/cart/place_order", follow_redirects=True)
    assert b"Your cart is empty." in response.data
    assert b"Order placed!" in response.data
