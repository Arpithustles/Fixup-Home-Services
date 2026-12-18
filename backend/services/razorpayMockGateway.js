'use strict';

class GatewayError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
  }
}

function getConfig() {
  const { RAZORPAY_MOCK_BASE_URL, RAZORPAY_MOCK_USERNAME, RAZORPAY_MOCK_KEY_SECRET } = process.env;
  if (!RAZORPAY_MOCK_BASE_URL || !RAZORPAY_MOCK_USERNAME || !RAZORPAY_MOCK_KEY_SECRET) {
    throw new GatewayError('The mock Razorpay gateway is not configured on the server.', 503);
  }

  let baseUrl;
  try {
    baseUrl = new URL(RAZORPAY_MOCK_BASE_URL);
  } catch {
    throw new GatewayError('The mock Razorpay base URL is invalid.', 503);
  }

  if (baseUrl.protocol !== 'https:') {
    throw new GatewayError('The mock Razorpay gateway must use HTTPS.', 503);
  }

  return {
    baseUrl: RAZORPAY_MOCK_BASE_URL.replace(/\/+$/, ''),
    username: RAZORPAY_MOCK_USERNAME,
    keySecret: RAZORPAY_MOCK_KEY_SECRET,
    origin: baseUrl.origin
  };
}

async function request(path, options = {}) {
  const config = getConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method: options.method || 'GET',
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.username}:${config.keySecret}`).toString('base64')}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: controller.signal
    });

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new GatewayError('The mock Razorpay gateway returned an invalid response.');
    }

    if (!response.ok) {
      const message = response.status === 401
        ? 'Mock Razorpay authentication failed. Check the server credentials.'
        : 'The mock Razorpay gateway rejected the request.';
      throw new GatewayError(message, response.status === 401 ? 503 : 502);
    }

    return payload;
  } catch (error) {
    if (error instanceof GatewayError) throw error;
    const message = error.name === 'AbortError'
      ? 'The mock Razorpay gateway request timed out.'
      : 'The mock Razorpay gateway is unavailable.';
    throw new GatewayError(message, 502);
  } finally {
    clearTimeout(timeout);
  }
}

async function createPaymentLink({ amountPaise, bookingId, description, returnUrl }) {
  const config = getConfig();
  const paymentLink = await request('/v1/payment_links', {
    method: 'POST',
    body: {
      amount: amountPaise,
      currency: 'INR',
      description,
      order_id: bookingId,
      return_url: returnUrl
    }
  });

  if (!paymentLink || typeof paymentLink.id !== 'string' || typeof paymentLink.short_url !== 'string') {
    throw new GatewayError('The mock Razorpay gateway did not return a usable payment link.');
  }

  let shortUrl;
  try {
    shortUrl = new URL(paymentLink.short_url);
  } catch {
    throw new GatewayError('The mock Razorpay gateway returned an invalid payment URL.');
  }

  if (shortUrl.protocol !== 'https:' || shortUrl.origin !== config.origin) {
    throw new GatewayError('The mock Razorpay gateway returned an unexpected payment URL.');
  }

  return { id: paymentLink.id, shortUrl: shortUrl.href };
}

function getPaymentLink(paymentLinkId) {
  return request(`/v1/payment_links/${encodeURIComponent(paymentLinkId)}`);
}

module.exports = { GatewayError, createPaymentLink, getPaymentLink };
