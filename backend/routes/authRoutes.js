const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

router.post('/login', authController.login);
router.post('/register', authController.register);
router.post('/verification/send', authController.sendVerificationCode);
router.post('/verification/verify', authController.verifyCode);

module.exports = router;
