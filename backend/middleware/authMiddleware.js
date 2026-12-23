/**
 * FIXUP BACKEND AUTHENTICATION & ROLE-BASED ACCESS CONTROL MIDDLEWARE
 * Enforces 72-hour session expiration and strict role exclusivity.
 */

const crypto = require('crypto');

const MAX_SESSION_AGE_MS = 72 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function createSessionToken(user) {
  const issuedAt = Date.now();
  const payload = Buffer.from(JSON.stringify({
    userId: user.userId,
    username: user.username,
    role: user.role,
    issuedAt,
    expiresAt: issuedAt + MAX_SESSION_AGE_MS
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifySessionToken(token) {
  const [payload, signature, extra] = String(token || '').split('.');
  if (!payload || !signature || extra) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(providedBuffer, expectedBuffer)) return null;

  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!decoded.userId || !['CUSTOMER', 'SERVICE_PROVIDER'].includes(decoded.role) ||
      !Number.isFinite(decoded.expiresAt) || Date.now() >= decoded.expiresAt) return null;
  return decoded;
}

module.exports = {
  createSessionToken,
  authenticate: (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    try {
      const token = authHeader.split(' ')[1];
      const decoded = verifySessionToken(token);
      if (!decoded) return res.status(401).json({ success: false, error: 'Invalid or expired session. Please sign in again.' });
      req.user = decoded;
      return next();
    } catch (err) {
      return res.status(401).json({ success: false, error: 'Invalid session token.' });
    }
  },

  requireRole: (role) => {
    return (req, res, next) => {
      if (!req.user || req.user.role !== role) {
        return res.status(403).json({
          success: false,
          error: `Access forbidden. This resource requires the ${role} role.`
        });
      }
      next();
    };
  },

  requireAdmin: (req, res, next) => {
    const adminHeader = req.headers['x-admin-key'];
    const validKey = process.env.ADMIN_KEY;

    if (!validKey || adminHeader !== validKey) {
      return res.status(403).json({ success: false, error: 'Administrative privilege required.' });
    }
    next();
  }
};
