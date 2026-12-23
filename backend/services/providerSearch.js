const EARTH_RADIUS_KM = 6371;

function distanceKm(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  const radians = degrees => degrees * Math.PI / 180;
  const latitudeDelta = radians(toLatitude - fromLatitude);
  const longitudeDelta = radians(toLongitude - fromLongitude);
  const a = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(fromLatitude)) * Math.cos(radians(toLatitude)) *
    Math.sin(longitudeDelta / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearbyProviders(providers, { latitude, longitude, category, radiusKm, emergencyOnly = false }) {
  return providers
    .filter(provider =>
      provider.status === 'online' &&
      provider.kycStatus === 'verified' &&
      (!emergencyOnly || provider.emergencyProvider === true) &&
      Number.isFinite(Number(provider.latitude)) &&
      Number.isFinite(Number(provider.longitude)) &&
      (!category || String(provider.serviceCategory).toLowerCase() === category.toLowerCase())
    )
    .map(provider => ({
      ...provider,
      distanceKm: distanceKm(
        Number(latitude), Number(longitude),
        Number(provider.latitude), Number(provider.longitude)
      )
    }))
    .filter(provider => provider.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

module.exports = { findNearbyProviders, distanceKm };
