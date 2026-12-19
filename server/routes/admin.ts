import type Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  isShopPlanExpired,
  isValidNepaliMobile,
  normalizeNepaliMobile,
  type Language,
  type PaymentType,
  type ShopPlan,
} from '../../src/lib/businessRules';
import { getNptDateOffsetString, getNptDateString, getNptMonthString } from '../../src/lib/timezone';
import {
  createAuthMiddleware,
  getAllowedAdminEmail,
  verifyFirebaseAdminIdToken,
  type AuthShop,
  type VerifiedGoogleAdmin,
} from '../auth';
import { buildBillPdfBuffer, buildDailyReportPdfBuffer, buildMonthlyReportPdfBuffer } from '../pdf';
import { fetchBillWithItems, type BillRow } from './bills';
import { mapProductRow, type ProductRow } from './products';
import { queryDailySummary, queryMonthlySummary } from './reports';

const ALLOWED_PLANS: ShopPlan[] = ['Demo', 'Basic', 'Standard'];

interface ShopDbRow {
  id: number;
  name: string;
  address: string;
  phone: string;
  pan: string;
  logo: string | null;
  plan: ShopPlan;
  plan_expiry: string;
  is_active: number;
  language: Language;
}

function loadAdminShop(db: Database.Database, shopId: number): AuthShop | null {
  const row = db
    .prepare('SELECT id, name, address, phone, pan, logo, plan, plan_expiry, is_active, language FROM shops WHERE id = ?')
    .get(shopId) as ShopDbRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    phone: row.phone,
    pan: row.pan,
    logo: row.logo,
    plan: row.plan,
    planExpiry: row.plan_expiry,
    isActive: row.is_active === 1,
    language: row.language,
  };
}

export function createAdminRouter(
  getDb: () => Database.Database,
  options?: {
    verifyGoogleAdminToken?: (idToken: string) => Promise<VerifiedGoogleAdmin | null>;
  }
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(getDb);
  const verifyGoogleAdmin = options?.verifyGoogleAdminToken ?? verifyFirebaseAdminIdToken;

  router.use(requireAuth, requireRole('admin'));

  router.get('/account', (req, res) => {
    const db = getDb();
    const row = db
      .prepare('SELECT id, name, mobile, password_hash FROM users WHERE id = ? AND role = ?')
      .get(req.auth!.user.id, 'admin') as
      | { id: number; name: string; mobile: string; password_hash: string }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }

    res.json({
      account: {
        id: row.id,
        name: row.name,
        mobile: row.mobile,
        hasPassword: Boolean(row.password_hash && row.password_hash.startsWith('$2')),
        envManaged: Boolean(process.env.SUPER_ADMIN_PASSWORD?.trim()),
        adminEmail: getAllowedAdminEmail(),
      },
    });
  });

  router.patch('/account', async (req, res) => {
    const db = getDb();
    if (process.env.SUPER_ADMIN_PASSWORD?.trim()) {
      res.status(409).json({
        error: 'Super Admin credentials are managed via server environment configuration.',
      });
      return;
    }

    const row = db
      .prepare('SELECT id, name, mobile, password_hash FROM users WHERE id = ? AND role = ?')
      .get(req.auth!.user.id, 'admin') as
      | { id: number; name: string; mobile: string; password_hash: string }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }

    const nextName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim().slice(0, 120)
        : row.name;
    const rawMobile = typeof req.body?.mobile === 'string' ? req.body.mobile : row.mobile;
    const nextMobile = normalizeNepaliMobile(rawMobile);
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const googleIdToken = typeof req.body?.googleIdToken === 'string' ? req.body.googleIdToken : '';

    if (!isValidNepaliMobile(nextMobile)) {
      res.status(400).json({ error: 'Enter a valid 10-digit Super Admin Mobile ID.' });
      return;
    }

    if (newPassword && newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const hasExistingPassword = Boolean(row.password_hash && row.password_hash.startsWith('$2'));
    const changingSensitiveCreds = nextMobile !== row.mobile || Boolean(newPassword);

    if (changingSensitiveCreds && hasExistingPassword) {
      let authorizedByGoogle = false;
      if (googleIdToken) {
        try {
          authorizedByGoogle = Boolean(await verifyGoogleAdmin(googleIdToken));
        } catch {
          authorizedByGoogle = false;
        }
      }
      if (!authorizedByGoogle && (!currentPassword || !bcrypt.compareSync(currentPassword, row.password_hash))) {
        res.status(400).json({ error: 'Current password (or Google verification) is required to update Super Admin ID or password.' });
        return;
      }
    }

    const mobileConflict = db
      .prepare('SELECT id FROM users WHERE mobile = ? AND id != ?')
      .get(nextMobile, row.id);
    if (mobileConflict) {
      res.status(409).json({ error: 'This mobile number is already assigned to another account.' });
      return;
    }

    const nextHash = newPassword ? bcrypt.hashSync(newPassword, 10) : row.password_hash;
    db.prepare('UPDATE users SET name = ?, mobile = ?, password_hash = ? WHERE id = ?').run(
      nextName,
      nextMobile,
      nextHash,
      row.id
    );

    res.json({
      ok: true,
      account: {
        id: row.id,
        name: nextName,
        mobile: nextMobile,
        hasPassword: Boolean(nextHash && nextHash.startsWith('$2')),
        envManaged: false,
        adminEmail: getAllowedAdminEmail(),
      },
      user: {
        id: row.id,
        shopId: null,
        name: nextName,
        mobile: nextMobile,
        role: 'admin' as const,
      },
    });
  });

  router.get('/shops', (_req, res) => {
    const db = getDb();
    const todayNpt = getNptDateString();
    const monthNpt = getNptMonthString();

    const rows = db
      .prepare(
        `SELECT
          s.id,
          s.name,
          s.address,
          s.phone,
          s.pan,
          s.plan,
          s.plan_expiry,
          s.is_active,
          s.created_at,
          (SELECT u.mobile FROM users u WHERE u.shop_id = s.id AND u.role = 'owner' ORDER BY u.id ASC LIMIT 1) AS owner_mobile,
          (SELECT u.name FROM users u WHERE u.shop_id = s.id AND u.role = 'owner' ORDER BY u.id ASC LIMIT 1) AS owner_name,
          (SELECT COUNT(*) FROM products p WHERE p.shop_id = s.id AND p.is_active = 1) AS product_count,
          (SELECT COUNT(*) FROM products p WHERE p.shop_id = s.id AND p.is_active = 1 AND p.stock <= p.low_stock_limit) AS low_stock_count,
          (SELECT COUNT(*) FROM bills b WHERE b.shop_id = s.id AND b.is_cancelled = 0) AS bill_count,
          (SELECT COALESCE(SUM(b.total_paisa), 0) FROM bills b WHERE b.shop_id = s.id AND b.npt_date = ? AND b.is_cancelled = 0) AS today_sale_paisa,
          (SELECT COALESCE(SUM(b.total_paisa), 0) FROM bills b WHERE b.shop_id = s.id AND substr(b.npt_date, 1, 7) = ? AND b.is_cancelled = 0) AS month_sale_paisa,
          (SELECT COALESCE(SUM(b.profit_paisa), 0) FROM bills b WHERE b.shop_id = s.id AND substr(b.npt_date, 1, 7) = ? AND b.is_cancelled = 0) AS month_profit_paisa,
          (SELECT COALESCE(SUM(cust_bal), 0) FROM (
            SELECT SUM(CASE WHEN u.type = 'liya' THEN u.amount_paisa ELSE -u.amount_paisa END) AS cust_bal
            FROM udhaar_entries u
            JOIN customers c ON c.id = u.customer_id AND c.shop_id = u.shop_id
            WHERE u.shop_id = s.id AND u.is_cancelled = 0 AND c.is_active = 1
            GROUP BY u.customer_id
            HAVING cust_bal > 0
          )) AS udhaar_outstanding_paisa
        FROM shops s
        ORDER BY s.id DESC`
      )
      .all(todayNpt, monthNpt, monthNpt) as Array<{
      id: number;
      name: string;
      address: string;
      phone: string;
      pan: string;
      plan: ShopPlan;
      plan_expiry: string;
      is_active: number;
      created_at: string;
      owner_mobile: string | null;
      owner_name: string | null;
      product_count: number;
      low_stock_count: number;
      bill_count: number;
      today_sale_paisa: number;
      month_sale_paisa: number;
      month_profit_paisa: number;
      udhaar_outstanding_paisa: number;
    }>;

    const shops = rows.map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      phone: r.phone,
      pan: r.pan,
      plan: r.plan,
      planExpiry: r.plan_expiry,
      isActive: r.is_active === 1,
      isExpired: isShopPlanExpired(r.plan_expiry, todayNpt),
      ownerMobile: r.owner_mobile ?? '',
      ownerName: r.owner_name ?? '',
      productCount: r.product_count,
      lowStockCount: r.low_stock_count,
      billCount: r.bill_count,
      todaySalePaisa: r.today_sale_paisa,
      monthSalePaisa: r.month_sale_paisa,
      monthProfitPaisa: r.month_profit_paisa,
      udhaarOutstandingPaisa: r.udhaar_outstanding_paisa,
      createdAt: r.created_at,
    }));

    const platformSummary = {
      totalShops: shops.length,
      activeShops: shops.filter((s) => s.isActive && !s.isExpired).length,
      todaySalePaisa: shops.reduce((acc, s) => acc + s.todaySalePaisa, 0),
      monthSalePaisa: shops.reduce((acc, s) => acc + s.monthSalePaisa, 0),
      monthProfitPaisa: shops.reduce((acc, s) => acc + s.monthProfitPaisa, 0),
      totalUdhaarOutstandingPaisa: shops.reduce((acc, s) => acc + s.udhaarOutstandingPaisa, 0),
      nptDate: todayNpt,
      nptMonth: monthNpt,
    };

    res.json({
      shops,
      platformSummary,
    });
  });

  router.post('/shops', (req, res) => {
    const db = getDb();
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const pan = typeof req.body?.pan === 'string' ? req.body.pan.trim() : '';
    const plan = (req.body?.plan as ShopPlan) || 'Demo';
    const defaultExpiry = plan === 'Demo' ? getNptDateOffsetString(7) : getNptDateOffsetString(30);
    const planExpiry =
      typeof req.body?.planExpiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.planExpiry)
        ? req.body.planExpiry
        : defaultExpiry;
    const ownerName =
      typeof req.body?.ownerName === 'string' && req.body.ownerName.trim()
        ? req.body.ownerName.trim()
        : `${name} Owner`;
    const ownerMobile = normalizeNepaliMobile(
      typeof req.body?.ownerMobile === 'string' ? req.body.ownerMobile : phone
    );
    const ownerPassword = typeof req.body?.ownerPassword === 'string' ? req.body.ownerPassword : '';

    if (!name) {
      res.status(400).json({ error: 'Shop name is required.' });
      return;
    }
    if (!ALLOWED_PLANS.includes(plan)) {
      res.status(400).json({ error: 'Invalid subscription plan.' });
      return;
    }
    if (!isValidNepaliMobile(ownerMobile)) {
      res.status(400).json({ error: 'Valid 10-digit owner mobile number is required.' });
      return;
    }
    if (ownerPassword.length < 6) {
      res.status(400).json({ error: 'Owner password must be at least 6 characters.' });
      return;
    }

    const existingUser = db.prepare('SELECT id FROM users WHERE mobile = ?').get(ownerMobile);
    if (existingUser) {
      res.status(409).json({ error: 'A user with this mobile number already exists.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const passwordHash = bcrypt.hashSync(ownerPassword, 10);

    const created = db.transaction(() => {
      const shopRes = db
        .prepare(
          `INSERT INTO shops (name, address, phone, pan, logo, plan, plan_expiry, is_active, language, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, ?, ?, 1, 'ne', ?, ?)`
        )
        .run(name, address, phone || ownerMobile, pan, plan, planExpiry, nowIso, nowIso);
      const shopId = Number(shopRes.lastInsertRowid);

      db.prepare(
        `INSERT INTO users (shop_id, name, mobile, password_hash, role, is_active, created_at)
         VALUES (?, ?, ?, ?, 'owner', 1, ?)`
      ).run(shopId, ownerName, ownerMobile, passwordHash, nowIso);

      return shopId;
    })();

    res.status(201).json({
      shop: {
        id: created,
        name,
        address,
        phone: phone || ownerMobile,
        pan,
        plan,
        planExpiry,
        isActive: true,
        isExpired: isShopPlanExpired(planExpiry, getNptDateString()),
        ownerMobile,
        ownerName,
        productCount: 0,
        lowStockCount: 0,
        billCount: 0,
        todaySalePaisa: 0,
        monthSalePaisa: 0,
        monthProfitPaisa: 0,
        udhaarOutstandingPaisa: 0,
        createdAt: nowIso,
      },
    });
  });

  router.patch('/shops/:id', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM shops WHERE id = ?').get(shopId) as
      | {
          id: number;
          plan: ShopPlan;
          plan_expiry: string;
          is_active: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const nextPlan = req.body?.plan !== undefined ? (req.body.plan as ShopPlan) : existing.plan;
    if (!ALLOWED_PLANS.includes(nextPlan)) {
      res.status(400).json({ error: 'Invalid plan.' });
      return;
    }

    const nextExpiry =
      typeof req.body?.planExpiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.planExpiry)
        ? req.body.planExpiry
        : existing.plan_expiry;

    const nextActive =
      typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : existing.is_active;

    const newOwnerPassword =
      typeof req.body?.newOwnerPassword === 'string' && req.body.newOwnerPassword.length > 0
        ? req.body.newOwnerPassword
        : null;

    if (newOwnerPassword && newOwnerPassword.length < 6) {
      res.status(400).json({ error: 'Reset password must be at least 6 characters.' });
      return;
    }

    db.transaction(() => {
      db.prepare('UPDATE shops SET plan = ?, plan_expiry = ?, is_active = ?, updated_at = ? WHERE id = ?').run(
        nextPlan,
        nextExpiry,
        nextActive,
        new Date().toISOString(),
        shopId
      );

      if (newOwnerPassword) {
        const hash = bcrypt.hashSync(newOwnerPassword, 10);
        db.prepare("UPDATE users SET password_hash = ? WHERE shop_id = ? AND role = 'owner'").run(
          hash,
          shopId
        );
      }
    })();

    res.json({
      ok: true,
      shop: {
        id: shopId,
        plan: nextPlan,
        planExpiry: nextExpiry,
        isActive: nextActive === 1,
        isExpired: isShopPlanExpired(nextExpiry, getNptDateString()),
      },
    });
  });

  // =========================================================================
  // Super Admin Full Shop Data Inspection (Read-Only Across All Shops)
  // =========================================================================

  router.get('/shops/:id/overview', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getNptDateString();
    const targetMonth =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getNptMonthString();

    const dailySummary = queryDailySummary(db, shopId, targetDate);
    const monthlySummary = queryMonthlySummary(db, shopId, targetMonth);

    const lowStockRows = db
      .prepare(
        `SELECT * FROM products
         WHERE shop_id = ? AND is_active = 1 AND stock <= low_stock_limit
         ORDER BY stock ASC, name ASC`
      )
      .all(shopId) as ProductRow[];

    res.json({
      shop,
      dailySummary,
      monthlySummary,
      lowStockProducts: lowStockRows.map(mapProductRow),
    });
  });

  router.get('/shops/:id/products', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const rows = db
      .prepare('SELECT * FROM products WHERE shop_id = ? ORDER BY is_active DESC, name ASC')
      .all(shopId) as ProductRow[];

    res.json({
      products: rows.map(mapProductRow),
    });
  });

  router.get('/shops/:id/bills', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const dateFilter =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : null;
    const monthFilter =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : null;

    const rows = (
      dateFilter
        ? db.prepare('SELECT * FROM bills WHERE shop_id = ? AND npt_date = ? ORDER BY id DESC').all(shopId, dateFilter)
        : monthFilter
        ? db
            .prepare('SELECT * FROM bills WHERE shop_id = ? AND substr(npt_date, 1, 7) = ? ORDER BY id DESC LIMIT 250')
            .all(shopId, monthFilter)
        : db.prepare('SELECT * FROM bills WHERE shop_id = ? ORDER BY id DESC LIMIT 150').all(shopId)
    ) as BillRow[];

    res.json({
      bills: rows.map((b) => ({
        id: b.id,
        shopId: b.shop_id,
        billNo: b.bill_no,
        nptDate: b.npt_date,
        customerId: b.customer_id,
        customerName: b.customer_name,
        customerMobile: b.customer_mobile,
        paymentType: b.payment_type,
        recordType: b.record_type === 'record' ? 'record' : 'bill',
        totalPaisa: b.total_paisa,
        profitPaisa: b.profit_paisa,
        createdAt: b.created_at,
        isCancelled: b.is_cancelled === 1,
        cancelReason: b.cancel_reason,
      })),
    });
  });

  router.get('/shops/:id/bills/:billId', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    const billId = Number(req.params.billId);
    if (!Number.isInteger(shopId) || shopId <= 0 || !Number.isInteger(billId) || billId <= 0) {
      res.status(400).json({ error: 'Invalid shop or bill ID.' });
      return;
    }

    const bill = fetchBillWithItems(db, billId, shopId);
    if (!bill) {
      res.status(404).json({ error: 'Bill not found.' });
      return;
    }

    res.json({ bill });
  });

  router.get('/shops/:id/bills/:billId/pdf', async (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    const billId = Number(req.params.billId);
    if (!Number.isInteger(shopId) || shopId <= 0 || !Number.isInteger(billId) || billId <= 0) {
      res.status(400).json({ error: 'Invalid shop or bill ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const bill = fetchBillWithItems(db, billId, shopId);
    if (!bill) {
      res.status(404).json({ error: 'Bill not found.' });
      return;
    }

    try {
      const pdfBuffer = await buildBillPdfBuffer({ shop, bill });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Bill-${bill.billNo}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Admin bill PDF error:', err);
      res.status(500).json({ error: 'Could not generate invoice PDF.' });
    }
  });

  router.get('/shops/:id/reports/daily/pdf', async (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getNptDateString();

    const summary = queryDailySummary(db, shopId, targetDate);
    const billRows = db
      .prepare('SELECT * FROM bills WHERE shop_id = ? AND npt_date = ? ORDER BY id ASC')
      .all(shopId, targetDate) as BillRow[];
    const itemsStmt = db.prepare(
      'SELECT product_name, unit, qty, rate_paisa, amount_paisa FROM bill_items WHERE bill_id = ? AND shop_id = ? ORDER BY id ASC'
    );

    const billsWithItems = billRows.map((b) => {
      const items = itemsStmt.all(b.id, shopId) as Array<{
        product_name: string;
        unit: string;
        qty: number;
        rate_paisa: number;
        amount_paisa: number;
      }>;
      return {
        billNo: b.bill_no,
        createdAt: b.created_at,
        customerName: b.customer_name,
        customerMobile: b.customer_mobile,
        paymentType: b.payment_type,
        totalPaisa: b.total_paisa,
        profitPaisa: b.profit_paisa,
        isCancelled: b.is_cancelled === 1,
        cancelReason: b.cancel_reason,
        items: items.map((i) => ({
          productName: i.product_name,
          unit: i.unit,
          qty: i.qty,
          ratePaisa: i.rate_paisa,
          amountPaisa: i.amount_paisa,
        })),
      };
    });

    try {
      const pdfBuffer = await buildDailyReportPdfBuffer({ shop, summary, bills: billsWithItems });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Shop-${shopId}-Hisaab-${targetDate}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Admin daily PDF error:', err);
      res.status(500).json({ error: 'Could not generate daily PDF.' });
    }
  });

  router.get('/shops/:id/reports/monthly/pdf', async (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const targetMonth =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getNptMonthString();

    const summary = queryMonthlySummary(db, shopId, targetMonth);

    try {
      const pdfBuffer = await buildMonthlyReportPdfBuffer({ shop, summary });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Shop-${shopId}-Monthly-${targetMonth}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Admin monthly PDF error:', err);
      res.status(500).json({ error: 'Could not generate monthly PDF.' });
    }
  });

  router.get('/shops/:id/udhaar', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    if (!Number.isInteger(shopId) || shopId <= 0) {
      res.status(400).json({ error: 'Invalid shop ID.' });
      return;
    }

    const shop = loadAdminShop(db, shopId);
    if (!shop) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    const overdueCutoff = getNptDateOffsetString(-7);
    const rows = db
      .prepare(
        `SELECT
          c.id,
          c.name,
          c.mobile,
          COALESCE(SUM(CASE WHEN u.is_cancelled = 0 AND u.type = 'liya' THEN u.amount_paisa WHEN u.is_cancelled = 0 AND u.type = 'jama' THEN -u.amount_paisa ELSE 0 END), 0) AS balance_paisa,
          MAX(CASE WHEN u.is_cancelled = 0 THEN u.npt_date ELSE NULL END) AS last_entry_date,
          MAX(CASE WHEN u.is_cancelled = 0 AND u.type = 'liya' THEN u.npt_date ELSE NULL END) AS last_liya_date,
          COUNT(CASE WHEN u.is_cancelled = 0 THEN 1 ELSE NULL END) AS entry_count
        FROM customers c
        LEFT JOIN udhaar_entries u ON u.customer_id = c.id AND u.shop_id = c.shop_id
        WHERE c.shop_id = ? AND c.is_active = 1
        GROUP BY c.id
        HAVING entry_count > 0 OR balance_paisa != 0
        ORDER BY balance_paisa DESC, c.name ASC`
      )
      .all(shopId) as Array<{
      id: number;
      name: string;
      mobile: string;
      balance_paisa: number;
      last_entry_date: string | null;
      last_liya_date: string | null;
      entry_count: number;
    }>;

    let totalOutstandingPaisa = 0;
    const customers = rows.map((r) => {
      if (r.balance_paisa > 0) totalOutstandingPaisa += r.balance_paisa;
      const isOverdue = Boolean(r.balance_paisa > 0 && r.last_liya_date && r.last_liya_date <= overdueCutoff);
      return {
        id: r.id,
        name: r.name,
        mobile: r.mobile,
        balancePaisa: r.balance_paisa,
        lastEntryDate: r.last_entry_date,
        isOverdue,
      };
    });

    res.json({ totalOutstandingPaisa, customers });
  });

  router.get('/shops/:id/udhaar/:customerId', (req, res) => {
    const db = getDb();
    const shopId = Number(req.params.id);
    const customerId = Number(req.params.customerId);
    if (!Number.isInteger(shopId) || shopId <= 0 || !Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'Invalid shop or customer ID.' });
      return;
    }

    const customer = db
      .prepare('SELECT id, name, mobile, created_at FROM customers WHERE id = ? AND shop_id = ? AND is_active = 1')
      .get(customerId, shopId) as
      | { id: number; name: string; mobile: string; created_at: string }
      | undefined;

    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const entries = db
      .prepare(
        `SELECT u.*, b.bill_no
         FROM udhaar_entries u
         LEFT JOIN bills b ON b.id = u.bill_id AND b.shop_id = u.shop_id
         WHERE u.shop_id = ? AND u.customer_id = ? AND u.is_cancelled = 0
         ORDER BY u.id DESC`
      )
      .all(shopId, customerId) as Array<{
      id: number;
      bill_id: number | null;
      bill_no: string | null;
      type: 'liya' | 'jama';
      amount_paisa: number;
      payment_type: PaymentType;
      note: string;
      npt_date: string;
      created_at: string;
    }>;

    const balancePaisa = entries.reduce(
      (sum, e) => (e.type === 'liya' ? sum + e.amount_paisa : sum - e.amount_paisa),
      0
    );

    res.json({
      customer: { ...customer, balancePaisa },
      entries: entries.map((e) => ({
        id: e.id,
        billId: e.bill_id,
        billNo: e.bill_no,
        type: e.type,
        amountPaisa: e.amount_paisa,
        paymentType: e.payment_type,
        note: e.note,
        nptDate: e.npt_date,
        createdAt: e.created_at,
      })),
    });
  });

  return router;
}

