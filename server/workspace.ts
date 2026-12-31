import crypto from 'node:crypto';
import type {InStatement} from '@libsql/client';
import {getDb, dbInfo} from './db.ts';
import {invalidateUserCache, setUserCacheVersion} from './auth.ts';
import {
  DEFAULT_SETTINGS,
  calcIngredientUnitCost,
  getFeePctForPayment,
  parseSegments,
  todayISO,
} from '../src/types.ts';
import type {
  BaseUnit,
  BusinessSegment,
  BusinessSettings,
  DailySummary,
  ExpenseRecord,
  ExpenseStatus,
  ExpenseType,
  Ingredient,
  PaymentMethod,
  Product,
  ProductRecipeItem,
  SaleChannel,
  SaleRecord,
  SaleSnapshotItem,
  WorkspaceData,
} from '../src/types.ts';

function parseSettings(raw: unknown): BusinessSettings {
  try {
    const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Partial<BusinessSettings>) : {};
    return {
      pixFeePct: Number.isFinite(parsed.pixFeePct) ? Number(parsed.pixFeePct) : DEFAULT_SETTINGS.pixFeePct,
      debitFeePct: Number.isFinite(parsed.debitFeePct) ? Number(parsed.debitFeePct) : DEFAULT_SETTINGS.debitFeePct,
      creditFeePct: Number.isFinite(parsed.creditFeePct) ? Number(parsed.creditFeePct) : DEFAULT_SETTINGS.creditFeePct,
      cashFeePct: Number.isFinite(parsed.cashFeePct) ? Number(parsed.cashFeePct) : DEFAULT_SETTINGS.cashFeePct,
      deliveryAppFeePct: Number.isFinite(parsed.deliveryAppFeePct)
        ? Number(parsed.deliveryAppFeePct)
        : DEFAULT_SETTINGS.deliveryAppFeePct,
      taxPct: Number.isFinite(parsed.taxPct) ? Number(parsed.taxPct) : DEFAULT_SETTINGS.taxPct,
      fixedOverheadPct: Number.isFinite(parsed.fixedOverheadPct)
        ? Number(parsed.fixedOverheadPct)
        : DEFAULT_SETTINGS.fixedOverheadPct,
      defaultTargetMarginPct: Number.isFinite(parsed.defaultTargetMarginPct)
        ? Number(parsed.defaultTargetMarginPct)
        : DEFAULT_SETTINGS.defaultTargetMarginPct,
      expiryAlertDays: Number.isFinite(parsed.expiryAlertDays)
        ? Number(parsed.expiryAlertDays)
        : DEFAULT_SETTINGS.expiryAlertDays,
    };
  } catch {
    return {...DEFAULT_SETTINGS};
  }
}

export function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

export function roundQty(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

function addDaysISO(baseDate: string, delta: number): string {
  const d = new Date(`${baseDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export async function getUserDataVersion(userId: string): Promise<number> {
  const db = getDb();
  const rs = await db.execute({
    sql: 'SELECT data_version FROM users WHERE id = ? LIMIT 1',
    args: [userId],
  });
  return Number(rs.rows[0]?.data_version ?? 1);
}

export async function loadWorkspace(userId: string): Promise<WorkspaceData | null> {
  const db = getDb();
  const cutoffDate = addDaysISO(todayISO(), -90);

  // 1 única chamada batch de leitura para carregar todo o painel com máxima economia
  const [userRs, ingRs, prodRs, itemRs, salesRs, expRs, sumRs] = await db.batch(
    [
      {
        sql: 'SELECT id, email, name, business_name, segment, settings_json, token_version, data_version FROM users WHERE id = ? LIMIT 1',
        args: [userId],
      },
      {
        sql: `SELECT id, name, category, purchase_unit, purchase_price, package_qty, base_unit, yield_pct, unit_cost,
                     current_stock, min_stock, expiry_date, batch_code, supplier, updated_at
              FROM ingredients WHERE user_id = ? ORDER BY name ASC`,
        args: [userId],
      },
      {
        sql: `SELECT id, name, category, sale_price, delivery_price, target_margin_pct, packaging_cost, notes, active, updated_at
              FROM products WHERE user_id = ? ORDER BY name ASC`,
        args: [userId],
      },
      {
        sql: 'SELECT product_id, ingredient_id, qty_used FROM product_items WHERE user_id = ?',
        args: [userId],
      },
      {
        sql: `SELECT id, sale_date, created_at, product_id, product_name, qty, unit_price, channel, payment_method,
                     gross_total, cmv_total, fee_amount, net_profit, items_snapshot_json
              FROM sales WHERE user_id = ? AND sale_date >= ? ORDER BY sale_date DESC, created_at DESC LIMIT 120`,
        args: [userId, cutoffDate],
      },
      {
        sql: `SELECT id, expense_date, category, description, amount, expense_type, status, created_at
              FROM expenses WHERE user_id = ? AND expense_date >= ? ORDER BY expense_date DESC, created_at DESC LIMIT 150`,
        args: [userId, cutoffDate],
      },
      {
        sql: `SELECT summary_date, revenue, cmv, fees, expenses_total, net_profit, sales_count
              FROM daily_summaries WHERE user_id = ? AND summary_date >= ? ORDER BY summary_date ASC`,
        args: [userId, cutoffDate],
      },
    ],
    'read',
  );

  const u = userRs.rows[0];
  if (!u) return null;

  const dataVersion = Number(u.data_version ?? 1);
  setUserCacheVersion(String(u.id), Number(u.token_version ?? 1), dataVersion);

  const itemsByProduct = new Map<string, ProductRecipeItem[]>();
  for (const row of itemRs.rows) {
    const pid = String(row.product_id);
    const list = itemsByProduct.get(pid) || [];
    list.push({
      ingredientId: String(row.ingredient_id),
      qtyUsed: Number(row.qty_used),
    });
    itemsByProduct.set(pid, list);
  }

  const ingredients: Ingredient[] = ingRs.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    category: String(r.category),
    purchaseUnit: String(r.purchase_unit),
    purchasePrice: Number(r.purchase_price),
    packageQty: Number(r.package_qty),
    baseUnit: String(r.base_unit) as BaseUnit,
    yieldPct: Number(r.yield_pct),
    unitCost: Number(r.unit_cost),
    currentStock: Number(r.current_stock),
    minStock: Number(r.min_stock),
    expiryDate: r.expiry_date ? String(r.expiry_date) : null,
    batchCode: r.batch_code ? String(r.batch_code) : null,
    supplier: r.supplier ? String(r.supplier) : null,
    updatedAt: String(r.updated_at),
  }));

  const products: Product[] = prodRs.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    category: String(r.category),
    salePrice: Number(r.sale_price),
    deliveryPrice: Number(r.delivery_price),
    targetMarginPct: Number(r.target_margin_pct),
    packagingCost: Number(r.packaging_cost),
    notes: String(r.notes || ''),
    active: Number(r.active) === 1,
    items: itemsByProduct.get(String(r.id)) || [],
    updatedAt: String(r.updated_at),
  }));

  const sales: SaleRecord[] = salesRs.rows.map((r) => {
    let snapshot: SaleSnapshotItem[] = [];
    try {
      snapshot = JSON.parse(String(r.items_snapshot_json || '[]')) as SaleSnapshotItem[];
    } catch {
      snapshot = [];
    }
    return {
      id: String(r.id),
      saleDate: String(r.sale_date),
      createdAt: String(r.created_at),
      productId: r.product_id ? String(r.product_id) : null,
      productName: String(r.product_name),
      qty: Number(r.qty),
      unitPrice: Number(r.unit_price),
      channel: String(r.channel) as SaleChannel,
      paymentMethod: String(r.payment_method) as PaymentMethod,
      grossTotal: Number(r.gross_total),
      cmvTotal: Number(r.cmv_total),
      feeAmount: Number(r.fee_amount),
      netProfit: Number(r.net_profit),
      itemsSnapshot: snapshot,
    };
  });

  const expenses: ExpenseRecord[] = expRs.rows.map((r) => ({
    id: String(r.id),
    expenseDate: String(r.expense_date),
    category: String(r.category),
    description: String(r.description),
    amount: Number(r.amount),
    expenseType: String(r.expense_type) as ExpenseType,
    status: String(r.status) as ExpenseStatus,
    createdAt: String(r.created_at),
  }));

  const dailySummaries: DailySummary[] = sumRs.rows.map((r) => ({
    summaryDate: String(r.summary_date),
    revenue: Number(r.revenue),
    cmv: Number(r.cmv),
    fees: Number(r.fees),
    expensesTotal: Number(r.expenses_total),
    netProfit: Number(r.net_profit),
    salesCount: Number(r.sales_count),
  }));

  return {
    user: {
      id: String(u.id),
      email: String(u.email),
      name: String(u.name),
      businessName: String(u.business_name),
      segment: parseSegments(u.segment).join(' · '),
      segments: parseSegments(u.segment),
      settings: parseSettings(u.settings_json),
      dataVersion,
    },
    dbMode: dbInfo.mode,
    ingredients,
    products,
    sales,
    expenses,
    dailySummaries,
    stats: {
      lastSyncedAt: new Date().toISOString(),
      dataVersion,
    },
  };
}

export function bumpVersionStmt(userId: string): InStatement {
  return {
    sql: 'UPDATE users SET data_version = data_version + 1 WHERE id = ?',
    args: [userId],
  };
}

export function upsertDailyDeltaStmt(
  userId: string,
  date: string,
  deltaRevenue: number,
  deltaCmv: number,
  deltaFees: number,
  deltaExpenses: number,
  deltaSalesCount: number,
): InStatement {
  const deltaNet = roundMoney(deltaRevenue - deltaCmv - deltaFees - deltaExpenses);
  return {
    sql: `INSERT INTO daily_summaries (user_id, summary_date, revenue, cmv, fees, expenses_total, net_profit, sales_count)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, summary_date) DO UPDATE SET
            revenue = MAX(0, revenue + excluded.revenue),
            cmv = MAX(0, cmv + excluded.cmv),
            fees = MAX(0, fees + excluded.fees),
            expenses_total = MAX(0, expenses_total + excluded.expenses_total),
            net_profit = (revenue + excluded.revenue) - (cmv + excluded.cmv) - (fees + excluded.fees) - (expenses_total + excluded.expenses_total),
            sales_count = MAX(0, sales_count + excluded.sales_count)`,
    args: [
      userId,
      date,
      roundMoney(deltaRevenue),
      roundMoney(deltaCmv),
      roundMoney(deltaFees),
      roundMoney(deltaExpenses),
      deltaNet,
      deltaSalesCount,
    ],
  };
}

export async function getUserSettings(userId: string): Promise<BusinessSettings> {
  const db = getDb();
  const rs = await db.execute({
    sql: 'SELECT settings_json FROM users WHERE id = ? LIMIT 1',
    args: [userId],
  });
  return parseSettings(rs.rows[0]?.settings_json);
}

export async function resetWorkspaceData(userId: string): Promise<void> {
  const db = getDb();
  await db.batch(
    [
      {sql: 'DELETE FROM product_items WHERE user_id = ?', args: [userId]},
      {sql: 'DELETE FROM products WHERE user_id = ?', args: [userId]},
      {sql: 'DELETE FROM ingredients WHERE user_id = ?', args: [userId]},
      {sql: 'DELETE FROM sales WHERE user_id = ?', args: [userId]},
      {sql: 'DELETE FROM expenses WHERE user_id = ?', args: [userId]},
      {sql: 'DELETE FROM daily_summaries WHERE user_id = ?', args: [userId]},
      bumpVersionStmt(userId),
    ],
    'write',
  );
  invalidateUserCache(userId);
}

export async function seedStarterSnackBar(userId: string): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  const today = todayISO();

  const existing = await db.execute({
    sql: 'SELECT COUNT(*) AS cnt FROM ingredients WHERE user_id = ?',
    args: [userId],
  });
  if (Number(existing.rows[0]?.cnt ?? 0) > 0) {
    throw new Error('ALREADY_HAS_DATA');
  }

  const settings = await getUserSettings(userId);

  const rawIngredients: Array<{
    key: string;
    name: string;
    category: string;
    purchaseUnit: string;
    purchasePrice: number;
    packageQty: number;
    baseUnit: BaseUnit;
    yieldPct: number;
    currentStock: number;
    minStock: number;
    expiryOffset: number | null;
    batchCode: string;
    supplier: string;
  }> = [
    {
      key: 'pao',
      name: 'Pão Brioche Artesanal',
      category: 'Pães e Massas',
      purchaseUnit: 'Pacote c/ 12 un',
      purchasePrice: 18.0,
      packageQty: 12,
      baseUnit: 'un',
      yieldPct: 100,
      currentStock: 42,
      minStock: 20,
      expiryOffset: 4,
      batchCode: 'PB-204',
      supplier: 'Panificadora Central',
    },
    {
      key: 'carne',
      name: 'Blend Bovino (Acém/Peito)',
      category: 'Carnes e Frios',
      purchaseUnit: 'Peça 1 kg',
      purchasePrice: 38.0,
      packageQty: 1000,
      baseUnit: 'g',
      yieldPct: 95,
      currentStock: 4800,
      minStock: 2000,
      expiryOffset: 3,
      batchCode: 'CB-881',
      supplier: 'Casa de Carnes Boi Bom',
    },
    {
      key: 'cheddar',
      name: 'Queijo Cheddar Fatiado',
      category: 'Queijos e Laticínios',
      purchaseUnit: 'Pacote c/ 48 fatias',
      purchasePrice: 33.6,
      packageQty: 48,
      baseUnit: 'un',
      yieldPct: 100,
      currentStock: 60,
      minStock: 24,
      expiryOffset: 14,
      batchCode: 'CH-112',
      supplier: 'Atacadão Frios',
    },
    {
      key: 'bacon',
      name: 'Bacon Defumado em Fatias',
      category: 'Carnes e Frios',
      purchaseUnit: 'Pacote 1 kg',
      purchasePrice: 46.0,
      packageQty: 1000,
      baseUnit: 'g',
      yieldPct: 80,
      currentStock: 950,
      minStock: 500,
      expiryOffset: 10,
      batchCode: 'BC-409',
      supplier: 'Atacadão Frios',
    },
    {
      key: 'maionese',
      name: 'Maionese Temperada da Casa',
      category: 'Molhos e Temperos',
      purchaseUnit: 'Bisnaga 500 g',
      purchasePrice: 12.5,
      packageQty: 500,
      baseUnit: 'g',
      yieldPct: 100,
      currentStock: 420,
      minStock: 300,
      expiryOffset: 2,
      batchCode: 'MT-077',
      supplier: 'Produção Própria',
    },
    {
      key: 'alface',
      name: 'Alface Americana',
      category: 'Hortifruti',
      purchaseUnit: 'Maço 300 g',
      purchasePrice: 4.5,
      packageQty: 300,
      baseUnit: 'g',
      yieldPct: 82,
      currentStock: 280,
      minStock: 300,
      expiryOffset: 1,
      batchCode: 'HF-19',
      supplier: 'Feira Local',
    },
    {
      key: 'tomate',
      name: 'Tomate Italiano',
      category: 'Hortifruti',
      purchaseUnit: 'Caixa 1 kg',
      purchasePrice: 8.9,
      packageQty: 1000,
      baseUnit: 'g',
      yieldPct: 90,
      currentStock: 1400,
      minStock: 600,
      expiryOffset: 5,
      batchCode: 'TM-03',
      supplier: 'Feira Local',
    },
    {
      key: 'batata',
      name: 'Batata Pré-Frita Congelada',
      category: 'Secos e Mercearia',
      purchaseUnit: 'Pacote 2 kg',
      purchasePrice: 28.0,
      packageQty: 2000,
      baseUnit: 'g',
      yieldPct: 100,
      currentStock: 6500,
      minStock: 2000,
      expiryOffset: 65,
      batchCode: 'BT-900',
      supplier: 'Distribuidora Sul',
    },
    {
      key: 'refri',
      name: 'Refrigerante Lata 350 ml',
      category: 'Bebidas',
      purchaseUnit: 'Fardo c/ 12 latas',
      purchasePrice: 36.0,
      packageQty: 12,
      baseUnit: 'un',
      yieldPct: 100,
      currentStock: 48,
      minStock: 24,
      expiryOffset: 120,
      batchCode: 'RF-51',
      supplier: 'Distribuidora Bebidas',
    },
    {
      key: 'caixa',
      name: 'Caixa Kraft + Papel Acoplado',
      category: 'Embalagens',
      purchaseUnit: 'Fardo c/ 100 un',
      purchasePrice: 85.0,
      packageQty: 100,
      baseUnit: 'un',
      yieldPct: 100,
      currentStock: 180,
      minStock: 50,
      expiryOffset: null,
      batchCode: 'EM-01',
      supplier: 'Embalagens Pro',
    },
  ];

  const ingIds = new Map<string, string>();
  const ingCost = new Map<string, number>();
  const ingName = new Map<string, string>();
  const ingUnit = new Map<string, BaseUnit>();
  const stmts: InStatement[] = [];

  for (const r of rawIngredients) {
    const id = crypto.randomUUID();
    const unitCost = calcIngredientUnitCost(r.purchasePrice, r.packageQty, r.yieldPct);
    ingIds.set(r.key, id);
    ingCost.set(r.key, unitCost);
    ingName.set(r.key, r.name);
    ingUnit.set(r.key, r.baseUnit);

    stmts.push({
      sql: `INSERT INTO ingredients (
              id, user_id, name, category, purchase_unit, purchase_price, package_qty, base_unit,
              yield_pct, unit_cost, current_stock, min_stock, expiry_date, batch_code, supplier, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        userId,
        r.name,
        r.category,
        r.purchaseUnit,
        r.purchasePrice,
        r.packageQty,
        r.baseUnit,
        r.yieldPct,
        unitCost,
        r.currentStock,
        r.minStock,
        r.expiryOffset !== null ? addDaysISO(today, r.expiryOffset) : null,
        r.batchCode,
        r.supplier,
        now,
      ],
    });
  }

  const productDefs: Array<{
    name: string;
    category: string;
    salePrice: number;
    deliveryPrice: number;
    targetMarginPct: number;
    packagingCost: number;
    notes: string;
    items: Array<{key: string; qtyUsed: number}>;
  }> = [
    {
      name: 'X-Bacon Artesanal',
      category: 'Sanduíches',
      salePrice: 32.0,
      deliveryPrice: 39.9,
      targetMarginPct: 28,
      packagingCost: 0.35,
      notes: 'Carro-chefe da casa. Conferir rendimento do bacon após fritura.',
      items: [
        {key: 'pao', qtyUsed: 1},
        {key: 'carne', qtyUsed: 160},
        {key: 'cheddar', qtyUsed: 2},
        {key: 'bacon', qtyUsed: 35},
        {key: 'maionese', qtyUsed: 25},
        {key: 'caixa', qtyUsed: 1},
      ],
    },
    {
      name: 'X-Salada Clássico',
      category: 'Sanduíches',
      salePrice: 25.0,
      deliveryPrice: 31.9,
      targetMarginPct: 30,
      packagingCost: 0.35,
      notes: 'Alface e tomate montados na hora para evitar perda.',
      items: [
        {key: 'pao', qtyUsed: 1},
        {key: 'carne', qtyUsed: 130},
        {key: 'cheddar', qtyUsed: 1},
        {key: 'alface', qtyUsed: 25},
        {key: 'tomate', qtyUsed: 35},
        {key: 'maionese', qtyUsed: 20},
        {key: 'caixa', qtyUsed: 1},
      ],
    },
    {
      name: 'Combo X-Bacon + Batata + Refri',
      category: 'Combos',
      salePrice: 46.0,
      deliveryPrice: 56.9,
      targetMarginPct: 26,
      packagingCost: 0.9,
      notes: 'Combo com maior giro no período noturno e finais de semana.',
      items: [
        {key: 'pao', qtyUsed: 1},
        {key: 'carne', qtyUsed: 160},
        {key: 'cheddar', qtyUsed: 2},
        {key: 'bacon', qtyUsed: 35},
        {key: 'maionese', qtyUsed: 30},
        {key: 'batata', qtyUsed: 180},
        {key: 'refri', qtyUsed: 1},
        {key: 'caixa', qtyUsed: 1},
      ],
    },
    {
      name: 'Porção de Batata Frita (300 g)',
      category: 'Acompanhamentos',
      salePrice: 18.0,
      deliveryPrice: 22.9,
      targetMarginPct: 35,
      packagingCost: 0.65,
      notes: 'Alta margem de lucro — ótimo item de upsell.',
      items: [
        {key: 'batata', qtyUsed: 300},
        {key: 'maionese', qtyUsed: 35},
      ],
    },
  ];

  const createdProducts: Array<{
    id: string;
    name: string;
    salePrice: number;
    deliveryPrice: number;
    cmvUnit: number;
    items: SaleSnapshotItem[];
  }> = [];

  for (const p of productDefs) {
    const pid = crypto.randomUUID();
    stmts.push({
      sql: `INSERT INTO products (id, user_id, name, category, sale_price, delivery_price, target_margin_pct, packaging_cost, notes, active, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      args: [
        pid,
        userId,
        p.name,
        p.category,
        p.salePrice,
        p.deliveryPrice,
        p.targetMarginPct,
        p.packagingCost,
        p.notes,
        now,
      ],
    });

    let cmvUnit = p.packagingCost;
    const snap: SaleSnapshotItem[] = [];
    for (const item of p.items) {
      const iid = ingIds.get(item.key)!;
      const cost = (ingCost.get(item.key) || 0) * item.qtyUsed;
      cmvUnit += cost;
      snap.push({
        ingredientId: iid,
        ingredientName: ingName.get(item.key) || '',
        qtyDeducted: item.qtyUsed,
        baseUnit: ingUnit.get(item.key) || 'un',
        cost: roundMoney(cost),
      });
      stmts.push({
        sql: 'INSERT INTO product_items (id, product_id, user_id, ingredient_id, qty_used) VALUES (?, ?, ?, ?, ?)',
        args: [crypto.randomUUID(), pid, userId, iid, item.qtyUsed],
      });
    }
    createdProducts.push({
      id: pid,
      name: p.name,
      salePrice: p.salePrice,
      deliveryPrice: p.deliveryPrice,
      cmvUnit: roundMoney(cmvUnit),
      items: snap,
    });
  }

  // Histórico enxuto de 7 dias para gráficos e relatório diário já ganharem vida
  const dailyAgg = new Map<string, {rev: number; cmv: number; fees: number; exp: number; cnt: number}>();
  const addAgg = (date: string, rev: number, cmv: number, fees: number, exp: number, cnt: number) => {
    const cur = dailyAgg.get(date) || {rev: 0, cmv: 0, fees: 0, exp: 0, cnt: 0};
    cur.rev += rev;
    cur.cmv += cmv;
    cur.fees += fees;
    cur.exp += exp;
    cur.cnt += cnt;
    dailyAgg.set(date, cur);
  };

  const sampleSales: Array<{
    dayOffset: number;
    prodIdx: number;
    qty: number;
    channel: SaleChannel;
    method: PaymentMethod;
  }> = [
    {dayOffset: -6, prodIdx: 0, qty: 8, channel: 'balcao', method: 'pix'},
    {dayOffset: -6, prodIdx: 2, qty: 5, channel: 'delivery', method: 'delivery_app'},
    {dayOffset: -5, prodIdx: 1, qty: 10, channel: 'mesa', method: 'debito'},
    {dayOffset: -5, prodIdx: 3, qty: 7, channel: 'balcao', method: 'credito'},
    {dayOffset: -4, prodIdx: 2, qty: 9, channel: 'balcao', method: 'pix'},
    {dayOffset: -4, prodIdx: 0, qty: 6, channel: 'delivery', method: 'delivery_app'},
    {dayOffset: -3, prodIdx: 0, qty: 12, channel: 'balcao', method: 'credito'},
    {dayOffset: -3, prodIdx: 1, qty: 8, channel: 'retirada', method: 'pix'},
    {dayOffset: -2, prodIdx: 2, qty: 11, channel: 'delivery', method: 'delivery_app'},
    {dayOffset: -2, prodIdx: 3, qty: 9, channel: 'mesa', method: 'dinheiro'},
    {dayOffset: -1, prodIdx: 0, qty: 10, channel: 'balcao', method: 'pix'},
    {dayOffset: -1, prodIdx: 2, qty: 8, channel: 'balcao', method: 'credito'},
    {dayOffset: 0, prodIdx: 0, qty: 6, channel: 'balcao', method: 'pix'},
    {dayOffset: 0, prodIdx: 2, qty: 4, channel: 'delivery', method: 'delivery_app'},
    {dayOffset: 0, prodIdx: 3, qty: 5, channel: 'mesa', method: 'debito'},
  ];

  for (const s of sampleSales) {
    const prod = createdProducts[s.prodIdx];
    const saleDate = addDaysISO(today, s.dayOffset);
    const unitPrice = s.channel === 'delivery' ? prod.deliveryPrice : prod.salePrice;
    const grossTotal = roundMoney(unitPrice * s.qty);
    const cmvTotal = roundMoney(prod.cmvUnit * s.qty);
    const feePct = getFeePctForPayment(s.method, settings);
    const feeAmount = roundMoney(grossTotal * (feePct / 100));
    const netProfit = roundMoney(grossTotal - cmvTotal - feeAmount);

    stmts.push({
      sql: `INSERT INTO sales (
              id, user_id, sale_date, created_at, product_id, product_name, qty, unit_price, channel,
              payment_method, gross_total, cmv_total, fee_amount, net_profit, items_snapshot_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        userId,
        saleDate,
        `${saleDate}T19:30:00.000Z`,
        prod.id,
        prod.name,
        s.qty,
        unitPrice,
        s.channel,
        s.method,
        grossTotal,
        cmvTotal,
        feeAmount,
        netProfit,
        JSON.stringify(
          prod.items.map((it) => ({
            ...it,
            qtyDeducted: roundQty(it.qtyDeducted * s.qty),
            cost: roundMoney(it.cost * s.qty),
          })),
        ),
      ],
    });
    addAgg(saleDate, grossTotal, cmvTotal, feeAmount, 0, s.qty);
  }

  const sampleExpenses: Array<{
    dayOffset: number;
    category: string;
    description: string;
    amount: number;
    type: ExpenseType;
  }> = [
    {dayOffset: -5, category: 'Água e Gás', description: 'Botijão de gás P45 (cozinha)', amount: 118.0, type: 'variable'},
    {dayOffset: -3, category: 'Energia Elétrica', description: 'Rateio semanal energia / freezer', amount: 145.0, type: 'fixed'},
    {dayOffset: -1, category: 'Funcionários', description: 'Diária chapeiro (sábado)', amount: 130.0, type: 'variable'},
    {dayOffset: 0, category: 'Limpeza e Higiene', description: 'Detergente, papel toalha e álcool', amount: 48.5, type: 'variable'},
  ];

  for (const e of sampleExpenses) {
    const expDate = addDaysISO(today, e.dayOffset);
    stmts.push({
      sql: `INSERT INTO expenses (id, user_id, expense_date, category, description, amount, expense_type, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'paid', ?)`,
      args: [crypto.randomUUID(), userId, expDate, e.category, e.description, e.amount, e.type, now],
    });
    addAgg(expDate, 0, 0, 0, e.amount, 0);
  }

  for (const [date, agg] of dailyAgg.entries()) {
    const net = roundMoney(agg.rev - agg.cmv - agg.fees - agg.exp);
    stmts.push({
      sql: `INSERT INTO daily_summaries (user_id, summary_date, revenue, cmv, fees, expenses_total, net_profit, sales_count)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [userId, date, roundMoney(agg.rev), roundMoney(agg.cmv), roundMoney(agg.fees), roundMoney(agg.exp), net, agg.cnt],
    });
  }

  stmts.push(bumpVersionStmt(userId));
  await db.batch(stmts, 'write');
  invalidateUserCache(userId);
}
