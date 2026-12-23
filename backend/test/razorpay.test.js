const test = require('node:test');
const assert = require('node:assert/strict');
const paymentController = require('../controllers/paymentController');
const db = require('../config/db');

const ENV_KEYS = [
  'RAZORPAY_MOCK_BASE_URL',
  'RAZORPAY_MOCK_USERNAME',
  'RAZORPAY_MOCK_KEY_SECRET',
  'APP_BASE_URL'
];

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
    redirect(code, url) {
      this.statusCode = code;
      this.redirectUrl = url;
      return this;
    }
  };
}

function configureGateway() {
  process.env.RAZORPAY_MOCK_BASE_URL = 'https://gateway.test/api/base/fixup';
  process.env.RAZORPAY_MOCK_USERNAME = 'test-user';
  process.env.RAZORPAY_MOCK_KEY_SECRET = 'test-secret';
  process.env.APP_BASE_URL = 'http://localhost:5000';
}

function stubDatabase() {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = {
    bookings: [{
      id: 'FX-2345',
      customerId: 'cust-test',
      status: 'completed',
      totalAmount: 500,
      paymentStatus: 'unpaid',
      providerId: 'pro-test'
    }],
    providers: [{ id: 'pro-test', earningsToday: 0 }],
    paymentIntents: []
  };
  db.save = () => {};
  return () => {
    db.data = originalData;
    db.save = originalSave;
  };
}

function restoreEnvironment(original) {
  ENV_KEYS.forEach(key => {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  });
}

test('hosted checkout verifies captured amount before recording payment and earnings', async () => {
  const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  const originalFetch = global.fetch;
  const restoreDb = stubDatabase();
  configureGateway();

  try {
    let requestBody;
    let requestOptions;
    global.fetch = async (url, options) => {
      requestBody = JSON.parse(options.body);
      requestOptions = options;
      return new Response(JSON.stringify({
        id: 'plink_test_123',
        short_url: 'https://gateway.test/pg/pay/test-link'
      }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    };

    const createResponse = response();
    await paymentController.createRazorpayPayment({
      user: { userId: 'cust-test', role: 'CUSTOMER' },
      body: { bookingId: 'FX-2345', amount: 500, description: 'AC repair' }
    }, createResponse);

    assert.equal(createResponse.statusCode, 201);
    assert.equal(requestBody.amount, 50000);
    assert.equal(requestBody.currency, 'INR');
    assert.equal(requestBody.order_id, 'FX-2345');
    assert.equal(requestBody.return_url, 'http://localhost:5000/api/payments/razorpay/return?bookingId=FX-2345');
    assert.equal(requestOptions.headers.Authorization, `Basic ${Buffer.from('test-user:test-secret').toString('base64')}`);
    assert.equal('customer' in requestBody, false);

    global.fetch = async () => new Response(JSON.stringify({
      id: 'plink_test_123',
      status: 'captured',
      amount: 50000,
      amount_paid: 50000,
      currency: 'INR',
      reference_id: 'FX-2345'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const returnResponse = response();
    await paymentController.handleRazorpayReturn({
      query: {
        bookingId: 'FX-2345',
        razorpay_payment_link_id: 'plink_test_123',
        razorpay_payment_id: 'pay_test_456'
      }
    }, returnResponse);

    assert.equal(returnResponse.statusCode, 302);
    assert.match(returnResponse.redirectUrl, /paymentLinkId=plink_test_123/);
    assert.equal(db.getBookingById('FX-2345').paymentStatus, 'paid');
    assert.equal(db.getBookingById('FX-2345').paymentReference, 'pay_test_456');
    assert.equal(db.getProviderById('pro-test').earningsToday, 425);

    const verifyResponse = response();
    await paymentController.verifyRazorpayPayment({
      user: { userId: 'cust-test', role: 'CUSTOMER' },
      query: { bookingId: 'FX-2345', paymentLinkId: 'plink_test_123' }
    }, verifyResponse);
    assert.equal(verifyResponse.payload.status, 'paid');
  } finally {
    global.fetch = originalFetch;
    restoreDb();
    restoreEnvironment(originalEnv);
  }
});

test('checkout rejects a captured payment with a mismatched amount', async () => {
  const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  const originalFetch = global.fetch;
  const restoreDb = stubDatabase();
  configureGateway();

  try {
    db.addPaymentIntent({
      id: 'plink_wrong_amount',
      bookingId: 'FX-2345',
      amount: 500,
      amountPaise: 50000,
      status: 'created'
    });
    global.fetch = async () => new Response(JSON.stringify({
      id: 'plink_wrong_amount',
      status: 'captured',
      amount: 40000,
      amount_paid: 40000,
      currency: 'INR',
      reference_id: 'FX-2345'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const verifyResponse = response();
    await paymentController.verifyRazorpayPayment({
      user: { userId: 'cust-test', role: 'CUSTOMER' },
      query: { bookingId: 'FX-2345', paymentLinkId: 'plink_wrong_amount' }
    }, verifyResponse);

    assert.equal(verifyResponse.statusCode, 409);
    assert.equal(db.getBookingById('FX-2345').paymentStatus, 'unpaid');
    assert.equal(db.getProviderById('pro-test').earningsToday, 0);
  } finally {
    global.fetch = originalFetch;
    restoreDb();
    restoreEnvironment(originalEnv);
  }
});

test('checkout cannot be created for a backend booking that is not complete', async () => {
  const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  const originalFetch = global.fetch;
  const restoreDb = stubDatabase();
  configureGateway();
  db.getBookingById('FX-2345').status = 'in_progress';

  try {
    let gatewayCalled = false;
    global.fetch = async () => {
      gatewayCalled = true;
      throw new Error('Gateway should not be called for an incomplete booking.');
    };

    const createResponse = response();
    await paymentController.createRazorpayPayment({
      user: { userId: 'cust-test', role: 'CUSTOMER' },
      body: { bookingId: 'FX-2345', amount: 500 }
    }, createResponse);

    assert.equal(createResponse.statusCode, 409);
    assert.equal(gatewayCalled, false);
  } finally {
    global.fetch = originalFetch;
    restoreDb();
    restoreEnvironment(originalEnv);
  }
});

test('authorized gateway payments remain pending and do not credit provider earnings', async () => {
  const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  const originalFetch = global.fetch;
  const restoreDb = stubDatabase();
  configureGateway();

  try {
    db.addPaymentIntent({
      id: 'plink_authorized',
      bookingId: 'FX-2345',
      amount: 500,
      amountPaise: 50000,
      status: 'created'
    });
    global.fetch = async () => new Response(JSON.stringify({
      id: 'plink_authorized',
      status: 'authorized',
      amount: 50000,
      amount_paid: 0,
      currency: 'INR',
      reference_id: 'FX-2345'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const verifyResponse = response();
    await paymentController.verifyRazorpayPayment({
      user: { userId: 'cust-test', role: 'CUSTOMER' },
      query: { bookingId: 'FX-2345', paymentLinkId: 'plink_authorized' }
    }, verifyResponse);

    assert.equal(verifyResponse.statusCode, 200);
    assert.equal(verifyResponse.payload.status, 'pending');
    assert.equal(db.getBookingById('FX-2345').paymentStatus, 'unpaid');
    assert.equal(db.getProviderById('pro-test').earningsToday, 0);
  } finally {
    global.fetch = originalFetch;
    restoreDb();
    restoreEnvironment(originalEnv);
  }
});
