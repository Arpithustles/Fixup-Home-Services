const db = require('../config/db');
const razorpayGateway = require('../services/razorpayMockGateway');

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
