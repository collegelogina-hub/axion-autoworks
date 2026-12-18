# Axion Autoworks — Garage Booking & Operations Platform

A full-stack vehicle washing, detailing, servicing, and repair booking platform built with **React + TypeScript + Tailwind CSS** and **Django + Django REST Framework + Django Channels**.

---

## Project Folder Structure

```text
new garage/
├── backend/
│   ├── config/                # Django settings, ASGI/WSGI, root URLs
│   ├── apps/
│   │   ├── accounts/          # Custom User, CustomerProfile, Staff, JWT Auth, RBAC, create_owner
│   │   ├── operations/        # BusinessSettings, ServiceBay, BlockedSlot, Review, AuditLog
│   │   ├── catalog/           # VehicleType, ServiceCategory, Service, ServiceAddOn, Recommender, seed_garage
│   │   ├── bookings/          # Vehicle, Booking, BookingService, BookingActivity, Availability, WS Consumers
│   │   ├── billing/           # Payment, Invoice, Razorpay-ready backend adapter
│   │   └── notifications/     # Notification log, Email dispatcher, WhatsApp-ready interface
│   ├── .env.example
│   ├── Dockerfile
│   ├── manage.py
│   └── requirements.txt
├── frontend/
│   ├── public/images/         # Studio automotive photography assets
│   ├── src/
│   │   ├── api/               # Fetch API wrapper with JWT refresh + WS URL builder
│   │   ├── components/        # Navbar, Footer, StickyMobileCTA, BeforeAfterSlider, StatusBadge
│   │   ├── context/           # AuthContext, SettingsContext
│   │   ├── pages/
│   │   │   ├── public/        # HomePage, ServicesPage, AdvisorPage, BookPage, TrackBookingPage, LoginPage
│   │   │   ├── customer/      # CustomerDashboardPage
│   │   │   └── owner/         # OwnerDashboardPage, CalendarTab, CatalogTab, SettingsTab, BookingModal
│   │   ├── test/              # Vitest + React Testing Library suite
│   │   └── types/             # TypeScript API interfaces
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── vite.config.ts
├── docker-compose.yml
└── README.md
```

---

## Local Setup Instructions

### 1. Backend (Django + Daphne ASGI)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

python manage.py migrate
python manage.py seed_garage
```

Create your secure Owner account (never hardcoded):

```bash
python manage.py create_owner --email "owner@yourgarage.com" --password "YourStrongPassword123!" --name "Garage Director"
```

Start the ASGI server (supports HTTP + WebSockets):

```bash
daphne -b 127.0.0.1 -p 8000 config.asgi:application
```

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api`, `/media`, and `/ws` directly to `127.0.0.1:8000`.

---

## API Documentation (`/api/v1/`)

### Public Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/settings/public/` | Garage branding, hours, tax %, enabled payment methods, gateway flags |
| `GET` | `/reviews/` | Published customer reviews |
| `GET` | `/catalog/vehicle-types/` | Active vehicle types |
| `GET` | `/catalog/categories/` | Active service categories with service counts |
| `GET` | `/catalog/services/` | Filterable services (`?category=`, `?vehicle_type=`, `?search=`, `?popular=`) |
| `POST` | `/catalog/recommendations/` | Rule-based service recommendations + non-diagnostic disclaimer |
| `GET` | `/bookings/availability/` | Live slots (`?date=YYYY-MM-DD&duration=60&vehicle_type=car`) |
| `POST` | `/bookings/` | Atomic booking creation with server-side price/tax & double-booking prevention |
| `POST` | `/bookings/track/` | Guest-safe tracking (`booking_reference` + `verification_contact`) |

### Authentication & Customer Portal
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/auth/register/` | Customer registration (returns JWT access + refresh) |
| `POST` | `/auth/login/` | Email/username login (rate-limited) |
| `POST` | `/auth/refresh/` | Rotate refresh token |
| `POST` | `/auth/logout/` | Blacklist refresh token |
| `GET/PATCH` | `/auth/me/` | View/update current user & `CustomerProfile` |
| `GET` | `/customer/bookings/` | List customer's own bookings |
| `GET` | `/customer/bookings/{ref}/` | Customer booking detail (object-level authorized) |
| `POST` | `/customer/bookings/{ref}/cancel/` | Cancel own booking |
| `POST` | `/customer/bookings/{ref}/request-reschedule/` | Submit reschedule request |
| `CRUD` | `/customer/vehicles/` | Manage customer's saved vehicles |
| `GET` | `/customer/reminders/` | Maintenance interval reminders |
| `GET` | `/customer/invoices/{ref}/` | Retrieve/generate tax invoice |
| `GET` | `/customer/invoices/{ref}/pdf/` | Download branded PDF tax invoice (JWT protected) |
| `GET` | `/invoices/secure/{invoice_number}/pdf/?token=...` | Cryptographic token-verified PDF invoice for WhatsApp delivery |
| `GET` | `/offers/` | Backend-validated available, qualified, redeemed & expired offers |
| `GET` | `/customer/credits/` | Customer loyalty wallet balance & immutable credit ledger |
| `POST` | `/bookings/checkout-preview/` | Server-side calculation of offer discount, credit cap, tax & total |

### Owner / Staff Console (RBAC Protected)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/admin/overview/` | Real DB KPIs (today's bookings, pending, in-service, revenue, open bays) |
| `GET` | `/admin/bookings/` | Filterable bookings (`?status=`, `?date=`, `?date_from=`, `?date_to=`, `?service_id=`, `?search=`) |
| `GET` | `/admin/bookings/{id}/` | Full booking details, items, payments, invoice, WhatsApp logs & activity log |
| `POST` | `/admin/bookings/{id}/transition/` | Validated state transition (`accept`, `reject`, `reschedule`, `cancel`, `arrive`, `start`, `complete`) |
| `POST` | `/admin/bookings/{id}/notes/` | Update internal garage notes |
| `POST` | `/admin/bookings/{id}/payment/` | Mark payment `PAID` / `PENDING` / `REFUNDED`, settle credits & generate invoice |
| `POST` | `/admin/bookings/{id}/send-whatsapp-invoice/` | Dispatch PDF invoice via WhatsApp Cloud API |
| `POST` | `/admin/whatsapp-logs/{log_id}/retry/` | Retry failed WhatsApp invoice delivery |
| `POST` | `/admin/invoices/{ref}/adjust/` | Record post-finalization credit note/refund adjustment |
| `CRUD` | `/admin/offers/`, `/admin/offers/stats/` | Owner-only Marketing Offers CRUD & redemption stats |
| `GET/PATCH` | `/admin/loyalty-config/` | Configure loyalty earn/burn/expiry rules |
| `POST` | `/admin/credits/adjust/` | Owner-only audited manual credit adjustment |
| `CRUD` | `/admin/services/`, `/admin/categories/`, `/admin/addons/`, `/admin/vehicle-types/` | Full catalogue management |
| `CRUD` | `/admin/bays/`, `/admin/blocked-slots/`, `/admin/reviews/` | Operations & schedule blocks |
| `GET/PATCH` | `/admin/settings/` | Update `BusinessSettings` |
| `CRUD` | `/auth/staff/` | Owner-only staff account management |
| `GET` | `/admin/notifications/`, `/admin/audit-logs/` | Notification dispatch history & audit logs |

### Payments & WebSockets
- `POST /payments/create-intent/` — Initiates Razorpay order when configured (returns HTTP `503` if gateway credentials are unset).
- `POST /payments/verify/` — Server-side HMAC-SHA256 signature verification & idempotency guard.
- `WS /ws/owner/bookings/?token=<JWT>` — Real-time booking creation & update stream for garage staff.
- `WS /ws/customer/bookings/{ref}/?contact=<phone_or_email>` — Real-time booking progress stream for verified customers.

---

## Production Deployment (`docker-compose.yml`)

1. Copy `backend/.env.example` to `backend/.env` and set strong `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, SMTP email credentials, and optional Razorpay/WhatsApp keys.
2. Update PostgreSQL password in `docker-compose.yml` / `.env`.
3. Run:
   ```bash
   docker compose up -d --build
   docker compose exec backend python manage.py create_owner --email "owner@domain.com" --password "..."
   ```
4. Place a TLS-terminating reverse proxy (Caddy/Traefik/Cloudflare/ALB) in front of port `80` for HTTPS/WSS.

---

## Security Controls & Documented Limitations

- **RBAC & Object Isolation:** Owner endpoints verify `OWNER`/`MANAGER`/`TECHNICIAN` roles; customer endpoints scope strictly to `customer=request.user`; guest tracking requires matching `booking_reference` + `phone`/`email`.
- **Double-Booking Prevention:** Availability is re-verified inside `transaction.atomic()` with `select_for_update()` locking on active bays and overlapping bookings.
- **Price Integrity:** Frontend totals are display-only; the backend computes subtotals, add-ons, and taxes from catalog records and snapshots them into `BookingService`.
- **Rate Limiting:** Scoped DRF throttles protect login, registration, booking creation, and tracking endpoints.
- **External Credentials Required:**
  - **Online Checkout (Razorpay):** `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` must be set to process live/test online transactions; Pay-at-Garage works out of the box.
  - **WhatsApp Messaging (Meta WhatsApp Business Cloud API):**
    1. Create a Meta App with the **WhatsApp** product in Meta for Developers and obtain a permanent System User access token (`WHATSAPP_API_TOKEN`) and Phone Number ID (`WHATSAPP_PHONE_NUMBER_ID`).
    2. Set `WHATSAPP_PROVIDER=meta_cloud` and `PUBLIC_BASE_URL=https://your-public-https-domain.com` (Meta must be able to fetch the signed PDF document link).
    3. Create an approved Utility template named `garage_invoice_receipt` (or customize `WHATSAPP_INVOICE_TEMPLATE_NAME`) with a **Document** header and 5 body variables: `{{1}}` Customer Name, `{{2}}` Invoice Number, `{{3}}` Final Payable Amount, `{{4}}` Payment Status, `{{5}}` Loyalty Credits Earned.
    4. Until these credentials are configured, attempts are recorded explicitly as `UNCONFIGURED` in `WhatsAppMessageLog`.
