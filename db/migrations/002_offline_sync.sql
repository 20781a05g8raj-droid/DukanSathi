-- DukaanSathi V2 Offline-First Sync Support
-- Adds client_uuid idempotency keys across append-only & syncable tables
-- and reconciles baseline opening purchases so stock recalculation matches ledger transactions.

ALTER TABLE products ADD COLUMN client_uuid TEXT;
ALTER TABLE purchases ADD COLUMN client_uuid TEXT;
ALTER TABLE customers ADD COLUMN client_uuid TEXT;
ALTER TABLE bills ADD COLUMN client_uuid TEXT;
ALTER TABLE udhaar_entries ADD COLUMN client_uuid TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_shop_uuid
  ON products(shop_id, client_uuid) WHERE client_uuid IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_shop_uuid
  ON purchases(shop_id, client_uuid) WHERE client_uuid IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_shop_uuid
  ON customers(shop_id, client_uuid) WHERE client_uuid IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bills_shop_uuid
  ON bills(shop_id, client_uuid) WHERE client_uuid IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_udhaar_shop_uuid
  ON udhaar_entries(shop_id, client_uuid) WHERE client_uuid IS NOT NULL;

-- Backfill baseline ledger purchase entries where pre-migration seeded bills were not subtracted from opening purchase qty
INSERT INTO purchases (shop_id, product_id, supplier_name, qty, cost_price_paisa, total_cost_paisa, created_by, purchased_at, npt_date)
SELECT
  p.shop_id,
  p.id,
  'Opening Stock Adjustment',
  ROUND(
    p.stock - (
      COALESCE((SELECT SUM(pu.qty) FROM purchases pu WHERE pu.shop_id = p.shop_id AND pu.product_id = p.id), 0) -
      COALESCE((SELECT SUM(bi.qty) FROM bill_items bi JOIN bills b ON b.id = bi.bill_id AND b.shop_id = bi.shop_id WHERE bi.shop_id = p.shop_id AND bi.product_id = p.id AND b.is_cancelled = 0), 0)
    ),
    3
  ),
  p.cost_price_paisa,
  ROUND(
    (p.stock - (
      COALESCE((SELECT SUM(pu.qty) FROM purchases pu WHERE pu.shop_id = p.shop_id AND pu.product_id = p.id), 0) -
      COALESCE((SELECT SUM(bi.qty) FROM bill_items bi JOIN bills b ON b.id = bi.bill_id AND b.shop_id = bi.shop_id WHERE bi.shop_id = p.shop_id AND bi.product_id = p.id AND b.is_cancelled = 0), 0)
    )) * p.cost_price_paisa
  ),
  NULL,
  p.created_at,
  substr(p.created_at, 1, 10)
FROM products p
WHERE ROUND(
  p.stock - (
    COALESCE((SELECT SUM(pu.qty) FROM purchases pu WHERE pu.shop_id = p.shop_id AND pu.product_id = p.id), 0) -
    COALESCE((SELECT SUM(bi.qty) FROM bill_items bi JOIN bills b ON b.id = bi.bill_id AND b.shop_id = bi.shop_id WHERE bi.shop_id = p.shop_id AND bi.product_id = p.id AND b.is_cancelled = 0), 0)
  ),
  3
) > 0;
