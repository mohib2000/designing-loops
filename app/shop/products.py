PRODUCTS = [
    {"id": 1, "name": "Notebook", "price": 150},
    {"id": 2, "name": "Pen Pack", "price": 50},
    {"id": 3, "name": "Backpack", "price": 1200},
    {"id": 4, "name": "Water Bottle", "price": 300},
    {"id": 5, "name": "Desk Lamp", "price": 800},
]


def find_product(product_id):
    for product in PRODUCTS:
        if product["id"] == product_id:
            return product
    return None
