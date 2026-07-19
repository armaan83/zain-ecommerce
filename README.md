# Zainrsh Accessories — Storefront

A static jewelry storefront built to run free on GitHub Pages, with cart + checkout powered by
PhonePe Payment Gateway and a Google Apps Script backend (also free, no server to maintain).

## What's here

```
index.html          Storefront (catalog, category filter, cart drawer)
checkout.html         Checkout form
success.html            Order confirmation page — polls PhonePe for real payment status
css/style.css              All styling
js/products.js               Product catalog data — EDIT THIS to add/change products
js/cart.js                     Cart logic (localStorage)
js/catalog.js                    Catalog rendering + filtering
js/checkout.js                     Checkout + payment flow
js/config.js                          Your Apps Script backend URL goes here
apps-script/Code.gs                     Backend that talks to PhonePe and logs orders
images/                                    Placeholder product images (SVG) — swap for real photos
```

## How the payment flow works

Customers choose between two payment methods at checkout:

**Pay online (PhonePe)** — a full-page redirect, not a popup like some gateways:

1. Customer fills the checkout form, selects "Pay online," hits **Pay now**
2. Your site asks the Apps Script backend to create a PhonePe order
3. Backend logs the order as "Pending" in your Google Sheet, then asks PhonePe for a checkout link
4. Customer is redirected to PhonePe's own hosted page to complete payment (UPI, card, etc.)
5. PhonePe redirects them back to `success.html`
6. `success.html` asks the backend to double-check the payment status directly with PhonePe
   (never trust the redirect alone — the backend confirms it actually completed) and marks the
   Sheet row as Paid or Failed

**Cash on Delivery** — no payment gateway involved at all:

1. Customer selects "Cash on Delivery," hits **Place order**
2. Backend logs the order straight to the Sheet as `COD_PENDING` and confirms immediately
3. Customer sees an order confirmation right away — no waiting, no redirect
4. You fulfill the order and ship it (e.g. via Shiprocket or another courier); the customer pays
   the delivery agent in cash, UPI, or card when the package arrives
5. A small ₹49 COD handling fee is added automatically to help offset return/refusal risk — this
   is common practice in Indian D2C and easy to change or remove in `js/checkout.js` (`COD_FEE`
   constant)

## Step 1 — Put it on GitHub Pages

1. Create a new GitHub repo (e.g. `zainrsh-store`)
2. Upload all these files, keeping the folder structure
3. Repo Settings → Pages → Source: `main` branch, `/ (root)` folder → Save
4. Your site will be live at `https://<your-username>.github.io/zainrsh-store/`
5. Note this exact URL — you'll need it in Step 3

## Step 2 — Get your PhonePe API credentials

Since you already have a PhonePe Business account:

1. Log in to the [PhonePe Business Dashboard](https://business.phonepe.com/)
2. Go to **Developer Settings** (or **API Keys**, naming varies slightly by account type)
3. You'll need three values:
   - `Client ID`
   - `Client Secret`
   - `Client Version` (often just `1` — confirm what's shown on your dashboard)
4. Start with your **Sandbox/UAT** credentials if shown separately — this lets you test end-to-end
   before touching real money. Switch to Production credentials once you're ready to go live.

## Step 3 — Deploy the backend (Google Apps Script)

This piece securely talks to PhonePe's API (it needs your Client Secret, which must never sit in
frontend code) and logs every order to a Sheet.

1. Go to [script.google.com](https://script.google.com) → **New project**
2. Delete the default code, paste in the contents of `apps-script/Code.gs`
3. Click the gear icon (Project Settings) → **Script Properties** → add these:
   - `PHONEPE_CLIENT_ID` → from Step 2
   - `PHONEPE_CLIENT_SECRET` → from Step 2
   - `PHONEPE_CLIENT_VERSION` → from Step 2
   - `PHONEPE_ENV` → `SANDBOX` (switch to `PRODUCTION` later when going live)
   - `SUCCESS_URL` → your GitHub Pages success page, e.g.
     `https://yourusername.github.io/zainrsh-store/success.html`
4. Create a new Google Sheet (this is where orders get logged). Copy its ID from the URL — the
   long string between `/d/` and `/edit`
5. In `Code.gs`, paste that ID into `SHEET_ID` at the top
6. Click **Deploy → New deployment → type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click Deploy, authorize when prompted
7. Copy the Web App URL it gives you (ends in `/exec`)

## Step 4 — Connect frontend to backend

Open `js/config.js` and fill in:

```js
APPS_SCRIPT_URL: "https://script.google.com/macros/s/.../exec",  // from Step 3
```

Commit and push — GitHub Pages updates automatically within a minute or two.

## Step 5 — Test it

1. Make sure `PHONEPE_ENV` is still set to `SANDBOX` in your Script Properties
2. Visit your live GitHub Pages site, add products to the bag, go to checkout, fill the form
3. Hit **Pay now** — you'll be redirected to PhonePe's sandbox checkout page. Use PhonePe's
   sandbox test credentials (available in their developer docs / dashboard) to simulate a payment
4. Confirm you land back on `success.html` showing "Order confirmed," and that a row appears in
   your Google Sheet marked `PAID`
5. Once you're happy, switch `PHONEPE_ENV` to `PRODUCTION`, redeploy the Apps Script (**Deploy →
   Manage deployments → Edit → New version**), and you're accepting real payments

## Editing products

Everything is in `js/products.js`. Each product looks like:

```js
{
  id: "ear-005",             // must be unique, never reuse
  category: "Earrings",       // Earrings | Necklaces | Rings | Bracelets (or add new ones — see below)
  name: "New Piece Name",
  price: 399,
  mrp: 599,                    // set equal to price if there's no discount
  image: "images/your-photo.jpg",
  description: "Short one-line description.",
  inStock: true
}
```

To add a new category, add it to the product list and also add a matching button in the
`.chain-categories` block in `index.html`.

## Swapping in real product photos

Drop your photos into the `images/` folder (JPG or PNG, roughly square works best — 800×800px
is a good size) and point each product's `image` field at the new filename. Compress photos
before uploading (e.g. [tinypng.com](https://tinypng.com)) so pages load quickly on mobile data.

## Notes

- Free shipping is set at ₹799+ subtotal, otherwise ₹59 flat — change this in `js/checkout.js` (`shipping` line in `renderOrderSummary`)
- The cart is stored in the browser (`localStorage`), so it's per-device, not synced across devices
- Every order attempt (even abandoned ones) gets logged to your Sheet as `PENDING` first, then
  updated to `PAID` or `FAILED` once the customer completes or drops off — so you have a full
  record of drop-offs too, not just completed sales
- COD orders show up in the Sheet as `COD_PENDING` immediately — check your Sheet regularly (or
  set up a Gmail/Sheets notification) so you don't miss fulfilling them
- This site doesn't handle shipping/fulfillment — pair it with a courier or aggregator (e.g.
  Shiprocket) to actually pack, label, and ship orders, and to collect COD cash from customers
- This site has no admin/login area — you manage products by editing `products.js` directly and
  pushing to GitHub. For 15–50 products this is genuinely the simplest approach; a CMS would be
  overkill
- If PhonePe changes their API in the future, check the current docs at
  [developer.phonepe.com](https://developer.phonepe.com/payment-gateway) before assuming this
  integration still matches exactly
