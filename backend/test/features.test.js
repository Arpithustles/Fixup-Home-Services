const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { distanceKm, findNearbyProviders } = require('../services/providerSearch');
const db = require('../config/db');
const bookingController = require('../controllers/bookingController');
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');

const providers = [
  { id: 'near', name: 'Nearby', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', latitude: 28.5355, longitude: 77.391 },
  { id: 'emergency-ready', name: 'Emergency Ready', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', emergencyProvider: true, latitude: 28.5356, longitude: 77.391 },
  { id: 'farther', name: 'Farther', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', latitude: 28.56, longitude: 77.391 },
  { id: 'offline', name: 'Offline', serviceCategory: 'Plumbing', status: 'offline', kycStatus: 'verified', latitude: 28.536, longitude: 77.391 },
  { id: 'unverified', name: 'Unverified', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'pending', latitude: 28.536, longitude: 77.391 }
];

test('provider search filters by category, availability, radius, and nearest distance', () => {
  const found = findNearbyProviders(providers, {
    latitude: 28.5355,
    longitude: 77.391,
    category: 'Plumbing',
    radiusKm: 2
  });

  assert.deepEqual(found.map(provider => provider.id), ['near', 'emergency-ready']);
  assert.equal(found[0].distanceKm, 0);
});

test('emergency provider search includes only opted-in providers', () => {
  const found = findNearbyProviders(providers, {
    latitude: 28.5355,
    longitude: 77.391,
    category: 'Plumbing',
    radiusKm: 2,
    emergencyOnly: true
  });

  assert.deepEqual(found.map(provider => provider.id), ['emergency-ready']);
});

test('demo seed has emergency-ready coverage for every emergency category', () => {
  const initialData = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'data', 'initialData.json'),
    'utf8'
  ));
  const categories = ['Electrical', 'Plumbing', 'Carpentry', 'AC Repair', 'Cleaning', 'Painting', 'Other Services'];

  categories.forEach(category => {
    assert.ok(initialData.providers.some(provider =>
      provider.serviceCategory === category &&
      provider.status === 'online' &&
      provider.kycStatus === 'verified' &&
      provider.emergencyProvider === true
    ), `Expected an emergency-ready demo provider for ${category}`);
  });
});

test('new providers start without customer ratings, reviews, or earnings', () => {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = { providers: [] };
  db.save = () => {};

  try {
    const provider = db.addProvider({ name: 'New Provider', serviceCategory: 'Plumbing' });

    assert.equal(provider.rating, 0);
    assert.equal(provider.reviewsCount, 0);
    assert.equal(provider.completedJobs, 0);
    assert.equal(provider.earnings.total, 0);
    assert.equal(provider.emergencyProvider, false);
  } finally {
    db.data = originalData;
    db.save = originalSave;
  }
});

test('demo API login returns a signed role-scoped session and rejects altered tokens', () => {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = {
    providers: [{ id: 'pro-auth', username: 'demo_pro', passwordHash: 'secret', name: 'Demo Pro' }],
    customers: [{ id: 'cust-auth', username: 'demo_customer', passwordHash: 'secret', name: 'Demo Customer' }]
  };
  db.save = () => {};

  try {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
    authController.login({ body: { identifier: 'demo_customer', password: 'secret', role: 'CUSTOMER' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.user.role, 'CUSTOMER');
    let authenticatedUser;
    const request = {
      headers: { authorization: `Bearer ${res.body.data.token}` }
    };
    authMiddleware.authenticate(request, {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; }
    }, () => {
      authenticatedUser = request.user;
    });

    assert.ok(res.body.data.token.includes('.'));
    assert.equal(res.body.data.user.userId, 'cust-auth');
    assert.equal(authenticatedUser.userId, 'cust-auth');
    let invalidTokenStatus;
    let nextCalled = false;
    authMiddleware.authenticate({
      headers: { authorization: `Bearer ${res.body.data.token.slice(0, -1)}x` }
    }, {
      status(code) { invalidTokenStatus = code; return this; },
      json() {}
    }, () => { nextCalled = true; });
    assert.equal(invalidTokenStatus, 401);
    assert.equal(nextCalled, false);
  } finally {
    db.data = originalData;
    db.save = originalSave;
  }
});

test('emergency booking stays pending and targets only matching opted-in providers', async () => {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = {
    providers: [
      { id: 'opted-in', name: 'Emergency Pro', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', emergencyProvider: true, latitude: 28.5355, longitude: 77.391 },
      { id: 'second-opted-in', name: 'Second Emergency Pro', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', emergencyProvider: true, latitude: 28.536, longitude: 77.391 },
      { id: 'not-opted-in', name: 'Standard Pro', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', latitude: 28.5356, longitude: 77.391 },
      { id: 'other-trade', name: 'Electrician', serviceCategory: 'Electrical', status: 'online', kycStatus: 'verified', emergencyProvider: true, latitude: 28.5355, longitude: 77.391 }
    ],
    customers: [{ id: 'cust-test', name: 'Test Customer', phone: '5550100', email: 'test@example.invalid' }],
    bookings: [],
    paymentIntents: []
  };
  db.save = () => {};

  try {
    const req = {
      user: { userId: 'cust-test', role: 'CUSTOMER' },
      body: {
        customerName: 'Test Customer',
        customerPhone: '5550100',
        customerAddress: 'Current location',
        serviceName: 'Plumbing Emergency Support',
        category: 'Plumbing',
        isEmergency: true,
        latitude: 28.5355,
        longitude: 77.391,
        radiusKm: 10
      }
    };
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };

    await bookingController.createBooking(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.status, 'pending');
    assert.equal(res.body.data.providerId, null);
    assert.equal(res.body.data.customerId, 'cust-test');
    assert.deepEqual(res.body.data.providerCandidateIds, ['opted-in', 'second-opted-in']);
    assert.deepEqual(
      [...res.body.data.emergencyAlertProviderIds].sort(),
      ['opted-in', 'other-trade', 'second-opted-in'].sort()
    );
    assert.equal(db.assignProvider(res.body.data.id, 'not-opted-in'), null);
    assert.equal(db.assignProvider(res.body.data.id, 'other-trade'), null);
    assert.equal(db.getBookingById(res.body.data.id).status, 'pending');
    assert.equal(db.assignProvider(res.body.data.id, 'opted-in').providerId, 'opted-in');
    assert.equal(db.assignProvider(res.body.data.id, 'second-opted-in'), null);
    assert.equal(db.getBookingById(res.body.data.id).providerId, 'opted-in');
  } finally {
    db.data = originalData;
    db.save = originalSave;
  }
});

test('review submission updates only the assigned provider and rejects duplicates', () => {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = {
    providers: [
      { id: 'pro-review', rating: 4, reviewsCount: 1 },
      { id: 'other-pro', rating: 5, reviewsCount: 3 }
    ],
    bookings: [{
      id: 'FX-REVIEW',
      customerId: 'customer-1',
      customerName: 'Demo Customer',
      customerAddress: 'Demo Area',
      providerId: 'pro-review',
      serviceName: 'Plumbing Repair',
      status: 'completed'
    }],
    reviews: []
  };
  db.save = () => {};

  try {
    const review = db.addReview('FX-REVIEW', { customerId: 'customer-1', rating: 5, content: 'Great work.' });

    assert.equal(review.providerId, 'pro-review');
    assert.equal(db.getProviderById('pro-review').rating, 4.5);
    assert.equal(db.getProviderById('pro-review').reviewsCount, 2);
    assert.equal(db.getProviderById('other-pro').rating, 5);
    assert.equal(db.addReview('FX-REVIEW', { customerId: 'customer-1', rating: 5 }), null);
    assert.equal(db.getProviderById('pro-review').reviewsCount, 2);
  } finally {
    db.data = originalData;
    db.save = originalSave;
  }
});

test('distance calculation returns a positive distance for distinct coordinates', () => {
  assert.ok(distanceKm(28.5355, 77.391, 28.56, 77.391) > 2);
});

test('provider earnings are credited once and only after a completed booking is paid', () => {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = {
    providers: [{ id: 'pro-test', completedJobs: 0, earningsToday: 0 }],
    bookings: [{ id: 'FX-TEST', providerId: 'pro-test', status: 'in_progress', totalAmount: 500 }]
  };
  db.save = () => {};

  try {
    const payment = { amount: 500, method: 'razorpay', reference: 'RAZORPAY-TEST' };
    assert.equal(db.recordBookingPayment('FX-TEST', payment).status, 409);
    assert.equal(db.getProviderById('pro-test').earningsToday, 0);

    db.updateBookingStatus('FX-TEST', 'completed');
    assert.equal(db.getProviderById('pro-test').earningsToday, 0);
    assert.equal(db.recordBookingPayment('FX-TEST', payment).success, true);
    assert.equal(db.getProviderById('pro-test').earningsToday, 425);
    assert.equal(db.recordBookingPayment('FX-TEST', payment).status, 409);
    assert.equal(db.getProviderById('pro-test').earningsToday, 425);
  } finally {
    db.data = originalData;
    db.save = originalSave;
  }
});
