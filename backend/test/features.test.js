const test = require('node:test');
const assert = require('node:assert/strict');
const { distanceKm, findNearbyProviders } = require('../services/providerSearch');
const db = require('../config/db');

const providers = [
  { id: 'near', name: 'Nearby', serviceCategory: 'Plumbing', status: 'online', kycStatus: 'verified', latitude: 28.5355, longitude: 77.391 },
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

  assert.deepEqual(found.map(provider => provider.id), ['near']);
  assert.equal(found[0].distanceKm, 0);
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
