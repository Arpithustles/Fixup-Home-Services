/**
 * FIXUP BACKEND — PERSISTENT JSON DATABASE ENGINE
 */

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'store.json');
const INITIAL_DATA_FILE = path.join(__dirname, '..', 'data', 'initialData.json');

class Database {
  constructor() {
    this.data = { services: [], providers: [], bookings: [], paymentIntents: [], logs: [] };
    this.init();
  }

  init() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        this.data = JSON.parse(raw);
      } else if (fs.existsSync(INITIAL_DATA_FILE)) {
        const initial = fs.readFileSync(INITIAL_DATA_FILE, 'utf-8');
        this.data = JSON.parse(initial);
        this.save();
      }

      const defaults = fs.existsSync(INITIAL_DATA_FILE)
        ? JSON.parse(fs.readFileSync(INITIAL_DATA_FILE, 'utf-8'))
        : { providers: [], bookings: [], services: [] };
      this.data.providers = this.data.providers || [];
      let updated = false;
      (defaults.providers || []).forEach(seed => {
        const existing = this.data.providers.find(provider => provider.id === seed.id);
        if (!existing) {
          this.data.providers.push(seed);
          updated = true;
        } else {
          ['email', 'latitude', 'longitude'].forEach(key => {
            if (existing[key] === undefined && seed[key] !== undefined) {
              existing[key] = seed[key];
              updated = true;
            }
          });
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
      if (updated) this.save();
    } catch (err) {
      console.error('Error initializing database, using defaults:', err.message);
    }
  }

  save() {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Error saving data to disk:', err.message);
    }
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

  getProviderById(id) {
    return this.data.providers.find(p => p.id === id);
  }

  addProvider(pro) {
    pro.id = 'pro-' + Math.floor(100 + Math.random() * 900);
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
    const newId = 'FX-' + Math.floor(1000 + Math.random() * 9000);
    const booking = {
      id: newId,
      createdAt: new Date().toISOString(),
      status: payload.providerId ? 'assigned' : 'pending',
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
      if (newStatus === 'completed' && !wasCompleted && b.providerId) {
        const pro = this.getProviderById(b.providerId);
        if (pro) pro.completedJobs = (pro.completedJobs || 0) + 1;
      }
      this.save();
      return b;
    }
    return null;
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
    if (!payment || payment.method !== 'razorpay' || !payment.reference ||
        Number(payment.amount) !== Number(booking.totalAmount)) {
      return { success: false, status: 400, error: 'Payment details do not match the booking.' };
    }

    booking.paymentStatus = 'paid';
    booking.paymentMethod = payment.method;
    booking.paymentReference = payment.reference;
    booking.paidAt = new Date().toISOString();

    const provider = this.getProviderById(booking.providerId);
    if (provider) {
      provider.earningsToday = (Number(provider.earningsToday) || 0) + Math.round(Number(booking.totalAmount) * 0.85);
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
    if (b && pro && b.isEmergency &&
        (pro.emergencyProvider !== true ||
         !Array.isArray(b.providerCandidateIds) ||
         !b.providerCandidateIds.includes(pro.id) ||
         pro.serviceCategory.toLowerCase() !== String(b.category || '').toLowerCase() ||
         pro.status !== 'online' ||
         pro.kycStatus !== 'verified')) {
      return null;
    }
    if (b && pro) {
      b.providerId = pro.id;
      b.providerName = pro.name;
      b.providerPhone = pro.phone || '';
      b.providerEmail = pro.email || '';
      b.providerLatitude = pro.latitude ?? null;
      b.providerLongitude = pro.longitude ?? null;
      b.status = 'assigned';
      this.save();
      return b;
    }
    return null;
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
