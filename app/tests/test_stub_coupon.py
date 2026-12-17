def test_save10_is_ten_percent(client):
    client.post("/cart/add", data={"product_id": "1"})
    client.post("/cart/add", data={"product_id": "4"})
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})
    page = client.get("/").data
    assert b'id="total">Rs. 405</span>' in page
