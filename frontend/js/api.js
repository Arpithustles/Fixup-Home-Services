(function () {
  'use strict';

  const TOKEN_KEY = 'fixup_api_token_v1';
  let bookingSyncTimer = null;
  let syncWarningShown = false;

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }

  async function readResponse(response) {
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.success === false) {
      const error = new Error(body.error || `Request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return body;
  }

  async function request(url, options) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options?.headers || {});
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return readResponse(await fetch(url, Object.assign({}, options || {}, { headers })));
  }

  async function login(identifier, password, role) {
    setToken(null);
    let response;
    try {
      response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, role })
      });
    } catch (error) {
      setToken(null);
      return { available: false, error };
    }
    if (response.status === 404) {
      setToken(null);
      return { available: false };
    }
    const body = await readResponse(response);
    if (!body.data?.token) throw new Error('The server did not return an authenticated session.');
    setToken(body.data.token);
    return { available: true, user: body.data.user };
  }

  async function registerAccount(role, account) {
    const accountDetails = {
      name: account.name,
      email: account.email,
      phone: account.phone,
      username: account.username,
      password: account.passwordHash
    };
    if (role === 'CUSTOMER') {
      Object.assign(accountDetails, {
        dob: account.dob,
        address: account.address,
        city: account.city,
        pincode: account.pincode
      });
    } else {
      Object.assign(accountDetails, {
        serviceCategory: account.serviceCategory,
        experienceYears: account.experienceYears,
        location: account.location,
        city: account.city,
        state: account.state,
        pincode: account.pincode,
        areasServed: account.areasServed,
        serviceDescription: account.serviceDescription,
        emergencyProvider: account.emergencyProvider === true,
        latitude: account.latitude,
        longitude: account.longitude,
        payoutDetails: account.payoutDetails ? { upiId: account.payoutDetails.upiId } : {}
      });
    }
    const body = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ role, account: accountDetails })
    });
    if (!body.data?.token || !body.data.user || !body.data.profile) {
      throw new Error('The server did not return the registered account.');
    }
    setToken(body.data.token);
    return body.data;
  }

  async function getBookings() {
    const body = await request('/api/bookings');
    return body.data || [];
  }

  async function createBooking(payload) {
    const body = await request('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return body.data;
  }

  async function updateBooking(bookingId, action, payload) {
    const body = await request(`/api/bookings/${encodeURIComponent(bookingId)}/${action}`, {
      method: 'PATCH',
      body: JSON.stringify(payload || {})
    });
    return body.data;
  }

  async function submitReview(bookingId, rating, content) {
    const body = await request(`/api/bookings/${encodeURIComponent(bookingId)}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating, content })
    });
    return body.data;
  }

  async function finalizeInvoice(bookingId, items) {
    const body = await request(`/api/bookings/${encodeURIComponent(bookingId)}/invoice`, {
      method: 'POST',
      body: JSON.stringify({ items })
    });
    return body.data;
  }

  async function createDemoQrPayment(bookingId) {
    const body = await request('/api/payments/demo/qr', {
      method: 'POST',
      body: JSON.stringify({ bookingId })
    });
    return body.data;
  }

  async function confirmDemoQrPayment(intentId) {
    return request(`/api/payments/demo/confirm/${encodeURIComponent(intentId)}`, {
      method: 'POST',
      body: JSON.stringify({})
    });
  }

  async function createPaymentLink(payload) {
    return request('/api/payments/razorpay/create', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async function verifyPayment(bookingId, paymentLinkId) {
    const query = new URLSearchParams({ bookingId, paymentLinkId });
    return request(`/api/payments/razorpay/verify?${query.toString()}`);
  }

  async function updateProvider(path, payload) {
    const body = await request(path, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    return body.data;
  }

  async function refreshRemoteData() {
    const store = window.FixupStore;
    const session = store && store.getSession();
    if (!session || !getToken()) return;

    const bookingsRequest = getBookings();
    const providerRequests = session.role === 'SERVICE_PROVIDER'
      ? Promise.all([
        request(`/api/providers/${encodeURIComponent(session.userId)}/dashboard`),
        request(`/api/providers/${encodeURIComponent(session.userId)}/reviews`)
      ])
      : Promise.resolve(null);
    const bookings = await bookingsRequest;
    if (typeof store.mergeRemoteBookings !== 'function') {
      throw new Error('Cached app scripts are out of date. Please refresh the page to sync bookings.');
    }
    store.mergeRemoteBookings(bookings);

    if (session.role === 'SERVICE_PROVIDER') {
      const [dashboard, reviews] = await providerRequests;
      store.mergeRemoteProviders([dashboard.data]);
      store.mergeRemoteReviews(reviews.data || []);
    }
  }

  function startBookingSync() {
    if (bookingSyncTimer || !getToken()) return;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      try {
        await refreshRemoteData();
        syncWarningShown = false;
      } catch (error) {
        console.error('Cross-device sync failed:', error);
        if (error.status === 401) setToken(null);
        if (!syncWarningShown) {
          window.FixupToast?.show(
            'Sync unavailable',
            error.status === 401 ? 'Please sign in again to sync your bookings.' : error.message,
            'warning'
          );
          syncWarningShown = true;
        }
      } finally {
        refreshing = false;
      }
    };

    refresh();
    bookingSyncTimer = setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });
  }

  window.FixupApi = {
    login,
    registerAccount,
    setToken,
    clearToken: () => setToken(null),
    isAuthenticated: () => Boolean(getToken()),
    getBookings,
    createBooking,
    acceptBooking: bookingId => updateBooking(bookingId, 'assign'),
    declineBooking: bookingId => updateBooking(bookingId, 'decline'),
    cancelBooking: (bookingId, reason, comments) =>
      updateBooking(bookingId, 'cancel', { reason, comments }),
    updateBookingStatus: (bookingId, status) => updateBooking(bookingId, 'status', { status }),
    finalizeInvoice,
    submitReview,
    createDemoQrPayment,
    confirmDemoQrPayment,
    createPaymentLink,
    verifyPayment,
    updateDutyStatus: (providerId, status) => updateProvider(`/api/providers/${encodeURIComponent(providerId)}/duty`, { status }),
    updateEmergencyAvailability: (providerId, emergencyProvider) =>
      updateProvider(`/api/providers/${encodeURIComponent(providerId)}/emergency`, { emergencyProvider }),
    startBookingSync
  };

  window.addEventListener('fixup-auth-changed', event => {
    if (!event.detail) setToken(null);
  });
  if (!window.FixupStore?.getSession()) setToken(null);
})();
