const db = require('../config/db');
const { findNearbyProviders } = require('../services/providerSearch');

function toPublicProfile(provider) {
  return {
    id: provider.id,
    name: provider.name,
    serviceCategory: provider.serviceCategory,
    experienceYears: provider.experienceYears,
    rating: provider.rating,
    reviewsCount: provider.reviewsCount,
    completedJobs: provider.completedJobs,
    status: provider.status,
    kycStatus: provider.kycStatus,
    emergencyProvider: provider.emergencyProvider === true,
    location: provider.location,
    latitude: provider.latitude,
    longitude: provider.longitude
  };
}

exports.getAllProviders = (req, res) => {
  try {
    const providers = db.getProviders().map(toPublicProfile);
    res.status(200).json({ success: true, count: providers.length, data: providers });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.getProviderReviews = (req, res) => {
  if (req.params.id !== req.user.userId) {
    return res.status(403).json({ success: false, error: 'You can only view your own customer feedback.' });
  }
  const reviews = (db.data.reviews || []).filter(review => review.providerId === req.params.id);
  return res.status(200).json({ success: true, count: reviews.length, data: reviews });
};

exports.getProviderDashboard = (req, res) => {
  if (req.params.id !== req.user.userId) {
    return res.status(403).json({ success: false, error: 'You can only view your own provider dashboard.' });
  }
  const provider = db.getProviderById(req.params.id);
  if (!provider) return res.status(404).json({ success: false, error: 'Provider not found.' });
  return res.status(200).json({
    success: true,
    data: {
      ...toPublicProfile(provider),
      earnings: provider.earnings || { total: 0, last7Days: 0, last30Days: 0, last6Months: 0, today: 0 },
      earningsToday: Number(provider.earningsToday) || 0
    }
  });
};

exports.searchNearbyProviders = (req, res) => {
  const latitude = Number(req.query.latitude);
  const longitude = Number(req.query.longitude);
  const radiusKm = Number(req.query.radiusKm);
  const allowedRadii = [2, 5, 10];
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      !allowedRadii.includes(radiusKm)) {
    return res.status(400).json({ success: false, error: 'Valid coordinates and a 2, 5, or 10 km radius are required.' });
  }

  const providers = findNearbyProviders(db.getProviders(), {
    latitude,
    longitude,
    radiusKm,
    category: req.query.category ? String(req.query.category).trim() : '',
    emergencyOnly: req.query.emergencyOnly === 'true'
  });
  const publicProviders = providers.map(provider => ({
    ...toPublicProfile(provider),
    distanceKm: provider.distanceKm
  }));
  return res.status(200).json({ success: true, count: publicProviders.length, data: publicProviders });
};

exports.registerProvider = (req, res) => {
  try {
    const { name, email, phone, serviceCategory, experienceYears, location, bio, latitude, longitude, emergencyProvider } = req.body;
    if (!name || !phone || !serviceCategory) {
      return res.status(400).json({ success: false, error: 'Name, phone, and serviceCategory are required.' });
    }
    const hasCoordinates = latitude !== undefined || longitude !== undefined;
    if (hasCoordinates &&
        (latitude === null || longitude === null ||
         !Number.isFinite(Number(latitude)) || Number(latitude) < -90 || Number(latitude) > 90 ||
         !Number.isFinite(Number(longitude)) || Number(longitude) < -180 || Number(longitude) > 180)) {
      return res.status(400).json({ success: false, error: 'Provide both valid latitude and longitude coordinates.' });
    }
    const created = db.addProvider({
      name,
      email: email || '',
      phone,
      serviceCategory,
      experienceYears: Number(experienceYears) || 1,
      location: location || 'Delhi NCR',
      bio: bio || 'Professional technician',
      emergencyProvider: emergencyProvider === true,
      ...(hasCoordinates ? { latitude: Number(latitude), longitude: Number(longitude) } : {})
    });
    res.status(201).json({ success: true, message: 'Registration submitted. KYC pending review.', data: created });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.updateDutyStatus = (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (id !== req.user.userId) {
      return res.status(403).json({ success: false, error: 'You can only change your own provider status.' });
    }
    if (!['online', 'offline'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Status must be online or offline.' });
    }
    const updated = db.updateProviderStatus(id, status);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Provider not found.' });
    }
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.updateEmergencyAvailability = (req, res) => {
  const { emergencyProvider } = req.body;
  if (req.params.id !== req.user.userId) {
    return res.status(403).json({ success: false, error: 'You can only change your own emergency availability.' });
  }
  if (typeof emergencyProvider !== 'boolean') {
    return res.status(400).json({ success: false, error: 'emergencyProvider must be a boolean.' });
  }
  const updated = db.updateProviderEmergencyAvailability(req.params.id, emergencyProvider);
  if (!updated) {
    return res.status(404).json({ success: false, error: 'Provider not found.' });
  }
  return res.status(200).json({ success: true, data: toPublicProfile(updated) });
};
