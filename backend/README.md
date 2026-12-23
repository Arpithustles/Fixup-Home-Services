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

### ✉️ Email Verification & Free Demo Checkout
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/verification/send` | Send a short-lived email verification code |
| `POST` | `/api/auth/verification/verify` | Verify a code (maximum three attempts) |
| `POST` | `/api/payments/demo/qr` | Create or reuse a simulated demo checkout request for a completed invoice |
| `POST` | `/api/payments/demo/confirm/:intentId` | Record a simulated demo payment after verifying ownership and invoice amount |

For SMTP delivery, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and optionally `SMTP_FROM` in the environment. Unconfigured non-production mode logs a demo OTP and returns it for the local demo; production mode fails instead of pretending an email was sent.

The default customer checkout is a free, clearly labelled simulation using a non-scannable demo SVG graphic — no payment gateway account, credentials, or real UPI payment are required. The backend verifies booking ownership, completion status, and exact invoice amount before recording payment or crediting provider earnings. Legacy Razorpay-shaped mock routes (`/api/payments/razorpay/*`) remain preserved for compatibility and testing.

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
