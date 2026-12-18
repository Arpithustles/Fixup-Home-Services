const crypto = require('crypto');
const emailService = require('../services/emailService');

const verificationCodes = new Map();
const CODE_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 3;

exports.sendVerificationCode = async (req, res) => {
  const { email, role } = req.body;
  const recipient = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || !['customer', 'provider'].includes(role)) {
    return res.status(400).json({ success: false, error: 'A valid email and account role are required.' });
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  try {
    const delivery = await emailService.sendRegistrationOtp(recipient, code, role);
    verificationCodes.set(recipient, { code, expiresAt: Date.now() + CODE_TTL_MS, attempts: 0 });
    const response = { success: true, mode: delivery.mode || 'SMTP' };
    if (delivery.mode === 'DEV_LOGGED' && process.env.NODE_ENV !== 'production') {
      response.demoCode = code;
    }
    return res.status(200).json(response);
  } catch (error) {
    console.error('Verification email delivery failed:', error.message);
    return res.status(502).json({ success: false, error: 'Verification email could not be delivered. Check SMTP configuration and try again.' });
  }
};

exports.verifyCode = (req, res) => {
  const recipient = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').trim();
  const record = verificationCodes.get(recipient);
  if (!record || Date.now() > record.expiresAt) {
    verificationCodes.delete(recipient);
    return res.status(400).json({ success: false, error: 'Verification code is missing or expired. Request a new code.' });
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    verificationCodes.delete(recipient);
    return res.status(429).json({ success: false, error: 'Maximum verification attempts exceeded. Request a new code.' });
  }
  record.attempts += 1;
  if (record.code !== code) {
    return res.status(400).json({ success: false, error: 'Incorrect verification code.' });
  }

  verificationCodes.delete(recipient);
  return res.status(200).json({ success: true, message: 'Email successfully verified.' });
};
