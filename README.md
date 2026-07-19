# Zainrsh Accessories — Storefront

A static jewelry storefront built to run free on GitHub Pages, with cart + checkout powered by
Razorpay and a Google Apps Script backend (also free, no server to maintain).

## What's here

```
index.html          Storefront (catalog, category filter, cart drawer)
checkout.html        Checkout form + Razorpay payment
success.html          Order confirmation / failure page
css/style.css          All styling
js/products.js          Product catalog data — EDIT THIS to add/change products
js/cart.js               Cart logic (localStorage)
js/catalog.js            Catalog rendering + filtering
js/checkout.js           Checkout + payment flow
js/config.js              Your Razorpay key + Apps Script URL go here
apps-script/Code.gs         Backend that creates & verifies Razorpay orders
images/                       Placeholder product images (SVG) — swap for real photos
```

## Step 1 — Put it on GitHub Pages

1. Create a new GitHub repo (e.g. `zainrsh-store`)
2. Upload all these files, keeping the folder structure
3. Repo Settings → Pages → Source: `main` branch, `/ (root)` folder → Save
4. Your site will be live at `https://<your-username>.github.io/zainrsh-store/`

## Step 2 — Set up Razorpay

1. Sign up at [razorpay.com](https://razorpay.com) (Indian business/bank details needed to go live; you can build and test without them using test mode)
2. Dashboard → Settings → API Keys → **Generate Test Key** first. You'll get a Key ID (`rzp_test_...`) and Key Secret — copy both, you'll need them in Step 3 and 4
3. Once you're ready to accept real payments, complete KYC in the Razorpay dashboard, then generate **Live Keys** and swap them in

## Step 3 — Deploy the backend (Google Apps Script)

This is the piece that securely creates Razorpay orders and verifies payments — it has to live somewhere other than GitHub Pages because it needs your secret key.

1. Go to [script.google.com](https://script.google.com) → **New project**
2. Delete the default code, paste in the contents of `apps-script/Code.gs`
3. Click the gear icon (Project Settings) → **Script Properties** → add two properties:
   - `RAZORPAY_KEY_ID` → your Razorpay key ID
   - `RAZORPAY_KEY_SECRET` → your Razorpay key secret
4. Create a new Google Sheet (this is where orders will be logged). Copy its ID from the URL — the long string between `/d/` and `/edit`
5. In `Code.gs`, paste that ID into `SHEET_ID` at the top
6. Click **Deploy → New deployment → type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click Deploy, authorize when prompted
7. Copy the Web App URL it gives you (ends in `/exec`)

## Step 4 — Connect frontend to backend

Open `js/config.js` and fill in:

```js
RAZORPAY_KEY_ID: "rzp_test_xxxxxxxx",       // from Step 2
APPS_SCRIPT_URL: "https://script.google.com/macros/s/.../exec",  // from Step 3
```

Commit and push — GitHub Pages updates automatically within a minute or two.

## Step 5 — Test it

1. Visit your live GitHub Pages site
2. Add a couple of products to the bag, go to checkout, fill the form
3. Use a [Razorpay test card](https://razorpay.com/docs/payments/payments/test-card-upi-details/) (e.g. card `4111 1111 1111 1111`, any future expiry, any CVV) to simulate a payment
4. Confirm the order shows up as a new row in your Google Sheet
5. Once you're happy, go through KYC in Razorpay, switch to Live keys, and you're accepting real payments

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
- This site has no admin/login area — you manage products by editing `products.js` directly and pushing to GitHub. For 15–50 products this is genuinely the simplest approach; a CMS would be overkill
