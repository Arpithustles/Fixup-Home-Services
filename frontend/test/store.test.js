const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const storeScript = fs.readFileSync(path.join(__dirname, '..', 'js', 'store.js'), 'utf8');

function createStore(initialData, api) {
  const values = new Map();
  if (initialData) values.set('fixup_enterprise_data_v2', JSON.stringify(initialData));
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const window = {
    FixupApi: api,
    addEventListener() {},
    dispatchEvent() {},
    location: {}
  };
  vm.runInNewContext(storeScript, { window, localStorage, CustomEvent: class CustomEvent {} });
  return window.FixupStore;
}

test('fresh browser seed includes opted-in demo providers for every emergency category', () => {
  const store = createStore(null);
  const categories = ['Electrical', 'Plumbing', 'Carpentry', 'AC Repair', 'Cleaning', 'Painting', 'Other Services'];

  categories.forEach(category => {
    assert.ok(store.getProviders().some(provider =>
      provider.serviceCategory === category &&
      provider.status === 'online' &&
      provider.kycStatus === 'verified' &&
      provider.emergencyProvider === true
    ), `Expected an emergency-ready demo provider for ${category}`);
  });
});

test('legacy browser data gets emergency and review migrations without overriding opt-out', () => {
  const store = createStore({
    services: Array(10).fill({ id: 'existing-service' }),
    providers: [
      { id: 'pro-101', emergencyProvider: false },
      { id: 'pro-102' }
    ],
    customers: [],
    bookings: [],
    reviews: [{ id: 'rev-1' }],
    config: { cancellationPolicy: {} }
  });
  const providers = store.getProviders();
  const reviews = store.data.reviews;

  assert.equal(providers.find(provider => provider.id === 'pro-101').emergencyProvider, false);
  assert.equal(providers.find(provider => provider.id === 'pro-102').emergencyProvider, true);
  assert.ok(providers.some(provider => provider.id === 'pro-110'));
  assert.equal(reviews.find(review => review.id === 'rev-1').providerId, 'pro-103');
  assert.ok(reviews.some(review => review.providerId === 'pro-110'));
});

test('clearing a browser session also clears its API token', () => {
  let tokenCleared = false;
  const store = createStore(null, { clearToken: () => { tokenCleared = true; } });

  store.clearSession();

  assert.equal(tokenCleared, true);
});

test('provider final invoice includes extra costs and is locked after completion', () => {
  const store = createStore(null);
  const provider = store.getProviderById('pro-101');
  store.setSession(provider, 'SERVICE_PROVIDER');
  store.data.bookings = [{
    id: 'invoice-test',
    customerId: 'cust-201',
    providerId: provider.id,
    providerName: provider.name,
    serviceName: 'Electrical repair',
    status: 'in_progress',
    totalAmount: 500,
    paymentStatus: 'unpaid'
  }];

  const booking = store.finalizeBookingInvoice('invoice-test', [
    { description: 'Replacement switch', amount: 75.5 }
  ]);
  assert.equal(booking.status, 'completed');
  assert.equal(booking.quotedAmount, 500);
  assert.equal(booking.totalAmount, 575.5);
  assert.deepEqual(Array.from(booking.invoice.items, item => item.amount), [500, 75.5]);
  assert.equal(store.finalizeBookingInvoice('invoice-test', []), null);

  store.setSession(store.data.customers.find(customer => customer.id === 'cust-201'), 'CUSTOMER');
  const payment = store.recordBookingPayment('invoice-test', {
    amount: 575.5,
    method: 'demo_qr',
    reference: 'demo-payment-test'
  });
  assert.equal(payment.success, true);
  assert.equal(booking.paymentStatus, 'paid');
});

test('mergeRemoteBookings safely ignores invalid entries and syncs cancellations', () => {
  const store = createStore(null);
  assert.equal(store.mergeRemoteBookings(null), false);
  assert.equal(store.mergeRemoteBookings([null, undefined, {}, 'invalid']), false);

  const merged = store.mergeRemoteBookings([
    undefined,
    {
      id: 'FX-SYNC-CANCEL',
      customerId: 'cust-201',
      status: 'pending',
      totalAmount: 500,
      paymentStatus: 'unpaid'
    }
  ]);
  assert.equal(merged, true);
  assert.equal(store.getBookingById('FX-SYNC-CANCEL').status, 'pending');

  const updated = store.mergeRemoteBookings([{
    id: 'FX-SYNC-CANCEL',
    customerId: 'cust-201',
    status: 'cancelled',
    statusStep: 0,
    totalAmount: 500,
    paymentStatus: 'unpaid',
    cancellationDetails: { reason: 'Changed my mind', refundAmount: 0 }
  }]);
  assert.equal(updated, true);
  assert.equal(store.getBookingById('FX-SYNC-CANCEL').status, 'cancelled');
  assert.equal(store.getBookingById('FX-SYNC-CANCEL').cancellationDetails.refundAmount, 0);
});
