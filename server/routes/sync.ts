import type Database from 'better-sqlite3';
import { Router } from 'express';
import {
  formatBillNo,
  generateProductSku,
  isValidNepaliMobile,
  normalizeNepaliMobile,
  normalizeSku,
  parseBillSequence,
  PRODUCT_UNITS,
  type BillRecordType,
  type PaymentType,
  type ProductUnit,
} from '../../src/lib/businessRules';
import { computeLineAmountPaisa, computeLineProfitPaisa, rupeesToPaisa } from '../../src/lib/money';
import { getNptDateString } from '../../src/lib/timezone';
import { createAuthMiddleware } from '../auth';
import type { BillItemRow, BillRow } from './bills';
import { mapProductRow, type ProductRow } from './products';
import { isAllowedImageValue } from './shop';

const ALLOWED_PAYMENTS: PaymentType[] = ['Cash', 'eSewa', 'Khalti', 'Udhaar'];
const ALLOWED_UNITS: readonly ProductUnit[] = PRODUCT_UNITS;
const JAMA_PAYMENTS: PaymentType[] = ['Cash', 'eSewa', 'Khalti'];

export function recalculateProductStock(db: Database.Database, shopId: number, productId: number): number {
  const purAgg = db
    .prepare('SELECT COALESCE(SUM(qty), 0) AS total FROM purchases WHERE shop_id = ? AND product_id = ?')
    .get(shopId, productId) as { total: number };
  const soldAgg = db
    .prepare(
      `SELECT COALESCE(SUM(bi.qty), 0) AS total
       FROM bill_items bi
       JOIN bills b ON b.id = bi.bill_id AND b.shop_id = bi.shop_id
       WHERE bi.shop_id = ? AND bi.product_id = ? AND b.is_cancelled = 0`
    )
    .get(shopId, productId) as { total: number };

  const computed = Math.max(0, Number((purAgg.total - soldAgg.total).toFixed(3)));
  db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE id = ? AND shop_id = ?').run(
    computed,
    new Date().toISOString(),
    productId,
    shopId
  );
  return computed;
}

export interface SyncPushOperation {
  clientUuid: string;
  opType: 'product_create' | 'purchase_create' | 'bill_create' | 'jama_create';
  createdAt?: string;
  nptDate?: string;
  payload: Record<string, unknown>;
}

export interface SyncPushItemResult {
  clientUuid: string;
  opType: string;
  status: 'synced' | 'already_synced' | 'error';
  serverId?: number;
  billNo?: string;
  error?: string;
}

export function createSyncRouter(getDb: () => Database.Database): Router {
  const router = Router();
  const { requireAuth, requireShopContext } = createAuthMiddleware(getDb);

  router.use(requireAuth, requireShopContext);

  // Pull complete shop snapshot for offline-first IndexedDB hydration
  router.get('/pull', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;

    const productRows = db
      .prepare('SELECT * FROM products WHERE shop_id = ? AND is_active = 1 ORDER BY name ASC')
      .all(shopId) as ProductRow[];

    const customerRows = db
      .prepare('SELECT id, name, mobile, created_at FROM customers WHERE shop_id = ? AND is_active = 1 ORDER BY name ASC')
      .all(shopId) as Array<{ id: number; name: string; mobile: string; created_at: string }>;

    const udhaarRows = db
      .prepare(
        `SELECT u.id, u.customer_id, u.bill_id, b.bill_no, u.type, u.amount_paisa, u.payment_type, u.note, u.npt_date, u.created_at
         FROM udhaar_entries u
         LEFT JOIN bills b ON b.id = u.bill_id AND b.shop_id = u.shop_id
         WHERE u.shop_id = ? AND u.is_cancelled = 0
         ORDER BY u.id DESC`
      )
      .all(shopId) as Array<{
      id: number;
      customer_id: number;
      bill_id: number | null;
      bill_no: string | null;
      type: 'liya' | 'jama';
      amount_paisa: number;
      payment_type: PaymentType;
      note: string;
      npt_date: string;
      created_at: string;
    }>;

    const billRows = db
      .prepare('SELECT * FROM bills WHERE shop_id = ? ORDER BY id DESC LIMIT 1000')
      .all(shopId) as BillRow[];

    const billItemRows = db
      .prepare(
        `SELECT bi.* FROM bill_items bi
         JOIN bills b ON b.id = bi.bill_id AND b.shop_id = bi.shop_id
         WHERE bi.shop_id = ?
         AND b.id IN (SELECT id FROM bills WHERE shop_id = ? ORDER BY id DESC LIMIT 1000)
         ORDER BY bi.id ASC`
      )
      .all(shopId, shopId) as BillItemRow[];

    const itemsByBill = new Map<number, BillItemRow[]>();
    for (const it of billItemRows) {
      const list = itemsByBill.get(it.bill_id) ?? [];
      list.push(it);
      itemsByBill.set(it.bill_id, list);
    }

    res.json({
      syncedAt: new Date().toISOString(),
      shop: req.auth!.shop,
      products: productRows.map(mapProductRow),
      customers: customerRows,
      udhaarEntries: udhaarRows.map((u) => ({
        id: u.id,
        customerId: u.customer_id,
        billId: u.bill_id,
        billNo: u.bill_no,
        type: u.type,
        amountPaisa: u.amount_paisa,
        paymentType: u.payment_type,
        note: u.note,
        nptDate: u.npt_date,
        createdAt: u.created_at,
      })),
      bills: billRows.map((b) => ({
        id: b.id,
        shopId: b.shop_id,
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
        cancelledAt: b.cancelled_at,
        items: (itemsByBill.get(b.id) ?? []).map((i) => ({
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
      })),
    });
  });

  // Push ordered offline operations idempotently inside a single DB transaction
  router.post('/push', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const userId = req.auth!.user.id;
    const userRole = req.auth!.user.role;
    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as SyncPushOperation[]) : [];

    if (rawItems.length === 0) {
      res.json({ ok: true, results: [] });
      return;
    }

    const results: SyncPushItemResult[] = db.transaction(() => {
      const productUuidMap = new Map<string, number>();
      const existingUuids = db
        .prepare('SELECT id, client_uuid FROM products WHERE shop_id = ? AND client_uuid IS NOT NULL')
        .all(shopId) as Array<{ id: number; client_uuid: string }>;
      for (const row of existingUuids) {
        productUuidMap.set(row.client_uuid, row.id);
      }

      const affectedProductIds = new Set<number>();
      const out: SyncPushItemResult[] = [];

      for (const op of rawItems) {
        const clientUuid = typeof op?.clientUuid === 'string' ? op.clientUuid.trim() : '';
        if (!clientUuid) {
          out.push({ clientUuid: '', opType: String(op?.opType || ''), status: 'error', error: 'Missing clientUuid.' });
          continue;
        }

        const safeCreatedAt =
          typeof op.createdAt === 'string' && !Number.isNaN(Date.parse(op.createdAt))
            ? new Date(op.createdAt).toISOString()
            : new Date().toISOString();
        const safeNptDate =
          typeof op.nptDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(op.nptDate)
            ? op.nptDate
            : getNptDateString(new Date(safeCreatedAt));
        const payload = op.payload || {};

        if (op.opType === 'product_create') {
          if (userRole !== 'owner') {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Owner role required.' });
            continue;
          }

          const existing = db
            .prepare('SELECT id FROM products WHERE shop_id = ? AND client_uuid = ?')
            .get(shopId, clientUuid) as { id: number } | undefined;
          if (existing) {
            productUuidMap.set(clientUuid, existing.id);
            out.push({ clientUuid, opType: op.opType, status: 'already_synced', serverId: existing.id });
            continue;
          }

          const name = typeof payload.name === 'string' ? payload.name.trim() : '';
          const company = typeof payload.company === 'string' ? payload.company.trim() : '';
          const requestedSku = typeof payload.sku === 'string' ? normalizeSku(payload.sku) : '';
          const unit = (payload.unit as ProductUnit) || 'piece';
          const photo = typeof payload.photo === 'string' && payload.photo.trim() ? payload.photo.trim() : null;
          let costPricePaisa = 0;
          let sellPricePaisa = 0;
          try {
            costPricePaisa = rupeesToPaisa((payload.costPrice ?? 0) as string | number);
            sellPricePaisa = rupeesToPaisa((payload.sellPrice ?? 0) as string | number);
          } catch {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid prices.' });
            continue;
          }
          const stock = Math.max(0, Number(payload.stock ?? 0));
          const lowStockLimit = Math.max(0, Number(payload.lowStockLimit ?? 5));

          if (!name || !ALLOWED_UNITS.includes(unit) || !isAllowedImageValue(photo)) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid product payload.' });
            continue;
          }

          const existingSkus = (
            db.prepare('SELECT sku FROM products WHERE shop_id = ?').all(shopId) as Array<{ sku: string }>
          ).map((r) => r.sku);
          const skuTaken = requestedSku && existingSkus.some((s) => normalizeSku(s) === requestedSku);
          const finalSku =
            requestedSku && !skuTaken ? requestedSku : generateProductSku(name, company, existingSkus);

          const info = db
            .prepare(
              `INSERT INTO products (shop_id, name, company, sku, photo, cost_price_paisa, sell_price_paisa, stock, low_stock_limit, unit, is_active, created_at, updated_at, client_uuid)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
            )
            .run(
              shopId,
              name,
              company,
              finalSku,
              photo,
              costPricePaisa,
              sellPricePaisa,
              stock,
              lowStockLimit,
              unit,
              safeCreatedAt,
              safeCreatedAt,
              clientUuid
            );
          const pid = Number(info.lastInsertRowid);
          productUuidMap.set(clientUuid, pid);

          if (stock > 0) {
            db.prepare(
              `INSERT OR IGNORE INTO purchases (shop_id, product_id, supplier_name, qty, cost_price_paisa, total_cost_paisa, created_by, purchased_at, npt_date, client_uuid)
               VALUES (?, ?, 'Opening Stock', ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              shopId,
              pid,
              stock,
              costPricePaisa,
              Math.round(stock * costPricePaisa),
              userId,
              safeCreatedAt,
              safeNptDate,
              `${clientUuid}:open`
            );
          }
          affectedProductIds.add(pid);
          out.push({ clientUuid, opType: op.opType, status: 'synced', serverId: pid });
          continue;
        }

        if (op.opType === 'purchase_create') {
          if (userRole !== 'owner') {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Owner role required.' });
            continue;
          }

          const existing = db
            .prepare('SELECT id FROM purchases WHERE shop_id = ? AND client_uuid = ?')
            .get(shopId, clientUuid) as { id: number } | undefined;
          if (existing) {
            out.push({ clientUuid, opType: op.opType, status: 'already_synced', serverId: existing.id });
            continue;
          }

          const targetUuid = typeof payload.productClientUuid === 'string' ? payload.productClientUuid : '';
          const productId = targetUuid
            ? productUuidMap.get(targetUuid) ?? 0
            : Number(payload.productId ?? 0);

          const product = db
            .prepare('SELECT id FROM products WHERE id = ? AND shop_id = ?')
            .get(productId, shopId) as { id: number } | undefined;
          if (!product) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Target product not found.' });
            continue;
          }

          const qty = Number(payload.qty ?? 0);
          let costPricePaisa = 0;
          try {
            costPricePaisa = rupeesToPaisa((payload.costPrice ?? 0) as string | number);
          } catch {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid cost price.' });
            continue;
          }
          if (!Number.isFinite(qty) || qty <= 0) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid purchase qty.' });
            continue;
          }

          const supplierName = typeof payload.supplierName === 'string' ? payload.supplierName.trim() : '';
          const info = db
            .prepare(
              `INSERT INTO purchases (shop_id, product_id, supplier_name, qty, cost_price_paisa, total_cost_paisa, created_by, purchased_at, npt_date, client_uuid)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              shopId,
              productId,
              supplierName,
              qty,
              costPricePaisa,
              Math.round(qty * costPricePaisa),
              userId,
              safeCreatedAt,
              safeNptDate,
              clientUuid
            );
          db.prepare('UPDATE products SET cost_price_paisa = ?, updated_at = ? WHERE id = ? AND shop_id = ?').run(
            costPricePaisa,
            safeCreatedAt,
            productId,
            shopId
          );
          affectedProductIds.add(productId);
          out.push({ clientUuid, opType: op.opType, status: 'synced', serverId: Number(info.lastInsertRowid) });
          continue;
        }

        if (op.opType === 'bill_create') {
          const existing = db
            .prepare('SELECT id, bill_no FROM bills WHERE shop_id = ? AND client_uuid = ?')
            .get(shopId, clientUuid) as { id: number; bill_no: string } | undefined;
          if (existing) {
            out.push({
              clientUuid,
              opType: op.opType,
              status: 'already_synced',
              serverId: existing.id,
              billNo: existing.bill_no,
            });
            continue;
          }

          const paymentType = payload.paymentType as PaymentType;
          if (!ALLOWED_PAYMENTS.includes(paymentType)) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid payment type.' });
            continue;
          }
          const recordType: BillRecordType = payload.recordType === 'record' ? 'record' : 'bill';

          const customerName = typeof payload.customerName === 'string' ? payload.customerName.trim() : '';
          const rawMobile = typeof payload.customerMobile === 'string' ? payload.customerMobile.trim() : '';
          const customerMobile = rawMobile ? normalizeNepaliMobile(rawMobile) : '';

          if (paymentType === 'Udhaar' && (!customerName || !isValidNepaliMobile(customerMobile))) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Valid Udhaar customer required.' });
            continue;
          }

          const itemsArr = Array.isArray(payload.items)
            ? (payload.items as Array<{
                productId?: number;
                productClientUuid?: string;
                qty: number;
                ratePaisa?: unknown;
              }>)
            : [];
          if (itemsArr.length === 0) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Bill has no items.' });
            continue;
          }

          // Merge item quantities & resolve product snapshots from DB (supports offline newly created products)
          const mergedLines = new Map<number, { prod: ProductRow; qty: number; ratePaisa?: number }>();
          let lineError = '';
          for (const it of itemsArr) {
            const resolvedId = it.productClientUuid
              ? productUuidMap.get(it.productClientUuid) ?? 0
              : Number(it.productId ?? 0);
            const qty = Number(it.qty ?? 0);
            const hasCustomRate = it.ratePaisa !== undefined && it.ratePaisa !== null;
            const parsedRate = hasCustomRate ? Number(it.ratePaisa) : undefined;
            if (
              !Number.isInteger(resolvedId) ||
              resolvedId <= 0 ||
              !Number.isFinite(qty) ||
              qty <= 0 ||
              (parsedRate !== undefined && (!Number.isInteger(parsedRate) || parsedRate < 0))
            ) {
              lineError = 'Invalid item, quantity, or price.';
              break;
            }
            const prod = db
              .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ?')
              .get(resolvedId, shopId) as ProductRow | undefined;
            if (!prod) {
              lineError = 'Product missing on server.';
              break;
            }
            const prev = mergedLines.get(resolvedId);
            mergedLines.set(resolvedId, {
              prod,
              qty: Number(((prev?.qty ?? 0) + qty).toFixed(3)),
              ratePaisa: parsedRate ?? prev?.ratePaisa,
            });
          }

          if (lineError || mergedLines.size === 0) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: lineError || 'Invalid lines.' });
            continue;
          }

          let totalPaisa = 0;
          let profitPaisa = 0;
          const computedLines = Array.from(mergedLines.values()).map(({ prod, qty, ratePaisa }) => {
            const effectiveRatePaisa = ratePaisa ?? prod.sell_price_paisa;
            const amountPaisa = computeLineAmountPaisa(qty, effectiveRatePaisa);
            const lineProfitPaisa = computeLineProfitPaisa(qty, effectiveRatePaisa, prod.cost_price_paisa);
            totalPaisa += amountPaisa;
            profitPaisa += lineProfitPaisa;
            return { prod, qty, effectiveRatePaisa, amountPaisa, lineProfitPaisa };
          });

          const lastBill = db
            .prepare('SELECT bill_no FROM bills WHERE shop_id = ? AND npt_date = ? ORDER BY id DESC LIMIT 1')
            .get(shopId, safeNptDate) as { bill_no: string } | undefined;
          const nextSeq = lastBill ? parseBillSequence(lastBill.bill_no) + 1 : 1;
          const billNo = formatBillNo(safeNptDate, nextSeq);

          let customerId: number | null = null;
          if (customerMobile && isValidNepaliMobile(customerMobile)) {
            const displayName = customerName || customerMobile;
            const existingCust = db
              .prepare('SELECT id, name FROM customers WHERE shop_id = ? AND mobile = ?')
              .get(shopId, customerMobile) as { id: number; name: string } | undefined;
            if (existingCust) {
              customerId = existingCust.id;
              if (customerName && customerName !== existingCust.name) {
                db.prepare('UPDATE customers SET name = ?, is_active = 1 WHERE id = ? AND shop_id = ?').run(
                  customerName,
                  customerId,
                  shopId
                );
              }
            } else {
              const cRes = db
                .prepare('INSERT INTO customers (shop_id, name, mobile, is_active, created_at) VALUES (?, ?, ?, 1, ?)')
                .run(shopId, displayName, customerMobile, safeCreatedAt);
              customerId = Number(cRes.lastInsertRowid);
            }
          }

          const billRes = db
            .prepare(
              `INSERT INTO bills (shop_id, bill_no, npt_date, customer_id, customer_name, customer_mobile, payment_type, record_type, total_paisa, profit_paisa, created_by, created_at, is_cancelled, client_uuid)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
            )
            .run(
              shopId,
              billNo,
              safeNptDate,
              customerId,
              customerName,
              customerMobile,
              paymentType,
              recordType,
              totalPaisa,
              profitPaisa,
              userId,
              safeCreatedAt,
              clientUuid
            );
          const billId = Number(billRes.lastInsertRowid);

          const insertItem = db.prepare(
            `INSERT INTO bill_items (shop_id, bill_id, product_id, product_name, unit, qty, rate_paisa, cost_rate_paisa, amount_paisa, profit_paisa)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          for (const line of computedLines) {
            insertItem.run(
              shopId,
              billId,
              line.prod.id,
              line.prod.name,
              line.prod.unit,
              line.qty,
              line.effectiveRatePaisa,
              line.prod.cost_price_paisa,
              line.amountPaisa,
              line.lineProfitPaisa
            );
            affectedProductIds.add(line.prod.id);
          }

          if (paymentType === 'Udhaar' && customerId) {
            db.prepare(
              `INSERT OR IGNORE INTO udhaar_entries (shop_id, customer_id, bill_id, type, amount_paisa, payment_type, note, created_by, npt_date, created_at, is_cancelled, client_uuid)
               VALUES (?, ?, ?, 'liya', ?, 'Udhaar', ?, ?, ?, ?, 0, ?)`
            ).run(
              shopId,
              customerId,
              billId,
              totalPaisa,
              `Bill ${billNo}`,
              userId,
              safeNptDate,
              safeCreatedAt,
              `${clientUuid}:liya`
            );
          }

          out.push({ clientUuid, opType: op.opType, status: 'synced', serverId: billId, billNo });
          continue;
        }

        if (op.opType === 'jama_create') {
          const existing = db
            .prepare('SELECT id FROM udhaar_entries WHERE shop_id = ? AND client_uuid = ?')
            .get(shopId, clientUuid) as { id: number } | undefined;
          if (existing) {
            out.push({ clientUuid, opType: op.opType, status: 'already_synced', serverId: existing.id });
            continue;
          }

          const paymentType = payload.paymentType as PaymentType;
          if (!JAMA_PAYMENTS.includes(paymentType)) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid Jama payment type.' });
            continue;
          }

          let amountPaisa = 0;
          try {
            amountPaisa = rupeesToPaisa((payload.amount ?? 0) as string | number);
          } catch {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Invalid Jama amount.' });
            continue;
          }
          if (amountPaisa <= 0) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Jama must be positive.' });
            continue;
          }

          const custMobileRaw = typeof payload.customerMobile === 'string' ? payload.customerMobile : '';
          const custMobile = custMobileRaw ? normalizeNepaliMobile(custMobileRaw) : '';
          let cust: { id: number } | undefined;
          if (custMobile) {
            cust = db
              .prepare('SELECT id FROM customers WHERE shop_id = ? AND mobile = ?')
              .get(shopId, custMobile) as { id: number } | undefined;
          }
          if (!cust && Number(payload.customerId) > 0) {
            cust = db
              .prepare('SELECT id FROM customers WHERE id = ? AND shop_id = ?')
              .get(Number(payload.customerId), shopId) as { id: number } | undefined;
          }
          if (!cust) {
            out.push({ clientUuid, opType: op.opType, status: 'error', error: 'Customer not found.' });
            continue;
          }

          const note = typeof payload.note === 'string' ? payload.note.trim() : '';
          const info = db
            .prepare(
              `INSERT INTO udhaar_entries (shop_id, customer_id, bill_id, type, amount_paisa, payment_type, note, created_by, npt_date, created_at, is_cancelled, client_uuid)
               VALUES (?, ?, NULL, 'jama', ?, ?, ?, ?, ?, ?, 0, ?)`
            )
            .run(
              shopId,
              cust.id,
              amountPaisa,
              paymentType,
              note || 'Jama repayment',
              userId,
              safeNptDate,
              safeCreatedAt,
              clientUuid
            );
          out.push({ clientUuid, opType: op.opType, status: 'synced', serverId: Number(info.lastInsertRowid) });
          continue;
        }

        out.push({ clientUuid, opType: String(op.opType), status: 'error', error: 'Unsupported sync operation.' });
      }

      // Recalculate stock from append-only purchase & bill_item transactions for every touched product
      for (const pid of affectedProductIds) {
        recalculateProductStock(db, shopId, pid);
      }

      return out;
    })();

    res.json({ ok: true, results });
  });

  return router;
}
