import type Database from 'better-sqlite3';
import { Router } from 'express';
import { isValidNepaliMobile, normalizeNepaliMobile, type PaymentType } from '../../src/lib/businessRules';
import { rupeesToPaisa } from '../../src/lib/money';
import { getNptDateOffsetString, getNptDateString } from '../../src/lib/timezone';
import { createAuthMiddleware } from '../auth';

const JAMA_PAYMENTS: PaymentType[] = ['Cash', 'eSewa', 'Khalti'];

export function createUdhaarRouter(getDb: () => Database.Database): Router {
  const router = Router();
  const { requireAuth, requireShopContext } = createAuthMiddleware(getDb);

  router.use(requireAuth, requireShopContext);

  router.get('/customers', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const overdueCutoff = getNptDateOffsetString(-7);

    const rows = db
      .prepare(
        `SELECT
          c.id,
          c.name,
          c.mobile,
          c.created_at,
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
      created_at: string;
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

    res.json({
      totalOutstandingPaisa,
      customers,
    });
  });

  // Also allow creating a customer or adding opening udhaar if needed, or getting customer history
  router.post('/customers', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const mobile = normalizeNepaliMobile(typeof req.body?.mobile === 'string' ? req.body.mobile : '');

    if (!name) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
    if (!isValidNepaliMobile(mobile)) {
      res.status(400).json({ error: 'Valid 10-digit mobile number is required.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, name, mobile FROM customers WHERE shop_id = ? AND mobile = ?')
      .get(shopId, mobile) as { id: number; name: string; mobile: string } | undefined;

    if (existing) {
      db.prepare('UPDATE customers SET name = ?, is_active = 1 WHERE id = ? AND shop_id = ?').run(
        name,
        existing.id,
        shopId
      );
      res.json({ customer: { id: existing.id, name, mobile } });
      return;
    }

    const info = db
      .prepare('INSERT INTO customers (shop_id, name, mobile, is_active, created_at) VALUES (?, ?, ?, 1, ?)')
      .run(shopId, name, mobile, new Date().toISOString());

    res.status(201).json({
      customer: { id: Number(info.lastInsertRowid), name, mobile },
    });
  });

  router.get('/customers/:id', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const customerId = Number(req.params.id);

    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'Invalid customer ID.' });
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
      customer: {
        ...customer,
        balancePaisa,
      },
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

  router.post('/customers/:id/jama', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const userId = req.auth!.user.id;
    const customerId = Number(req.params.id);

    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'Invalid customer ID.' });
      return;
    }

    const paymentType = req.body?.paymentType as PaymentType;
    if (!JAMA_PAYMENTS.includes(paymentType)) {
      res.status(400).json({ error: 'Select Cash, eSewa, or Khalti for Jama repayment.' });
      return;
    }

    let amountPaisa: number;
    try {
      amountPaisa = rupeesToPaisa(req.body?.amount);
    } catch {
      res.status(400).json({ error: 'Enter a valid Jama amount.' });
      return;
    }

    if (amountPaisa <= 0) {
      res.status(400).json({ error: 'Jama amount must be greater than zero.' });
      return;
    }

    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const todayNpt = getNptDateString();
    const nowIso = new Date().toISOString();

    const result = db.transaction(() => {
      const customer = db
        .prepare('SELECT id FROM customers WHERE id = ? AND shop_id = ? AND is_active = 1')
        .get(customerId, shopId);
      if (!customer) {
        return { notFound: true } as const;
      }

      const info = db
        .prepare(
          `INSERT INTO udhaar_entries (shop_id, customer_id, bill_id, type, amount_paisa, payment_type, note, created_by, npt_date, created_at, is_cancelled)
           VALUES (?, ?, NULL, 'jama', ?, ?, ?, ?, ?, ?, 0)`
        )
        .run(shopId, customerId, amountPaisa, paymentType, note || 'Jama repayment', userId, todayNpt, nowIso);

      return { entryId: Number(info.lastInsertRowid) } as const;
    })();

    if ('notFound' in result) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    res.status(201).json({ ok: true, entryId: result.entryId });
  });

  return router;
}
