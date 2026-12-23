const db = require('../config/db');
const razorpayGateway = require('../services/razorpayMockGateway');
const crypto = require('crypto');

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

function buildDemoQrDataUrl(intentId, bookingId, amount) {
  const size = 21;
  const moduleSize = 10;
  const quietZone = 20;
  const totalSize = size * moduleSize + quietZone * 2;
  const seed = crypto
    .createHash('sha256')
    .update(`${intentId}:${bookingId}:${amount.toFixed(2)}:demo-only`)
    .digest();

  const isFinderCell = (row, col) => {
    const inCorner = (r0, c0) => row >= r0 && row < r0 + 7 && col >= c0 && col < c0 + 7;
    return inCorner(0, 0) || inCorner(0, size - 7) || inCorner(size - 7, 0);
  };
  const isCenterBadge = (row, col) => row >= 8 && row <= 12 && col >= 5 && col <= 15;

  const rects = [];
  const drawFinder = (r0, c0) => {
    const x = quietZone + c0 * moduleSize;
    const y = quietZone + r0 * moduleSize;
    rects.push(`<rect x="${x}" y="${y}" width="70" height="70" rx="6" fill="#0f172a"/>`);
    rects.push(`<rect x="${x + 10}" y="${y + 10}" width="50" height="50" rx="4" fill="#ffffff"/>`);
    rects.push(`<rect x="${x + 20}" y="${y + 20}" width="30" height="30" rx="3" fill="#0f172a"/>`);
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (isFinderCell(row, col) || isCenterBadge(row, col)) continue;
      const idx = row * size + col;
      const byte = seed[idx % seed.length];
      if (((byte >> (idx % 8)) & 1) === 1) {
        const x = quietZone + col * moduleSize;
        const y = quietZone + row * moduleSize;
        rects.push(`<rect x="${x}" y="${y}" width="${moduleSize}" height="${moduleSize}" rx="1.5" fill="#1e293b"/>`);
      }
    }
  }

  const badgeX = quietZone + 5 * moduleSize;
  const badgeY = quietZone + 8 * moduleSize;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="260" height="260" role="img" aria-label="Demo payment graphic only; not scannable">`,
    `<rect width="${totalSize}" height="${totalSize}" rx="14" fill="#ffffff"/>`,
    ...rects,
    `<rect x="${badgeX}" y="${badgeY}" width="110" height="50" rx="8" fill="#fef3c7" stroke="#d97706" stroke-width="3"/>`,
    `<text x="${totalSize / 2}" y="${badgeY + 26}" text-anchor="middle" font-family="Arial,sans-serif" font-size="18" font-weight="800" fill="#92400e">DEMO</text>`,
    `<text x="${totalSize / 2}" y="${badgeY + 41}" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" font-weight="700" fill="#b45309">NOT PAYABLE</text>`,
    '</svg>'
  ].join('');
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

exports.createDemoQrPayment = (req, res) => {
  const bookingId = String((req.body || {}).bookingId || '');
  const booking = db.getBookingById(bookingId);
  if (!booking || booking.customerId !== req.user.userId) {
    return res.status(404).json({ success: false, error: 'Booking not found for this customer.' });
  }
  if (booking.status !== 'completed') {
    return res.status(409).json({ success: false, error: 'Payment is available only after service completion.' });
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

  let intent = (db.data.paymentIntents || []).find(payment =>
    payment.gateway === 'demo_qr' && payment.bookingId === bookingId &&
    payment.status === 'created' && payment.amountPaise === amountPaise
  );
  const isNew = !intent;
  if (isNew) {
    intent = {
      id: `demo_${crypto.randomBytes(12).toString('hex')}`,
      gateway: 'demo_qr',
      bookingId,
      amount,
      amountPaise,
      status: 'created',
      createdAt: new Date().toISOString()
    };
    db.addPaymentIntent(intent);
  }

  const qrCode = buildDemoQrDataUrl(intent.id, bookingId, amount);
  return res.status(isNew ? 201 : 200).json({
    success: true,
    data: {
      intentId: intent.id,
      bookingId,
      amount,
      currency: 'INR',
      qrCode,
      demoOnly: true
    }
  });
};

exports.confirmDemoQrPayment = (req, res) => {
  const intentId = String(req.params.intentId || '');
  const intent = db.getPaymentIntent(intentId);
  if (!intent || intent.gateway !== 'demo_qr') {
    return res.status(404).json({ success: false, error: 'Demo payment request not found.' });
  }

  const booking = db.getBookingById(intent.bookingId);
  if (!booking || booking.customerId !== req.user.userId) {
    return res.status(404).json({ success: false, error: 'Booking not found for this customer.' });
  }
  if (intent.status === 'paid' && booking.paymentReference === intent.id) {
    return res.status(200).json({
      success: true,
      status: 'paid',
      payment: { amount: intent.amount, method: 'demo_qr', reference: intent.id },
      booking
    });
  }
  if (booking.status !== 'completed' || ['paid', 'demo_paid'].includes(booking.paymentStatus) ||
      Number(booking.totalAmount) !== Number(intent.amount) ||
      Number(intent.amountPaise) !== Math.round(Number(booking.totalAmount) * 100)) {
    return res.status(409).json({ success: false, error: 'This demo payment no longer matches an unpaid invoice.' });
  }
  if (intent.status !== 'created') {
    return res.status(409).json({ success: false, error: 'This demo payment request is no longer active.' });
  }

  const result = db.recordBookingPayment(booking.id, {
    amount: intent.amount,
    method: 'demo_qr',
    reference: intent.id
  });
  if (!result.success) {
    return res.status(result.status || 409).json({ success: false, error: result.error });
  }
  db.updatePaymentIntent(intent.id, {
    status: 'paid',
    paymentReference: intent.id,
    paidAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  return res.status(200).json({
    success: true,
    status: 'paid',
    payment: { amount: intent.amount, method: 'demo_qr', reference: intent.id },
    booking: result.data
  });
};
