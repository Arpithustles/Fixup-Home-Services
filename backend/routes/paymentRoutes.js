const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

router.post('/razorpay/create', authenticate, requireRole('CUSTOMER'), paymentController.createRazorpayPayment);
router.get('/razorpay/return', paymentController.handleRazorpayReturn);
router.get('/razorpay/verify', authenticate, requireRole('CUSTOMER'), paymentController.verifyRazorpayPayment);

module.exports = router;
