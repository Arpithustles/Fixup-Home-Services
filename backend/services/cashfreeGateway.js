const crypto = require('crypto');

const API_BASE_URL = 'https://sandbox.cashfree.com/pg';
const API_VERSION = process.env.CASHFREE_API_VERSION || '2026-01-01';

class CashfreeError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'CashfreeError';
    this.status = status;
  }
}

function getCredentials() {
  const appId = process.env.CASHFREE_APP_ID;
  const secretKey = process.env.CASHFREE_SECRET_KEY;
  if (!appId || !secretKey) {
    throw new CashfreeError('Cashfree Sandbox credentials are not configured on the server.', 503);
  }
  return { appId, secretKey };
}

function getAppBaseUrl() {
  const configuredUrl = process.env.APP_BASE_URL;
  if (!configuredUrl) {
    throw new CashfreeError('APP_BASE_URL must be configured for Cashfree checkout.', 503);
  }
  let appUrl;
  try {
    appUrl = new URL(configuredUrl);
  } catch {
    throw new CashfreeError('APP_BASE_URL is invalid.', 503);
  }
  const hostname = appUrl.hostname.toLowerCase();
  if (appUrl.protocol !== 'https:' || appUrl.username || appUrl.password ||
      hostname === 'localhost' || hostname.endsWith('.localhost') ||
      hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '[::1]') {
    throw new CashfreeError('APP_BASE_URL must be a public HTTPS URL for Cashfree checkout.', 503);
  }
  return appUrl.origin;
}

async function requestCashfree(path, options = {}) {
  const { appId, secretKey } = getCredentials();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': API_VERSION,
      'x-client-id': appId,
      'x-client-secret': secretKey,
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.message || body.error_description || `Cashfree request failed (${response.status}).`;
    throw new CashfreeError(message, response.status >= 400 && response.status < 500 ? 502 : 503);
  }
  return body;
}

function buildReturnUrl(bookingId, orderId) {
  const url = new URL('/frontend/customer/payment.html', getAppBaseUrl());
  url.searchParams.set('bookingId', bookingId);
  url.searchParams.set('cashfreeOrderId', orderId);
  return url.href;
}

async function createOrder({ orderId, amount, customer, bookingId, idempotencyKey, expiresAt }) {
  const body = {
    order_id: orderId,
    order_amount: amount,
    order_currency: 'INR',
    customer_details: {
      customer_id: String(customer.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 50),
      customer_name: String(customer.name).trim().slice(0, 100),
      customer_phone: customer.phone,
      ...(customer.email ? { customer_email: customer.email } : {})
    },
    order_meta: {
      return_url: buildReturnUrl(bookingId, orderId),
      notify_url: `${getAppBaseUrl()}/api/payments/cashfree/webhook`,
      payment_methods: 'upi'
    },
    order_expiry_time: expiresAt,
    order_note: `Fixup service invoice ${bookingId}`.slice(0, 250)
  };
  return requestCashfree('/orders', {
    method: 'POST',
    headers: { 'x-idempotency-key': idempotencyKey },
    body: JSON.stringify(body)
  });
}

function getOrder(orderId) {
  return requestCashfree(`/orders/${encodeURIComponent(orderId)}`);
}

function getOrderPayments(orderId) {
  return requestCashfree(`/orders/${encodeURIComponent(orderId)}/payments`);
}

function verifyWebhookSignature(signature, timestamp, rawBody) {
  const secretKey = getCredentials().secretKey;
  if (!signature || !timestamp || !Buffer.isBuffer(rawBody)) return false;
  const expected = crypto
    .createHmac('sha256', secretKey)
    .update(timestamp + rawBody.toString('utf8'))
    .digest();
  let actual;
  try {
    actual = Buffer.from(signature, 'base64');
  } catch {
    return false;
  }
  return actual.toString('base64') === signature &&
    actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected);
}

module.exports = {
  API_VERSION,
  API_BASE_URL,
  CashfreeError,
  createOrder,
  getOrder,
  getOrderPayments,
  getAppBaseUrl,
  verifyWebhookSignature
};
