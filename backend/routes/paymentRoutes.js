const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

router.post('/razorpay/create', authenticate, requireRole('CUSTOMER'), paymentController.createRazorpayPayment);
router.get('/razorpay/return', paymentController.handleRazorpayReturn);
router.get('/razorpay/verify', authenticate, requireRole('CUSTOMER'), paymentController.verifyRazorpayPayment);
router.post('/demo/qr', authenticate, requireRole('CUSTOMER'), paymentController.createDemoQrPayment);
router.post('/demo/confirm/:intentId', authenticate, requireRole('CUSTOMER'), paymentController.confirmDemoQrPayment);

module.exports = router;
