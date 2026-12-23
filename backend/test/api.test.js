const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-for-api-tests';
process.env.APP_BASE_URL = 'https://fixup.test';

const db = require('../config/db');
const app = require('../server');
const emailService = require('../services/emailService');
const passwordService = require('../services/passwordService');

test('authenticated customer and providers share emergency dispatch and booking updates', async () => {
  const originalData = db.data;
  const originalSave = db.save;
  const originalSendRegistrationOtp = emailService.sendRegistrationOtp;
  db.data = {
    services: [],
    customers: [{
      id: 'cust-api',
      username: 'customer_api',
      passwordHash: 'customer-pass',
      name: 'API Customer',
      email: '',
      phone: '5550100000'
    }],
    providers: [
      {
        id: 'pro-api',
        username: 'provider_api',
        passwordHash: 'provider-pass',
        name: 'API Plumber',
        serviceCategory: 'Plumbing',
        status: 'online',
        kycStatus: 'verified',
        emergencyProvider: true,
        latitude: 28.5355,
        longitude: 77.391
      },
      {
        id: 'pro-api-2',
        username: 'provider_api_2',
        passwordHash: 'provider-pass-2',
        name: 'Second API Plumber',
        serviceCategory: 'Plumbing',
        status: 'online',
        kycStatus: 'verified',
        emergencyProvider: true,
        latitude: 28.536,
        longitude: 77.391
      },
      {
        id: 'pro-other',
        username: 'provider_other',
        passwordHash: 'other-pass',
        name: 'API Electrician',
        serviceCategory: 'Electrical',
        status: 'online',
        kycStatus: 'verified',
        emergencyProvider: true,
        latitude: 28.5355,
        longitude: 77.391
      }
    ],
    bookings: [],
    reviews: [],
    paymentIntents: []
  };
  db.save = () => {};
  const server = app.listen(0);

  async function post(url, body, token) {
    return fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(body)
    });
  }

  async function patch(url, body, token) {
    return fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(body || {})
    });
  }

  try {
    const health = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    assert.equal(health.status, 200);

    const customerLogin = await post('/api/auth/login', {
      identifier: 'customer_api',
      password: 'customer-pass',
      role: 'CUSTOMER'
    });
    const customerSession = await customerLogin.json();
    assert.equal(customerLogin.status, 200);

    const unauthenticatedBookings = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings`);
    assert.equal(unauthenticatedBookings.status, 401);

    const createResponse = await post('/api/bookings', {
      customerName: 'Spoofed Name',
      customerAddress: 'Current location',
      serviceName: 'Emergency plumbing',
      category: 'Plumbing',
      isEmergency: true,
      totalAmount: 799,
      latitude: 28.5355,
      longitude: 77.391,
      radiusKm: 10
    }, customerSession.data.token);
    const created = await createResponse.json();
    assert.equal(createResponse.status, 201);
    assert.equal(created.data.customerId, 'cust-api');
    assert.equal(created.data.customerName, 'API Customer');
    assert.equal(created.data.status, 'pending');
    assert.deepEqual(created.data.providerCandidateIds, ['pro-api', 'pro-api-2']);
    assert.ok(created.data.emergencyAlertProviderIds.includes('pro-other'));

    const providerLogin = await post('/api/auth/login', {
      identifier: 'provider_api',
      password: 'provider-pass',
      role: 'SERVICE_PROVIDER'
    });
    const providerSession = await providerLogin.json();
    assert.equal(providerLogin.status, 200);

    const providerBookings = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings`, {
      headers: { Authorization: `Bearer ${providerSession.data.token}` }
    }).then(response => response.json());
    assert.ok(providerBookings.data.some(booking => booking.id === created.data.id));

    const acceptedResponse = await patch(`/api/bookings/${created.data.id}/assign`, {}, providerSession.data.token);
    const accepted = await acceptedResponse.json();
    assert.equal(acceptedResponse.status, 200);
    assert.equal(accepted.data.providerId, 'pro-api');
    assert.equal(accepted.data.status, 'assigned');

    const secondProviderLogin = await post('/api/auth/login', {
      identifier: 'provider_api_2',
      password: 'provider-pass-2',
      role: 'SERVICE_PROVIDER'
    });
    const secondProviderSession = await secondProviderLogin.json();
    const duplicateAccept = await patch(`/api/bookings/${created.data.id}/assign`, {}, secondProviderSession.data.token);
    assert.equal(duplicateAccept.status, 409);

    for (const status of ['accepted', 'in_progress']) {
      const response = await patch(`/api/bookings/${created.data.id}/status`, { status }, providerSession.data.token);
      assert.equal(response.status, 200);
    }

    const bypassInvoice = await patch(`/api/bookings/${created.data.id}/status`, {
      status: 'completed'
    }, providerSession.data.token);
    assert.equal(bypassInvoice.status, 409);
    const earlyCheckout = await post('/api/payments/demo/qr', {
      bookingId: created.data.id
    }, customerSession.data.token);
    assert.equal(earlyCheckout.status, 409);
    const otherProviderInvoice = await post(`/api/bookings/${created.data.id}/invoice`, {
      items: []
    }, secondProviderSession.data.token);
    assert.equal(otherProviderInvoice.status, 404);

    const invalidInvoice = await post(`/api/bookings/${created.data.id}/invoice`, {
      items: [{ description: 'Unreasonably expensive part', amount: 100001 }]
    }, providerSession.data.token);
    assert.equal(invalidInvoice.status, 400);

    const invoiceResponse = await post(`/api/bookings/${created.data.id}/invoice`, {
      items: [{ description: 'Replacement pipe and fittings', amount: 125 }]
    }, providerSession.data.token);
    const invoiced = await invoiceResponse.json();
    assert.equal(invoiceResponse.status, 200);
    assert.equal(invoiced.data.status, 'completed');
    assert.equal(invoiced.data.quotedAmount, 799);
    assert.equal(invoiced.data.totalAmount, 924);
    assert.deepEqual(invoiced.data.invoice.items.map(item => item.amount), [799, 125]);

    const reviewResponse = await post(`/api/bookings/${created.data.id}/review`, {
      rating: 5,
      content: 'Resolved quickly.'
    }, customerSession.data.token);
    assert.equal(reviewResponse.status, 201);

    const customerBookings = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings`, {
      headers: { Authorization: `Bearer ${customerSession.data.token}` }
    }).then(response => response.json());
    assert.equal(customerBookings.data[0].status, 'completed');
    assert.equal(customerBookings.data[0].rating, 5);
    const providerReviews = await fetch(`http://127.0.0.1:${server.address().port}/api/providers/pro-api/reviews`, {
      headers: { Authorization: `Bearer ${providerSession.data.token}` }
    }).then(response => response.json());
    assert.equal(providerReviews.data.length, 1);
    const forbiddenReviews = await fetch(`http://127.0.0.1:${server.address().port}/api/providers/pro-api-2/reviews`, {
      headers: { Authorization: `Bearer ${providerSession.data.token}` }
    });
    assert.equal(forbiddenReviews.status, 403);

    const providerCreateAttempt = await post('/api/payments/demo/qr', {
      bookingId: created.data.id
    }, providerSession.data.token);
    assert.equal(providerCreateAttempt.status, 403);

    const demoResponse = await post('/api/payments/demo/qr', {
      bookingId: created.data.id
    }, customerSession.data.token);
    const demoOrder = await demoResponse.json();
    assert.equal(demoResponse.status, 201);
    assert.equal(demoOrder.success, true);
    assert.equal(demoOrder.data.bookingId, created.data.id);
    assert.equal(demoOrder.data.amount, 924);
    assert.equal(demoOrder.data.currency, 'INR');
    assert.equal(demoOrder.data.demoOnly, true);
    assert.match(demoOrder.data.intentId, /^demo_[a-f0-9]{24}$/);
    assert.match(demoOrder.data.qrCode, /^data:image\/svg\+xml;base64,/);
    const decodedQrSvg = Buffer.from(demoOrder.data.qrCode.split(',')[1], 'base64').toString('utf8');
    assert.match(decodedQrSvg, /DEMO/);
    assert.match(decodedQrSvg, /NOT PAYABLE/);
    assert.equal(db.getBookingById(created.data.id).paymentStatus, 'unpaid');
    assert.equal(db.getProviderById('pro-api').earningsToday || 0, 0);

    const reusedDemoResponse = await post('/api/payments/demo/qr', {
      bookingId: created.data.id
    }, customerSession.data.token);
    const reusedDemoOrder = await reusedDemoResponse.json();
    assert.equal(reusedDemoResponse.status, 200);
    assert.equal(reusedDemoOrder.data.intentId, demoOrder.data.intentId);

    const providerPaymentAttempt = await post(`/api/payments/demo/confirm/${demoOrder.data.intentId}`, {}, providerSession.data.token);
    assert.equal(providerPaymentAttempt.status, 403);
    assert.equal(db.getBookingById(created.data.id).paymentStatus, 'unpaid');

    const missingIntentResponse = await post('/api/payments/demo/confirm/demo_nonexistent', {}, customerSession.data.token);
    assert.equal(missingIntentResponse.status, 404);

    const bookingRecord = db.getBookingById(created.data.id);
    bookingRecord.totalAmount = 923;
    const mismatchedPayment = await post(`/api/payments/demo/confirm/${demoOrder.data.intentId}`, {}, customerSession.data.token);
    assert.equal(mismatchedPayment.status, 409);
    assert.equal(bookingRecord.paymentStatus, 'unpaid');
    bookingRecord.totalAmount = 924;

    const paidResponse = await post(`/api/payments/demo/confirm/${demoOrder.data.intentId}`, {}, customerSession.data.token);
    const paid = await paidResponse.json();
    assert.equal(paidResponse.status, 200);
    assert.equal(paid.success, true);
    assert.equal(paid.status, 'paid');
    assert.equal(paid.booking.paymentMethod, 'demo_qr');
    assert.equal(paid.booking.paymentStatus, 'paid');
    assert.equal(paid.payment.reference, demoOrder.data.intentId);
    assert.equal(db.getProviderById('pro-api').earningsToday, 785);

    const duplicateConfirm = await post(`/api/payments/demo/confirm/${demoOrder.data.intentId}`, {}, customerSession.data.token);
    assert.equal(duplicateConfirm.status, 200);
    assert.equal((await duplicateConfirm.json()).status, 'paid');
    assert.equal(db.getProviderById('pro-api').earningsToday, 785);

    const secondCreate = await post('/api/bookings', {
      customerAddress: 'Current location',
      serviceName: 'Emergency plumbing',
      category: 'Plumbing',
      isEmergency: true,
      totalAmount: 799,
      latitude: 28.5355,
      longitude: 77.391,
      radiusKm: 10
    }, customerSession.data.token);
    const secondBooking = await secondCreate.json();
    const decline = await patch(`/api/bookings/${secondBooking.data.id}/decline`, {}, secondProviderSession.data.token);
    const declined = await decline.json();
    assert.equal(decline.status, 200);
    assert.ok(declined.data.declinedProviderIds.includes('pro-api-2'));
    const missingCancel = await patch('/api/bookings/FX-DOES-NOT-EXIST/cancel', {
      reason: 'Missing booking'
    }, customerSession.data.token);
    assert.equal(missingCancel.status, 404);
    const cancel = await patch(`/api/bookings/${secondBooking.data.id}/cancel`, {
      reason: 'No longer needed'
    }, customerSession.data.token);
    assert.equal(cancel.status, 200);
    assert.equal((await cancel.json()).data.status, 'cancelled');
    const duplicateCancel = await patch(`/api/bookings/${secondBooking.data.id}/cancel`, {
      reason: 'Already cancelled'
    }, customerSession.data.token);
    assert.equal(duplicateCancel.status, 409);

    emailService.sendRegistrationOtp = async () => ({ mode: 'DEV_LOGGED' });
    const sendOtp = await post('/api/auth/verification/send', {
      email: 'new.customer@example.invalid',
      role: 'customer'
    });
    const otpResult = await sendOtp.json();
    assert.equal(sendOtp.status, 200);
    const verifyOtp = await post('/api/auth/verification/verify', {
      email: 'new.customer@example.invalid',
      code: otpResult.demoCode
    });
    assert.equal(verifyOtp.status, 200);

    const registerResponse = await post('/api/auth/register', {
      role: 'CUSTOMER',
      account: {
        name: 'New Customer',
        email: 'new.customer@example.invalid',
        phone: '5550101',
        username: 'new_customer',
        password: 'new-pass',
        address: 'Demo address',
        city: 'Noida',
        pincode: '201304'
      }
    });
    const registered = await registerResponse.json();
    assert.equal(registerResponse.status, 201);
    assert.equal(registered.data.profile.passwordHash, undefined);
    assert.equal(registered.data.profile.id, registered.data.user.userId);
    const storedAccount = db.getCustomerById(registered.data.user.userId);
    assert.ok(passwordService.isPasswordHash(storedAccount.passwordHash));
    assert.ok(passwordService.verifyPassword('new-pass', storedAccount.passwordHash));

    const sendProviderOtp = await post('/api/auth/verification/send', {
      email: 'new.provider@example.invalid',
      role: 'provider'
    });
    const providerOtpResult = await sendProviderOtp.json();
    assert.equal(sendProviderOtp.status, 200);
    const verifyProviderOtp = await post('/api/auth/verification/verify', {
      email: 'new.provider@example.invalid',
      code: providerOtpResult.demoCode
    });
    assert.equal(verifyProviderOtp.status, 200);

    const providerRegisterResponse = await post('/api/auth/register', {
      role: 'SERVICE_PROVIDER',
      account: {
        name: 'New Provider',
        email: 'new.provider@example.invalid',
        phone: '5550102',
        username: 'new_provider',
        password: 'provider-pass',
        serviceCategory: 'Plumbing',
        city: 'Noida',
        areasServed: 'Sector 50',
        emergencyProvider: true,
        payoutDetails: { upiId: 'provider@upi' },
        idNumber: 'must-not-be-saved'
      }
    });
    const registeredProvider = await providerRegisterResponse.json();
    assert.equal(providerRegisterResponse.status, 201);
    assert.equal(registeredProvider.data.profile.emergencyProvider, true);
    assert.equal(registeredProvider.data.profile.rating, 0);
    assert.equal(registeredProvider.data.profile.reviewsCount, 0);
    const storedProvider = db.getProviderById(registeredProvider.data.user.userId);
    assert.ok(passwordService.verifyPassword('provider-pass', storedProvider.passwordHash));
    assert.equal(storedProvider.idNumber, undefined);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.data = originalData;
    db.save = originalSave;
    emailService.sendRegistrationOtp = originalSendRegistrationOtp;
  }
});
