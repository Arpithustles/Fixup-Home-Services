const db = require('../config/db');
const razorpayGateway = require('../services/razorpayMockGateway');
const crypto = require('crypto');
const cashfreeGateway = require('../services/cashfreeGateway');

const BOOKING_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function getAppBaseUrl() {
  const configuredUrl = process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
  let appUrl;
  try {
    appUrl = new URL(configuredUrl);
  } catch {
    throw new razorpayGateway.GatewayError('The application base URL is invalid.', 503);
  }
  if (!['http:', 'https:'].includes(appUrl.protocol)) {
    throw new razorpayGateway.GatewayError('The application base URL must use HTTP or HTTPS.', 503);
  }
  return appUrl.origin;
}

function getPaymentReturnUrl(bookingId) {
  const returnUrl = new URL('/api/payments/razorpay/return', getAppBaseUrl());
  returnUrl.searchParams.set('bookingId', bookingId);
  return returnUrl.href;
}

function getPaymentPageUrl(bookingId, paymentLinkId) {
  const returnUrl = new URL('/frontend/customer/payment.html', getAppBaseUrl());
  returnUrl.searchParams.set('bookingId', bookingId);
  returnUrl.searchParams.set('paymentLinkId', paymentLinkId);
  returnUrl.searchParams.set('paymentCheck', '1');
  return returnUrl.href;
}

function sendGatewayError(res, error) {
  const status = Number.isInteger(error.status) ? error.status : 502;
  return res.status(status).json({ success: false, error: error.message });
}

async function verifyPaymentLink(paymentLinkId, bookingId) {
  const intent = db.getPaymentIntent(paymentLinkId);
  if (!intent || intent.bookingId !== bookingId) {
    throw new razorpayGateway.GatewayError('Payment attempt not found for this booking.', 404);
  }
  if (intent.status === 'paid') {
    return {
      status: 'paid',
      payment: {
        amount: intent.amount,
        method: 'razorpay',
        reference: intent.paymentReference
      }
    };
  }

  const booking = db.getBookingById(bookingId);
  if (booking) {
    if (booking.status !== 'completed') {
      throw new razorpayGateway.GatewayError('Payment is available only after service completion.', 409);
    }
    if (Number(booking.totalAmount) !== Number(intent.amount)) {
      throw new razorpayGateway.GatewayError('The payment amount does not match the booking.', 409);
    }
    if (['paid', 'demo_paid'].includes(booking.paymentStatus)) {
      throw new razorpayGateway.GatewayError('This booking has already been paid.', 409);
    }
  }

  const paymentLink = await razorpayGateway.getPaymentLink(paymentLinkId);
  if (!paymentLink || paymentLink.id !== paymentLinkId) {
    throw new razorpayGateway.GatewayError('The mock Razorpay payment could not be verified.');
  }

  const gatewayStatus = String(paymentLink.status || '').toLowerCase();
  if (gatewayStatus !== 'captured') {
    const status = gatewayStatus === 'failed' ? 'failed' : 'pending';
    db.updatePaymentIntent(paymentLinkId, {
      status,
      gatewayStatus,
      updatedAt: new Date().toISOString()
    });
    return { status, gatewayStatus };
  }

  if (Number(paymentLink.amount) !== intent.amountPaise ||
      Number(paymentLink.amount_paid) !== intent.amountPaise ||
      paymentLink.currency !== 'INR' ||
      (paymentLink.reference_id && paymentLink.reference_id !== bookingId)) {
    throw new razorpayGateway.GatewayError('The captured payment details do not match this booking.', 409);
  }

  const paymentReference = intent.gatewayPaymentId || paymentLinkId;
  if (booking) {
    const result = db.recordBookingPayment(bookingId, {
      amount: intent.amount,
      method: 'razorpay',
      reference: paymentReference
    });
    if (!result.success) {
      const currentIntent = db.getPaymentIntent(paymentLinkId);
      if (currentIntent && currentIntent.status === 'paid') {
        return {
          status: 'paid',
          payment: {
            amount: currentIntent.amount,
            method: 'razorpay',
            reference: currentIntent.paymentReference
          }
        };
      }
      throw new razorpayGateway.GatewayError(result.error, result.status);
    }
  }

  db.updatePaymentIntent(paymentLinkId, {
    status: 'paid',
    gatewayStatus,
    paymentReference,
    paidAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  return {
    status: 'paid',
    payment: { amount: intent.amount, method: 'razorpay', reference: paymentReference }
  };
}

exports.createRazorpayPayment = async (req, res) => {
  const body = req.body || {};
  const bookingId = String(body.bookingId || '');
  const amount = Number(body.amount);
  const booking = db.getBookingById(bookingId);
  const amountPaise = Math.round(amount * 100);

  if (!booking || booking.customerId !== req.user.userId) {
    return res.status(404).json({ success: false, error: 'Completed booking not found for this customer.' });
  }
  if (!BOOKING_ID_PATTERN.test(bookingId) || !Number.isFinite(amount) || amount <= 0 ||
      !Number.isSafeInteger(amountPaise) || Math.abs(amount * 100 - amountPaise) > 1e-7) {
    return res.status(400).json({ success: false, error: 'A valid booking ID and positive INR amount are required.' });
  }
  if (booking.status !== 'completed' || Number(booking.totalAmount) !== amount) {
    return res.status(409).json({ success: false, error: 'Payment is available only for the completed booking amount.' });
  }
  if (['paid', 'demo_paid'].includes(booking.paymentStatus)) {
    return res.status(409).json({ success: false, error: 'This booking has already been paid.' });
  }

  const description = String(body.description || `Fixup service ${bookingId}`).trim().slice(0, 120);

  try {
    const paymentLink = await razorpayGateway.createPaymentLink({
      amountPaise,
      bookingId,
      description,
      returnUrl: getPaymentReturnUrl(bookingId)
    });
    const intent = db.addPaymentIntent({
      id: paymentLink.id,
      bookingId,
      amount,
      amountPaise,
      status: 'created',
      createdAt: new Date().toISOString()
    });
    if (!intent) {
      return res.status(409).json({ success: false, error: 'The payment gateway returned a duplicate payment reference.' });
    }
    return res.status(201).json({
      success: true,
      paymentLinkId: paymentLink.id,
      shortUrl: paymentLink.shortUrl
    });
  } catch (error) {
    return sendGatewayError(res, error);
  }
};

exports.verifyRazorpayPayment = async (req, res) => {
  const bookingId = String(req.query.bookingId || '');
  const paymentLinkId = String(req.query.paymentLinkId || '');
  if (!BOOKING_ID_PATTERN.test(bookingId) || !paymentLinkId) {
    return res.status(400).json({ success: false, error: 'A booking ID and payment link ID are required.' });
  }
  const booking = db.getBookingById(bookingId);
  if (!booking || booking.customerId !== req.user.userId) {
    return res.status(404).json({ success: false, error: 'Booking not found for this customer.' });
  }

  try {
    const result = await verifyPaymentLink(paymentLinkId, bookingId);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return sendGatewayError(res, error);
  }
};

exports.handleRazorpayReturn = async (req, res) => {
  const bookingId = String(req.query.bookingId || '');
  const paymentLinkId = String(req.query.razorpay_payment_link_id || '');
  if (bookingId && paymentLinkId && BOOKING_ID_PATTERN.test(bookingId)) {
    try {
      const intent = db.getPaymentIntent(paymentLinkId);
      if (intent && intent.bookingId === bookingId && req.query.razorpay_payment_id) {
        intent.gatewayPaymentId = String(req.query.razorpay_payment_id);
        db.save();
      }
      await verifyPaymentLink(paymentLinkId, bookingId);
    } catch (error) {
      console.warn('Mock Razorpay return could not be confirmed:', error.message);
    }
  }

  const returnUrl = getPaymentPageUrl(bookingId, paymentLinkId);
  return res.redirect(302, returnUrl);
};

function getCashfreeCustomerDetails(customer) {
  const phoneDigits = String(customer.phone || '').replace(/\D/g, '');
  const phone = phoneDigits.length === 12 && phoneDigits.startsWith('91')
    ? phoneDigits.slice(2)
    : phoneDigits;
  if (!/^\d{10}$/.test(phone)) {
    throw new cashfreeGateway.CashfreeError('Your account needs a valid 10-digit mobile number before payment.', 400);
  }
  const email = String(customer.email || '').trim();
  return {
    id: customer.id,
    name: String(customer.name || 'Fixup customer'),
    phone,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ''
  };
}

function getCashfreeIntent(orderId) {
  const intent = db.getPaymentIntent(orderId);
  return intent && intent.gateway === 'cashfree' ? intent : null;
}

function assertCashfreeOrderMatches(intent, order) {
  if (!order || order.order_id !== intent.orderId ||
      Number(order.order_amount) !== Number(intent.amount) ||
      order.order_currency !== 'INR') {
    throw new cashfreeGateway.CashfreeError('Cashfree returned an order that does not match this invoice.', 409);
  }
}

function finalizeCashfreePayment(intent, payment) {
  const booking = db.getBookingById(intent.bookingId);
  if (!booking || booking.status !== 'completed' ||
      Number(booking.totalAmount) !== Number(intent.amount) ||
      Number(intent.amountPaise) !== Math.round(Number(booking.totalAmount) * 100) ||
      Number(payment.payment_amount) !== Number(intent.amount) ||
      payment.payment_currency !== 'INR' ||
      payment.payment_status !== 'SUCCESS' ||
      !payment.cf_payment_id) {
    throw new cashfreeGateway.CashfreeError('The successful Cashfree payment does not match the final invoice.', 409);
  }
  if (intent.status === 'paid' && booking.paymentReference === String(payment.cf_payment_id)) {
    return {
      status: 'paid',
      payment: { amount: intent.amount, method: 'cashfree', reference: String(payment.cf_payment_id) },
      booking
    };
  }

  const result = db.recordBookingPayment(booking.id, {
    amount: intent.amount,
    method: 'cashfree',
    reference: String(payment.cf_payment_id)
  });
  if (!result.success) {
    const currentIntent = getCashfreeIntent(intent.orderId);
    if (currentIntent && currentIntent.status === 'paid') {
      return {
        status: 'paid',
        payment: {
          amount: currentIntent.amount,
          method: 'cashfree',
          reference: currentIntent.paymentReference
        },
        booking: db.getBookingById(booking.id)
      };
    }
    throw new cashfreeGateway.CashfreeError(result.error, result.status);
  }

  const now = new Date().toISOString();
  db.updatePaymentIntent(intent.orderId, {
    status: 'paid',
    gatewayStatus: 'SUCCESS',
    paymentReference: String(payment.cf_payment_id),
    paidAt: now,
    updatedAt: now
  });
  return {
    status: 'paid',
    payment: { amount: intent.amount, method: 'cashfree', reference: String(payment.cf_payment_id) },
    booking: result.data
  };
}

async function synchronizeCashfreeOrder(intent) {
  const order = await cashfreeGateway.getOrder(intent.orderId);
  assertCashfreeOrderMatches(intent, order);
  if (order.order_status !== 'PAID') {
    const status = ['EXPIRED', 'TERMINATED'].includes(order.order_status) ? 'expired' : 'pending';
    if (status === 'expired') {
      db.updatePaymentIntent(intent.orderId, {
        status,
        gatewayStatus: order.order_status,
        updatedAt: new Date().toISOString()
      });
    }
    return { status, gatewayStatus: order.order_status };
  }

  const response = await cashfreeGateway.getOrderPayments(intent.orderId);
  const payments = Array.isArray(response) ? response : response.data;
  const successfulPayment = Array.isArray(payments)
    ? payments.find(payment => payment.payment_status === 'SUCCESS')
    : null;
  if (!successfulPayment) return { status: 'pending', gatewayStatus: order.order_status };
  return finalizeCashfreePayment(intent, successfulPayment);
}

function publicCashfreeOrder(intent) {
  return {
    orderId: intent.orderId,
    paymentSessionId: intent.paymentSessionId,
    amount: intent.amount,
    currency: 'INR',
    environment: 'sandbox',
    expiresAt: intent.expiresAt
  };
}

exports.createCashfreeOrder = async (req, res) => {
  const bookingId = String((req.body || {}).bookingId || '');
  const booking = db.getBookingById(bookingId);
  if (!booking || booking.customerId !== req.user.userId) {
    return res.status(404).json({ success: false, error: 'Completed booking not found for this customer.' });
  }
  if (!BOOKING_ID_PATTERN.test(bookingId) || booking.status !== 'completed') {
    return res.status(409).json({ success: false, error: 'Payment is available only for a completed service.' });
  }
  if (['paid', 'demo_paid'].includes(booking.paymentStatus)) {
    return res.status(409).json({ success: false, error: 'This booking has already been paid.' });
  }

  const amount = Number(booking.totalAmount);
  const amountPaise = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount <= 0 ||
      !Number.isSafeInteger(amountPaise) || Math.abs(amount * 100 - amountPaise) > 1e-7) {
    return res.status(409).json({ success: false, error: 'The final invoice amount is invalid.' });
  }

  try {
    const customerAccount = db.getCustomerById(req.user.userId);
    if (!customerAccount) {
      return res.status(404).json({ success: false, error: 'Customer profile not found.' });
    }
    const customer = getCashfreeCustomerDetails(customerAccount);
    const now = Date.now();
    const matchingIntents = (db.data.paymentIntents || []).filter(payment =>
      payment.gateway === 'cashfree' && payment.bookingId === bookingId &&
      Number(payment.amountPaise) === amountPaise &&
      ['creating', 'pending'].includes(payment.status)
    );
    let intent = matchingIntents.find(payment =>
      !payment.expiresAt || Date.parse(payment.expiresAt) > now
    );
    if (!intent && matchingIntents.length) {
      const staleIntent = matchingIntents[0];
      db.updatePaymentIntent(staleIntent.id, {
        status: 'expired',
        gatewayStatus: 'EXPIRED',
        updatedAt: new Date().toISOString()
      });
    }

    if (intent && intent.status === 'pending' && intent.paymentSessionId) {
      return res.status(200).json({ success: true, status: 'pending', data: publicCashfreeOrder(intent) });
    }
    if (intent && intent.status === 'pending') {
      intent = db.updatePaymentIntent(intent.id, { status: 'creating' });
    }

    if (!intent) {
      const orderId = `fx_${Date.now().toString(36)}_${crypto.randomBytes(10).toString('hex')}`;
      const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
      intent = db.addPaymentIntent({
        id: orderId,
        orderId,
        gateway: 'cashfree',
        bookingId,
        amount,
        amountPaise,
        idempotencyKey: crypto.randomUUID(),
        status: 'creating',
        expiresAt,
        createdAt: new Date().toISOString()
      });
      if (!intent) {
        return res.status(409).json({ success: false, error: 'Could not create a unique Cashfree order.' });
      }
    }

    const order = await cashfreeGateway.createOrder({
      orderId: intent.orderId,
      amount: intent.amount,
      customer,
      bookingId,
      idempotencyKey: intent.idempotencyKey,
      expiresAt: intent.expiresAt
    });
    if (order.order_id !== intent.orderId ||
        Number(order.order_amount) !== amount ||
        order.order_currency !== 'INR' ||
        !order.payment_session_id) {
      db.updatePaymentIntent(intent.orderId, {
        status: 'failed',
        gatewayStatus: 'invalid_order_response',
        updatedAt: new Date().toISOString()
      });
      throw new cashfreeGateway.CashfreeError('Cashfree did not return a valid payment session for this invoice.');
    }

    intent = db.updatePaymentIntent(intent.orderId, {
      status: 'pending',
      paymentSessionId: order.payment_session_id,
      gatewayStatus: order.order_status || 'ACTIVE',
      expiresAt: order.order_expiry_time || intent.expiresAt,
      updatedAt: new Date().toISOString()
    });
    return res.status(201).json({ success: true, status: 'pending', data: publicCashfreeOrder(intent) });
  } catch (error) {
    return sendGatewayError(res, error);
  }
};

exports.verifyCashfreePayment = async (req, res) => {
  const bookingId = String((req.body || {}).bookingId || '');
  const orderId = String((req.body || {}).orderId || '');
  if (!BOOKING_ID_PATTERN.test(bookingId) || !orderId) {
    return res.status(400).json({ success: false, error: 'A booking ID and Cashfree order ID are required.' });
  }
  const booking = db.getBookingById(bookingId);
  const intent = getCashfreeIntent(orderId);
  if (!booking || booking.customerId !== req.user.userId || !intent || intent.bookingId !== bookingId) {
    return res.status(404).json({ success: false, error: 'Payment order not found for this customer.' });
  }

  if (intent.status === 'paid' && booking.paymentStatus === 'paid') {
    return res.status(200).json({
      success: true,
      status: 'paid',
      payment: { amount: intent.amount, method: 'cashfree', reference: intent.paymentReference },
      booking
    });
  }
  try {
    const result = await synchronizeCashfreeOrder(intent);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return sendGatewayError(res, error);
  }
};

exports.handleCashfreeWebhook = async (req, res) => {
  const signature = req.get('x-webhook-signature');
  const timestamp = req.get('x-webhook-timestamp');
  try {
    if (!cashfreeGateway.verifyWebhookSignature(signature, timestamp, req.rawBody)) {
      return res.status(401).json({ success: false, error: 'Invalid Cashfree webhook signature.' });
    }
  } catch (error) {
    return sendGatewayError(res, error);
  }

  const event = req.body || {};
  if (event.type !== 'PAYMENT_SUCCESS_WEBHOOK') {
    return res.status(200).json({ success: true, ignored: true });
  }
  const order = event.data && event.data.order;
  const payment = event.data && event.data.payment;
  const orderId = String((order || {}).order_id || '');
  const intent = getCashfreeIntent(orderId);
  if (!intent) {
    console.warn('Cashfree webhook received for an unknown order:', orderId);
    return res.status(200).json({ success: true, ignored: true });
  }

  try {
    assertCashfreeOrderMatches(intent, order);
    const result = finalizeCashfreePayment(intent, payment || {});
    return res.status(200).json({ success: true, status: result.status });
  } catch (error) {
    console.error('Cashfree webhook could not be applied:', error.message);
    return sendGatewayError(res, error);
  }
};
