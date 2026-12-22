import type Database from 'better-sqlite3';
import { Router } from 'express';
import { generateProductSku, normalizeSku, PRODUCT_UNITS, type ProductUnit } from '../../src/lib/businessRules';
import { rupeesToPaisa } from '../../src/lib/money';
import { getNptDateString } from '../../src/lib/timezone';
import { createAuthMiddleware } from '../auth';
import { isAllowedImageValue } from './shop';

const ALLOWED_UNITS: readonly ProductUnit[] = PRODUCT_UNITS;

export interface ProductRow {
  id: number;
  shop_id: number;
  name: string;
  company: string;
  sku: string;
  photo: string | null;
  cost_price_paisa: number;
  sell_price_paisa: number;
  stock: number;
  low_stock_limit: number;
  unit: ProductUnit;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export function mapProductRow(r: ProductRow) {
  return {
    id: r.id,
    shopId: r.shop_id,
    name: r.name,
    company: r.company || '',
    sku: r.sku || '',
    photo: r.photo,
    costPricePaisa: r.cost_price_paisa,
    sellPricePaisa: r.sell_price_paisa,
    stock: r.stock,
    lowStockLimit: r.low_stock_limit,
    unit: r.unit,
    isActive: r.is_active === 1,
    isLowStock: r.is_active === 1 && r.stock <= r.low_stock_limit,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function createProductsRouter(getDb: () => Database.Database): Router {
  const router = Router();
  const { requireAuth, requireRole, requireShopContext } = createAuthMiddleware(getDb);

  router.use(requireAuth, requireShopContext);

  router.get('/', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const includeInactive = req.query.includeInactive === '1';

    const rows = (
      includeInactive
        ? db.prepare('SELECT * FROM products WHERE shop_id = ? ORDER BY is_active DESC, name ASC').all(shopId)
        : db.prepare('SELECT * FROM products WHERE shop_id = ? AND is_active = 1 ORDER BY name ASC').all(shopId)
    ) as ProductRow[];

    res.json({ products: rows.map(mapProductRow) });
  });

  router.post('/', requireRole('owner'), (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const userId = req.auth!.user.id;

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const company = typeof req.body?.company === 'string' ? req.body.company.trim() : '';
    const requestedSku = typeof req.body?.sku === 'string' ? normalizeSku(req.body.sku) : '';
    const unit = (req.body?.unit as ProductUnit) || 'piece';
    const photo = typeof req.body?.photo === 'string' && req.body.photo.trim() ? req.body.photo.trim() : null;

    let costPricePaisa: number;
    let sellPricePaisa: number;
    try {
      costPricePaisa = rupeesToPaisa(req.body?.costPrice ?? 0);
      sellPricePaisa = rupeesToPaisa(req.body?.sellPrice ?? 0);
    } catch {
      res.status(400).json({ error: 'Enter valid numeric prices.' });
      return;
    }

    const stock = Number(req.body?.stock ?? 0);
    const lowStockLimit = req.body?.lowStockLimit !== undefined ? Number(req.body.lowStockLimit) : 5;

    if (!name) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    if (!ALLOWED_UNITS.includes(unit)) {
      res.status(400).json({ error: 'Invalid unit.' });
      return;
    }
    if (costPricePaisa < 0 || sellPricePaisa < 0) {
      res.status(400).json({ error: 'Prices cannot be negative.' });
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      res.status(400).json({ error: 'Opening stock cannot be negative.' });
      return;
    }
    if (!Number.isFinite(lowStockLimit) || lowStockLimit < 0) {
      res.status(400).json({ error: 'Low-stock limit cannot be negative.' });
      return;
    }
    if (!isAllowedImageValue(photo)) {
      res.status(400).json({ error: 'Product photo must be compressed under 220 KB.' });
      return;
    }

    const existingSkuRows = db
      .prepare('SELECT sku FROM products WHERE shop_id = ?')
      .all(shopId) as Array<{ sku: string }>;
    const existingSkus = existingSkuRows.map((r) => r.sku);

    if (requestedSku && existingSkus.some((s) => normalizeSku(s) === requestedSku)) {
      res.status(409).json({ error: `SKU "${requestedSku}" already exists in your shop.` });
      return;
    }

    const sku = requestedSku || generateProductSku(name, company, existingSkus);
    const nowIso = new Date().toISOString();
    const todayNpt = getNptDateString();

    const createdId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO products (shop_id, name, company, sku, photo, cost_price_paisa, sell_price_paisa, stock, low_stock_limit, unit, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(
          shopId,
          name,
          company,
          sku,
          photo,
          costPricePaisa,
          sellPricePaisa,
          stock,
          lowStockLimit,
          unit,
          nowIso,
          nowIso
        );
      const pid = Number(info.lastInsertRowid);

      if (stock > 0) {
        db.prepare(
          `INSERT INTO purchases (shop_id, product_id, supplier_name, qty, cost_price_paisa, total_cost_paisa, created_by, purchased_at, npt_date)
           VALUES (?, ?, 'Opening Stock', ?, ?, ?, ?, ?, ?)`
        ).run(shopId, pid, stock, costPricePaisa, Math.round(stock * costPricePaisa), userId, nowIso, todayNpt);
      }

      return pid;
    })();

    const row = db
      .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ?')
      .get(createdId, shopId) as ProductRow;
    res.status(201).json({ product: mapProductRow(row) });
  });

  router.patch('/:id', requireRole('owner'), (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const productId = Number(req.params.id);

    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ?')
      .get(productId, shopId) as ProductRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : existing.name;
    const company =
      typeof req.body?.company === 'string' ? req.body.company.trim() : existing.company || '';

    let sku = existing.sku || '';
    if (req.body?.sku !== undefined) {
      const normalized = typeof req.body.sku === 'string' ? normalizeSku(req.body.sku) : '';
      const otherSkuRows = db
        .prepare('SELECT sku FROM products WHERE shop_id = ? AND id != ?')
        .all(shopId, productId) as Array<{ sku: string }>;
      const otherSkus = otherSkuRows.map((r) => r.sku);
      if (normalized) {
        if (otherSkus.some((s) => normalizeSku(s) === normalized)) {
          res.status(409).json({ error: `SKU "${normalized}" already exists in your shop.` });
          return;
        }
        sku = normalized;
      } else {
        sku = generateProductSku(name, company, otherSkus);
      }
    }

    const unit = req.body?.unit !== undefined ? (req.body.unit as ProductUnit) : existing.unit;
    if (!ALLOWED_UNITS.includes(unit)) {
      res.status(400).json({ error: 'Invalid unit.' });
      return;
    }

    let costPricePaisa = existing.cost_price_paisa;
    let sellPricePaisa = existing.sell_price_paisa;
    try {
      if (req.body?.costPrice !== undefined) costPricePaisa = rupeesToPaisa(req.body.costPrice);
      if (req.body?.sellPrice !== undefined) sellPricePaisa = rupeesToPaisa(req.body.sellPrice);
    } catch {
      res.status(400).json({ error: 'Enter valid numeric prices.' });
      return;
    }

    if (costPricePaisa < 0 || sellPricePaisa < 0) {
      res.status(400).json({ error: 'Prices cannot be negative.' });
      return;
    }

    const lowStockLimit =
      req.body?.lowStockLimit !== undefined ? Number(req.body.lowStockLimit) : existing.low_stock_limit;
    if (!Number.isFinite(lowStockLimit) || lowStockLimit < 0) {
      res.status(400).json({ error: 'Low-stock limit cannot be negative.' });
      return;
    }

    let photo = existing.photo;
    if (req.body?.photo === null) {
      photo = null;
    } else if (typeof req.body?.photo === 'string' && req.body.photo.trim()) {
      if (!isAllowedImageValue(req.body.photo.trim())) {
        res.status(400).json({ error: 'Product photo must be compressed under 220 KB.' });
        return;
      }
      photo = req.body.photo.trim();
    }

    const isActive =
      typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : existing.is_active;

    db.prepare(
      `UPDATE products
       SET name = ?, company = ?, sku = ?, photo = ?, cost_price_paisa = ?, sell_price_paisa = ?, low_stock_limit = ?, unit = ?, is_active = ?, updated_at = ?
       WHERE id = ? AND shop_id = ?`
    ).run(
      name,
      company,
      sku,
      photo,
      costPricePaisa,
      sellPricePaisa,
      lowStockLimit,
      unit,
      isActive,
      new Date().toISOString(),
      productId,
      shopId
    );

    const updated = db
      .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ?')
      .get(productId, shopId) as ProductRow;
    res.json({ product: mapProductRow(updated) });
  });

  // Soft-delete only (deactivates product; historical bills stay intact)
  router.delete('/:id', requireRole('owner'), (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const productId = Number(req.params.id);

    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const info = db
      .prepare('UPDATE products SET is_active = 0, updated_at = ? WHERE id = ? AND shop_id = ?')
      .run(new Date().toISOString(), productId, shopId);

    if (info.changes === 0) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    res.json({ ok: true });
  });

  // Purchase entry (Maal Aaya) -> increases stock + updates cost price inside transaction
  router.post('/:id/purchase', requireRole('owner'), (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;
    const userId = req.auth!.user.id;
    const productId = Number(req.params.id);

    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const qty = Number(req.body?.qty);
    const supplierName = typeof req.body?.supplierName === 'string' ? req.body.supplierName.trim() : '';
    let costPricePaisa: number;
    try {
      costPricePaisa = rupeesToPaisa(req.body?.costPrice);
    } catch {
      res.status(400).json({ error: 'Enter a valid cost price.' });
      return;
    }

    if (!Number.isFinite(qty) || qty <= 0) {
      res.status(400).json({ error: 'Purchase quantity must be greater than zero.' });
      return;
    }
    if (costPricePaisa < 0) {
      res.status(400).json({ error: 'Cost price cannot be negative.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const todayNpt = getNptDateString();

    const result = db.transaction(() => {
      const product = db
        .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ? AND is_active = 1')
        .get(productId, shopId) as ProductRow | undefined;

      if (!product) {
        return { notFound: true } as const;
      }

      const totalCostPaisa = Math.round(qty * costPricePaisa);
      db.prepare(
        `INSERT INTO purchases (shop_id, product_id, supplier_name, qty, cost_price_paisa, total_cost_paisa, created_by, purchased_at, npt_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(shopId, productId, supplierName, qty, costPricePaisa, totalCostPaisa, userId, nowIso, todayNpt);

      db.prepare(
        `UPDATE products
         SET stock = ROUND(stock + ?, 3), cost_price_paisa = ?, updated_at = ?
         WHERE id = ? AND shop_id = ?`
      ).run(qty, costPricePaisa, nowIso, productId, shopId);

      const updated = db
        .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ?')
        .get(productId, shopId) as ProductRow;
      return { product: mapProductRow(updated) } as const;
    })();

    if ('notFound' in result) {
      res.status(404).json({ error: 'Active product not found.' });
      return;
    }

    res.status(201).json({ product: result.product });
  });

  router.get('/purchases', (req, res) => {
    const db = getDb();
    const shopId = req.auth!.user.shopId!;

    const rows = db
      .prepare(
        `SELECT pu.*, pr.name AS product_name, pr.unit
         FROM purchases pu
         JOIN products pr ON pr.id = pu.product_id AND pr.shop_id = pu.shop_id
         WHERE pu.shop_id = ?
         ORDER BY pu.id DESC
         LIMIT 50`
      )
      .all(shopId) as Array<{
      id: number;
      product_id: number;
      product_name: string;
      unit: string;
      supplier_name: string;
      qty: number;
      cost_price_paisa: number;
      total_cost_paisa: number;
      purchased_at: string;
      npt_date: string;
    }>;

    res.json({
      purchases: rows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        unit: r.unit,
        supplierName: r.supplier_name,
        qty: r.qty,
        costPricePaisa: r.cost_price_paisa,
        totalCostPaisa: r.total_cost_paisa,
        purchasedAt: r.purchased_at,
        nptDate: r.npt_date,
      })),
    });
  });

  return router;
}
