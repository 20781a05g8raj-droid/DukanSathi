# PRD — Dukaan Software (Working Name: "DukaanBook")
**Product Requirements Document · Version 1.0 · 17 December 2026**
*Prepared for Raaz (ORYIZON NEPAL, Birgunj). Language of this document: simple English. Product UI language: Nepali + English.*

---

## 1. Product Overview

### 1.1 Vision
A simple, mobile-first shop management software for small shops in Nepal (kirana, Ayurvedic/medicine, general store, cosmetics, hardware, etc.). A shopkeeper logs in from his phone browser — no app install — manages products and stock, records every sale in one tap, tracks udhaar (credit), and at day end sees exactly how much he sold and how much profit he made, with a proper invoice PDF.

### 1.2 Problem
Small shopkeepers in Nepal still run on paper khata books:
- Stock is guessed, items finish without warning, sales are lost.
- Udhaar records get lost or disputed.
- At day end the owner does not know real profit — only cash in the drawer.
- Bills are handwritten; no PAN invoice, no record.
- Existing software is either too heavy, too costly, in English only, or made for big stores.

### 1.3 Solution in One Line
"Phone kholo, ek tap me becho, raat ko pura hisaab dekho." — Open phone, sell in one tap, see full accounts at night.

### 1.4 Business Model (Owner = Raaz)
- Sold as monthly subscription to other shopkeepers.
- Suggested pricing: **Basic Rs. 500/month, Standard Rs. 1,000/month** (final price to be decided by owner).
- First demo free for 7 days to win trust.
- WhatsApp automation (official API) becomes a premium add-on later.

---

## 2. Target Users

| User | Who | What they do in software |
|---|---|---|
| **Shop Owner (Malik)** | Dukaan ka malik | Everything: products, stock, sales, udhaar, profit, reports |
| **Staff** | Dukaan ka karmachari | Only sell entry and bill. Cannot see profit/udhaar (V2) |
| **Super Admin** | Raaz | Creates shop accounts, activates/deactivates subscription, sees total shops |

**User reality check:** low-end Android phone, slow internet, Hindi/Nepali speaker, not computer-trained. Every screen must work with big buttons and minimum typing.

---

## 3. Goals and Success Metrics

**Product goals (V1):**
1. A shopkeeper can complete a sale entry in under 10 seconds.
2. Day-end report answers three questions: kitna bika, kitna munafa, kitna udhaar baki.
3. Zero training needed — first use without help.

**Success metrics:**
- Demo-to-paid conversion of shops approached.
- Daily active shops (at least 1 sale entry/day).
- Subscription renewal after month 1.

---

## 4. Scope

### 4.1 V1 — First Sellable Version
Login per shop · shop setup (name, address, phone, PAN) · products with photo, cost price, selling price, stock · purchase entry (stock add) · one-tap sell entry · payment type (Cash / eSewa / Khalti / Udhaar) · udhaar khata · low-stock alert · today's dashboard (sale, profit, bills, cash/online/udhaar split) · bill PDF + daily invoice PDF · one-tap WhatsApp share (bill, udhaar reminder, day report).

### 4.2 V2 — After First Paying Shops
Staff login with restricted rights · expiry-date alert · barcode scan by phone camera · discount/offer in bill · month report with graph · best-selling / dead-stock product report · supplier ledger (kis ko kitna dena hai) · staff sale report · owner live-sale view from home · auto backup · day-close cash matching · customer history by mobile number · WhatsApp offer broadcast (official API) · loyalty points · one owner, two shops.

### 4.3 Out of Scope (Not Building)
- Online store / e-commerce for customers.
- Full accounting (journal, ledger, VAT return filing).
- Payroll, attendance.
- Unofficial WhatsApp automation (number-ban risk — permanently out).

---

## 5. User Stories (Key)

1. *As a shopkeeper,* I add my products once with photo and price, so selling becomes one tap.
2. *As a shopkeeper,* when an item sells I tap it, choose quantity and payment type, and the bill is ready — stock reduces by itself.
3. *As a shopkeeper,* when a customer takes udhaar, his name and amount go into khata; when he pays, balance reduces.
4. *As an owner,* at night I see today's sale, profit, and how much is cash vs eSewa/Khalti vs udhaar.
5. *As an owner,* I get warned before an item finishes, so I order in time.
6. *As an owner,* I send the bill to the customer's WhatsApp in one tap.
7. *As super admin (Raaz),* I create a shop account in one minute and switch it off if subscription stops.

---

## 6. Functional Requirements

### 6.1 Account and Login
- Login with mobile number + password. "Forgot password" via OTP or admin reset (V1: admin reset).
- Each shop's data is fully separate; no shop can ever see another shop's data.
- Session stays logged in on the shop phone (no daily login pain); logout button available.
- Super admin panel: create shop, set plan (Basic/Standard), expiry date, activate/deactivate.

### 6.2 Shop Setup
- Shop name, address, phone, PAN number, logo (optional photo).
- These details print on every invoice PDF.
- Language switch: Nepali / English. Currency fixed: Rs. (NPR).

### 6.3 Products and Stock
- Add product: name, photo (camera/gallery), cost price (kharid daam), selling price, opening stock, low-stock limit (default 5), unit (piece/kg/litre/packet).
- Product list with search and photo grid; big tap targets.
- Edit price/stock anytime; deactivate product (hide, not delete — old bills stay correct).
- Purchase entry: supplier name (optional), quantity, cost price → stock increases; last cost price updates.
- Low-stock alert list on dashboard + red badge on product.
- Stock can never go below zero in a sale; if stock is less than quantity, warn and ask.

### 6.4 Sell / Billing
- Sell screen: product grid with photo + price; tap product → quantity (+/− buttons) → payment type (Cash / eSewa / Khalti / Udhaar) → **Bill Banao** button.
- Multi-item bill: add more products to same bill before saving.
- If payment = Udhaar: customer name + mobile compulsory; amount goes to khata automatically.
- Optional customer name/mobile on any bill.
- On save: stock reduces, bill number auto (date-wise series), bill screen shows total + **WhatsApp par bhejo** + **PDF** buttons.
- Bill cancel/edit: owner only, same day only, with reason; stock returns automatically. (Prevents staff gadbad.)

### 6.5 Udhaar Khata
- Customer list: name, mobile, total baki udhaar.
- Tap customer → full history (kab liya, kab jama kiya, baki kitna).
- "Jama" entry: amount + payment type → balance reduces.
- **Yaad Dilao** button → WhatsApp reminder message ready to send.
- Dashboard shows total udhaar outstanding.

### 6.6 Dashboard and Reports
- **Aaj ka hisaab:** total sale, total profit, number of bills, Cash / eSewa / Khalti / Udhaar split, total udhaar baki, low-stock items.
- Profit formula: (selling price − cost price) × quantity, per item, summed.
- **Din ka report PDF:** all bills of the day + summary (daily invoice).
- Date filter: aaj / kal / koi bhi date ka hisaab.
- V2: week/month graph, best-seller, dead stock, supplier ledger, staff report.

### 6.7 Invoice PDF
- Per-bill PDF: shop name, address, phone, PAN, bill number, date/time, item list (name, qty, rate, amount), total, payment type, customer name if given.
- Daily PDF: summary + all bills.
- PDF must open/share on WhatsApp directly from phone.

### 6.8 WhatsApp (V1 = Safe Share Only)
- One-tap share using WhatsApp's official share link: bill text, udhaar reminder, day report. Message opens ready in WhatsApp; shopkeeper presses send himself.
- **No unofficial automation ever** (ban risk).
- V2 premium: official WhatsApp Business API through a provider — customer receives bill automatically, owner can update by sending a message ("2 Moringa bika cash"), night report auto-sent. Only after paying shops exist.

---

## 7. Non-Functional Requirements

| Area | Requirement |
|---|---|
| **Device** | Works on low-end Android phones in Chrome browser; no app install |
| **Speed** | Sell screen loads under 3 seconds on 4G; sale save under 2 seconds |
| **Internet** | Needs internet in V1; pages must be light (small data use). Offline mode = V2 study |
| **Security** | Password stored encrypted (hashed); every shop's data isolated; admin access separate |
| **Backup** | Daily automatic database backup on server; restore possible |
| **Language** | Nepali + English toggle; numbers in English digits (easy reading) |
| **Data safety** | Bill/product delete is soft-delete; nothing vanishes silently |
| **Uptime** | Hosting with 99% uptime; shop hours (7 AM–10 PM NPT) must never be down |

---

## 8. Data Model (Main Tables)

- **shops** — id, name, address, phone, pan, logo, plan, plan_expiry, is_active
- **users** — id, shop_id, mobile, password_hash, role (owner/staff/admin)
- **products** — id, shop_id, name, photo, cost_price, sell_price, stock, low_stock_limit, unit, is_active
- **purchases** — id, shop_id, product_id, supplier_name, qty, cost_price, date
- **bills** — id, shop_id, bill_no, customer_name, customer_mobile, payment_type, total, profit, created_at, is_cancelled
- **bill_items** — id, bill_id, product_id, qty, rate, cost_rate, amount
- **customers** — id, shop_id, name, mobile, total_udhaar (calculated)
- **udhaar_entries** — id, shop_id, customer_id, bill_id (nullable), type (liya/jama), amount, payment_type, date

Rule: profit is stored per bill item at sale time (cost_rate snapshot), so later price changes never break old reports.

---

## 9. Screens (V1)

1. **Login** — mobile + password, dukaan ka naam upar.
2. **Dashboard (Ghar)** — aaj ki sale, munafa, bill count, udhaar baki, kam-stock alert; bade button: **Becho**, **Udhaar**, **Stock**, **Hisaab**.
3. **Becho (Sell)** — product photo grid, search, cart, payment type, bill banao.
4. **Bill** — bill detail, WhatsApp button, PDF button, naya bill button.
5. **Stock** — product list with stock count, naya product, maal aaya (purchase) entry.
6. **Udhaar** — customer list with baki, customer history, jama entry, yaad dilao.
7. **Hisaab** — date-wise report, din ka PDF.
8. **Setting** — dukaan details, PAN, bhasha, password badlo.
9. **Admin (sirf Raaz)** — dukaan list, nayi dukaan banao, plan on/off.

Design rule: bade button, kam typing, har kaam 3 tap ke andar. Rang: saaf safed/hara (bharosa wala), laal sirf alert ke liye.

---

## 10. Recommended Technology (Simple and Cheap)

- **Frontend + Backend:** one web app (e.g., Next.js or Node.js) — phone browser me chalega, ek hi codebase.
- **Database:** PostgreSQL (hosted, daily backup).
- **Hosting:** low-cost cloud server (Rs. 800–1,500/month range to start); domain name alag se.
- **PDF:** server-side generation from bill data.
- **Photos:** compressed on upload (phone data bache).
- Final stack decision at build start; principle: **sasta, halka, asaan maintain.**

---

## 11. Pricing and Plans (Suggestion, Owner Decides)

| Plan | Price | Includes |
|---|---|---|
| **Demo** | Free, 7 din | Sab V1 features, 50 product tak |
| **Basic** | Rs. 500/month | V1 sab, 200 product, 1 user |
| **Standard** | Rs. 1,000/month | V1 + staff login + month report + supplier hisaab |
| **Premium (V2)** | Rs. 1,500+/month | WhatsApp API automation add-on |

---

## 12. Roadmap

- **Phase 0 (Done):** V1 demo file — login screen, dashboard, one-tap sell, udhaar, stock, hisaab, PDF print, WhatsApp share. Sample data ke saath.
- **Phase 1:** Asli V1 — server par, har dukaan ka secure login, admin panel, asal data save. Raaz ki apni dukaan par pehle chalega (pilot).
- **Phase 2:** 5–10 dukaanon ko demo → pehle paying customer. Feedback se sudhaar.
- **Phase 3:** V2 features ek-ek karke (staff login, expiry, month report, supplier).
- **Phase 4:** Official WhatsApp API premium add-on.

---

## 13. Risks and Open Questions

**Risks:**
- Shopkeeper typing se darta hai → design me typing kam se kam; photo-grid sell screen isiliye hai.
- Internet slow/na ho → halki pages; offline mode baad me sochna hoga.
- Data kho jaye to bharosa khatam → daily backup compulsory, pehle din se.
- WhatsApp unofficial automation ka lalach → number ban risk; permanently mana hai.

**Open questions (owner to decide):**
1. Software ka asal naam kya rakhe? ("DukaanBook" abhi sirf working name hai)
2. Mahine ka daam kitna — 500/1000 theek hai ya kam zyada?
3. Pehle apni dukaan par chalana hai ya seedha dusri dukaanon ko demo dena hai?
4. Domain name aur hosting ka kharcha kab shuru karein (Phase 1 ke saath)?

---

*Next step: owner approves this PRD → Phase 1 build shuru (asli secure multi-dukaan version).*
