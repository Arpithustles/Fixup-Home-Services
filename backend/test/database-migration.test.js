const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const passwordService = require('../services/passwordService');

test('legacy backend store migrates provider IDs, customer ownership, and credentials', () => {
  const projectRoot = path.join(__dirname, '..', '..');
  const initialData = JSON.parse(fs.readFileSync(
    path.join(projectRoot, 'backend', 'data', 'initialData.json'),
    'utf8'
  ));
  const legacyIds = {
    'pro-104': 'pro-105',
    'pro-105': 'pro-106',
    'pro-106': 'pro-107',
    'pro-107': 'pro-108',
    'pro-108': 'pro-109'
  };
  const legacyStore = {
    services: initialData.services,
    providers: initialData.providers.map(provider => {
      const { username, passwordHash, ...legacyProvider } = provider;
      return { ...legacyProvider, id: legacyIds[provider.id] || provider.id };
    }),
    customers: [],
    bookings: [{
      id: 'legacy-booking',
      customerName: 'Aman Mehra',
      customerPhone: '+91 98777 66554',
      providerId: 'pro-106',
      status: 'pending'
    }],
    reviews: [{ id: 'legacy-review', providerId: 'pro-106' }],
    paymentIntents: []
  };
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'fixup-data-'));

  try {
    fs.writeFileSync(path.join(dataDirectory, 'store.json'), JSON.stringify(legacyStore));
    const script = [
      "const db = require('./backend/config/db');",
      "process.stdout.write(JSON.stringify({providers: db.data.providers.map(({id,email,username}) => ({id,email,username})), customers: db.data.customers, bookings: db.data.bookings, reviews: db.data.reviews}));"
    ].join('');
    const result = spawnSync(process.execPath, ['-e', script], {
      cwd: projectRoot,
      encoding: 'utf8',
      env: { ...process.env, DATA_DIR: dataDirectory }
    });

    assert.equal(result.status, 0, result.stderr);
    const migrated = JSON.parse(result.stdout);
    assert.equal(migrated.providers.find(provider => provider.email === 'm.farooq@fixup.in').id, 'pro-104');
    assert.equal(migrated.providers.find(provider => provider.email === 'amit.patel@fixup.in').id, 'pro-105');
    assert.equal(migrated.providers.find(provider => provider.email === 'nikhil.sharma@fixup.in').id, 'pro-108');
    assert.equal(migrated.providers.find(provider => provider.id === 'pro-105').username, 'amit_cooling');
    assert.equal(migrated.bookings.find(booking => booking.id === 'legacy-booking').providerId, 'pro-105');
    assert.equal(migrated.bookings.find(booking => booking.id === 'legacy-booking').customerId, 'cust-202');
    assert.equal(migrated.reviews.find(review => review.id === 'legacy-review').providerId, 'pro-105');
    const persisted = JSON.parse(fs.readFileSync(path.join(dataDirectory, 'store.json'), 'utf8'));
    const seededProvider = persisted.providers.find(provider => provider.username === 'amit_cooling');
    assert.ok(passwordService.isPasswordHash(seededProvider.passwordHash));
    assert.ok(passwordService.verifyPassword('amit123', seededProvider.passwordHash));
  } finally {
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});
