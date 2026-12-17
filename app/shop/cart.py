from .products import find_product


class Cart:
    def __init__(self):
        self.lines = []
        self.coupon_code = None

    def add(self, product_id, qty=1):
        product = find_product(product_id)
        if product is None:
            return
        for line in self.lines:
            if line["product_id"] == product_id:
                line["qty"] += qty
                return
        self.lines.append(
            {
                "product_id": product["id"],
                "name": product["name"],
                "price": product["price"],
                "qty": qty,
            }
        )

    def remove_at(self, index):
        if 0 <= index < len(self.lines):
            self.lines.pop(index)

    def clear(self):
        self.lines = []
        self.coupon_code = None

    def apply_coupon(self, code):
        self.coupon_code = code.strip().upper() if code else None

    def subtotal(self):
        return sum(line["price"] * line["qty"] for line in self.lines)

    def discount(self):
        if self.coupon_code == "SAVE10":
            amount = self.subtotal() * 0.10
            return int(amount) if amount == int(amount) else amount
        return 0

    def total(self):
        return max(self.subtotal() - self.discount(), 0)
