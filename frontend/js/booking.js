/**
 * FIXUP BOOKING & DYNAMIC PRICING ENGINE (booking.js)
 * Implements category selection, add-ons, transparent night charges,
 * emergency dispatch, and deferred-payment booking creation.
 */

(function () {
  'use strict';

  function getPrefix() {
    const p = window.location.pathname.replace(/\\/g, '/');
    if (p.includes('/frontend/pages/') || p.includes('/frontend/customer/') || p.includes('/frontend/provider/') || p.includes('/frontend/admin/')) {
      return '../../';
    }
    return './';
  }

  const prefix = getPrefix();
  const escapeHtml = value => String(value == null ? '' : value)
    .replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);

  function initEmergencyBooking() {
    const categorySelect = document.getElementById('bookCategory');
    const issueTypeSelect = document.getElementById('bookIssueType');
    const form = document.getElementById('serviceBookingForm');
    const locationButton = document.getElementById('useMyLocation');
    const locationStatus = document.getElementById('locationStatus');
    const locationMapElement = document.getElementById('locationMap');
    const locationMapPlaceholder = document.getElementById('locationMapPlaceholder');
    const confirmButton = document.getElementById('confirmEmergencyBooking');
    let searchPoint = null;
    let locationMap;
    let locationMarker;
    const issueTypesByCategory = {
      Plumbing: ['Pipe burst or major leak', 'Blocked drain', 'Others'],
      Electrical: ['Power outage', 'Short circuit or sparking', 'Others'],
      Carpentry: ['Broken door or lock', 'Furniture damage', 'Others'],
      'AC Repair': ['AC not cooling', 'Water leak', 'Others'],
      Cleaning: ['Flood or urgent cleanup', 'Others'],
      Painting: ['Water damage', 'Urgent wall repair', 'Others'],
      'Other Services': ['Pest control', 'Water purifier repair', 'General handyman work', 'Others']
    };

    const serviceId = new URLSearchParams(window.location.search).get('serviceId');
    const requestedService = serviceId && window.FixupStore.getServiceById(serviceId);
    if (requestedService && categorySelect) categorySelect.value = requestedService.category;

    function populateIssueTypes() {
      const options = issueTypesByCategory[categorySelect.value] || [];
      issueTypeSelect.innerHTML = '<option value="">No specific issue</option>' +
        options.map(issue => `<option value="${escapeHtml(issue)}">${escapeHtml(issue)}</option>`).join('');
    }

    categorySelect?.addEventListener('change', populateIssueTypes);
    populateIssueTypes();

    function initializeLocationMap() {
      if (!locationMapElement) return;
      if (!window.L) {
        locationMapElement.style.display = 'none';
        locationMapPlaceholder.textContent = 'Map could not be loaded. Your detected coordinates will still be available.';
        locationMapPlaceholder.style.display = 'grid';
        return;
      }
      locationMapElement.style.display = 'block';
      locationMapPlaceholder.style.display = 'none';
      if (!locationMap) {
        locationMap = window.L.map(locationMapElement).setView([22.9734, 78.6569], 4);
        window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(locationMap);
      }
      setTimeout(() => locationMap.invalidateSize(), 0);
    }

    function showLocationMap() {
      if (!locationMapElement) return;
      if (!window.L) {
        initializeLocationMap();
        window.FixupToast.show('Map unavailable', 'Your location was captured, but the map could not be loaded.', 'warning');
        return;
      }
      initializeLocationMap();
      const point = [searchPoint.latitude, searchPoint.longitude];
      locationMap.setView(point, 15);
      if (!locationMarker) {
        locationMarker = window.L.marker(point).addTo(locationMap).bindPopup('Your emergency location').openPopup();
      } else {
        locationMarker.setLatLng(point);
      }
      setTimeout(() => locationMap.invalidateSize(), 0);
    }

    initializeLocationMap();

    locationButton?.addEventListener('click', () => {
      searchPoint = null;
      locationStatus.textContent = 'Getting your location...';
      locationButton.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> Use my location';
      if (!navigator.geolocation) {
        locationStatus.textContent = 'Location access is unavailable in this browser.';
        window.FixupToast.show('Location unavailable', 'This browser does not support location access.', 'warning');
        return;
      }

      locationButton.disabled = true;
      navigator.geolocation.getCurrentPosition(
        position => {
          searchPoint = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          };
          locationStatus.textContent = `Location detected: ${searchPoint.latitude.toFixed(5)}, ${searchPoint.longitude.toFixed(5)}.`;
          locationButton.innerHTML = '<i class="fa-solid fa-location-dot"></i> Location ready';
          locationButton.disabled = false;
          showLocationMap();
        },
        error => {
          locationStatus.textContent = 'Location could not be found. Allow location access and try again.';
          locationButton.disabled = false;
          window.FixupToast.show('Could not get location', error.message || 'Allow location access and try again.', 'warning');
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });

    form?.addEventListener('submit', async event => {
      event.preventDefault();

      const session = window.FixupStore.getSession();
      if (!session || session.role !== 'CUSTOMER') {
        window.FixupToast.show('Customer Login Required', 'Please log into your Customer Account to request home services.', 'warning');
        setTimeout(() => {
          window.location.href = `${prefix}frontend/pages/login.html`;
        }, 1200);
        return;
      }

      if (!searchPoint) {
        window.FixupToast.show('Location required', 'Use my location before confirming your priority request.', 'warning');
        return;
      }

      const category = categorySelect.value;
      const issueType = issueTypeSelect.value;
      const service = window.FixupStore.getServices().find(item =>
        item.category.toLowerCase() === category.toLowerCase() && !item.subcategory
      ) || window.FixupStore.getServices().find(item =>
        item.category.toLowerCase() === category.toLowerCase()
      );
      if (!service) {
        window.FixupToast.show('Category unavailable', 'Choose a service category and try again.', 'danger');
        return;
      }

      const emergencyProviders = window.FixupStore.getNearbyProviders({
        latitude: searchPoint.latitude,
        longitude: searchPoint.longitude,
        radiusKm: 10,
        isEmergency: true
      });
      const eligibleProviders = emergencyProviders.filter(provider =>
        provider.serviceCategory.toLowerCase() === category.toLowerCase()
      );
      const crossDeviceSync = window.FixupApi?.isAuthenticated();
      if (!crossDeviceSync && !eligibleProviders.length) {
        window.FixupToast.show(
          'No emergency-ready professional nearby',
          `There are no online, verified ${category} professionals who accept priority requests within 10 km.`,
          'warning',
          6000
        );
        return;
      }

      const price = window.FixupStore.calculatePrice({
        serviceId: service.id,
        isEmergency: true
      });
      const now = new Date();
      const bookingPayload = {
        customerId: session.userId,
        customerName: session.name,
        customerEmail: session.email,
        customerPhone: session.phone || '',
        customerAddress: `Current location (${searchPoint.latitude.toFixed(5)}, ${searchPoint.longitude.toFixed(5)})`,
        serviceId: service.id,
        serviceName: `${category} Emergency Support${issueType ? ` - ${issueType}` : ''}`,
        category,
        problemDescription: '',
        date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
        timeSlot: 'Immediate priority response',
        isNight: price.isNight,
        isEmergency: true,
        basePrice: price.base,
        nightCharge: price.nightCharge,
        emergencyCharge: price.emergencyCharge,
        addons: [],
        taxAndPlatform: price.taxAndPlatform,
        totalAmount: price.total,
        latitude: searchPoint.latitude,
        longitude: searchPoint.longitude,
        radiusKm: 10,
        emergencyAlertProviderIds: emergencyProviders.map(provider => provider.id)
      };
      confirmButton.disabled = true;
      confirmButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending request...';
      let booking;
      try {
        if (crossDeviceSync) {
          booking = await window.FixupApi.createBooking(bookingPayload);
          window.FixupStore.mergeRemoteBookings([booking]);
        } else {
          booking = window.FixupStore.createBooking(bookingPayload);
        }
      } catch (error) {
        confirmButton.disabled = false;
        confirmButton.innerHTML = '<i class="fa-solid fa-bolt"></i> Confirm priority request';
        window.FixupToast.show(
          error.status === 409 ? 'No emergency provider available' : 'Request not booked',
          error.message || 'The booking could not be saved. Please try again.',
          'danger',
          7000
        );
        return;
      }

      confirmButton.innerHTML = '<i class="fa-solid fa-check"></i> Booked!';
      window.FixupToast.show(
        'Booked!',
        `Your emergency booking is confirmed. Booking ID: ${booking.id}. Nearby emergency providers have been alerted.`,
        'success',
        3500
      );
      setTimeout(() => {
        window.location.href = `${prefix}frontend/customer/dashboard.html`;
      }, 3500);
    });
  }

  window.initBookingSystem = function (isEmergencyMode = false) {
    if (isEmergencyMode) {
      initEmergencyBooking();
      return;
    }

    const serviceCategorySelect = document.getElementById('bookCategory');
    const specificServiceSelect = document.getElementById('bookService');
    const addonsContainer = document.getElementById('addonsListContainer');
    const dateInput = document.getElementById('bookDate');
    const timeSlotSelect = document.getElementById('bookTimeSlot');
    const bookingForm = document.getElementById('serviceBookingForm');
    const nearbyProvidersList = document.getElementById('nearbyProvidersList');
    const radiusInputs = document.querySelectorAll('input[name="providerRadius"]');
    let searchPoint = { latitude: 28.5355, longitude: 77.391 };
    let map;
    let searchMarker;
    let providerMarkers;

    // Price Breakdown DOM
    const priceBaseVal = document.getElementById('priceBaseVal');
    const priceAddonsVal = document.getElementById('priceAddonsVal');
    const priceNightRow = document.getElementById('priceNightRow');
    const priceNightVal = document.getElementById('priceNightVal');
    const priceEmergencyRow = document.getElementById('priceEmergencyRow');
    const priceEmergencyVal = document.getElementById('priceEmergencyVal');
    const priceTaxVal = document.getElementById('priceTaxVal');
    const priceTotalVal = document.getElementById('priceTotalVal');

    // Prefill date with tomorrow or today if emergency
    if (dateInput) {
      const today = new Date().toISOString().split('T')[0];
      dateInput.min = today;
      dateInput.value = today;
    }

    // Populate services based on category
    function populateServices() {
      const selectedCat = serviceCategorySelect.value;
      const allServices = window.FixupStore.getServices();
      const filtered = selectedCat ? allServices.filter(s => s.category.toLowerCase() === selectedCat.toLowerCase()) : allServices;

      specificServiceSelect.innerHTML = filtered.map(s => `
        <option value="${s.id}" data-base="${s.basePrice}">
          ${s.name} (Starts ₹${s.basePrice})
        </option>
      `).join('');

      renderAddons();
      recalculatePrice();
      renderNearbyProviders();
    }

    function renderAddons() {
      const serviceId = specificServiceSelect.value;
      const service = window.FixupStore.getServiceById(serviceId);
      if (!service || !service.addons || service.addons.length === 0) {
        addonsContainer.innerHTML = '<p style="font-size: 0.85rem; color: var(--text-muted);">No specific add-ons for this category.</p>';
        return;
      }

      addonsContainer.innerHTML = service.addons.map((a, idx) => `
        <label style="display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: var(--bg-surface-secondary); border: 1px solid var(--border-color); border-radius: var(--radius-md); margin-bottom: 8px; cursor: pointer;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <input type="checkbox" class="booking-addon-cb" data-name="${a.name}" data-price="${a.price}" style="width: 17px; height: 17px; accent-color: var(--primary);">
            <span style="font-size: 0.9rem; font-weight: 600; color: var(--text-primary);">${a.name}</span>
          </div>
          <strong style="color: var(--primary); font-size: 0.92rem;">+₹${a.price}</strong>
        </label>
      `).join('');

      addonsContainer.querySelectorAll('.booking-addon-cb').forEach(cb => {
        cb.addEventListener('change', recalculatePrice);
      });
    }

    function recalculatePrice() {
      const serviceId = specificServiceSelect.value;
      const timeSlot = timeSlotSelect ? timeSlotSelect.value : '';

      const selectedAddons = [];
      addonsContainer.querySelectorAll('.booking-addon-cb:checked').forEach(cb => {
        selectedAddons.push({
          name: cb.dataset.name,
          price: Number(cb.dataset.price)
        });
      });

      const calc = window.FixupStore.calculatePrice({
        serviceId,
        addons: selectedAddons,
        timeString: timeSlot,
        isEmergency: isEmergencyMode
      });

      priceBaseVal.textContent = `₹${calc.base}`;
      priceAddonsVal.textContent = `₹${calc.addonsTotal}`;

      // Night Surcharge
      if (calc.isNight) {
        priceNightRow.style.display = 'flex';
        priceNightVal.textContent = `+₹${calc.nightCharge}`;
      } else {
        priceNightRow.style.display = 'none';
      }

      // Emergency Surcharge
      if (calc.isEmergency) {
        priceEmergencyRow.style.display = 'flex';
        priceEmergencyVal.textContent = `+₹${calc.emergencyCharge}`;
      } else {
        priceEmergencyRow.style.display = 'none';
      }

      priceTaxVal.textContent = `₹${calc.taxAndPlatform}`;
      priceTotalVal.textContent = `₹${calc.total}`;

      return calc;
    }

    function selectedRadius() {
      const selected = document.querySelector('input[name="providerRadius"]:checked');
      return selected ? Number(selected.value) : 5;
    }

    function renderNearbyProviders() {
      const matches = window.FixupStore.getNearbyProviders({
        category: serviceCategorySelect.value,
        latitude: searchPoint.latitude,
        longitude: searchPoint.longitude,
        radiusKm: selectedRadius()
      });

      if (nearbyProvidersList) {
        nearbyProvidersList.innerHTML = matches.length
          ? matches.map(provider => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--border-color);border-radius:var(--radius-md);">
              <span>
                <strong>${escapeHtml(provider.name)}</strong>
                ${provider.emergencyProvider ? '<span class="badge-fixup badge-danger" style="margin-left:6px;"><i class="fa-solid fa-bolt"></i> Emergency service provider</span>' : ''}
                <br><small style="color:var(--text-muted);">${Number(provider.reviewsCount) > 0 ? `${escapeHtml(provider.rating)} ★ (${escapeHtml(provider.reviewsCount)} ratings)` : '0 customer ratings'} · ${escapeHtml(provider.areasServed || provider.city || 'Service area not listed')} · ${escapeHtml(provider.experienceYears)} years' experience</small>
              </span>
              <span style="font-weight:700;white-space:nowrap;">${provider.distanceKm.toFixed(1)} km</span>
            </div>
          `).join('')
          : `<p style="color:var(--text-muted);font-size:.9rem;">No verified ${serviceCategorySelect.value} professionals within ${selectedRadius()} km. Try a wider radius or move the map pin.</p>`;
      }

      if (providerMarkers) providerMarkers.clearLayers();
      if (map && window.L) {
        matches.forEach(provider => {
          window.L.marker([provider.latitude, provider.longitude])
            .bindPopup(`Verified professional · ${provider.distanceKm.toFixed(1)} km away`)
            .addTo(providerMarkers);
        });
      }
      return matches;
    }

    function setSearchPoint(latitude, longitude) {
      searchPoint = { latitude: Number(latitude), longitude: Number(longitude) };
      if (map && searchMarker) {
        searchMarker.setLatLng([searchPoint.latitude, searchPoint.longitude]);
        map.panTo([searchPoint.latitude, searchPoint.longitude]);
      }
      renderNearbyProviders();
    }

    function initializeProviderMap() {
      if (!window.L || !document.getElementById('providerMap')) {
        if (nearbyProvidersList) nearbyProvidersList.textContent = 'Map could not be loaded. Nearby providers are still searchable by the selected range.';
        renderNearbyProviders();
        return;
      }
      map = window.L.map('providerMap').setView([searchPoint.latitude, searchPoint.longitude], 12);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
      searchMarker = window.L.marker([searchPoint.latitude, searchPoint.longitude], { draggable: true })
        .addTo(map)
        .bindPopup('Your service location');
      providerMarkers = window.L.layerGroup().addTo(map);
      map.on('click', event => setSearchPoint(event.latlng.lat, event.latlng.lng));
      searchMarker.on('dragend', event => {
        const point = event.target.getLatLng();
        setSearchPoint(point.lat, point.lng);
      });
      renderNearbyProviders();
    }

    document.getElementById('useMyLocation')?.addEventListener('click', () => {
      if (!navigator.geolocation) {
        window.FixupToast.show('Location unavailable', 'This browser does not support location access. Select your location by moving the map pin.', 'warning');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        position => setSearchPoint(position.coords.latitude, position.coords.longitude),
        error => window.FixupToast.show('Could not get location', error.message || 'Allow location access or select a point on the map.', 'warning')
      );
    });

    radiusInputs.forEach(input => input.addEventListener('change', renderNearbyProviders));

    serviceCategorySelect?.addEventListener('change', populateServices);
    specificServiceSelect?.addEventListener('change', () => {
      renderAddons();
      recalculatePrice();
    });
    timeSlotSelect?.addEventListener('change', recalculatePrice);

    // Initial load
    populateServices();
    initializeProviderMap();

    // Form Submit
    bookingForm?.addEventListener('submit', async (e) => {
      e.preventDefault();

      const session = window.FixupStore.getSession();
      if (!session || session.role !== 'CUSTOMER') {
        window.FixupToast.show('Customer Login Required', 'Please log into your Customer Account to request home services.', 'warning');
        setTimeout(() => {
          window.location.href = `${prefix}frontend/pages/login.html`;
        }, 1200);
        return;
      }

      const serviceId = specificServiceSelect.value;
      const srv = window.FixupStore.getServiceById(serviceId);
      const desc = document.getElementById('bookDesc').value.trim();
      const address = document.getElementById('bookAddress').value.trim();
      const date = dateInput.value;
      const time = timeSlotSelect.value;

      const calc = recalculatePrice();

      const selectedAddons = [];
      addonsContainer.querySelectorAll('.booking-addon-cb:checked').forEach(cb => {
        selectedAddons.push({ name: cb.dataset.name, price: Number(cb.dataset.price) });
      });

      const nearbyProviders = renderNearbyProviders();
      const bookingPayload = {
        customerId: session.userId,
        customerName: session.name,
        customerEmail: session.email,
        customerPhone: session.phone || '',
        customerAddress: address,
        serviceId: srv.id,
        serviceName: srv.name,
        category: srv.category,
        problemDescription: desc || 'General household maintenance.',
        date,
        timeSlot: time,
        isNight: calc.isNight,
        isEmergency: isEmergencyMode,
        basePrice: calc.base,
        nightCharge: calc.nightCharge,
        emergencyCharge: calc.emergencyCharge,
        addons: selectedAddons,
        taxAndPlatform: calc.taxAndPlatform,
        totalAmount: calc.total,
        latitude: searchPoint.latitude,
        longitude: searchPoint.longitude,
        radiusKm: selectedRadius(),
        nearbyProviderCount: nearbyProviders.length
      };
      let booking;
      try {
        if (window.FixupApi?.isAuthenticated()) {
          booking = await window.FixupApi.createBooking(bookingPayload);
          window.FixupStore.mergeRemoteBookings([booking]);
        } else {
          booking = window.FixupStore.createBooking(bookingPayload);
        }
      } catch (error) {
        window.FixupToast.show('Booking not placed', error.message || 'The booking could not be saved. Please try again.', 'danger');
        return;
      }
      const providerContact = booking.providerPhone && booking.providerEmail
        ? ` Contact ${booking.providerPhone} · ${booking.providerEmail}.`
        : ' We’ll share the professional’s contact details as soon as one is assigned.';
      window.FixupToast.show(
        isEmergencyMode ? '🚨 Emergency Request Dispatched!' : 'Booking Placed Successfully!',
        `Order ${booking.id} created. Payment is due only after the service is completed. Assigned to: ${booking.providerName}.${providerContact}`,
        'success',
        6000
      );

      setTimeout(() => {
        window.location.href = `${prefix}frontend/customer/dashboard.html`;
      }, 1500);
    });
  };
})();
