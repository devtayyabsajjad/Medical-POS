// app/main/db.js
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { app } = require('electron');

let db;

function resolveSchemaPath() {
  const here = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(here)) return here;
  const inResources = path.join(process.resourcesPath || '', 'schema.sql');
  if (process.resourcesPath && fs.existsSync(inResources)) return inResources;
  throw new Error('schema.sql not found. Ensure it is included in build files/extraResources.');
}

function applyInitialSchema(db) {
  const schemaPath = resolveSchemaPath();
  const schema = fs.readFileSync(schemaPath, 'utf8');

  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('cache_size = -16000');

  const tx = db.transaction(() => {
    db.exec(schema);
    db.pragma('user_version = 1');
  });
  tx();
}

function runMigrations(db) {
  const { user_version } = db.pragma('user_version', { simple: true });

  if (user_version < 2) {
    const tx = db.transaction(() => {
      const columns = db.prepare("PRAGMA table_info(settings)").all();
      const hasLicense = columns.some(col => col.name === 'license');
      if (!hasLicense) db.exec(`ALTER TABLE settings ADD COLUMN license TEXT;`);
      db.exec(`UPDATE settings SET 
        store_name = 'Al Sadiq Medical Store',
        address = 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA',
        phone = '03216939589',
        license = '02-367-0154-124755M',
        currency = 'PKR',
        tax_rate = 0
        WHERE id = 1;`);
      db.pragma('user_version = 2');
    });
    tx();
  }

  if (user_version < 3) {
    const tx = db.transaction(() => {
      const pbCols = db.prepare('PRAGMA table_info(product_batches)').all();
      const has = (n) => pbCols.some(c => c.name === n);
      if (!has('company')) db.exec(`ALTER TABLE product_batches ADD COLUMN company TEXT`);
      if (!has('mrp')) db.exec(`ALTER TABLE product_batches ADD COLUMN mrp REAL`);
      if (!has('sell_price')) db.exec(`ALTER TABLE product_batches ADD COLUMN sell_price REAL`);
      if (!has('batch_no')) db.exec(`ALTER TABLE product_batches ADD COLUMN batch_no TEXT`);

      const piCols = db.prepare('PRAGMA table_info(purchase_items)').all();
      const piHas = (n) => piCols.some(c => c.name === n);
      if (!piHas('buy_price')) db.exec(`ALTER TABLE purchase_items ADD COLUMN buy_price REAL NOT NULL DEFAULT 0`);
      if (!piHas('sell_price')) db.exec(`ALTER TABLE purchase_items ADD COLUMN sell_price REAL NOT NULL DEFAULT 0`);

      db.pragma('user_version = 3');
    });
    tx();
  }

  if (user_version < 4) {
    const tx = db.transaction(() => {
      const pbCols = db.prepare('PRAGMA table_info(product_batches)').all();
      const has = (n) => pbCols.some(c => c.name === n);
      if (!has('pieces_per_box')) db.exec(`ALTER TABLE product_batches ADD COLUMN pieces_per_box INTEGER DEFAULT 1`);
      if (!has('buy_price_box')) db.exec(`ALTER TABLE product_batches ADD COLUMN buy_price_box REAL`);
      if (!has('sell_price_box')) db.exec(`ALTER TABLE product_batches ADD COLUMN sell_price_box REAL`);
      if (!has('buy_price_piece')) db.exec(`ALTER TABLE product_batches ADD COLUMN buy_price_piece REAL`);
      if (!has('sell_price_piece')) db.exec(`ALTER TABLE product_batches ADD COLUMN sell_price_piece REAL`);

      const piCols = db.prepare('PRAGMA table_info(purchase_items)').all();
      const piHas = (n) => piCols.some(c => c.name === n);
      if (!piHas('pieces_per_box')) db.exec(`ALTER TABLE purchase_items ADD COLUMN pieces_per_box INTEGER DEFAULT 1`);
      if (!piHas('buy_price_box')) db.exec(`ALTER TABLE purchase_items ADD COLUMN buy_price_box REAL`);
      if (!piHas('sell_price_box')) db.exec(`ALTER TABLE purchase_items ADD COLUMN sell_price_box REAL`);
      if (!piHas('buy_price_piece')) db.exec(`ALTER TABLE purchase_items ADD COLUMN buy_price_piece REAL`);
      if (!piHas('sell_price_piece')) db.exec(`ALTER TABLE purchase_items ADD COLUMN sell_price_piece REAL`);

      const siCols = db.prepare('PRAGMA table_info(sale_items)').all();
      const siHas = (n) => siCols.some(c => c.name === n);
      if (!siHas('unit_type')) db.exec(`ALTER TABLE sale_items ADD COLUMN unit_type TEXT DEFAULT 'piece'`);
      if (!siHas('unit_price')) db.exec(`ALTER TABLE sale_items ADD COLUMN unit_price REAL`);

      db.pragma('user_version = 4');
    });
    tx();
  }

  // 🚀 Migration 4 -> 5: daily_metrics (manual reset only, keeps historical data intact)
  if (user_version < 5) {
    const tx = db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS daily_metrics (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          revenue REAL NOT NULL DEFAULT 0,
          refunds REAL NOT NULL DEFAULT 0,
          last_reset TEXT
        );
      `);
      db.exec(`INSERT OR IGNORE INTO daily_metrics (id, revenue, refunds, last_reset) VALUES (1, 0, 0, NULL);`);
      db.pragma('user_version = 5');
    });
    tx();
  }

  return;
}

function ensureSchemaCompatibility(db) {
  const tableExists = (name) => {
    try {
      db.prepare(`SELECT 1 FROM ${name} LIMIT 1`).get();
      return true;
    } catch { return false; }
  };
  const tableCols = (table) => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
  const ensureCol = (table, colDef, colName) => {
    const cols = tableCols(table);
    if (!cols.has(colName)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
  };

  const tx = db.transaction(() => {
    // products
    ensureCol('products', "generic_name TEXT", 'generic_name');
    ensureCol('products', "category TEXT", 'category');
    ensureCol('products', "barcode TEXT UNIQUE", 'barcode');
    ensureCol('products', "unit TEXT DEFAULT 'pc'", 'unit');
    ensureCol('products', "min_stock INTEGER DEFAULT 0", 'min_stock');
    ensureCol('products', "tax_rate REAL DEFAULT 0", 'tax_rate');
    ensureCol('products', "is_active INTEGER DEFAULT 1", 'is_active');

    // product_batches
    ensureCol('product_batches', 'batch_no TEXT', 'batch_no');
    ensureCol('product_batches', 'company TEXT', 'company');
    ensureCol('product_batches', 'expiry_date TEXT NOT NULL', 'expiry_date');
    ensureCol('product_batches', 'qty_on_hand INTEGER NOT NULL DEFAULT 0', 'qty_on_hand');
    ensureCol('product_batches', 'buy_price REAL NOT NULL DEFAULT 0', 'buy_price');
    ensureCol('product_batches', 'mrp REAL', 'mrp');
    ensureCol('product_batches', 'sell_price REAL', 'sell_price');
    ensureCol('product_batches', 'pieces_per_box INTEGER DEFAULT 1', 'pieces_per_box');
    ensureCol('product_batches', 'buy_price_box REAL', 'buy_price_box');
    ensureCol('product_batches', 'sell_price_box REAL', 'sell_price_box');
    ensureCol('product_batches', 'buy_price_piece REAL', 'buy_price_piece');
    ensureCol('product_batches', 'sell_price_piece REAL', 'sell_price_piece');

    // purchases / purchase_items
    ensureCol('purchases', 'supplier_id INTEGER', 'supplier_id');
    ensureCol('purchases', 'invoice_no TEXT', 'invoice_no');
    ensureCol('purchases', 'notes TEXT', 'notes');
    ensureCol('purchase_items', 'buy_price REAL NOT NULL DEFAULT 0', 'buy_price');
    ensureCol('purchase_items', 'sell_price REAL NOT NULL DEFAULT 0', 'sell_price');
    ensureCol('purchase_items', 'pieces_per_box INTEGER DEFAULT 1', 'pieces_per_box');
    ensureCol('purchase_items', 'buy_price_box REAL', 'buy_price_box');
    ensureCol('purchase_items', 'sell_price_box REAL', 'sell_price_box');
    ensureCol('purchase_items', 'buy_price_piece REAL', 'buy_price_piece');
    ensureCol('purchase_items', 'sell_price_piece REAL', 'sell_price_piece');

    // sales / sale_items
    ensureCol('sales', 'subtotal REAL NOT NULL DEFAULT 0', 'subtotal');
    ensureCol('sales', 'tax REAL NOT NULL DEFAULT 0', 'tax');
    ensureCol('sales', 'discount REAL NOT NULL DEFAULT 0', 'discount');
    ensureCol('sales', 'total REAL NOT NULL DEFAULT 0', 'total');
    ensureCol('sales', 'notes TEXT', 'notes');
    ensureCol('sale_items', 'price REAL NOT NULL DEFAULT 0', 'price');
    ensureCol('sale_items', 'unit_type TEXT DEFAULT "piece"', 'unit_type');
    ensureCol('sale_items', 'unit_price REAL', 'unit_price');

    // settings
    ensureCol('settings', 'license TEXT', 'license');
    ensureCol('settings', "currency TEXT DEFAULT 'PKR'", 'currency');
    ensureCol('settings', 'tax_rate REAL DEFAULT 0', 'tax_rate');

    // helpful indexes
    db.exec("CREATE INDEX IF NOT EXISTS idx_batches_product ON product_batches(product_id)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_batches_expiry ON product_batches(expiry_date)");

    // daily_metrics safety
    if (!tableExists('daily_metrics')) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS daily_metrics (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          revenue REAL NOT NULL DEFAULT 0,
          refunds REAL NOT NULL DEFAULT 0,
          last_reset TEXT
        );
      `);
    }
    db.exec(`INSERT OR IGNORE INTO daily_metrics (id, revenue, refunds, last_reset) VALUES (1, 0, 0, NULL);`);
  });
  tx();
}

function getDb() {
  if (db) return db;

  let userDataDir;
  try { userDataDir = app?.getPath('userData'); }
  catch {
    userDataDir = process.env.PORTABLE_EXECUTABLE_DIR || process.env.APPDATA || process.env.HOME || process.cwd();
  }
  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });

  const dbPath = path.join(userDataDir, 'medical-store-pos.db');
  db = new Database(dbPath, { fileMustExist: false });
  db.pragma('busy_timeout = 5000');

  const { user_version } = db.pragma('user_version', { simple: true });
  if (!user_version || user_version === 0) {
    applyInitialSchema(db);
  } else {
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    runMigrations(db);
  }
  ensureSchemaCompatibility(db);
  return db;
}

module.exports = { getDb };
