# 🛠️ Fixup — On-Demand Home Services Platform

> **"Your Home Deserves the Best. Book Trusted Professionals."**  
> A modern, premium, minimalistic on-demand home services startup platform connecting urban households with certified, police-verified specialists.

---

## 🌟 Key Architecture & Highlights

Fixup is built as a complete commercial-grade web application featuring:
1. **Light & Dark Theme Engine:** Seamless switching with persistent storage and system preference detection across every page.
2. **Role-Aware Commercial Navbar:** Sticky navigation with dynamic authentication states for Customers, Service Providers, and Guests.
3. **Strict Role Exclusivity:** Separate Customer and Provider accounts. One person can register and use only one role per account.
4. **Email OTP Verification Flow:** Server-issued 6-digit codes with expiration and attempt limits, plus a local demo fallback. SMTP delivers real email when configured; development mode clearly labels and logs demo codes.
5. **5-Step Service Provider Registration Wizard:** Personal info, address, trade skills, government KYC documents, payout UPI ID, and review before OTP verification.
6. **Provider Business Dashboard:** 9 overview KPI cards, native HTML5 Canvas earnings analytics, Top 5 Loyal Customers, and a live **15-Day Recurring KYC Countdown Clock**.
7. **Customer Dashboard:** Booking status, provider contact details and map links, post-service payment, and customer ratings.
8. **Dynamic Pricing System:** Transparent breakdown including daytime base rates, **night surcharges (8:00 PM – 6:00 AM)**, 60-minute emergency rush fees, and 5% GST/platform trust fees.
9. **Dedicated Enterprise Admin Console:** Entirely separate portal (`frontend/admin/login.html`) with KPI telemetry, technician KYC approvals, and live dispatch control.
10. **Backend REST API:** Authenticated Express API for radius search, verification-email, emergency dispatch, reviews, and hosted sandbox-checkout endpoints.
11. **Nearby Provider Discovery:** OpenStreetMap/Leaflet map, browser location or draggable map pin, and verified-provider search within 2 km, 5 km, or 10 km.
12. **Itemized Service Invoices & Free Demo Checkout:** Providers add agreed material/tool costs when completing a job. Customers review the final bill and complete a clearly labelled, free simulated demo checkout — no payment gateway account or real UPI payment required.

---

## 📂 Project File & Directory Structure

```text
Fixup/
│
├── index.html                           # Commercial Landing Page
├── package.json                         # Railway start/build scripts
├── railway.json                         # Node API deployment and health check
├── .env.example                         # Environment configuration template
├── README.md                            # Complete Project Documentation
│
├── frontend/
│   ├── css/
│   │   ├── themes.css                   # Light & Dark mode variables & transitions
│   │   ├── global.css                   # Resets, typography, buttons, badges, modals, toasts
│   │   ├── navbar.css                   # Commercial sticky navbar, profile dropdowns & mobile drawer
│   │   ├── home.css                     # Landing page hero, search strip, cards & FAQs
│   │   ├── auth.css                     # Login, OTP screens & 5-step provider registration wizard
│   │   ├── customer.css                 # Customer dashboard & 5-step visual tracking timeline
│   │   ├── provider.css                 # Provider dashboard, 9 KPIs, duty switch, loyal customers
│   │   └── admin.css                    # Admin sidebar layout, tables & 15-day live KYC countdown badges
│   │
│   ├── js/
│   │   ├── theme.js                     # Light / Dark theme controller & localStorage persistence
│   │   ├── store.js                     # Persistent client store, 72h session security, pricing & KYC engine
│   │   ├── app.js                       # Universal navbar hydration, auth-aware menus & toasts
│   │   ├── auth.js                      # Login, Customer & Provider registration + OTP verification
│   │   ├── booking.js                   # Request a Service, emergency rush & dynamic night pricing
│   │   ├── customer.js                  # Customer dashboard metrics & active 5-step order tracker
│   │   ├── provider.js                  # Provider 9 KPIs, native canvas analytics, duty toggle & payout
│   │   └── admin.js                     # Admin dashboard metrics, live dispatch & 15-day KYC countdown
│   │
│   ├── pages/
│   │   ├── services.html                # Full service catalog with category filtering & search
│   │   ├── service-details.html         # Individual service view with included tasks & add-ons
│   │   ├── how-it-works.html            # Customer and provider workflows & trust framework
│   │   ├── reviews.html                 # Verified homeowner reviews & rating statistics
│   │   ├── contact.html                 # 24/7 helpline, WhatsApp concierge, and inquiry form
│   │   ├── login.html                   # Dedicated login with role selector (Customer vs Pro)
│   │   ├── customer-register.html       # Customer registration with email OTP verification
│   │   ├── provider-register.html       # 5-step provider onboarding wizard with KYC & OTP
│   │   ├── forgot-password.html         # Password recovery with OTP verification
│   │   ├── emergency.html               # 60-Minute rapid rush emergency dispatch
│   │   └── request-service.html         # Service booking with dynamic night charges & add-ons
│   │
│   ├── customer/
│   │   ├── dashboard.html               # Customer overview, active bookings & 5-step timeline
│   │   ├── bookings.html                # Booking management & rating submissions
│   │   ├── payment.html                 # Payment page for completed service bookings
│   │   ├── profile.html                 # Personal profile & saved addresses
│   │   └── settings.html                # Password changes & dispatch notification settings
│   │
│   ├── provider/
│   │   ├── dashboard.html               # 9 KPIs, duty switch, canvas chart & 15-day KYC countdown
│   │   ├── assigned-jobs.html           # Active jobs and service completion status
│   │   ├── pending-jobs.html            # Incoming job radar leads with 85% pro split & accept/decline
│   │   ├── earnings.html                # Paid-service ledger & demo UPI payouts
│   │   ├── service-history.html         # Historical completed jobs & customer feedback
│   │   └── profile.html                 # Professional trade profile & verified KYC credentials
│   │
│   └── admin/
│       ├── login.html                   # Dedicated administrative login (admin / admin123)
│       ├── dashboard.html               # 12 overview metrics, 15-day KYC audit table, live dispatch
│       ├── providers.html               # Provider KYC review & suspension controls
│       ├── customers.html               # Verified customer directory & address logs
│       ├── bookings.html                # Dispatch board with emergency filter & pro reassignment
│       └── settings.html                # Dynamic night charges & emergency surcharge configuration
│
├── backend/
│   ├── server.js                        # Express REST API Server
│   ├── server-native.js                 # Deprecated launcher alias for the authenticated Express server
│   ├── config/db.js                     # Persistent JSON database layer
│   ├── controllers/                     # Service, Provider, Booking & Admin controllers
│   ├── routes/                          # Express route modules
│   ├── middleware/authMiddleware.js     # 72-hour session expiration & role-based access control
│   ├── services/emailService.js         # SMTP email dispatcher with dev logger fallback
│   └── data/store.json                  # Persistent backend JSON data store
│
└── database/
    └── store.json                       # Seed database state
```

---

## 🔑 Initial Demo Credentials

For the complete spreadsheet-friendly list of demo users, see [DEMO_CREDENTIALS.csv](DEMO_CREDENTIALS.csv). These are shared demo passwords, not production credentials.

| Role | Username / Identifier | Password | Access Portal |
|---|---|---|---|
| **Customer** | `priya_verma` | `priya123` | [Customer Login](frontend/pages/login.html) |
| **Customer** | `aman_mehra` | `aman123` | [Customer Login](frontend/pages/login.html) |
| **Service Provider** | `rajesh_sharma` | `rajesh123` | [Provider Desk](frontend/pages/login.html) |
| **Service Provider** | `vikram_plumb` | `vikram123` | [Provider Desk](frontend/pages/login.html) |
| **Administrator** | `admin` | `admin123` | [Admin Console](frontend/admin/login.html) |

---

## ⚡ How to Run the Application

### 1. Direct Browser Usage
Open [index.html](index.html) in a browser or use VS Code Live Server. The browser demo persists accounts and bookings through `FixupStore`. Map tiles require an internet connection; browser location permission is optional. Shared invoices and the simulated demo checkout require the authenticated Express backend.

### 2. Running with Node.js Server
Open your terminal in `backend/`:
```bash
# Express server (required for shared API-backed bookings)
npm install
node server.js
```
The app and REST API will run at `http://localhost:5000` (the booking page is `/frontend/pages/request-service.html`). Use Node.js 18 or later. `server-native.js` is now only a compatibility launcher for this same authenticated Express app. To send real verification emails, configure SMTP values in `.env` (see [.env.example](.env.example)). Without SMTP, non-production mode logs and displays a clearly marked demo OTP; production mode refuses to claim an email was sent without SMTP.

### 3. Railway deployment
The root `railway.json` starts the Express server, which serves both the frontend and authenticated API. Keep the service root directory at the repository root. Set `NODE_ENV=production`, `APP_BASE_URL` to the public Railway origin, and a strong stable `SESSION_SECRET`; attach a Railway volume mounted at `/data` with `DATA_DIR=/data`, or JSON-backed bookings are lost when the container filesystem is replaced. The health check is `/api/health`.

For a one-time seed of an empty `/data` volume, set `SEED_DATABASE_FROM_REPO=true` and redeploy. The server copies the repository's `backend/data/store.json` to `/data/store.json` only when `/data/store.json` does not already exist. To replace existing persistent volume data from the repository intentionally, set `FORCE_DATABASE_SEED=true` for one redeploy, then remove that variable after startup. A force seed overwrites live `/data/store.json`, so back up any needed bookings or accounts first.

The browser demo can still sign in locally if the API is unavailable, but it clearly reports that cross-device synchronization is off. For cross-device booking dispatch, both customer and provider accounts must sign in while the API is available. Demo credentials are for testing only; do not use them for real users or production access.

Bookings do not require payment upfront. When a provider completes a job, they review the quoted service charge, add any agreed material/tool costs, and generate the final itemized invoice. The customer can then open My Bookings, review the same invoice, and complete the clearly labelled **Fixup Demo Checkout** — a free simulation with a non-payable demo QR graphic. No payment gateway account, bank, or UPI app is contacted, and no real money moves. The backend validates booking ownership, completion status, and exact invoice amount before marking a booking paid or crediting provider earnings.

The legacy Razorpay-shaped mock routes (`/api/payments/razorpay/*`) remain preserved for compatibility and testing, and are not used by the default customer checkout.

---

© 2026 Fixup Technologies Private Limited. All rights reserved.
