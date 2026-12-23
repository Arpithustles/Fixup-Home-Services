const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

router.post('/razorpay/create', authenticate, requireRole('CUSTOMER'), paymentController.createRazorpayPayment);
router.get('/razorpay/return', paymentController.handleRazorpayReturn);
router.get('/razorpay/verify', authenticate, requireRole('CUSTOMER'), paymentController.verifyRazorpayPayment);
router.post('/cashfree/create', authenticate, requireRole('CUSTOMER'), paymentController.createCashfreeOrder);
router.post('/cashfree/verify', authenticate, requireRole('CUSTOMER'), paymentController.verifyCashfreePayment);
router.post('/cashfree/webhook', paymentController.handleCashfreeWebhook);

module.exports = router;
