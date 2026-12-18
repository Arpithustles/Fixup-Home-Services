const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');

router.post('/razorpay/create', paymentController.createRazorpayPayment);
router.get('/razorpay/return', paymentController.handleRazorpayReturn);
router.get('/razorpay/verify', paymentController.verifyRazorpayPayment);

module.exports = router;
