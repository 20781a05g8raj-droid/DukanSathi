import type Database from 'better-sqlite3';
import { Router } from 'express';
import { getNptDateString, getNptMonthString } from '../../src/lib/timezone';
import { createAuthMiddleware } from '../auth';
import { buildDailyReportPdfBuffer, buildMonthlyReportPdfBuffer } from '../pdf';
import { mapProductRow, type ProductRow } from './products';
import type { BillRow } from './bills';

export function queryDailySummary(db: Database.Database, shopId: number, nptDate: string) {
  const agg = db
    .prepare(
      `SELECT
        COUNT(*) AS bill_count,
        COALESCE(SUM(total_paisa), 0) AS total_sale_paisa,
        COALESCE(SUM(profit_paisa), 0) AS total_profit_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Cash' THEN total_paisa ELSE 0 END), 0) AS cash_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'eSewa' THEN total_paisa ELSE 0 END), 0) AS esewa_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Khalti' THEN total_paisa ELSE 0 END), 0) AS khalti_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Udhaar' THEN total_paisa ELSE 0 END), 0) AS udhaar_paisa
      FROM bills
      WHERE shop_id = ? AND npt_date = ? AND is_cancelled = 0`
    )
    .get(shopId, nptDate) as {
    bill_count: number;
    total_sale_paisa: number;
    total_profit_paisa: number;
    cash_paisa: number;
    esewa_paisa: number;
    khalti_paisa: number;
    udhaar_paisa: number;
  };

  const udhaarAgg = db
    .prepare(
      `SELECT COALESCE(SUM(cust_bal), 0) AS total_outstanding_paisa
       FROM (
         SELECT SUM(CASE WHEN u.type = 'liya' THEN u.amount_paisa ELSE -u.amount_paisa END) AS cust_bal
         FROM udhaar_entries u
         JOIN customers c ON c.id = u.customer_id AND c.shop_id = u.shop_id
         WHERE u.shop_id = ? AND u.is_cancelled = 0 AND c.is_active = 1
         GROUP BY u.customer_id
         HAVING cust_bal > 0
       )`
    )
    .get(shopId) as { total_outstanding_paisa: number };

  const jamaTodayAgg = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paisa), 0) AS jama_today_paisa
       FROM udhaar_entries
       WHERE shop_id = ? AND npt_date = ? AND type = 'jama' AND is_cancelled = 0`
    )
    .get(shopId, nptDate) as { jama_today_paisa: number };

  return {
    nptDate,
    billCount: agg.bill_count,
    totalSalePaisa: agg.total_sale_paisa,
    totalProfitPaisa: agg.total_profit_paisa,
    split: {
      Cash: agg.cash_paisa,
      eSewa: agg.esewa_paisa,
      Khalti: agg.khalti_paisa,
      Udhaar: agg.udhaar_paisa,
    },
    totalUdhaarOutstandingPaisa: udhaarAgg.total_outstanding_paisa,
    jamaTodayPaisa: jamaTodayAgg.jama_today_paisa,
  };
}

export function queryMonthlySummary(db: Database.Database, shopId: number, nptMonth: string) {
  const agg = db
    .prepare(
      `SELECT
        COUNT(*) AS bill_count,
        COALESCE(SUM(total_paisa), 0) AS total_sale_paisa,
        COALESCE(SUM(profit_paisa), 0) AS total_profit_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Cash' THEN total_paisa ELSE 0 END), 0) AS cash_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'eSewa' THEN total_paisa ELSE 0 END), 0) AS esewa_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Khalti' THEN total_paisa ELSE 0 END), 0) AS khalti_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Udhaar' THEN total_paisa ELSE 0 END), 0) AS udhaar_paisa
      FROM bills
      WHERE shop_id = ? AND substr(npt_date, 1, 7) = ? AND is_cancelled = 0`
    )
    .get(shopId, nptMonth) as {
    bill_count: number;
    total_sale_paisa: number;
    total_profit_paisa: number;
    cash_paisa: number;
    esewa_paisa: number;
    khalti_paisa: number;
    udhaar_paisa: number;
  };

  const udhaarAgg = db
    .prepare(
      `SELECT COALESCE(SUM(cust_bal), 0) AS total_outstanding_paisa
       FROM (
         SELECT SUM(CASE WHEN u.type = 'liya' THEN u.amount_paisa ELSE -u.amount_paisa END) AS cust_bal
         FROM udhaar_entries u
         JOIN customers c ON c.id = u.customer_id AND c.shop_id = u.shop_id
         WHERE u.shop_id = ? AND u.is_cancelled = 0 AND c.is_active = 1
         GROUP BY u.customer_id
         HAVING cust_bal > 0
       )`
    )
    .get(shopId) as { total_outstanding_paisa: number };

  const jamaMonthAgg = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paisa), 0) AS jama_month_paisa
       FROM udhaar_entries
       WHERE shop_id = ? AND substr(npt_date, 1, 7) = ? AND type = 'jama' AND is_cancelled = 0`
    )
    .get(shopId, nptMonth) as { jama_month_paisa: number };

  const dayRows = db
    .prepare(
      `SELECT
        npt_date,
        COUNT(*) AS bill_count,
        COALESCE(SUM(total_paisa), 0) AS total_sale_paisa,
        COALESCE(SUM(profit_paisa), 0) AS total_profit_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Cash' THEN total_paisa ELSE 0 END), 0) AS cash_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'eSewa' THEN total_paisa ELSE 0 END), 0) AS esewa_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Khalti' THEN total_paisa ELSE 0 END), 0) AS khalti_paisa,
        COALESCE(SUM(CASE WHEN payment_type = 'Udhaar' THEN total_paisa ELSE 0 END), 0) AS udhaar_paisa
      FROM bills
      WHERE shop_id = ? AND substr(npt_date, 1, 7) = ? AND is_cancelled = 0
      GROUP BY npt_date
      ORDER BY npt_date DESC`
    )
    .all(shopId, nptMonth) as Array<{
    npt_date: string;
    bill_count: number;
    total_sale_paisa: number;
    total_profit_paisa: number;
    cash_paisa: number;
    esewa_paisa: number;
    khalti_paisa: number;
    udhaar_paisa: number;
  }>;

  return {
    nptMonth,
    billCount: agg.bill_count,
    totalSalePaisa: agg.total_sale_paisa,
    totalProfitPaisa: agg.total_profit_paisa,
    split: {
      Cash: agg.cash_paisa,
      eSewa: agg.esewa_paisa,
      Khalti: agg.khalti_paisa,
      Udhaar: agg.udhaar_paisa,
    },
    totalUdhaarOutstandingPaisa: udhaarAgg.total_outstanding_paisa,
    jamaMonthPaisa: jamaMonthAgg.jama_month_paisa,
    dailyBreakdown: dayRows.map((d) => ({
      nptDate: d.npt_date,
      billCount: d.bill_count,
      totalSalePaisa: d.total_sale_paisa,
      totalProfitPaisa: d.total_profit_paisa,
      cashPaisa: d.cash_paisa,
      esewaPaisa: d.esewa_paisa,
      khaltiPaisa: d.khalti_paisa,
      udhaarPaisa: d.udhaar_paisa,
    })),
  };
}

export function createReportsRouter(getDb: () => Database.Database): Router {
  const router = Router();
  const { requireAuth, requireShopContext } = createAuthMiddleware(getDb);

  router.use(requireAuth, requireShopContext);

  router.get('/dashboard', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const todayNpt = getNptDateString();

    const summary = queryDailySummary(db, shopId, todayNpt);

    const lowStockRows = db
      .prepare(
        `SELECT * FROM products
         WHERE shop_id = ? AND is_active = 1 AND stock <= low_stock_limit
         ORDER BY stock ASC, name ASC`
      )
      .all(shopId) as ProductRow[];

    res.json({
      ...summary,
      lowStockProducts: lowStockRows.map(mapProductRow),
    });
  });

  router.get('/daily', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getNptDateString();

    const summary = queryDailySummary(db, shopId, targetDate);

    const billRows = db
      .prepare('SELECT * FROM bills WHERE shop_id = ? AND npt_date = ? ORDER BY id DESC')
      .all(shopId, targetDate) as BillRow[];

    res.json({
      ...summary,
      bills: billRows.map((b) => ({
        id: b.id,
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

  router.get('/daily/pdf', async (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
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
      const pdfBuffer = await buildDailyReportPdfBuffer({
        shop: req.auth!.shop!,
        summary,
        bills: billsWithItems,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Hisaab-${targetDate}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Daily PDF error:', err);
      res.status(500).json({ error: 'Could not generate daily PDF.' });
    }
  });

  router.get('/monthly', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const targetMonth =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getNptMonthString();

    const summary = queryMonthlySummary(db, shopId, targetMonth);
    res.json(summary);
  });

  router.get('/monthly/pdf', async (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const targetMonth =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getNptMonthString();

    const summary = queryMonthlySummary(db, shopId, targetMonth);

    try {
      const pdfBuffer = await buildMonthlyReportPdfBuffer({
        shop: req.auth!.shop!,
        summary,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Monthly-Hisaab-${targetMonth}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Monthly PDF error:', err);
      res.status(500).json({ error: 'Could not generate monthly PDF.' });
    }
  });

  return router;
}

