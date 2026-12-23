const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { requireAdmin } = require('../middleware/authMiddleware');

router.get('/metrics', requireAdmin, adminController.getMetrics);
router.patch('/providers/:id/kyc', requireAdmin, adminController.updateProviderKyc);

module.exports = router;
