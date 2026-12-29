import {createClient} from '@libsql/client';
import type {Client} from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';

export interface DbInfo {
  mode: 'turso' | 'local';
  ready: boolean;
}

const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

const isRemoteTurso = tursoUrl.length > 0 && /^libsql:\/\/|^https?:\/\//i.test(tursoUrl);

let dbInstance: Client | null = null;
let dbInitialized = false;

export const dbInfo: DbInfo = {
  mode: isRemoteTurso ? 'turso' : 'local',
  ready: false,
};

export function getDb(): Client {
  if (dbInstance) return dbInstance;

  if (isRemoteTurso) {
    dbInstance = createClient({
      url: tursoUrl,
      authToken: tursoToken || undefined,
    });
  } else {
    const dataDir = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, {recursive: true});
    }
    const localFile = path.join(dataDir, 'devaro-local.db');
    dbInstance = createClient({
      url: `file:${localFile}`,
    });
  }
  return dbInstance;
}

export async function initDatabase(): Promise<void> {
  if (dbInitialized) return;
  const db = getDb();

  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        business_name TEXT NOT NULL,
        segment TEXT NOT NULL DEFAULT 'Lanchonete',
        token_version INTEGER NOT NULL DEFAULT 1,
        data_version INTEGER NOT NULL DEFAULT 1,
        settings_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ingredients (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        purchase_unit TEXT NOT NULL,
        purchase_price REAL NOT NULL,
        package_qty REAL NOT NULL,
        base_unit TEXT NOT NULL,
        yield_pct REAL NOT NULL DEFAULT 100,
        unit_cost REAL NOT NULL,
        current_stock REAL NOT NULL DEFAULT 0,
        min_stock REAL NOT NULL DEFAULT 0,
        expiry_date TEXT,
        batch_code TEXT,
        supplier TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ingredients_user ON ingredients(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_ingredients_user_expiry ON ingredients(user_id, expiry_date)`,
      `CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        sale_price REAL NOT NULL,
        delivery_price REAL NOT NULL DEFAULT 0,
        target_margin_pct REAL NOT NULL DEFAULT 30,
        packaging_cost REAL NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_products_user ON products(user_id)`,
      `CREATE TABLE IF NOT EXISTS product_items (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        ingredient_id TEXT NOT NULL,
        qty_used REAL NOT NULL,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE RESTRICT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_product_items_user ON product_items(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_product_items_product ON product_items(product_id)`,
      `CREATE TABLE IF NOT EXISTS sales (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        sale_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        product_id TEXT,
        product_name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        channel TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        gross_total REAL NOT NULL,
        cmv_total REAL NOT NULL,
        fee_amount REAL NOT NULL,
        net_profit REAL NOT NULL,
        items_snapshot_json TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sales_user_date ON sales(user_id, sale_date DESC, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expense_date TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        expense_type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'paid',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, expense_date DESC)`,
      `CREATE TABLE IF NOT EXISTS daily_summaries (
        user_id TEXT NOT NULL,
        summary_date TEXT NOT NULL,
        revenue REAL NOT NULL DEFAULT 0,
        cmv REAL NOT NULL DEFAULT 0,
        fees REAL NOT NULL DEFAULT 0,
        expenses_total REAL NOT NULL DEFAULT 0,
        net_profit REAL NOT NULL DEFAULT 0,
        sales_count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, summary_date),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
    ],
    'write',
  );

  dbInitialized = true;
  dbInfo.ready = true;
}
