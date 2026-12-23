const express = require('express');
const router = express.Router();
const providerController = require('../controllers/providerController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

router.get('/', providerController.getAllProviders);
router.get('/search', providerController.searchNearbyProviders);
router.get('/:id/dashboard', authenticate, requireRole('SERVICE_PROVIDER'), providerController.getProviderDashboard);
router.get('/:id/reviews', authenticate, requireRole('SERVICE_PROVIDER'), providerController.getProviderReviews);
router.post('/register', providerController.registerProvider);
router.patch('/:id/duty', authenticate, requireRole('SERVICE_PROVIDER'), providerController.updateDutyStatus);
router.patch('/:id/emergency', authenticate, requireRole('SERVICE_PROVIDER'), providerController.updateEmergencyAvailability);

module.exports = router;
