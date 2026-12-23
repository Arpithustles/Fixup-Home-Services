/**
 * FIXUP HOME SERVICES PLATFORM — NODE.JS / EXPRESS REST API SERVER
 * Main Entry Point
 */

require('./config/loadEnv');

const express = require('express');
const cors = require('cors');
const path = require('path');

const serviceRoutes = require('./routes/serviceRoutes');
const providerRoutes = require('./routes/providerRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const authRoutes = require('./routes/authRoutes');
const paymentRoutes = require('./routes/paymentRoutes');

const app = express();
const PORT = process.env.PORT || 5000;
const PROJECT_ROOT = path.resolve(__dirname, '..');
const FRONTEND_ROOT = path.join(PROJECT_ROOT, 'frontend');

// Middleware
app.use(cors());
app.use(express.json());

// Request Logger
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.originalUrl}`);
  next();
});

// Mount Routes
app.use('/api/services', serviceRoutes);
app.use('/api/providers', providerRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/payments', paymentRoutes);

const staticOptions = {
  etag: true,
  setHeaders(res, filePath) {
    if (/\.(html|js|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
};

// Root web app
app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(PROJECT_ROOT, 'index.html'));
});

app.use('/frontend', express.static(FRONTEND_ROOT, staticOptions));
app.use(express.static(FRONTEND_ROOT, staticOptions));

// Health Endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ONLINE',
    service: 'Fixup Backend Engine',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// API Welcome
app.get('/api', (req, res) => {
  res.json({
    message: 'Welcome to Fixup REST API Server',
    endpoints: {
      services: '/api/services',
      providers: '/api/providers',
      providerSearch: '/api/providers/search?latitude=28.5355&longitude=77.391&radiusKm=5',
      bookings: '/api/bookings',
      emailVerification: '/api/auth/verification/send',
      demoQrCheckout: '/api/payments/demo/qr',
      demoPaymentConfirm: '/api/payments/demo/confirm/:intentId',
      adminMetrics: '/api/admin/metrics',
      health: '/api/health'
    }
  });
});

// Start Server
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`⚡ Fixup Backend Server running on http://localhost:${PORT}`);
    console.log(`📡 Ready for requests from User, Provider & Admin apps.`);
    console.log(`=======================================================`);
  });
}

module.exports = app;
