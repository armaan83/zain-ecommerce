// Checkout flow:
// 1. Render order summary from cart
// 2. Validate form
// 3. POST to Apps Script backend -> creates a Razorpay Order, returns order_id
// 4. Open Razorpay Checkout with that order_id
// 5. On payment success, POST payment details to Apps Script backend -> verifies signature, logs order
// 6. Redirect to success.html

function renderOrderSummary() {
  const items = cartLineItems();
  const container = document.getElementById("order-summary");
  const payBtn = document.getElementById("pay-btn");
  const cartErr = document.getElementById("err-cart");

  if (items.length === 0) {
    container.innerHTML = `<p style="text-align:center; padding: 20px 0;">Your bag is empty.</p>`;
    if (payBtn) payBtn.disabled = true;
    if (cartErr) cartErr.classList.add("show");
    return;
  }

  const subtotal = cartSubtotal();
  const shipping = subtotal >= 799 ? 0 : 59;
  const total = subtotal + shipping;

  container.innerHTML = `
    ${items.map(({ product, qty, lineTotal }) => `
      <div class="order-row">
        <span>${product.name} × ${qty}</span>
        <span>₹${lineTotal}</span>
      </div>
    `).join("")}
    <div class="order-row">
      <span>Shipping</span>
      <span>${shipping === 0 ? "Free" : "₹" + shipping}</span>
    </div>
    <div class="order-row total">
      <span>Total</span>
      <span>₹${total}</span>
    </div>
  `;

  // stash total on the form for use during submit
  document.getElementById("checkout-form").dataset.total = total;
}

function validateForm(form) {
  let valid = true;
  const fields = ["name", "phone", "email", "address", "city", "pincode", "state"];
  fields.forEach(field => {
    const input = form.elements[field];
    const errEl = document.getElementById("err-" + field);
    const ok = input.checkValidity();
    if (errEl) errEl.classList.toggle("show", !ok);
    if (!ok) valid = false;
  });
  return valid;
}

async function startPayment(customer, total) {
  const payBtn = document.getElementById("pay-btn");
  payBtn.disabled = true;
  payBtn.textContent = "Processing…";

  try {
    // Step 1: ask backend to create a Razorpay order
    const createRes = await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "createOrder",
        amount: total, // in rupees; backend converts to paise
        customer,
        items: cartLineItems().map(({ product, qty }) => ({
          id: product.id, name: product.name, price: product.price, qty
        }))
      })
    });
    const orderData = await createRes.json();

    if (!orderData.success) {
      throw new Error(orderData.error || "Could not create order");
    }

    // Step 2: open Razorpay Checkout
    const options = {
      key: CONFIG.RAZORPAY_KEY_ID,
      amount: orderData.amount, // paise
      currency: "INR",
      name: CONFIG.STORE_NAME,
      description: "Order payment",
      order_id: orderData.orderId,
      prefill: {
        name: customer.name,
        email: customer.email,
        contact: customer.phone
      },
      theme: { color: "#1F3D2E" },
      handler: async function (response) {
        // Step 3: verify payment on the backend
        const verifyRes = await fetch(CONFIG.APPS_SCRIPT_URL, {
          method: "POST",
          body: JSON.stringify({
            action: "verifyPayment",
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_signature: response.razorpay_signature,
            customer,
            items: cartLineItems().map(({ product, qty }) => ({
              id: product.id, name: product.name, price: product.price, qty
            })),
            total
          })
        });
        const verifyData = await verifyRes.json();

        if (verifyData.success) {
          localStorage.removeItem(CART_KEY);
          window.location.href = "success.html?order=" + encodeURIComponent(response.razorpay_order_id);
        } else {
          window.location.href = "success.html?status=failed";
        }
      },
      modal: {
        ondismiss: function () {
          payBtn.disabled = false;
          payBtn.textContent = "Pay now";
        }
      }
    };

    const rzp = new Razorpay(options);
    rzp.open();
  } catch (err) {
    console.error(err);
    alert("Something went wrong starting payment. Please try again, or check that the store's payment backend is configured correctly.");
    payBtn.disabled = false;
    payBtn.textContent = "Pay now";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  renderOrderSummary();

  const form = document.getElementById("checkout-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();

    if (cartLineItems().length === 0) return;
    if (!validateForm(form)) return;

    const customer = {
      name: form.elements["name"].value.trim(),
      phone: form.elements["phone"].value.trim(),
      email: form.elements["email"].value.trim(),
      address: form.elements["address"].value.trim(),
      city: form.elements["city"].value.trim(),
      pincode: form.elements["pincode"].value.trim(),
      state: form.elements["state"].value.trim(),
    };

    const total = Number(form.dataset.total || 0);
    startPayment(customer, total);
  });
});
