const db = require('../config/db');
const { findNearbyProviders } = require('../services/providerSearch');
const emailService = require('../services/emailService');

exports.getAllBookings = (req, res) => {
  try {
    const bookings = db.getBookings();
    res.status(200).json({ success: true, count: bookings.length, data: bookings });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.createBooking = async (req, res) => {
  try {
    const { customerName, customerEmail, customerPhone, customerAddress, serviceId, serviceName, category, date, timeSlot, isEmergency, totalAmount, notes, latitude, longitude, radiusKm } = req.body;

    if (!customerName || !customerPhone || !customerAddress || !serviceName) {
      return res.status(400).json({ success: false, error: 'Customer contact, address, and service details are required.' });
    }

    // Auto match available online provider if not supplied
    const hasCoordinates = Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude));
    const emergencyRequest = isEmergency === true;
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
      customerName,
      customerEmail: customerEmail || '',
      customerPhone,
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
    if (customerEmail) {
      try {
        await emailService.sendBookingConfirmation(customerEmail, booking);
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
    const updated = db.updateBookingStatus(id, status);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Booking not found.' });
    }
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.assignProvider = (req, res) => {
  try {
    const { id } = req.params;
    const { providerId } = req.body;
    const updated = db.assignProvider(id, providerId);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Booking or Provider not found.' });
    }
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.submitReview = (req, res) => {
  try {
    const review = db.addReview(req.params.id, req.body || {});
    if (!review) {
      return res.status(400).json({ success: false, error: 'Booking must be completed and unrated, with a 1–5 star rating.' });
    }
    return res.status(201).json({ success: true, data: review });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};
