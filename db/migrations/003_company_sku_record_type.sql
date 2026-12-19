-- DukaanSathi V3: Product Company/Brand, Unique SKU, and Bill vs Record-Only Sales

ALTER TABLE products ADD COLUMN company TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN sku TEXT NOT NULL DEFAULT '';
ALTER TABLE bills ADD COLUMN record_type TEXT NOT NULL DEFAULT 'bill';

-- Backfill unique SKUs for any existing products without an SKU
UPDATE products
SET sku = printf('SKU-%04d', id)
WHERE TRIM(sku) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_shop_sku
  ON products(shop_id, sku) WHERE sku != '';
