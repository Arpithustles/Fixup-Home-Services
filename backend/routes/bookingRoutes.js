const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/bookingController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

router.get('/', authenticate, bookingController.getAllBookings);
router.post('/', authenticate, requireRole('CUSTOMER'), bookingController.createBooking);
router.post('/:id/review', authenticate, requireRole('CUSTOMER'), bookingController.submitReview);
router.patch('/:id/cancel', authenticate, requireRole('CUSTOMER'), bookingController.cancelBooking);
router.post('/:id/invoice', authenticate, requireRole('SERVICE_PROVIDER'), bookingController.completeWithInvoice);
router.patch('/:id/status', authenticate, requireRole('SERVICE_PROVIDER'), bookingController.updateStatus);
router.patch('/:id/assign', authenticate, requireRole('SERVICE_PROVIDER'), bookingController.assignProvider);
router.patch('/:id/decline', authenticate, requireRole('SERVICE_PROVIDER'), bookingController.declineBooking);

module.exports = router;
