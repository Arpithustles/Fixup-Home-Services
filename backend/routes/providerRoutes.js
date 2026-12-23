const express = require('express');
const router = express.Router();
const providerController = require('../controllers/providerController');

router.get('/', providerController.getAllProviders);
router.get('/search', providerController.searchNearbyProviders);
router.post('/register', providerController.registerProvider);
router.patch('/:id/duty', providerController.updateDutyStatus);
router.patch('/:id/emergency', providerController.updateEmergencyAvailability);

module.exports = router;
