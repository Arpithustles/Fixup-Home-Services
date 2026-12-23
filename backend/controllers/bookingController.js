const db = require('../config/db');
const { findNearbyProviders } = require('../services/providerSearch');
const emailService = require('../services/emailService');

exports.getAllBookings = (req, res) => {
  try {
    const bookings = db.getBookings().filter(booking => {
      if (req.user.role === 'CUSTOMER') return booking.customerId === req.user.userId;
      if (req.user.role === 'SERVICE_PROVIDER') {
        return booking.providerId === req.user.userId ||
          (booking.providerCandidateIds || []).includes(req.user.userId) ||
          (booking.emergencyAlertProviderIds || []).includes(req.user.userId);
      }
      return false;
    }).map(booking => {
      if (req.user.role !== 'SERVICE_PROVIDER' || booking.providerId === req.user.userId) return booking;
      return {
        ...booking,
        customerName: 'Customer',
        customerEmail: '',
        customerPhone: '',
        customerAddress: booking.isEmergency ? 'Emergency location shared on the map' : ''
      };
    });
    res.status(200).json({ success: true, count: bookings.length, data: bookings });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.createBooking = async (req, res) => {
  try {
    const { customerAddress, serviceId, serviceName, category, date, timeSlot, isEmergency, totalAmount, notes, latitude, longitude, radiusKm } = req.body;
    const customer = db.getCustomerById(req.user.userId);
    if (!customer) {
      return res.status(403).json({ success: false, error: 'Customer account is not available for booking.' });
    }

    if (!customerAddress || !serviceName || !category) {
      return res.status(400).json({ success: false, error: 'Customer address, category, and service details are required.' });
    }

    // Auto match available online provider if not supplied
    const hasCoordinates = latitude !== null && latitude !== undefined &&
      longitude !== null && longitude !== undefined &&
      Number.isFinite(Number(latitude)) && Number(latitude) >= -90 && Number(latitude) <= 90 &&
      Number.isFinite(Number(longitude)) && Number(longitude) >= -180 && Number(longitude) <= 180;
    const emergencyRequest = isEmergency === true;
    if (emergencyRequest && !hasCoordinates) {
      return res.status(400).json({ success: false, error: 'A detected location is required for an emergency request.' });
    }
    const matches = hasCoordinates
      ? findNearbyProviders(db.getProviders(), {
        latitude: Number(latitude),
        longitude: Number(longitude),
        category: String(category || ''),
        radiusKm: [2, 5, 10].includes(Number(radiusKm)) ? Number(radiusKm) : 5,
        emergencyOnly: emergencyRequest
      })
      : db.getProviders().filter(provider =>
        provider.serviceCategory.toLowerCase() === String(category || '').toLowerCase() &&
        provider.status === 'online' && provider.kycStatus === 'verified' &&
        (!emergencyRequest || provider.emergencyProvider === true)
      );
    const emergencyAlertProviders = emergencyRequest
      ? hasCoordinates
        ? findNearbyProviders(db.getProviders(), {
          latitude: Number(latitude),
          longitude: Number(longitude),
          category: '',
          radiusKm: [2, 5, 10].includes(Number(radiusKm)) ? Number(radiusKm) : 5,
          emergencyOnly: true
        })
        : db.getProviders().filter(provider =>
          provider.status === 'online' &&
          provider.kycStatus === 'verified' &&
          provider.emergencyProvider === true
        )
      : [];
    if (emergencyRequest && matches.length === 0) {
      return res.status(409).json({
        success: false,
        error: `No online, verified, emergency-ready ${category || 'service'} provider is available in this area.`
      });
    }
    const matchedPro = emergencyRequest ? null : matches[0];

    const booking = db.createBooking({
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email || '',
      customerPhone: customer.phone || '',
      customerAddress,
      serviceId,
      serviceName,
      category,
      date: date || new Date().toISOString().split('T')[0],
      timeSlot: timeSlot || 'Immediate',
      isEmergency: emergencyRequest,
      totalAmount: Number(totalAmount) || 499,
      notes: notes || '',
      providerId: matchedPro ? matchedPro.id : null,
      providerName: matchedPro ? matchedPro.name : emergencyRequest
        ? 'Priority request sent to emergency-ready providers'
        : 'Matching Soon',
      providerPhone: matchedPro ? matchedPro.phone : '',
      providerEmail: matchedPro ? matchedPro.email : '',
      providerLatitude: matchedPro ? matchedPro.latitude : null,
      providerLongitude: matchedPro ? matchedPro.longitude : null,
      ...(emergencyRequest ? { providerCandidateIds: matches.map(provider => provider.id) } : {}),
      ...(emergencyRequest ? { emergencyAlertProviderIds: emergencyAlertProviders.map(provider => provider.id) } : {}),
      latitude: hasCoordinates ? Number(latitude) : null,
      longitude: hasCoordinates ? Number(longitude) : null,
      radiusKm: Number(radiusKm) || 5
    });

    let emailNotification = { status: 'not_requested' };
    if (customer.email) {
      try {
        await emailService.sendBookingConfirmation(customer.email, booking);
        emailNotification = { status: 'sent' };
      } catch (error) {
        console.error('Booking confirmation email failed:', error.message);
        emailNotification = { status: 'failed', message: 'Booking created, but the confirmation email could not be sent.' };
      }
    }
    return res.status(201).json({ success: true, data: booking, emailNotification });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.updateStatus = (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (status === 'completed') {
      return res.status(409).json({
        success: false,
        error: 'Generate the final invoice to complete this service.'
      });
    }
    const booking = db.getBookingById(id);
    const allowedNextStatuses = {
      assigned: ['accepted'],
      accepted: ['in_progress']
    };
    if (!booking || booking.providerId !== req.user.userId) {
      return res.status(404).json({ success: false, error: 'Assigned booking not found.' });
    }
    if (!(allowedNextStatuses[booking.status] || []).includes(status)) {
      return res.status(409).json({ success: false, error: 'This booking status transition is not available.' });
    }
    const updated = db.updateBookingStatus(id, status);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Booking not found.' });
    }
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.completeWithInvoice = (req, res) => {
  const booking = db.getBookingById(req.params.id);
  if (!booking || booking.providerId !== req.user.userId) {
    return res.status(404).json({ success: false, error: 'Assigned booking not found.' });
  }
  if (booking.status !== 'in_progress' || booking.invoice) {
    return res.status(409).json({ success: false, error: 'Only an in-progress service can receive its final invoice.' });
  }

  const items = req.body && req.body.items;
  if (!Array.isArray(items) || items.length > 20) {
    return res.status(400).json({ success: false, error: 'Provide up to 20 additional invoice items.' });
  }

  const additionalItems = [];
  for (const item of items) {
    const description = String(item && item.description || '').trim();
    const amount = Number(item && item.amount);
    const amountPaise = Math.round(amount * 100);
    if (!description || description.length > 80 || !Number.isFinite(amount) ||
        amount <= 0 || amount > 100000 || !Number.isSafeInteger(amountPaise) ||
        Math.abs(amount * 100 - amountPaise) > 1e-7) {
      return res.status(400).json({
        success: false,
        error: 'Each extra must have a description and a valid positive amount up to ₹100,000.'
      });
    }
    additionalItems.push({ description, amount: amountPaise / 100 });
  }

  const quotedAmount = Number(booking.quotedAmount ?? booking.totalAmount);
  const quotedPaise = Math.round(quotedAmount * 100);
  const finalPaise = quotedPaise +
    additionalItems.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  if (!Number.isFinite(quotedAmount) || quotedAmount <= 0 ||
      !Number.isSafeInteger(quotedPaise) || Math.abs(quotedAmount * 100 - quotedPaise) > 1e-7 ||
      !Number.isSafeInteger(finalPaise) || finalPaise > 100000000) {
    return res.status(400).json({ success: false, error: 'The final invoice amount is invalid or too high.' });
  }

  const updated = db.completeBookingWithInvoice(req.params.id, req.user.userId, additionalItems);
  if (!updated) {
    return res.status(409).json({ success: false, error: 'The invoice could not be generated for this booking.' });
  }
  return res.status(200).json({ success: true, data: updated });
};

exports.assignProvider = (req, res) => {
  try {
    const { id } = req.params;
    const updated = db.assignProvider(id, req.user.userId);
    if (!updated) {
      return res.status(409).json({ success: false, error: 'This request is no longer available to you.' });
    }
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.declineBooking = (req, res) => {
  const updated = db.declineBooking(req.params.id, req.user.userId);
  if (!updated) {
    return res.status(409).json({ success: false, error: 'This request is no longer available to you.' });
  }
  return res.status(200).json({ success: true, data: updated });
};

exports.cancelBooking = (req, res) => {
  const reason = String((req.body || {}).reason || '').trim();
  if (!reason) {
    return res.status(400).json({ success: false, error: 'A cancellation reason is required.' });
  }
  const existing = db.getBookingById(req.params.id);
  if (!existing) {
    return res.status(404).json({ success: false, error: 'Booking not found.' });
  }
  if (existing.customerId !== req.user.userId) {
    return res.status(403).json({ success: false, error: 'You cannot cancel another customer’s booking.' });
  }
  const updated = db.cancelBooking(req.params.id, req.user.userId, {
    reason,
    comments: String((req.body || {}).comments || '').trim()
  });
  if (!updated) {
    return res.status(409).json({ success: false, error: 'This booking cannot be cancelled.' });
  }
  return res.status(200).json({ success: true, data: updated });
};

exports.submitReview = (req, res) => {
  try {
    const review = db.addReview(req.params.id, {
      ...(req.body || {}),
      customerId: req.user.userId
    });
    if (!review) {
      return res.status(400).json({ success: false, error: 'Booking must be completed and unrated, with a 1–5 star rating.' });
    }
    return res.status(201).json({ success: true, data: review });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};
