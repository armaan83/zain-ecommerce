/**
 * Zainrsh Accessories — checkout backend
 *
 * This runs as a Google Apps Script Web App. It does two jobs:
 *   1. createOrder   — creates a Razorpay Order (server-side, keeps your secret key safe)
 *   2. verifyPayment — verifies the payment signature Razorpay sends back, then logs
 *                       the order into a Google Sheet
 *
 * SETUP — see README.md for the full walkthrough. Short version:
 *   1. Go to https://script.google.com, create a new project, paste this file in as Code.gs
 *   2. Project Settings > Script Properties, add:
 *        RAZORPAY_KEY_ID     = rzp_test_xxxxxxxx   (or rzp_live_ once you go live)
 *        RAZORPAY_KEY_SECRET = your secret key (NEVER put this in frontend code)
 *   3. Create a new Google Sheet, copy its ID from the URL, paste below in SHEET_ID
 *   4. Deploy > New deployment > Web app
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   5. Copy the deployment URL into js/config.js as APPS_SCRIPT_URL
 */

const SHEET_ID = "PASTE_YOUR_GOOGLE_SHEET_ID_HERE";
const SHEET_NAME = "Orders";

function doPost(e) {
  const output = ContentService.createTextOutput();
  output.setMimeType(ContentService.MimeType.JSON);

  try {
    const body = JSON.parse(e.postData.contents);
    let result;

    if (body.action === "createOrder") {
      result = createRazorpayOrder(body);
    } else if (body.action === "verifyPayment") {
      result = verifyAndLogPayment(body);
    } else {
      result = { success: false, error: "Unknown action" };
    }

    output.setContent(JSON.stringify(result));
  } catch (err) {
    output.setContent(JSON.stringify({ success: false, error: err.message }));
  }

  return output;
}

function getProps() {
  const props = PropertiesService.getScriptProperties();
  return {
    keyId: props.getProperty("RAZORPAY_KEY_ID"),
    keySecret: props.getProperty("RAZORPAY_KEY_SECRET"),
  };
}

function createRazorpayOrder(body) {
  const { keyId, keySecret } = getProps();
  const amountPaise = Math.round(Number(body.amount) * 100);

  const auth = Utilities.base64Encode(keyId + ":" + keySecret);

  const response = UrlFetchApp.fetch("https://api.razorpay.com/v1/orders", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Basic " + auth },
    payload: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: "rcpt_" + new Date().getTime(),
    }),
    muteHttpExceptions: true,
  });

  const data = JSON.parse(response.getContentText());

  if (data.error) {
    return { success: false, error: data.error.description || "Razorpay order creation failed" };
  }

  return { success: true, orderId: data.id, amount: data.amount };
}

function verifyAndLogPayment(body) {
  const { keySecret } = getProps();

  const payload = body.razorpay_order_id + "|" + body.razorpay_payment_id;
  const expectedSignature = Utilities.computeHmacSha256Signature(payload, keySecret)
    .map(byte => (byte < 0 ? byte + 256 : byte).toString(16).padStart(2, "0"))
    .join("");

  if (expectedSignature !== body.razorpay_signature) {
    return { success: false, error: "Signature verification failed" };
  }

  // signature is valid — log the order
  logOrder(body);

  return { success: true };
}

function logOrder(body) {
  try {
    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME)
      || SpreadsheetApp.openById(SHEET_ID).insertSheet(SHEET_NAME);

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Timestamp", "Order ID", "Payment ID", "Customer Name", "Phone", "Email",
        "Address", "City", "Pincode", "State", "Items", "Total"
      ]);
    }

    const itemsSummary = (body.items || [])
      .map(i => `${i.name} x${i.qty}`)
      .join(", ");

    sheet.appendRow([
      new Date(),
      body.razorpay_order_id,
      body.razorpay_payment_id,
      body.customer?.name || "",
      body.customer?.phone || "",
      body.customer?.email || "",
      body.customer?.address || "",
      body.customer?.city || "",
      body.customer?.pincode || "",
      body.customer?.state || "",
      itemsSummary,
      body.total || ""
    ]);
  } catch (err) {
    // Logging failure shouldn't block the customer's success page —
    // but you won't see the order in your sheet. Check Apps Script execution logs if this happens.
    console.error("Failed to log order: " + err.message);
  }
}
