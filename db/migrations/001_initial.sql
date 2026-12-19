-- DukaanSathi V1 Initial Schema (with V2-ready hooks)

CREATE TABLE IF NOT EXISTS shops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pan TEXT NOT NULL DEFAULT '',
  logo TEXT,
  plan TEXT NOT NULL DEFAULT 'Demo' CHECK (plan IN ('Demo', 'Basic', 'Standard')),
  plan_expiry TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  language TEXT NOT NULL DEFAULT 'ne' CHECK (language IN ('ne', 'en')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER REFERENCES shops(id),
  name TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'owner', 'staff')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_shop_id ON users(shop_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL,
  photo TEXT,
  cost_price_paisa INTEGER NOT NULL CHECK (cost_price_paisa >= 0),
  sell_price_paisa INTEGER NOT NULL CHECK (sell_price_paisa >= 0),
  stock REAL NOT NULL DEFAULT 0 CHECK (stock >= 0),
  low_stock_limit REAL NOT NULL DEFAULT 5 CHECK (low_stock_limit >= 0),
  unit TEXT NOT NULL DEFAULT 'piece' CHECK (unit IN ('piece', 'kg', 'litre', 'packet')),
  barcode TEXT,
  expiry_date TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_shop_active ON products(shop_id, is_active);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  supplier_name TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL CHECK (qty > 0),
  cost_price_paisa INTEGER NOT NULL CHECK (cost_price_paisa >= 0),
  total_cost_paisa INTEGER NOT NULL CHECK (total_cost_paisa >= 0),
  created_by INTEGER REFERENCES users(id),
  purchased_at TEXT NOT NULL,
  npt_date TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_purchases_shop_date ON purchases(shop_id, npt_date);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (shop_id, mobile)
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_active ON customers(shop_id, is_active);

CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  bill_no TEXT NOT NULL,
  npt_date TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id),
  customer_name TEXT NOT NULL DEFAULT '',
  customer_mobile TEXT NOT NULL DEFAULT '',
  payment_type TEXT NOT NULL CHECK (payment_type IN ('Cash', 'eSewa', 'Khalti', 'Udhaar')),
  total_paisa INTEGER NOT NULL CHECK (total_paisa >= 0),
  profit_paisa INTEGER NOT NULL,
  discount_paisa INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  is_cancelled INTEGER NOT NULL DEFAULT 0,
  cancel_reason TEXT NOT NULL DEFAULT '',
  cancelled_by INTEGER REFERENCES users(id),
  cancelled_at TEXT,
  UNIQUE (shop_id, bill_no)
);

CREATE INDEX IF NOT EXISTS idx_bills_shop_date ON bills(shop_id, npt_date, is_cancelled);

CREATE TABLE IF NOT EXISTS bill_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  bill_id INTEGER NOT NULL REFERENCES bills(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0),
  rate_paisa INTEGER NOT NULL,
  cost_rate_paisa INTEGER NOT NULL,
  amount_paisa INTEGER NOT NULL,
  profit_paisa INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items(bill_id);
CREATE INDEX IF NOT EXISTS idx_bill_items_shop ON bill_items(shop_id);

CREATE TABLE IF NOT EXISTS udhaar_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  bill_id INTEGER REFERENCES bills(id),
  type TEXT NOT NULL CHECK (type IN ('liya', 'jama')),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('Cash', 'eSewa', 'Khalti', 'Udhaar')),
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  npt_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  is_cancelled INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_udhaar_shop_customer ON udhaar_entries(shop_id, customer_id, is_cancelled);
CREATE INDEX IF NOT EXISTS idx_udhaar_bill ON udhaar_entries(bill_id);
