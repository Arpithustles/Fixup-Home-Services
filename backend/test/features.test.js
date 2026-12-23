const test = require('node:test');
const assert = require('node:assert/strict');
const { distanceKm, findNearbyProviders } = require('../services/providerSearch');
const db = require('../config/db');
const bookingController = require('../controllers/bookingController');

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

test('emergency booking stays pending and targets only matching opted-in providers', async () => {
  const originalData = db.data;
  const originalSave = db.save;
  db.data = {
    providers: [
      { id: 'opted-in', name: 'Emergency Pro', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', emergencyProvider: true, latitude: 28.5355, longitude: 77.391 },
      { id: 'not-opted-in', name: 'Standard Pro', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', latitude: 28.5356, longitude: 77.391 },
      { id: 'other-trade', name: 'Electrician', serviceCategory: 'Electrical', status: 'online', kycStatus: 'verified', emergencyProvider: true, latitude: 28.5355, longitude: 77.391 }
    ],
    bookings: [],
    paymentIntents: []
  };
  db.save = () => {};

  try {
    const req = {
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
    assert.deepEqual(res.body.data.providerCandidateIds, ['opted-in']);
    assert.deepEqual(res.body.data.emergencyAlertProviderIds, ['opted-in', 'other-trade']);
    assert.equal(db.assignProvider(res.body.data.id, 'not-opted-in'), null);
    assert.equal(db.assignProvider(res.body.data.id, 'other-trade'), null);
    assert.equal(db.getBookingById(res.body.data.id).status, 'pending');
    assert.equal(db.assignProvider(res.body.data.id, 'opted-in').providerId, 'opted-in');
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
