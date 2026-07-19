/**
 * Zainrsh Accessories — checkout backend (PhonePe Standard Checkout API + Cash on Delivery)
 *
 * This runs as a Google Apps Script Web App. It does four jobs:
 *   1. createOrder    — asks PhonePe for a hosted checkout page, logs a "Pending" row to a Sheet
 *   2. checkStatus    — after the customer returns from PhonePe, confirms whether payment
 *                        actually completed, and updates the Sheet row
 *   3. createCodOrder — logs a Cash on Delivery order directly (no PhonePe call involved —
 *                        customer pays the courier at the doorstep)
 *   4. getAuthToken   — internal helper, not called directly by the frontend
 *
 * PhonePe's flow is a full-page redirect (not a popup like Razorpay): the customer is sent
 * to a PhonePe-hosted page to pay, then PhonePe redirects them back to your success.html.
 *
 * SETUP — see README.md for the full walkthrough. Short version:
 *   1. Go to https://script.google.com, create a new project, paste this file in as Code.gs
 *   2. Project Settings > Script Properties, add:
 *        PHONEPE_CLIENT_ID       = from PhonePe Business Dashboard > Developer Settings
 *        PHONEPE_CLIENT_SECRET   = from the same page (NEVER put this in frontend code)
 *        PHONEPE_CLIENT_VERSION  = usually "1" — confirm on your dashboard
 *        PHONEPE_ENV             = SANDBOX  (switch to PRODUCTION when you go live)
 *        SUCCESS_URL             = e.g. https://yourusername.github.io/zainrsh-store/success.html
 *   3. Create a new Google Sheet for order logging. Copy its ID from the URL, paste below in SHEET_ID
 *   4. Deploy > New deployment > Web app
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   5. Copy the deployment URL into js/config.js as APPS_SCRIPT_URL
 */

const SHEET_ID = "PASTE_YOUR_GOOGLE_SHEET_ID_HERE";
const SHEET_NAME = "Orders";

const ENDPOINTS = {
  SANDBOX: {
    auth: "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token",
    pay: "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/pay",
    status: "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/order/"
  },
  PRODUCTION: {
    auth: "https://api.phonepe.com/apis/identity-manager/v1/oauth/token",
    pay: "https://api.phonepe.com/apis/pg/checkout/v2/pay",
    status: "https://api.phonepe.com/apis/pg/checkout/v2/order/"
  }
};

function doPost(e) {
  const output = ContentService.createTextOutput();
  output.setMimeType(ContentService.MimeType.JSON);

  try {
    const body = JSON.parse(e.postData.contents);
    let result;

    if (body.action === "createOrder") {
      result = createPhonePeOrder(body);
    } else if (body.action === "checkStatus") {
      result = checkOrderStatus(body);
    } else if (body.action === "createCodOrder") {
      result = createCodOrder(body);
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
  const env = (props.getProperty("PHONEPE_ENV") || "SANDBOX").toUpperCase();
  return {
    clientId: props.getProperty("PHONEPE_CLIENT_ID"),
    clientSecret: props.getProperty("PHONEPE_CLIENT_SECRET"),
    clientVersion: props.getProperty("PHONEPE_CLIENT_VERSION") || "1",
    successUrl: props.getProperty("SUCCESS_URL"),
    env: env,
    endpoints: ENDPOINTS[env] || ENDPOINTS.SANDBOX
  };
}

// Auth tokens are long-lived (PhonePe issues them for several days), but we still cache
// conservatively and refetch if the cache is empty or the call fails.
function getAuthToken() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get("phonepe_access_token");
  if (cached) return cached;

  const { clientId, clientSecret, clientVersion, endpoints } = getProps();

  const response = UrlFetchApp.fetch(endpoints.auth, {
    method: "post",
    contentType: "application/x-www-form-urlencoded",
    payload: {
      client_id: clientId,
      client_version: clientVersion,
      client_secret: clientSecret,
      grant_type: "client_credentials"
    },
    muteHttpExceptions: true
  });

  const data = JSON.parse(response.getContentText());
  if (!data.access_token) {
    throw new Error("Could not authenticate with PhonePe: " + response.getContentText());
  }

  // Cache for 6 hours max (Apps Script cache ceiling) — well under the token's real lifetime
  cache.put("phonepe_access_token", data.access_token, 21600);
  return data.access_token;
}

function createPhonePeOrder(body) {
  const { successUrl, endpoints } = getProps();
  const amountPaise = Math.round(Number(body.amount) * 100);
  const merchantOrderId = "ZR" + new Date().getTime();

  // Log a pending row immediately so the order is recorded even if the customer abandons payment
  logOrder(merchantOrderId, body.customer, body.items, body.amount, "PENDING", "Online");

  const token = getAuthToken();

  const response = UrlFetchApp.fetch(endpoints.pay, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "O-Bearer " + token },
    payload: JSON.stringify({
      merchantOrderId: merchantOrderId,
      amount: amountPaise,
      expireAfter: 1200,
      paymentFlow: {
        type: "PG_CHECKOUT",
        merchantUrls: {
          redirectUrl: successUrl + "?order=" + merchantOrderId
        }
      }
    }),
    muteHttpExceptions: true
  });

  const data = JSON.parse(response.getContentText());

  if (!data.redirectUrl) {
    return { success: false, error: data.message || "Could not create PhonePe order" };
  }

  return { success: true, redirectUrl: data.redirectUrl, merchantOrderId: merchantOrderId };
}

function checkOrderStatus(body) {
  const { endpoints } = getProps();
  const merchantOrderId = body.merchantOrderId;
  const token = getAuthToken();

  const response = UrlFetchApp.fetch(endpoints.status + merchantOrderId + "/status?details=false", {
    method: "get",
    contentType: "application/json",
    headers: { Authorization: "O-Bearer " + token },
    muteHttpExceptions: true
  });

  const data = JSON.parse(response.getContentText());

  if (data.state === "COMPLETED") {
    updateOrderStatus(merchantOrderId, "PAID");
    return { success: true, state: "COMPLETED" };
  } else if (data.state === "FAILED") {
    updateOrderStatus(merchantOrderId, "FAILED");
    return { success: true, state: "FAILED" };
  }

  return { success: true, state: data.state || "PENDING" };
}

function getSheet() {
  return SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME)
    || SpreadsheetApp.openById(SHEET_ID).insertSheet(SHEET_NAME);
}

function logOrder(merchantOrderId, customer, items, total, status, paymentMode) {
  try {
    const sheet = getSheet();

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Timestamp", "Order ID", "Status", "Payment Mode", "Customer Name", "Phone", "Email",
        "Address", "City", "Pincode", "State", "Items", "Total"
      ]);
    }

    const itemsSummary = (items || []).map(i => `${i.name} x${i.qty}`).join(", ");

    sheet.appendRow([
      new Date(),
      merchantOrderId,
      status,
      paymentMode || "Online",
      customer?.name || "",
      customer?.phone || "",
      customer?.email || "",
      customer?.address || "",
      customer?.city || "",
      customer?.pincode || "",
      customer?.state || "",
      itemsSummary,
      total || ""
    ]);
  } catch (err) {
    console.error("Failed to log order: " + err.message);
  }
}

function updateOrderStatus(merchantOrderId, newStatus) {
  try {
    const sheet = getSheet();
    const data = sheet.getDataRange().getValues();
    // Column B (index 1) holds Order ID, column C (index 2) holds Status
    for (let row = 1; row < data.length; row++) {
      if (data[row][1] === merchantOrderId) {
        sheet.getRange(row + 1, 3).setValue(newStatus);
        break;
      }
    }
  } catch (err) {
    console.error("Failed to update order status: " + err.message);
  }
}

function createCodOrder(body) {
  const merchantOrderId = "ZRCOD" + new Date().getTime();

  // COD orders are confirmed immediately — there's no payment gateway step to wait on.
  // The customer pays the courier in person when the package arrives.
  logOrder(merchantOrderId, body.customer, body.items, body.total, "COD_PENDING", "Cash on Delivery");

  return { success: true, merchantOrderId: merchantOrderId };
}
