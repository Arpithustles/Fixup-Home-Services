/**
 * FIXUP BACKEND — PERSISTENT JSON DATABASE ENGINE
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const passwordService = require('../services/passwordService');

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const INITIAL_DATA_FILE = path.join(__dirname, '..', 'data', 'initialData.json');
const REPOSITORY_STORE_FILE = path.join(__dirname, '..', 'data', 'store.json');

function seedPersistentDataDirectory() {
  const forceSeed = String(process.env.FORCE_DATABASE_SEED || '').toLowerCase() === 'true';
  const seedFromRepository = String(process.env.SEED_DATABASE_FROM_REPO || '').toLowerCase() === 'true';
  if (!seedFromRepository && !forceSeed) return;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DATA_FILE) && !forceSeed) {
    console.log(`Database seed skipped; persistent data already exists at ${DATA_FILE}`);
    return;
  }
  if (!fs.existsSync(REPOSITORY_STORE_FILE)) {
    throw new Error(`Repository database seed not found: ${REPOSITORY_STORE_FILE}`);
  }
  const seed = fs.readFileSync(REPOSITORY_STORE_FILE, 'utf-8');
  JSON.parse(seed);
  fs.writeFileSync(DATA_FILE, seed, 'utf-8');
  console.log(`${forceSeed ? 'Forced' : 'Initial'} repository database seed written to ${DATA_FILE}`);
}

seedPersistentDataDirectory();

class Database {
  constructor() {
    this.data = { services: [], providers: [], customers: [], bookings: [], paymentIntents: [], logs: [] };
    this.init();
  }

  init() {
    try {
      let updated = false;
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        this.data = JSON.parse(raw);
      } else if (fs.existsSync(INITIAL_DATA_FILE)) {
        const initial = fs.readFileSync(INITIAL_DATA_FILE, 'utf-8');
        this.data = JSON.parse(initial);
        updated = true;
      }

      const defaults = fs.existsSync(INITIAL_DATA_FILE)
        ? JSON.parse(fs.readFileSync(INITIAL_DATA_FILE, 'utf-8'))
        : { providers: [], customers: [], bookings: [], services: [] };
      this.data.providers = this.data.providers || [];
      this.data.customers = this.data.customers || [];
      this.data.bookings = this.data.bookings || [];
      (defaults.providers || []).forEach(seed => {
        const existingByEmail = seed.email && this.data.providers.find(provider =>
          String(provider.email || '').toLowerCase() === String(seed.email).toLowerCase()
        );
        const existing = existingByEmail || this.data.providers.find(provider => provider.id === seed.id);
        if (!existing) {
          this.data.providers.push(seed);
          updated = true;
        } else {
          if (existing.id !== seed.id) {
            const previousId = existing.id;
            existing.id = seed.id;
            this.data.bookings.forEach(booking => {
              if (booking.providerId === previousId) booking.providerId = seed.id;
              ['providerCandidateIds', 'emergencyAlertProviderIds', 'declinedProviderIds'].forEach(key => {
                if (Array.isArray(booking[key])) {
                  booking[key] = booking[key].map(id => id === previousId ? seed.id : id);
                }
              });
            });
            (this.data.reviews || []).forEach(review => {
              if (review.providerId === previousId) review.providerId = seed.id;
            });
            updated = true;
          }
          ['username', 'passwordHash', 'email', 'latitude', 'longitude', 'emergencyProvider',
            'reviewsCount', 'earningsToday', 'earnings'].forEach(key => {
            if (existing[key] === undefined && seed[key] !== undefined) {
              existing[key] = seed[key];
              updated = true;
            }
          });
        }
      });
      (defaults.customers || []).forEach(seed => {
        const existing = this.data.customers.find(customer =>
          customer.id === seed.id ||
          String(customer.email || '').toLowerCase() === String(seed.email || '').toLowerCase()
        );
        if (!existing) {
          this.data.customers.push(seed);
          updated = true;
          return;
        }
        ['username', 'passwordHash', 'email', 'phone', 'name'].forEach(key => {
          if (existing[key] === undefined && seed[key] !== undefined) {
            existing[key] = seed[key];
            updated = true;
          }
        });
      });
      this.data.reviews = this.data.reviews || [];
      (defaults.reviews || []).forEach(seed => {
        const existing = this.data.reviews.find(review => review.id === seed.id);
        if (!existing) {
          this.data.reviews.push(seed);
          updated = true;
          return;
        }
        if (existing.providerId === undefined && seed.providerId) {
          existing.providerId = seed.providerId;
          updated = true;
        }
      });
      this.data.bookings = this.data.bookings || [];
      this.data.paymentIntents = this.data.paymentIntents || [];
      (defaults.bookings || []).forEach(seed => {
        if (!this.data.bookings.some(booking => booking.id === seed.id)) {
          this.data.bookings.push(seed);
          updated = true;
        }
      });
      this.data.services = this.data.services || [];
      (defaults.services || []).forEach(seed => {
        const existing = this.data.services.find(service => service.id === seed.id);
        if (existing && existing.category === 'Appliance Repair' && seed.category === 'AC Repair') {
          existing.category = seed.category;
          updated = true;
        }
      });
      this.data.bookings.forEach(booking => {
        if (!booking.customerId) {
          const customer = this.data.customers.find(item =>
            (booking.customerEmail && String(item.email || '').toLowerCase() === String(booking.customerEmail).toLowerCase()) ||
            (item.name === booking.customerName && (!item.phone || item.phone === booking.customerPhone))
          );
          if (customer) {
            booking.customerId = customer.id;
            updated = true;
          }
        }
        const provider = this.data.providers.find(item => item.id === booking.providerId);
        if (!provider) return;
        ['phone', 'email', 'latitude', 'longitude'].forEach(key => {
          const bookingKey = `provider${key[0].toUpperCase()}${key.slice(1)}`;
          if (booking[bookingKey] === undefined && provider[key] !== undefined) {
            booking[bookingKey] = provider[key];
            updated = true;
          }
        });
      });
      [...this.data.providers, ...this.data.customers].forEach(account => {
        if (account.passwordHash && !passwordService.isPasswordHash(account.passwordHash)) {
          account.passwordHash = passwordService.hashPassword(account.passwordHash);
          updated = true;
        }
      });
      if (updated) this.save();
    } catch (err) {
      console.error('Database initialization failed:', err.message);
      throw err;
    }
  }

  save() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
  }

  // Services
  getServices() {
    return this.data.services || [];
  }

  addService(srv) {
    srv.id = 'srv-' + Date.now();
    this.data.services.push(srv);
    this.save();
    return srv;
  }

  updateServicePrice(id, newPrice) {
    const srv = this.data.services.find(s => s.id === id);
    if (srv) {
      srv.basePrice = Number(newPrice);
      this.save();
      return srv;
    }
    return null;
  }

  // Providers
  getProviders() {
    return this.data.providers || [];
  }

  getCustomers() {
    return this.data.customers || [];
  }

  getCustomerById(id) {
    return this.getCustomers().find(customer => customer.id === id);
  }

  getProviderById(id) {
    return this.data.providers.find(p => p.id === id);
  }

  addProvider(pro) {
    let id;
    do {
      id = `pro-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    } while (this.getProviderById(id));
    pro.id = id;
    pro.status = pro.status || 'online';
    pro.kycStatus = 'pending';
    pro.completedJobs = 0;
    pro.pendingJobs = 0;
    pro.assignedJobs = 0;
    pro.earningsToday = 0;
    pro.earnings = { total: 0, last7Days: 0, last30Days: 0, last6Months: 0, today: 0 };
    pro.rating = 0;
    pro.reviewsCount = 0;
    pro.feedbackPoints = 0;
    pro.loyalCustomers = [];
    pro.emergencyProvider = Boolean(pro.emergencyProvider);
    this.data.providers.unshift(pro);
    this.save();
    return pro;
  }

  addCustomer(customer) {
    this.data.customers = this.data.customers || [];
    let id;
    do {
      id = `cust-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    } while (this.getCustomerById(id));
    const created = { ...customer, id };
    this.data.customers.unshift(created);
    this.save();
    return created;
  }

  updateProviderKyc(id, kycStatus) {
    const pro = this.getProviderById(id);
    if (pro) {
      pro.kycStatus = kycStatus;
      this.save();
      return pro;
    }
    return null;
  }

  updateProviderStatus(id, status) {
    if (!['online', 'offline'].includes(status)) return null;
    const pro = this.getProviderById(id);
    if (pro) {
      pro.status = status;
      this.save();
      return pro;
    }
    return null;
  }

  updateProviderEmergencyAvailability(id, isAvailable) {
    const pro = this.getProviderById(id);
    if (pro) {
      pro.emergencyProvider = Boolean(isAvailable);
      this.save();
      return pro;
    }
    return null;
  }

  // Bookings
  getBookings() {
    return this.data.bookings || [];
  }

  getBookingById(id) {
    return this.data.bookings.find(b => b.id === id);
  }

  createBooking(payload) {
    let newId;
    do {
      newId = `FX-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    } while (this.getBookingById(newId));
    const booking = {
      id: newId,
      createdAt: new Date().toISOString(),
      status: payload.providerId ? 'assigned' : 'pending',
      statusStep: payload.providerId ? 2 : 1,
      ...payload,
      paymentStatus: 'unpaid',
      paymentMethod: '',
      paymentReference: ''
    };
    this.data.bookings.unshift(booking);
    this.save();
    return booking;
  }

  updateBookingStatus(id, newStatus) {
    const b = this.getBookingById(id);
    if (b) {
      const wasCompleted = b.status === 'completed';
      b.status = newStatus;
      b.statusStep = { pending: 1, assigned: 2, accepted: 3, in_progress: 4, completed: 5 }[newStatus] || b.statusStep;
      if (newStatus === 'completed' && !wasCompleted && b.providerId) {
        const pro = this.getProviderById(b.providerId);
        if (pro) pro.completedJobs = (pro.completedJobs || 0) + 1;
      }
      this.save();
      return b;
    }
    return null;
  }

  completeBookingWithInvoice(id, providerId, additionalItems) {
    const booking = this.getBookingById(id);
    if (!booking || booking.providerId !== providerId || booking.status !== 'in_progress' || booking.invoice) {
      return null;
    }

    const quotedAmount = Number(booking.quotedAmount ?? booking.totalAmount);
    const items = [{
      id: 'service',
      description: booking.serviceName,
      amount: quotedAmount
    }, ...additionalItems.map((item, index) => ({
      id: `extra-${index + 1}`,
      description: item.description,
      amount: item.amount
    }))];
    const totalAmount = Number(items.reduce((sum, item) => sum + item.amount, 0).toFixed(2));
    if (!Number.isFinite(quotedAmount) || quotedAmount <= 0 ||
        !Number.isFinite(totalAmount) || totalAmount <= 0) return null;

    booking.quotedAmount = quotedAmount;
    booking.totalAmount = totalAmount;
    booking.invoice = {
      currency: 'INR',
      items,
      subtotal: totalAmount,
      total: totalAmount,
      generatedAt: new Date().toISOString(),
      generatedByProviderId: providerId
    };
    booking.status = 'completed';
    booking.statusStep = 5;
    booking.completedAt = booking.invoice.generatedAt;
    const provider = this.getProviderById(providerId);
    if (provider) provider.completedJobs = (provider.completedJobs || 0) + 1;
    this.save();
    return booking;
  }

  recordBookingPayment(id, payment) {
    const booking = this.getBookingById(id);
    if (!booking) return { success: false, status: 404, error: 'Booking not found.' };
    if (booking.status !== 'completed') {
      return { success: false, status: 409, error: 'Payment is available after the service is completed.' };
    }
    if (['paid', 'demo_paid'].includes(booking.paymentStatus)) {
      return { success: false, status: 409, error: 'This booking has already been paid.' };
    }
    if (!payment || !['razorpay', 'demo_qr'].includes(payment.method) || !payment.reference ||
        Number(payment.amount) !== Number(booking.totalAmount)) {
      return { success: false, status: 400, error: 'Payment details do not match the booking.' };
    }

    booking.paymentStatus = 'paid';
    booking.paymentMethod = payment.method;
    booking.paymentReference = payment.reference;
    booking.paidAt = new Date().toISOString();

    const provider = this.getProviderById(booking.providerId);
    if (provider) {
      const providerShare = Math.round(Number(booking.totalAmount) * 0.85);
      provider.earningsToday = (Number(provider.earningsToday) || 0) + providerShare;
      provider.earnings = provider.earnings || {};
      ['total', 'last7Days', 'last30Days', 'last6Months', 'today'].forEach(period => {
        provider.earnings[period] = (Number(provider.earnings[period]) || 0) + providerShare;
      });
    }

    this.save();
    return { success: true, data: booking };
  }

  getPaymentIntent(paymentLinkId) {
    return (this.data.paymentIntents || []).find(intent => intent.id === paymentLinkId);
  }

  addPaymentIntent(intent) {
    this.data.paymentIntents = this.data.paymentIntents || [];
    if (this.getPaymentIntent(intent.id)) return null;
    this.data.paymentIntents.unshift(intent);
    this.save();
    return intent;
  }

  updatePaymentIntent(paymentLinkId, updates) {
    const intent = this.getPaymentIntent(paymentLinkId);
    if (!intent) return null;
    Object.assign(intent, updates);
    this.save();
    return intent;
  }

  assignProvider(bookingId, providerId) {
    const b = this.getBookingById(bookingId);
    const pro = this.getProviderById(providerId);
    if (!b || !pro) return null;
    if (b.isEmergency && b.status !== 'pending') return null;
    if ((Array.isArray(b.declinedProviderIds) && b.declinedProviderIds.includes(pro.id)) ||
        String(pro.serviceCategory || '').toLowerCase() !== String(b.category || '').toLowerCase() ||
        pro.status !== 'online' ||
        pro.kycStatus !== 'verified') return null;
    if (b.isEmergency &&
        (pro.emergencyProvider !== true ||
         !Array.isArray(b.providerCandidateIds) ||
         !b.providerCandidateIds.includes(pro.id))) {
      return null;
    }
    b.providerId = pro.id;
    b.providerName = pro.name;
    b.providerPhone = pro.phone || '';
    b.providerEmail = pro.email || '';
    b.providerLatitude = pro.latitude ?? null;
    b.providerLongitude = pro.longitude ?? null;
    b.status = 'assigned';
    b.statusStep = 2;
    this.save();
    return b;
  }

  declineBooking(bookingId, providerId) {
    const booking = this.getBookingById(bookingId);
    const provider = this.getProviderById(providerId);
    if (!booking || !provider || booking.status !== 'pending' ||
        !Array.isArray(booking.providerCandidateIds) ||
        !booking.providerCandidateIds.includes(provider.id)) return null;

    booking.declinedProviderIds = Array.isArray(booking.declinedProviderIds)
      ? booking.declinedProviderIds
      : [];
    if (!booking.declinedProviderIds.includes(provider.id)) {
      booking.declinedProviderIds.push(provider.id);
      this.save();
    }
    return booking;
  }

  cancelBooking(bookingId, customerId, details) {
    const booking = this.getBookingById(bookingId);
    if (!booking || booking.customerId !== customerId ||
        !['pending', 'assigned', 'accepted'].includes(booking.status)) return null;
    booking.status = 'cancelled';
    booking.statusStep = 0;
    booking.cancellationDetails = {
      reason: details.reason,
      comments: details.comments || '',
      cancelledBy: 'CUSTOMER',
      timestamp: new Date().toISOString(),
      tier: 'No payment collected',
      percentage: 0,
      feeCharged: 0,
      refundAmount: 0
    };
    this.save();
    return booking;
  }

  addReview(bookingId, payload) {
    const booking = this.getBookingById(bookingId);
    if (!booking || booking.status !== 'completed' || booking.rating) return null;

    const rating = Number(payload.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
    if (booking.customerId && payload.customerId !== booking.customerId) return null;

    const review = {
      id: 'rev-' + Date.now(),
      bookingId,
      providerId: booking.providerId || null,
      authorName: booking.customerName,
      location: booking.customerAddress,
      rating,
      serviceName: booking.serviceName,
      date: new Date().toISOString().slice(0, 10),
      content: String(payload.content || '').trim()
    };
    booking.rating = rating;
    booking.reviewText = review.content;
    this.data.reviews = this.data.reviews || [];
    this.data.reviews.unshift(review);

    const provider = this.getProviderById(booking.providerId);
    if (provider) {
      const count = Number(provider.reviewsCount) || 0;
      provider.rating = Number((((Number(provider.rating) || 0) * count + rating) / (count + 1)).toFixed(2));
      provider.reviewsCount = count + 1;
    }
    this.save();
    return review;
  }
}

module.exports = new Database();
