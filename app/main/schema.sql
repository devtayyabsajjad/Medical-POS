-- clean-schema.sql

-- Core tables
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  store_name TEXT,
  address TEXT,
  phone TEXT,
  license TEXT,
  currency TEXT DEFAULT 'PKR',
  tax_rate REAL DEFAULT 0
);

INSERT OR IGNORE INTO settings (id, store_name, address, phone, license, currency, tax_rate) 
VALUES (1, 'Al Sadiq Medical Store', 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA', '03216939589', '02-367-0154-124755M', 'PKR', 0);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact TEXT,
  phone TEXT,
  email TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  generic_name TEXT,
  category TEXT,
  barcode TEXT UNIQUE,
  unit TEXT DEFAULT 'pc',
  min_stock INTEGER DEFAULT 0,
  tax_rate REAL DEFAULT 0,
  is_active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  batch_no TEXT,
  company TEXT,
  expiry_date TEXT NOT NULL,
  qty_on_hand INTEGER NOT NULL DEFAULT 0,
  buy_price REAL NOT NULL DEFAULT 0,
  mrp REAL,
  sell_price REAL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_batches_product ON product_batches(product_id);
CREATE INDEX IF NOT EXISTS idx_batches_expiry ON product_batches(expiry_date);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER,
  invoice_no TEXT,
  date TEXT NOT NULL,
  total REAL NOT NULL,
  notes TEXT,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  batch_id INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  buy_price REAL NOT NULL,
  sell_price REAL NOT NULL,
  FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (batch_id) REFERENCES product_batches(id)
);

CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  subtotal REAL NOT NULL,
  tax REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  batch_id INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  price REAL NOT NULL,
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (batch_id) REFERENCES product_batches(id)
);

CREATE TABLE IF NOT EXISTS returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  total_refund REAL NOT NULL,
  reason TEXT,
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS return_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  return_id INTEGER NOT NULL,
  sale_item_id INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  refund_amount REAL NOT NULL,
  FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE,
  FOREIGN KEY (sale_item_id) REFERENCES sale_items(id)
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT DEFAULT 'cashier'
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT UNIQUE NOT NULL,
  datetime TEXT NOT NULL,
  subtotal REAL NOT NULL DEFAULT 0,
  discount REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  cash_received REAL NOT NULL DEFAULT 0,
  change_due REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  batch_id INTEGER,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  line_total REAL NOT NULL
);

-- 🔹 New: manual-reset counters for the dashboard (history remains in sales/returns)
CREATE TABLE IF NOT EXISTS daily_metrics (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revenue REAL NOT NULL DEFAULT 0,
  refunds REAL NOT NULL DEFAULT 0,
  last_reset TEXT
);
INSERT OR IGNORE INTO daily_metrics (id, revenue, refunds, last_reset) VALUES (1, 0, 0, NULL);

-- 🔹 Stock change logging for tracking inventory modifications
CREATE TABLE IF NOT EXISTS stock_changes (
  id INTEGER PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES product_batches(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  change_type TEXT NOT NULL, -- 'sale', 'purchase', 'return', 'adjustment'
  quantity_changed INTEGER NOT NULL, -- positive for additions, negative for reductions
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  reference_id INTEGER, -- sale_id, purchase_id, return_id, or NULL for manual adjustments
  reference_type TEXT, -- 'sale', 'purchase', 'return', 'manual'
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT -- could be user_id or system
);

-- Index for efficient stock change queries
CREATE INDEX IF NOT EXISTS idx_stock_changes_batch ON stock_changes(batch_id);
CREATE INDEX IF NOT EXISTS idx_stock_changes_product ON stock_changes(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_changes_created ON stock_changes(created_at);
