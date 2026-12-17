const I18N = {
    en: {
        title: "Mini Shop",
        products: "Products",
        cart: "Cart",
        add: "Add to Cart",
        remove: "Remove",
        place: "Place Order",
        subtotal: "Subtotal:",
        discount: "Discount:",
        total: "Total:",
        apply: "Apply",
        empty: "Your cart is empty.",
        banner: "Order placed! Thank you for shopping with us.",
        item: "Item",
        price: "Price",
        qty: "Qty",
        line_total: "Line Total",
        coupon: "Coupon code",
    },
    ur: {
        title: "منی شاپ",
        products: "مصنوعات",
        cart: "کارٹ",
        add: "کارٹ میں شامل کریں",
        remove: "ہٹائیں",
        place: "آرڈر دیں",
        subtotal: "ذیلی کل:",
        discount: "رعایت:",
        total: "کل:",
        apply: "لاگو کریں",
        empty: "آپ کی کارٹ خالی ہے۔",
        banner: "آرڈر دے دیا گیا! خریداری کا شکریہ۔",
        item: "شے",
        price: "قیمت",
        qty: "تعداد",
        line_total: "لائن کل",
        coupon: "کوپن کوڈ",
    },
};

function applyLang(lang) {
    const strings = I18N[lang];
    document.documentElement.lang = lang === "ur" ? "ur" : "en";
    document.documentElement.dir = lang === "ur" ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach((el) => {
        el.textContent = strings[el.dataset.i18n];
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
        el.setAttribute("placeholder", strings[el.dataset.i18nPlaceholder]);
    });
    document.getElementById("lang-toggle").textContent = lang === "ur" ? "English" : "اردو";
    localStorage.setItem("lang", lang);
}

document.addEventListener("DOMContentLoaded", function () {
    const cartBody = document.getElementById("cart-body");

    applyLang(localStorage.getItem("lang") || "en");

    document.getElementById("lang-toggle").addEventListener("click", function () {
        applyLang(localStorage.getItem("lang") === "ur" ? "en" : "ur");
    });

    cartBody.addEventListener("click", function (event) {
        const button = event.target.closest(".remove-btn");
        if (!button) return;

        const index = parseInt(button.dataset.index, 10);

        fetch("/cart/remove", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ index: index }),
        })
            .then((response) => response.json())
            .then((data) => {
                const row = button.closest("tr");
                row.remove();

                cartBody.querySelectorAll("tr[data-index]").forEach((tr, i) => {
                    tr.dataset.index = i;
                    tr.querySelector(".remove-btn").dataset.index = i;
                });

                document.getElementById("subtotal").textContent = "Rs. " + data.subtotal;
                document.getElementById("discount").textContent = "Rs. " + data.discount;
                document.getElementById("total").textContent = "Rs. " + data.total;

                if (data.lines.length === 0) {
                    const current = localStorage.getItem("lang") || "en";
                    const emptyRow = document.createElement("tr");
                    emptyRow.id = "empty-row";
                    emptyRow.innerHTML = '<td colspan="5" data-i18n="empty">' + I18N[current].empty + "</td>";
                    cartBody.appendChild(emptyRow);
                    applyLang(current);
                }
            });
    });
});
