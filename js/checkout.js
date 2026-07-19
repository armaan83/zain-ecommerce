// Checkout flow:
// 1. Render order summary from cart (recalculates if COD fee applies)
// 2. Validate form
// 3a. Online: POST to Apps Script -> creates PhonePe order -> redirect to PhonePe's hosted page
// 3b. COD:    POST to Apps Script -> logs order directly as COD_PENDING -> go straight to success.html

const COD_FEE = 49;

function selectedPaymentMethod() {
  const checked = document.querySelector('input[name="paymentMethod"]:checked');
  return checked ? checked.value : "online";
}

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
  const isCod = selectedPaymentMethod() === "cod";
  const codFee = isCod ? COD_FEE : 0;
  const total = subtotal + shipping + codFee;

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
    ${isCod ? `
    <div class="order-row">
      <span>Cash on Delivery fee</span>
      <span>₹${COD_FEE}</span>
    </div>` : ""}
    <div class="order-row total">
      <span>Total</span>
      <span>₹${total}</span>
    </div>
  `;

  // stash total on the form for use during submit
  document.getElementById("checkout-form").dataset.total = total;

  if (payBtn) {
    payBtn.textContent = isCod ? "Place order" : "Pay now";
  }

  const upiNote = document.getElementById("upi-note");
  if (upiNote) {
    upiNote.style.display = isCod ? "none" : "block";
  }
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

async function startOnlinePayment(customer, total) {
  const payBtn = document.getElementById("pay-btn");
  payBtn.disabled = true;
  payBtn.textContent = "Redirecting to PhonePe…";

  try {
    // Ask the backend to create a PhonePe order. The backend logs the order (as Pending)
    // and returns a redirectUrl — PhonePe's own hosted checkout page.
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

    if (!orderData.success || !orderData.redirectUrl) {
      throw new Error(orderData.error || "Could not create order");
    }

    // Cart is cleared once payment is CONFIRMED on success.html, not here —
    // the customer might still cancel/fail on PhonePe's page.
    localStorage.setItem("zainrsh_pending_order", orderData.merchantOrderId);

    // Full-page redirect to PhonePe's hosted checkout — this is how Standard Checkout works,
    // there's no in-page modal to open.
    window.location.href = orderData.redirectUrl;
  } catch (err) {
    console.error(err);
    alert("Something went wrong starting payment. Please try again, or check that the store's payment backend is configured correctly.");
    payBtn.disabled = false;
    payBtn.textContent = "Pay now";
  }
}

async function placeCodOrder(customer, total) {
  const payBtn = document.getElementById("pay-btn");
  payBtn.disabled = true;
  payBtn.textContent = "Placing order…";

  try {
    const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "createCodOrder",
        customer,
        items: cartLineItems().map(({ product, qty }) => ({
          id: product.id, name: product.name, price: product.price, qty
        })),
        total
      })
    });
    const data = await res.json();

    if (!data.success) {
      throw new Error(data.error || "Could not place order");
    }

    localStorage.removeItem(CART_KEY);
    // COD orders are confirmed immediately — no payment gateway round-trip to wait on
    window.location.href = "success.html?order=" + encodeURIComponent(data.merchantOrderId) + "&method=cod";
  } catch (err) {
    console.error(err);
    alert("Something went wrong placing your order. Please try again, or check that the store's backend is configured correctly.");
    payBtn.disabled = false;
    payBtn.textContent = "Place order";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  renderOrderSummary();

  document.querySelectorAll('input[name="paymentMethod"]').forEach(radio => {
    radio.addEventListener("change", renderOrderSummary);
  });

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

    if (selectedPaymentMethod() === "cod") {
      placeCodOrder(customer, total);
    } else {
      startOnlinePayment(customer, total);
    }
  });
});
