# DukaanSathi

**DukaanSathi** is a mobile-first, bilingual (Nepali + English) shop management web application built for small shopkeepers in Nepal (kirana, Ayurvedic/herbal, general stores).

It works directly in a phone browser (and is installable as a PWA) with big thumb-friendly buttons, compressed product photos, one-tap billing, automatic stock deduction, Udhaar Khata tracking, server-side invoice PDFs, and one-tap official WhatsApp share links.

---

## Stack & Architecture Rationale

- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 (Vite) — fast load on slow 4G, zero-install PWA.
- **Backend:** Express + TypeScript (`server.ts`) — single small server serving both the API and frontend.
- **Database:** SQLite (`better-sqlite3`) with WAL mode, foreign keys, and versioned SQL migrations (`db/migrations/`).
  - *Why SQLite over hosted PostgreSQL for V1:* Runs on a single low-cost VPS (under Rs. 800–1,200/month) with zero managed database fees, sub-millisecond local queries, full ACID transactions for stock & billing, and single-file daily backup. Clean relational SQL makes migrating to PostgreSQL straightforward if needed later.
- **PDF Generation:** `pdfkit` on the server (`/api/bills/:id/pdf` and `/api/reports/daily/pdf`).
- **Auth & Security:** Mobile + password hashed with `bcryptjs`, persistent `HttpOnly` session cookies, CSRF header/origin validation, and strict server-side `shop_id` isolation on every query.

---

## Running Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment (optional for local dev):**
   Copy `.env.example` to `.env` if you want to customize `DATABASE_PATH`, `SUPPORT_PHONE`, or `SUPER_ADMIN_PASSWORD`.

3. **Run database migrations and seed demo shop data:**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   *(The server also runs migrations and seeds the demo shop automatically on first boot if empty.)*

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

5. **Run automated tests:**
   ```bash
   npm test
   ```

---

## Demo Account & Creating the First Super Admin

- **Demo Shop Login:** Mobile `9800000001` / Password `demo1234` (ORYIZON Herbal & Kirana Store — includes `"ORYIZON Organic Moringa Powder 250g"`, low-stock items, sample customers, and sample bills).
- **First Super Admin Account:**
  - Option A (UI): Open the **Super Admin** tab on the login screen. When no admin exists yet, an inline **First-Run Super Admin Setup** form lets you create the primary admin account once, then locks itself permanently.
  - Option B (Environment): Set `SUPER_ADMIN_MOBILE` and `SUPER_ADMIN_PASSWORD` in `.env` before starting the server.

---

## Production Deployment & Monthly Cost Estimate

1. **Build and run:**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
2. **Daily Backup:** Schedule a simple daily `sqlite3 ./data/dukaansathi.db ".backup '/backups/dukaansathi-$(date +%F).db'"` cron job.
3. **Estimated Monthly Cost:**
   - Single 1 vCPU / 1 GB RAM VPS (Hetzner / DigitalOcean / Lightsail): ~Rs. 600–1,000/month
   - Domain name (`.com` / `.np`): ~Rs. 120/month amortized (or free `.com.np`)
   - **Total V1 running cost:** ~Rs. 750–1,200/month for dozens of small shops.

---

## Assumptions & V2-Ready Hooks

- **Stock Adjustments:** Per business rules, product stock changes strictly via **Purchase Entry ("Maal Aaya")**, **Billing (Sale)**, or **Same-Day Owner Bill Cancellation** inside database transactions—direct arbitrary stock edits are prevented on the Edit Product form.
- **Timezone:** All dates, "Today/Yesterday" filters, and `YYYYMMDD-NNN` bill numbers use `Asia/Kathmandu` (NPT, UTC+05:45).
- **Money:** All monetary values are stored as integer **paisa** (1 Rs. = 100 paisa) and formatted in English digits (`Rs. 1,250`).
- **Overdue Udhaar Highlight:** Customers with a positive balance whose latest `liya` entry is 7+ days old are marked as overdue.
- **V2 Hooks Ready:** `users.role` supports `staff` alongside `owner` and `admin`; `products` includes `barcode` and `expiry_date` columns; `bills` includes `discount_paisa`.
