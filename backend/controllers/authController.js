const crypto = require('crypto');
const emailService = require('../services/emailService');
const db = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');
const passwordService = require('../services/passwordService');

const verificationCodes = new Map();
const verifiedEmails = new Map();
const CODE_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 3;

exports.login = (req, res) => {
  const role = String(req.body.role || '').toUpperCase();
  const identifier = String(req.body.identifier || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!identifier || !password || !['CUSTOMER', 'SERVICE_PROVIDER'].includes(role)) {
    return res.status(400).json({ success: false, error: 'A valid account role, username, and password are required.' });
  }

  const accounts = role === 'CUSTOMER' ? db.getCustomers() : db.getProviders();
  const account = accounts.find(user =>
    String(user.username || '').toLowerCase() === identifier ||
    String(user.email || '').toLowerCase() === identifier
  );
  if (!account || !account.passwordHash || !passwordService.verifyPassword(password, account.passwordHash)) {
    return res.status(401).json({ success: false, error: 'Invalid username or password.' });
  }
  if (!passwordService.isPasswordHash(account.passwordHash)) {
    account.passwordHash = passwordService.hashPassword(password);
    db.save();
  }

  const user = {
    userId: account.id,
    username: account.username,
    role,
    name: account.name,
    email: account.email || '',
    phone: account.phone || ''
  };
  return res.status(200).json({
    success: true,
    data: {
      token: authMiddleware.createSessionToken(user),
      user
    }
  });
};

exports.register = (req, res) => {
  const role = String(req.body.role || '').toUpperCase();
  const account = req.body.account || {};
  const password = String(account.password || '');
  const email = String(account.email || '').trim().toLowerCase();
  const username = String(account.username || '').trim().toLowerCase();
  const verified = verifiedEmails.get(email);

  if (!['CUSTOMER', 'SERVICE_PROVIDER'].includes(role) || !email || !username ||
      !verified || verified.role !== (role === 'CUSTOMER' ? 'customer' : 'provider') ||
      Date.now() >= verified.expiresAt) {
    verifiedEmails.delete(email);
    return res.status(403).json({ success: false, error: 'Verify this email before creating an account.' });
  }
  if (!password || password.length > 1024 || !account.name || !account.phone) {
    return res.status(400).json({ success: false, error: 'Name, phone, username, email, and password are required.' });
  }
  if (role === 'SERVICE_PROVIDER' &&
      (!account.serviceCategory || !account.city || !account.areasServed)) {
    return res.status(400).json({ success: false, error: 'Provider trade, city, and service area are required.' });
  }
  if (account.latitude !== undefined || account.longitude !== undefined) {
    if (account.latitude === undefined || account.longitude === undefined ||
        !Number.isFinite(Number(account.latitude)) || Number(account.latitude) < -90 || Number(account.latitude) > 90 ||
        !Number.isFinite(Number(account.longitude)) || Number(account.longitude) < -180 || Number(account.longitude) > 180) {
      return res.status(400).json({ success: false, error: 'Provide both valid service-location coordinates.' });
    }
  }
  if ([...db.getCustomers(), ...db.getProviders()].some(user =>
    String(user.email || '').toLowerCase() === email ||
    String(user.username || '').toLowerCase() === username
  )) {
    return res.status(409).json({ success: false, error: 'This email or username is already registered.' });
  }

  const created = role === 'CUSTOMER'
    ? db.addCustomer({
      username,
      passwordHash: passwordService.hashPassword(password),
      name: String(account.name).trim(),
      email,
      phone: String(account.phone).trim(),
      dob: account.dob || '',
      address: account.address || '',
      city: account.city || '',
      pincode: account.pincode || '',
      isVerified: true
    })
    : db.addProvider({
      username,
      passwordHash: passwordService.hashPassword(password),
      name: String(account.name).trim(),
      email,
      phone: String(account.phone).trim(),
      serviceCategory: String(account.serviceCategory || '').trim(),
      experienceYears: Number(account.experienceYears) || 1,
      location: account.location || '',
      city: account.city || '',
      state: account.state || '',
      pincode: account.pincode || '',
      areasServed: account.areasServed || '',
      bio: account.serviceDescription || '',
      payoutDetails: account.payoutDetails || {},
      emergencyProvider: account.emergencyProvider === true,
      ...(account.latitude !== undefined && account.longitude !== undefined
        ? { latitude: Number(account.latitude), longitude: Number(account.longitude) }
        : {})
    });

  verifiedEmails.delete(email);
  const sessionUser = {
    userId: created.id,
    username: created.username,
    role,
    name: created.name,
    email: created.email,
    phone: created.phone
  };
  const safeProfile = role === 'CUSTOMER'
    ? {
      id: created.id,
      name: created.name,
      email: created.email,
      phone: created.phone,
      address: created.address,
      city: created.city,
      pincode: created.pincode
    }
    : {
      id: created.id,
      name: created.name,
      email: created.email,
      phone: created.phone,
      serviceCategory: created.serviceCategory,
      experienceYears: created.experienceYears,
      city: created.city,
      location: created.location,
      areasServed: created.areasServed,
      status: created.status,
      kycStatus: created.kycStatus,
      emergencyProvider: created.emergencyProvider,
      rating: created.rating,
      reviewsCount: created.reviewsCount,
      completedJobs: created.completedJobs,
      earnings: created.earnings
    };
  return res.status(201).json({
    success: true,
    data: {
      user: sessionUser,
      profile: safeProfile,
      token: authMiddleware.createSessionToken(sessionUser)
    }
  });
};

exports.sendVerificationCode = async (req, res) => {
  const { email, role } = req.body;
  const recipient = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || !['customer', 'provider'].includes(role)) {
    return res.status(400).json({ success: false, error: 'A valid email and account role are required.' });
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  try {
    const delivery = await emailService.sendRegistrationOtp(recipient, code, role);
    verificationCodes.set(recipient, { code, role, expiresAt: Date.now() + CODE_TTL_MS, attempts: 0 });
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
  verifiedEmails.set(recipient, {
    role: record.role,
    expiresAt: Date.now() + CODE_TTL_MS
  });
  return res.status(200).json({ success: true, message: 'Email successfully verified.' });
};
