from flask import Flask, render_template, request, redirect, url_for, jsonify

from shop.products import PRODUCTS
from shop.cart import Cart


def create_app():
    app = Flask(__name__)
    app.cart = Cart()

    @app.get("/")
    def index():
        return render_template(
            "index.html",
            products=PRODUCTS,
            cart=app.cart.lines,
            subtotal=app.cart.subtotal(),
            discount=app.cart.discount(),
            total=app.cart.total(),
            coupon_code=app.cart.coupon_code,
            order_placed=request.args.get("order_placed") == "1",
        )

    @app.post("/cart/add")
    def cart_add():
        product_id = int(request.form["product_id"])
        app.cart.add(product_id)
        return redirect(url_for("index"))

    @app.post("/cart/remove")
    def cart_remove():
        data = request.get_json(force=True)
        index = int(data["index"])
        app.cart.remove_at(index)
        return jsonify(
            lines=app.cart.lines,
            subtotal=app.cart.subtotal(),
            discount=app.cart.discount(),
            total=app.cart.total(),
        )

    @app.post("/cart/coupon")
    def cart_coupon():
        code = request.form.get("coupon_code", "")
        app.cart.apply_coupon(code)
        return redirect(url_for("index"))

    @app.post("/cart/place_order")
    def place_order():
        app.cart.clear()
        return redirect(url_for("index", order_placed="1"))

    return app


if __name__ == "__main__":
    import os

    port = int(os.environ.get("MINI_SHOP_PORT", "5000"))
    create_app().run(port=port, debug=False)
