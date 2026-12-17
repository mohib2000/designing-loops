document.addEventListener("DOMContentLoaded", function () {
    const cartBody = document.getElementById("cart-body");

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
                    const emptyRow = document.createElement("tr");
                    emptyRow.id = "empty-row";
                    emptyRow.innerHTML = '<td colspan="5">Your cart is empty.</td>';
                    cartBody.appendChild(emptyRow);
                }
            });
    });
});
