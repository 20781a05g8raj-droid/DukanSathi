import type Database from 'better-sqlite3';
import { Router } from 'express';
import {
  canCancelBill,
  formatBillNo,
  isValidNepaliMobile,
  normalizeNepaliMobile,
  parseBillSequence,
  validateSaleItems,
  type BillRecordType,
  type PaymentType,
  type ProductSnapshot,
} from '../../src/lib/businessRules';
import { getNptDateString } from '../../src/lib/timezone';
import { createAuthMiddleware } from '../auth';
import { buildBillPdfBuffer } from '../pdf';

const ALLOWED_PAYMENTS: PaymentType[] = ['Cash', 'eSewa', 'Khalti', 'Udhaar'];

export interface BillRow {
  id: number;
  shop_id: number;
  bill_no: string;
  npt_date: string;
  customer_id: number | null;
  customer_name: string;
  customer_mobile: string;
  payment_type: PaymentType;
  record_type?: BillRecordType;
  total_paisa: number;
  profit_paisa: number;
  created_at: string;
  is_cancelled: number;
  cancel_reason: string;
  cancelled_at: string | null;
}

export interface BillItemRow {
  id: number;
  bill_id: number;
  product_id: number;
  product_name: string;
  unit: string;
  qty: number;
  rate_paisa: number;
  cost_rate_paisa: number;
  amount_paisa: number;
  profit_paisa: number;
}

export function fetchBillWithItems(db: Database.Database, billId: number, shopId: number) {
  const bill = db
    .prepare('SELECT * FROM bills WHERE id = ? AND shop_id = ?')
    .get(billId, shopId) as BillRow | undefined;
  if (!bill) return null;

  const items = db
    .prepare('SELECT * FROM bill_items WHERE bill_id = ? AND shop_id = ? ORDER BY id ASC')
    .all(billId, shopId) as BillItemRow[];

  return {
    id: bill.id,
    shopId: bill.shop_id,
    billNo: bill.bill_no,
    nptDate: bill.npt_date,
    customerId: bill.customer_id,
    customerName: bill.customer_name,
    customerMobile: bill.customer_mobile,
    paymentType: bill.payment_type,
    recordType: (bill.record_type === 'record' ? 'record' : 'bill') as BillRecordType,
    totalPaisa: bill.total_paisa,
    profitPaisa: bill.profit_paisa,
    createdAt: bill.created_at,
    isCancelled: bill.is_cancelled === 1,
    cancelReason: bill.cancel_reason,
    cancelledAt: bill.cancelled_at,
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      unit: i.unit,
      qty: i.qty,
      ratePaisa: i.rate_paisa,
      costRatePaisa: i.cost_rate_paisa,
      amountPaisa: i.amount_paisa,
      profitPaisa: i.profit_paisa,
    })),
  };
}

export function createBillsRouter(getDb: () => Database.Database): Router {
  const router = Router();
  const { requireAuth, requireRole, requireShopContext } = createAuthMiddleware(getDb);

  router.use(requireAuth, requireShopContext);

  router.get('/', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const dateFilter =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : null;

    const rows = (
      dateFilter
        ? db
            .prepare('SELECT * FROM bills WHERE shop_id = ? AND npt_date = ? ORDER BY id DESC')
            .all(shopId, dateFilter)
        : db.prepare('SELECT * FROM bills WHERE shop_id = ? ORDER BY id DESC LIMIT 100').all(shopId)
    ) as BillRow[];

    res.json({
      bills: rows.map((b) => ({
        id: b.id,
        billNo: b.bill_no,
        nptDate: b.npt_date,
        customerId: b.customer_id,
        customerName: b.customer_name,
        customerMobile: b.customer_mobile,
        paymentType: b.payment_type,
        recordType: (b.record_type === 'record' ? 'record' : 'bill') as BillRecordType,
        totalPaisa: b.total_paisa,
        profitPaisa: b.profit_paisa,
        createdAt: b.created_at,
        isCancelled: b.is_cancelled === 1,
        cancelReason: b.cancel_reason,
      })),
    });
  });

  router.get('/:id', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const billId = Number(req.params.id);
    if (!Number.isInteger(billId) || billId <= 0) {
      res.status(400).json({ error: 'Invalid bill ID.' });
      return;
    }

    const bill = fetchBillWithItems(db, billId, shopId);
    if (!bill) {
      res.status(404).json({ error: 'Bill not found.' });
      return;
    }

    res.json({ bill });
  });

  router.get('/:id/pdf', async (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const billId = Number(req.params.id);
    if (!Number.isInteger(billId) || billId <= 0) {
      res.status(400).json({ error: 'Invalid bill ID.' });
      return;
    }

    const bill = fetchBillWithItems(db, billId, shopId);
    if (!bill) {
      res.status(404).json({ error: 'Bill not found.' });
      return;
    }

    try {
      const pdfBuffer = await buildBillPdfBuffer({
        shop: req.auth!.shop!,
        bill,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Bill-${bill.billNo}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('PDF generation error:', err);
      res.status(500).json({ error: 'Could not generate invoice PDF.' });
    }
  });

  router.post('/', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const userId = req.auth!.user.id;

    const paymentType = req.body?.paymentType as PaymentType;
    if (!ALLOWED_PAYMENTS.includes(paymentType)) {
      res.status(400).json({ error: 'Select a valid payment type.' });
      return;
    }
    const recordType: BillRecordType = req.body?.recordType === 'record' ? 'record' : 'bill';

    const customerName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
    const rawMobile = typeof req.body?.customerMobile === 'string' ? req.body.customerMobile.trim() : '';
    const customerMobile = rawMobile ? normalizeNepaliMobile(rawMobile) : '';

    if (paymentType === 'Udhaar') {
      if (!customerName) {
        res.status(400).json({ error: 'Customer name is required for Udhaar bills.' });
        return;
      }
      if (!isValidNepaliMobile(customerMobile)) {
        res.status(400).json({ error: 'Valid 10-digit customer mobile number is required for Udhaar.' });
        return;
      }
    } else if (customerMobile && !isValidNepaliMobile(customerMobile)) {
      res.status(400).json({ error: 'Customer mobile number must be 10 digits.' });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const itemsInput = rawItems.map((it: { productId?: unknown; qty?: unknown; ratePaisa?: unknown }) => ({
      productId: Number(it?.productId),
      qty: Number(it?.qty),
      ratePaisa: it?.ratePaisa !== undefined && it?.ratePaisa !== null ? Number(it.ratePaisa) : undefined,
    }));

    const now = new Date();
    const nowIso = now.toISOString();
    const todayNpt = getNptDateString(now);

    type CreateBillOutcome =
      | { ok: false; error: string; status: number }
      | { ok: true; billId: number };

    const outcome: CreateBillOutcome = db.transaction((): CreateBillOutcome => {
      const productRows = db
        .prepare(
          'SELECT id, name, unit, stock, sell_price_paisa, cost_price_paisa, is_active FROM products WHERE shop_id = ? AND is_active = 1'
        )
        .all(shopId) as Array<{
        id: number;
        name: string;
        unit: ProductSnapshot['unit'];
        stock: number;
        sell_price_paisa: number;
        cost_price_paisa: number;
        is_active: number;
      }>;

      const map = new Map<number, ProductSnapshot>();
      for (const r of productRows) {
        map.set(r.id, {
          id: r.id,
          name: r.name,
          unit: r.unit,
          stock: r.stock,
          sellPricePaisa: r.sell_price_paisa,
          costPricePaisa: r.cost_price_paisa,
          isActive: r.is_active === 1,
        });
      }

      const validation = validateSaleItems(itemsInput, map);
      if (validation.ok === false) {
        return { ok: false, error: validation.error, status: 400 };
      }

      // Generate date-wise bill number per shop
      const lastBillRows = db
        .prepare('SELECT bill_no FROM bills WHERE shop_id = ? AND npt_date = ? ORDER BY id DESC LIMIT 1')
        .get(shopId, todayNpt) as { bill_no: string } | undefined;
      const nextSeq = lastBillRows ? parseBillSequence(lastBillRows.bill_no) + 1 : 1;
      const billNo = formatBillNo(todayNpt, nextSeq);

      // Upsert customer if mobile provided (always when Udhaar, optional otherwise)
      let customerId: number | null = null;
      if (customerMobile) {
        const displayName = customerName || customerMobile;
        const existingCustomer = db
          .prepare('SELECT id, name FROM customers WHERE shop_id = ? AND mobile = ?')
          .get(shopId, customerMobile) as { id: number; name: string } | undefined;

        if (existingCustomer) {
          customerId = existingCustomer.id;
          if (customerName && customerName !== existingCustomer.name) {
            db.prepare('UPDATE customers SET name = ?, is_active = 1 WHERE id = ? AND shop_id = ?').run(
              customerName,
              customerId,
              shopId
            );
          } else {
            db.prepare('UPDATE customers SET is_active = 1 WHERE id = ? AND shop_id = ?').run(
              customerId,
              shopId
            );
          }
        } else {
          const cRes = db
            .prepare('INSERT INTO customers (shop_id, name, mobile, is_active, created_at) VALUES (?, ?, ?, 1, ?)')
            .run(shopId, displayName, customerMobile, nowIso);
          customerId = Number(cRes.lastInsertRowid);
        }
      }

      const billRes = db
        .prepare(
          `INSERT INTO bills (shop_id, bill_no, npt_date, customer_id, customer_name, customer_mobile, payment_type, record_type, total_paisa, profit_paisa, created_by, created_at, is_cancelled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        )
        .run(
          shopId,
          billNo,
          todayNpt,
          customerId,
          customerName,
          customerMobile,
          paymentType,
          recordType,
          validation.totalPaisa,
          validation.profitPaisa,
          userId,
          nowIso
        );
      const billId = Number(billRes.lastInsertRowid);

      const insertItem = db.prepare(
        `INSERT INTO bill_items (shop_id, bill_id, product_id, product_name, unit, qty, rate_paisa, cost_rate_paisa, amount_paisa, profit_paisa)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const deductStock = db.prepare(
        `UPDATE products SET stock = ROUND(stock - ?, 3), updated_at = ?
         WHERE id = ? AND shop_id = ? AND ROUND(stock - ?, 3) >= 0`
      );

      for (const line of validation.lines) {
        insertItem.run(
          shopId,
          billId,
          line.productId,
          line.productName,
          line.unit,
          line.qty,
          line.ratePaisa,
          line.costRatePaisa,
          line.amountPaisa,
          line.profitPaisa
        );

        const stockUpdate = deductStock.run(line.qty, nowIso, line.productId, shopId, line.qty);
        if (stockUpdate.changes === 0) {
          throw new Error(`Stock conflict for ${line.productName}`);
        }
      }

      if (paymentType === 'Udhaar' && customerId) {
        db.prepare(
          `INSERT INTO udhaar_entries (shop_id, customer_id, bill_id, type, amount_paisa, payment_type, note, created_by, npt_date, created_at, is_cancelled)
           VALUES (?, ?, ?, 'liya', ?, 'Udhaar', ?, ?, ?, ?, 0)`
        ).run(
          shopId,
          customerId,
          billId,
          validation.totalPaisa,
          `Bill ${billNo}`,
          userId,
          todayNpt,
          nowIso
        );
      }

      return { ok: true, billId };
    })();

    if (outcome.ok === false) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const bill = fetchBillWithItems(db, outcome.billId, shopId);
    res.status(201).json({ bill });
  });

  router.post('/:id/cancel', requireRole('owner'), (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const userId = req.auth!.user.id;
    const billId = Number(req.params.id);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!Number.isInteger(billId) || billId <= 0) {
      res.status(400).json({ error: 'Invalid bill ID.' });
      return;
    }

    const todayNpt = getNptDateString();
    const nowIso = new Date().toISOString();

    type CancelOutcome =
      | { ok: false; error: string; status: number }
      | { ok: true };

    const result: CancelOutcome = db.transaction((): CancelOutcome => {
      const bill = db
        .prepare('SELECT * FROM bills WHERE id = ? AND shop_id = ?')
        .get(billId, shopId) as BillRow | undefined;

      if (!bill) {
        return { ok: false, error: 'Bill not found.', status: 404 };
      }

      const check = canCancelBill({
        userRole: req.auth!.user.role,
        billNptDate: bill.npt_date,
        todayNptDate: todayNpt,
        isCancelled: bill.is_cancelled === 1,
        reason,
      });

      if (check.ok === false) {
        return { ok: false, error: check.error, status: 400 };
      }

      db.prepare(
        `UPDATE bills
         SET is_cancelled = 1, cancel_reason = ?, cancelled_by = ?, cancelled_at = ?
         WHERE id = ? AND shop_id = ?`
      ).run(reason, userId, nowIso, billId, shopId);

      // Restore stock for each bill item
      const items = db
        .prepare('SELECT product_id, qty FROM bill_items WHERE bill_id = ? AND shop_id = ?')
        .all(billId, shopId) as Array<{ product_id: number; qty: number }>;

      const restoreStock = db.prepare(
        'UPDATE products SET stock = ROUND(stock + ?, 3), updated_at = ? WHERE id = ? AND shop_id = ?'
      );
      for (const item of items) {
        restoreStock.run(item.qty, nowIso, item.product_id, shopId);
      }

      // Soft-cancel linked udhaar entry if this was an Udhaar bill
      db.prepare('UPDATE udhaar_entries SET is_cancelled = 1 WHERE bill_id = ? AND shop_id = ?').run(
        billId,
        shopId
      );

      return { ok: true };
    })();

    if (result.ok === false) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const updatedBill = fetchBillWithItems(db, billId, shopId);
    res.json({ bill: updatedBill });
  });

  return router;
}
