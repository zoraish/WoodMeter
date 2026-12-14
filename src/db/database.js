import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_SETTINGS = {
  business_name: 'WoodMeter Timber Mart',
  business_phone: '',
  business_address: '',
  business_gstin: '',
  bill_prefix: 'WM-',
  default_round_rate: '1500',
  default_rect_rate: '1200',
  bill_notes: 'Thank you for your business!',
  language: 'en',
};

export async function createDatabase(dbPath) {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch (err) {
    console.warn('node:sqlite unavailable, falling back to JSON store:', err?.message || err);
    return null;
  }

  if (dbPath && dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath || ':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath && dbPath !== ':memory:' && !process.env.VERCEL) {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  initializeSchema(db);
  return db;
}

function initializeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_number TEXT NOT NULL UNIQUE,
      bill_date TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      customer_mobile TEXT NOT NULL DEFAULT '',
      customer_address TEXT NOT NULL DEFAULT '',
      round_cft REAL NOT NULL DEFAULT 0,
      rect_cft REAL NOT NULL DEFAULT 0,
      total_cft REAL NOT NULL DEFAULT 0,
      round_amount REAL NOT NULL DEFAULT 0,
      rect_amount REAL NOT NULL DEFAULT 0,
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      final_amount REAL NOT NULL DEFAULT 0,
      advance_payment REAL NOT NULL DEFAULT 0,
      remaining_balance REAL NOT NULL DEFAULT 0,
      total_pieces INTEGER NOT NULL DEFAULT 0,
      total_quantity INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unpaid',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER REFERENCES bills(id) ON DELETE CASCADE,
      serial_no INTEGER NOT NULL DEFAULT 1,
      wood_type TEXT NOT NULL CHECK(wood_type IN ('round', 'rectangular')),
      wood_name TEXT NOT NULL DEFAULT '',
      length_inches REAL NOT NULL,
      circumference_inches REAL,
      diameter_inches REAL,
      width_inches REAL,
      height_inches REAL,
      quantity INTEGER NOT NULL,
      rate_per_cft REAL NOT NULL,
      cft_per_piece REAL NOT NULL,
      total_cft REAL NOT NULL,
      total_amount REAL NOT NULL,
      measurement_date TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_mobile TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_measurements_bill_id ON measurements(bill_id);
    CREATE INDEX IF NOT EXISTS idx_measurements_date ON measurements(measurement_date);
    CREATE INDEX IF NOT EXISTS idx_measurements_wood_type ON measurements(wood_type);
    CREATE INDEX IF NOT EXISTS idx_bills_date ON bills(bill_date);
    CREATE INDEX IF NOT EXISTS idx_bills_customer_id ON bills(customer_id);
    CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile);
  `);

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, String(value));
  }
}
