const express = require('express');
const router = express.Router();
const serviceController = require('../controllers/serviceController');
const { requireAdmin } = require('../middleware/authMiddleware');

router.get('/', serviceController.getAllServices);
router.post('/', requireAdmin, serviceController.addService);
router.patch('/:id/price', requireAdmin, serviceController.updateServicePrice);

module.exports = router;
