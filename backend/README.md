# Fixup REST API Backend

Production-ready Node.js and Express REST API backend for the **Fixup** Home Services Platform. Supports all three client modules:
1. **User Module** (Service discovery, booking lifecycle, price estimator)
2. **Provider Desk** (Job alerts, duty toggles, execution tracker, payouts)
3. **Admin & Dev Console** (Dispatch board, KYC verification desk, telemetrics)

---

## 🚀 Quick Start

### 1. Install Dependencies
Open your terminal in the `backend/` directory:
```bash
npm install
```

### 2. Start the Server
```bash
npm start
```
The server will boot on `http://localhost:5000`.

For auto-reloading development mode:
```bash
npm run dev
```

---

## 📡 REST API Reference

### 🛠️ Services Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/services` | Retrieve list of all available household services |
| `POST` | `/api/services` | Add a new service offering to the catalog |
| `PATCH` | `/api/services/:id/price` | Update base price tariff for a service |

### 👷 Providers Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/providers` | List all registered service technicians |
| `GET` | `/api/providers/search?latitude=28.5355&longitude=77.391&radiusKm=5&category=Plumbing` | Find online, verified providers in a 2, 5, or 10 km radius, nearest first |
| `POST` | `/api/providers/register` | Register a new service professional (KYC Pending) |
| `PATCH` | `/api/providers/:id/duty` | Toggle duty status (`online` / `offline`) |

### 📅 Bookings & Dispatch Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/bookings` | List all active and historical bookings |
| `POST` | `/api/bookings` | Create a new service request / booking |
| `PATCH` | `/api/bookings/:id/status` | Update booking status (`pending`, `assigned`, `enroute`, `in_progress`, `completed`) |
| `PATCH` | `/api/bookings/:id/assign` | Reassign a technician to a booking |
| `POST` | `/api/bookings/:id/review` | Submit a 1–5 star review for a completed, unrated booking |

### ✉️ Email Verification & Cashfree Sandbox Checkout
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/verification/send` | Send a short-lived email verification code |
| `POST` | `/api/auth/verification/verify` | Verify a code (maximum three attempts) |
| `POST` | `/api/payments/cashfree/create` | Create or resume a Cashfree Sandbox order for a completed invoice |
| `POST` | `/api/payments/cashfree/verify` | Verify order and payment status directly with Cashfree |
| `POST` | `/api/payments/cashfree/webhook` | Receive payment events after validating the Cashfree signature |

For SMTP delivery, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and optionally `SMTP_FROM` in the environment. Unconfigured non-production mode logs a demo OTP and returns it for the local demo; production mode fails instead of pretending an email was sent.

For Cashfree Sandbox checkout, set `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_API_VERSION`, and the public HTTPS `APP_BASE_URL` in Railway's service variables. Register `https://<your-public-domain>/api/payments/cashfree/webhook` as the payment-success webhook URL in Cashfree. Keep credentials server-side and never commit populated `.env` values. Cashfree's hosted checkout is UPI-only; the backend verifies the final amount and payment status before recording payment or provider earnings.

### ⚡ Admin & Telemetrics Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/admin/metrics` | Real-time Gross Merchandise Value (GMV), 15% platform take-rate, active dispatches |
| `PATCH` | `/api/admin/providers/:id/kyc` | Verify (`verified`) or reject (`rejected`) provider KYC |
| `GET` | `/api/health` | Healthcheck and server uptime |

---

## 🔒 Architecture & Data Persistence
- Pre-seeded with initial verified professionals, electrical and plumbing categories, and active bookings located in `data/initialData.json`.
- Automatically persists state changes to `data/store.json`.
- Zero database setup required: lightweight, fast, and self-contained.
- The frontend and REST API both seed provider coordinates and public review examples. Customer bookings reveal assigned-provider contact details after matching.
- Run `npm test` for provider-distance and payment lifecycle tests.
