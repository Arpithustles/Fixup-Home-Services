const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-for-api-tests';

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
      phone: '5550100'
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

    for (const status of ['accepted', 'in_progress', 'completed']) {
      const response = await patch(`/api/bookings/${created.data.id}/status`, { status }, providerSession.data.token);
      assert.equal(response.status, 200);
    }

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
    const cancel = await patch(`/api/bookings/${secondBooking.data.id}/cancel`, {
      reason: 'No longer needed'
    }, customerSession.data.token);
    assert.equal(cancel.status, 200);
    assert.equal((await cancel.json()).data.status, 'cancelled');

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
