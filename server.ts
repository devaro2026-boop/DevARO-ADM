import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {z} from 'zod';
import type {InStatement} from '@libsql/client';
import {getDb, initDatabase, dbInfo} from './server/db.ts';
import {
  authRateLimit,
  hashPassword,
  invalidateUserCache,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from './server/auth.ts';
import type {AuthedRequest} from './server/auth.ts';
import {
  bumpVersionStmt,
  getUserDataVersion,
  getUserSettings,
  loadWorkspace,
  resetWorkspaceData,
  roundMoney,
  roundQty,
  seedStarterSnackBar,
  upsertDailyDeltaStmt,
} from './server/workspace.ts';
import {
  DEFAULT_SETTINGS,
  calcIngredientUnitCost,
  getFeePctForPayment,
  serializeSegments,
  todayISO,
} from './src/types.ts';
import type {BaseUnit, BusinessSegment, SaleSnapshotItem} from './src/types.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';

app.set('trust proxy', 1);
app.use(express.json({limit: '256kb'}));

// Headers de segurança básicos e sem CORS aberto
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const segmentEnum = z.enum([
  'Lanchonete',
  'Restaurante',
  'Padaria',
  'Pizzaria',
  'Cafeteria',
  'Açaí e Sorveteria',
  'Marmitaria',
  'Outro',
]);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome completo.').max(80),
  businessName: z.string().trim().min(2, 'Informe o nome da empresa.').max(100),
  segments: z.array(segmentEnum).min(1, 'Selecione pelo menos 1 segmento.').max(8).optional(),
  segment: segmentEnum.optional(),
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(140),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(120),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(140),
  password: z.string().min(1, 'Informe sua senha.').max(120),
});

const changePasswordPublicSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(140),
  currentPassword: z.string().min(1, 'Informe a senha atual.').max(120),
  newPassword: z.string().min(8, 'A nova senha precisa ter pelo menos 8 caracteres.').max(120),
});

const changePasswordAuthedSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.').max(120),
  newPassword: z.string().min(8, 'A nova senha precisa ter pelo menos 8 caracteres.').max(120),
});

const settingsSchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  segments: z.array(segmentEnum).min(1, 'Selecione pelo menos 1 segmento.').max(8).optional(),
  segment: segmentEnum.optional(),
  settings: z.object({
    pixFeePct: z.number().finite().min(0).max(40),
    debitFeePct: z.number().finite().min(0).max(40),
    creditFeePct: z.number().finite().min(0).max(40),
    cashFeePct: z.number().finite().min(0).max(40),
    deliveryAppFeePct: z.number().finite().min(0).max(50),
    taxPct: z.number().finite().min(0).max(45),
    fixedOverheadPct: z.number().finite().min(0).max(60),
    defaultTargetMarginPct: z.number().finite().min(1).max(80),
    expiryAlertDays: z.number().int().min(1).max(90),
  }),
});

const ingredientSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do insumo.').max(100),
  category: z.string().trim().min(2).max(60),
  purchaseUnit: z.string().trim().min(1, 'Ex: Pacote 1 kg, Fardo c/ 12 un.').max(60),
  purchasePrice: z.number().finite().positive('O valor de compra deve ser maior que zero.').max(100_000),
  packageQty: z.number().finite().positive('A quantidade da embalagem deve ser maior que zero.').max(1_000_000),
  baseUnit: z.enum(['g', 'ml', 'un']),
  yieldPct: z.number().finite().min(5).max(100).default(100),
  currentStock: z.number().finite().min(0).max(10_000_000),
  minStock: z.number().finite().min(0).max(10_000_000),
  expiryDate: z.string().regex(dateRegex).nullable().optional(),
  batchCode: z.string().trim().max(40).nullable().optional(),
  supplier: z.string().trim().max(80).nullable().optional(),
});

const purchaseStockSchema = z.object({
  addedQty: z.number().finite().positive('Informe a quantidade recebida.').max(1_000_000),
  purchasePrice: z.number().finite().positive('Informe o valor pago.').max(100_000),
  useWeightedAverage: z.boolean().default(true),
  expiryDate: z.string().regex(dateRegex).nullable().optional(),
  batchCode: z.string().trim().max(40).nullable().optional(),
});

const wasteStockSchema = z.object({
  qty: z.number().finite().positive('Informe a quantidade perdida/descartada.').max(1_000_000),
  reason: z.string().trim().min(2, 'Informe o motivo da perda.').max(120),
  date: z.string().regex(dateRegex).optional(),
});

const productSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do produto.').max(100),
  category: z.string().trim().min(2).max(60),
  salePrice: z.number().finite().min(0).max(100_000),
  deliveryPrice: z.number().finite().min(0).max(100_000).default(0),
  targetMarginPct: z.number().finite().min(1).max(80).default(30),
  packagingCost: z.number().finite().min(0).max(5_000).default(0),
  notes: z.string().trim().max(400).default(''),
  active: z.boolean().default(true),
  items: z
    .array(
      z.object({
        ingredientId: z.string().min(1).max(80),
        qtyUsed: z.number().finite().positive().max(1_000_000),
      }),
    )
    .max(60),
});

const saleSchema = z.object({
  productId: z.string().min(1).max(80),
  qty: z.number().int().min(1).max(10_000),
  channel: z.enum(['balcao', 'mesa', 'retirada', 'delivery']),
  paymentMethod: z.enum(['pix', 'debito', 'credito', 'dinheiro', 'delivery_app']),
  unitPriceOverride: z.number().finite().positive().max(100_000).optional(),
  saleDate: z.string().regex(dateRegex).optional(),
});

const expenseSchema = z.object({
  expenseDate: z.string().regex(dateRegex),
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().min(2, 'Descreva a despesa.').max(140),
  amount: z.number().finite().positive('Informe um valor maior que zero.').max(1_000_000),
  expenseType: z.enum(['fixed', 'variable']),
  status: z.enum(['paid', 'pending']).default('paid'),
});

// ==================== HEALTH ====================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dbMode: dbInfo.mode,
    ready: dbInfo.ready,
  });
});

// ==================== AUTH ====================
app.post('/api/auth/register', authRateLimit, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados inválidos.'});
    return;
  }

  try {
    const {name, businessName, segments, segment, email, password} = parsed.data;
    const chosenSegments: BusinessSegment[] =
      segments && segments.length > 0 ? segments : segment ? [segment] : ['Lanchonete'];
    const db = getDb();
    const existing = await db.execute({
      sql: 'SELECT id FROM users WHERE email = ? LIMIT 1',
      args: [email],
    });
    if (existing.rows.length > 0) {
      res.status(409).json({error: 'Este e-mail já possui uma conta cadastrada.'});
      return;
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    await db.execute({
      sql: `INSERT INTO users (id, email, password_hash, name, business_name, segment, token_version, data_version, settings_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
      args: [
        userId,
        email,
        passwordHash,
        name,
        businessName,
        serializeSegments(chosenSegments),
        JSON.stringify(DEFAULT_SETTINGS),
        now,
      ],
    });

    const token = signSessionToken(userId, email, 1);
    const workspace = await loadWorkspace(userId);
    res.status(201).json({token, workspace});
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({error: 'Não foi possível criar a conta. Tente novamente.'});
  }
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados inválidos.'});
    return;
  }

  try {
    const {email, password} = parsed.data;
    const db = getDb();
    const rs = await db.execute({
      sql: 'SELECT id, email, password_hash, token_version FROM users WHERE email = ? LIMIT 1',
      args: [email],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(401).json({error: 'E-mail ou senha incorretos.'});
      return;
    }

    const ok = await verifyPassword(password, String(row.password_hash));
    if (!ok) {
      res.status(401).json({error: 'E-mail ou senha incorretos.'});
      return;
    }

    const userId = String(row.id);
    const tokenVersion = Number(row.token_version ?? 1);
    const token = signSessionToken(userId, String(row.email), tokenVersion);
    const workspace = await loadWorkspace(userId);
    res.json({token, workspace});
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({error: 'Não foi possível entrar agora. Tente novamente.'});
  }
});

// Trocar senha direto na tela inicial (exige e-mail + senha atual)
app.post('/api/auth/change-password-public', authRateLimit, async (req, res) => {
  const parsed = changePasswordPublicSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados inválidos.'});
    return;
  }
  const {email, currentPassword, newPassword} = parsed.data;
  if (currentPassword === newPassword) {
    res.status(400).json({error: 'A nova senha deve ser diferente da senha atual.'});
    return;
  }

  try {
    const db = getDb();
    const rs = await db.execute({
      sql: 'SELECT id, password_hash FROM users WHERE email = ? LIMIT 1',
      args: [email],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(401).json({error: 'E-mail ou senha atual incorretos.'});
      return;
    }
    const ok = await verifyPassword(currentPassword, String(row.password_hash));
    if (!ok) {
      res.status(401).json({error: 'E-mail ou senha atual incorretos.'});
      return;
    }

    const userId = String(row.id);
    const newHash = await hashPassword(newPassword);
    await db.execute({
      sql: 'UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
      args: [newHash, userId],
    });
    invalidateUserCache(userId);

    res.json({ok: true, message: 'Senha atualizada com sucesso. Faça login com a nova senha.'});
  } catch {
    res.status(500).json({error: 'Não foi possível alterar a senha.'});
  }
});

// Trocar senha autenticado (dentro das configurações)
app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = changePasswordAuthedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados inválidos.'});
    return;
  }
  const {currentPassword, newPassword} = parsed.data;
  if (currentPassword === newPassword) {
    res.status(400).json({error: 'A nova senha deve ser diferente da senha atual.'});
    return;
  }

  try {
    const userId = req.auth!.userId;
    const db = getDb();
    const rs = await db.execute({
      sql: 'SELECT email, password_hash, token_version FROM users WHERE id = ? LIMIT 1',
      args: [userId],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(404).json({error: 'Usuário não encontrado.'});
      return;
    }
    const ok = await verifyPassword(currentPassword, String(row.password_hash));
    if (!ok) {
      res.status(401).json({error: 'Senha atual incorreta.'});
      return;
    }

    const newHash = await hashPassword(newPassword);
    const nextVersion = Number(row.token_version ?? 1) + 1;
    await db.execute({
      sql: 'UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?',
      args: [newHash, nextVersion, userId],
    });
    invalidateUserCache(userId);

    const newToken = signSessionToken(userId, String(row.email), nextVersion);
    res.json({ok: true, token: newToken, message: 'Senha alterada com segurança.'});
  } catch {
    res.status(500).json({error: 'Erro ao alterar a senha.'});
  }
});

// ==================== WORKSPACE (ECONÔMICO COM ETAG) ====================
app.get('/api/workspace', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const currentVersion = req.auth!.dataVersion || (await getUserDataVersion(userId));
    const etag = `"v${currentVersion}"`;

    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }

    const workspace = await loadWorkspace(userId);
    if (!workspace) {
      res.status(404).json({error: 'Conta não encontrada.'});
      return;
    }

    res.setHeader('ETag', `"v${workspace.user.dataVersion}"`);
    res.json(workspace);
  } catch (err) {
    console.error('Workspace load error:', err);
    res.status(500).json({error: 'Erro ao carregar dados do painel.'});
  }
});

app.post('/api/seed-demo', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    await seedStarterSnackBar(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_HAS_DATA') {
      res.status(409).json({error: 'Você já possui insumos cadastrados. Use o painel normalmente.'});
      return;
    }
    console.error('Seed error:', err);
    res.status(500).json({error: 'Erro ao carregar exemplo de lanchonete.'});
  }
});

app.post('/api/workspace/reset', requireAuth, async (req: AuthedRequest, res) => {
  const confirmed = Boolean(req.body && req.body.confirm === true);
  if (!confirmed) {
    res.status(400).json({error: 'Confirme a limpeza antes de continuar.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    await resetWorkspaceData(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch (err) {
    console.error('Reset workspace error:', err);
    res.status(500).json({error: 'Não foi possível limpar os dados agora.'});
  }
});

app.put('/api/settings', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Configurações inválidas.'});
    return;
  }

  try {
    const userId = req.auth!.userId;
    const chosenSegments: BusinessSegment[] =
      parsed.data.segments && parsed.data.segments.length > 0
        ? parsed.data.segments
        : parsed.data.segment
          ? [parsed.data.segment]
          : ['Lanchonete'];
    const db = getDb();
    await db.execute({
      sql: 'UPDATE users SET business_name = ?, segment = ?, settings_json = ?, data_version = data_version + 1 WHERE id = ?',
      args: [
        parsed.data.businessName,
        serializeSegments(chosenSegments),
        JSON.stringify(parsed.data.settings),
        userId,
      ],
    });
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao salvar configurações.'});
  }
});

// ==================== INGREDIENTS / ESTOQUE ====================
app.post('/api/ingredients', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = ingredientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados do insumo inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const d = parsed.data;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const unitCost = calcIngredientUnitCost(d.purchasePrice, d.packageQty, d.yieldPct);

    const db = getDb();
    await db.batch(
      [
        {
          sql: `INSERT INTO ingredients (
                  id, user_id, name, category, purchase_unit, purchase_price, package_qty, base_unit,
                  yield_pct, unit_cost, current_stock, min_stock, expiry_date, batch_code, supplier, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id,
            userId,
            d.name,
            d.category,
            d.purchaseUnit,
            roundMoney(d.purchasePrice),
            roundQty(d.packageQty),
            d.baseUnit,
            roundMoney(d.yieldPct),
            unitCost,
            roundQty(d.currentStock),
            roundQty(d.minStock),
            d.expiryDate || null,
            d.batchCode || null,
            d.supplier || null,
            now,
          ],
        },
        bumpVersionStmt(userId),
      ],
      'write',
    );
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.status(201).json({workspace, id});
  } catch {
    res.status(500).json({error: 'Erro ao cadastrar insumo.'});
  }
});

app.put('/api/ingredients/:id', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = ingredientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const d = parsed.data;
    const now = new Date().toISOString();
    const unitCost = calcIngredientUnitCost(d.purchasePrice, d.packageQty, d.yieldPct);

    const db = getDb();
    const [updateRs] = await db.batch(
      [
        {
          sql: `UPDATE ingredients
                SET name = ?, category = ?, purchase_unit = ?, purchase_price = ?, package_qty = ?, base_unit = ?,
                    yield_pct = ?, unit_cost = ?, current_stock = ?, min_stock = ?, expiry_date = ?, batch_code = ?,
                    supplier = ?, updated_at = ?
                WHERE id = ? AND user_id = ?`,
          args: [
            d.name,
            d.category,
            d.purchaseUnit,
            roundMoney(d.purchasePrice),
            roundQty(d.packageQty),
            d.baseUnit,
            roundMoney(d.yieldPct),
            unitCost,
            roundQty(d.currentStock),
            roundQty(d.minStock),
            d.expiryDate || null,
            d.batchCode || null,
            d.supplier || null,
            now,
            id,
            userId,
          ],
        },
        bumpVersionStmt(userId),
      ],
      'write',
    );
    if (updateRs.rowsAffected === 0) {
      res.status(404).json({error: 'Insumo não encontrado.'});
      return;
    }
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao atualizar insumo.'});
  }
});

app.post('/api/ingredients/:id/purchase', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = purchaseStockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados de compra inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const d = parsed.data;
    const db = getDb();

    const curRs = await db.execute({
      sql: 'SELECT current_stock, package_qty, yield_pct, unit_cost, expiry_date, batch_code FROM ingredients WHERE id = ? AND user_id = ? LIMIT 1',
      args: [id, userId],
    });
    const cur = curRs.rows[0];
    if (!cur) {
      res.status(404).json({error: 'Insumo não encontrado.'});
      return;
    }

    const oldStock = Math.max(0, Number(cur.current_stock));
    const oldUnitCost = Number(cur.unit_cost);
    const yieldPct = Number(cur.yield_pct) || 100;
    const effectiveAdded = d.addedQty * (yieldPct / 100);
    const incomingUnitCost = d.purchasePrice / Math.max(0.0001, effectiveAdded);

    const newStock = roundQty(oldStock + d.addedQty);
    const nextUnitCost =
      d.useWeightedAverage && oldStock > 0
        ? (oldStock * oldUnitCost + d.addedQty * incomingUnitCost) / newStock
        : incomingUnitCost;

    const pkgQty = Number(cur.package_qty) || d.addedQty;
    const nextPurchasePrice = roundMoney(nextUnitCost * pkgQty * (yieldPct / 100));

    await db.batch(
      [
        {
          sql: `UPDATE ingredients
                SET current_stock = ?, unit_cost = ?, purchase_price = ?, expiry_date = ?, batch_code = ?, updated_at = ?
                WHERE id = ? AND user_id = ?`,
          args: [
            newStock,
            nextUnitCost,
            nextPurchasePrice,
            d.expiryDate !== undefined ? d.expiryDate : (cur.expiry_date as string | null),
            d.batchCode !== undefined ? d.batchCode : (cur.batch_code as string | null),
            new Date().toISOString(),
            id,
            userId,
          ],
        },
        bumpVersionStmt(userId),
      ],
      'write',
    );
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao registrar entrada de compra.'});
  }
});

app.post('/api/ingredients/:id/waste', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = wasteStockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados de perda inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const d = parsed.data;
    const expDate = d.date || todayISO();
    const db = getDb();

    const curRs = await db.execute({
      sql: 'SELECT name, base_unit, unit_cost, current_stock FROM ingredients WHERE id = ? AND user_id = ? LIMIT 1',
      args: [id, userId],
    });
    const cur = curRs.rows[0];
    if (!cur) {
      res.status(404).json({error: 'Insumo não encontrado.'});
      return;
    }

    const oldStock = Number(cur.current_stock);
    const deducted = Math.min(oldStock, d.qty);
    const newStock = roundQty(Math.max(0, oldStock - d.qty));
    const lossAmount = roundMoney(deducted * Number(cur.unit_cost));
    const now = new Date().toISOString();

    const stmts: InStatement[] = [
      {
        sql: 'UPDATE ingredients SET current_stock = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        args: [newStock, now, id, userId],
      },
    ];

    if (lossAmount > 0) {
      stmts.push({
        sql: `INSERT INTO expenses (id, user_id, expense_date, category, description, amount, expense_type, status, created_at)
              VALUES (?, ?, ?, 'Desperdício / Validade', ?, ?, 'variable', 'paid', ?)`,
        args: [
          crypto.randomUUID(),
          userId,
          expDate,
          `Perda: ${String(cur.name)} (${roundQty(deducted)} ${String(cur.base_unit)}) — ${d.reason}`,
          lossAmount,
          now,
        ],
      });
      stmts.push(upsertDailyDeltaStmt(userId, expDate, 0, 0, 0, lossAmount, 0));
    }

    stmts.push(bumpVersionStmt(userId));
    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace, lossAmount});
  } catch {
    res.status(500).json({error: 'Erro ao registrar baixa por perda.'});
  }
});

app.delete('/api/ingredients/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const db = getDb();

    const usedRs = await db.execute({
      sql: 'SELECT COUNT(*) AS cnt FROM product_items WHERE ingredient_id = ? AND user_id = ?',
      args: [id, userId],
    });
    if (Number(usedRs.rows[0]?.cnt ?? 0) > 0) {
      res.status(409).json({
        error: 'Este insumo faz parte de uma ou mais fichas técnicas. Remova-o dos produtos antes de excluir.',
      });
      return;
    }

    const [delRs] = await db.batch(
      [
        {sql: 'DELETE FROM ingredients WHERE id = ? AND user_id = ?', args: [id, userId]},
        bumpVersionStmt(userId),
      ],
      'write',
    );
    if (delRs.rowsAffected === 0) {
      res.status(404).json({error: 'Insumo não encontrado.'});
      return;
    }
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao excluir insumo.'});
  }
});

// ==================== PRODUCTS / FICHA TÉCNICA ====================
app.post('/api/products', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados do produto inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const d = parsed.data;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const db = getDb();

    // Garante que todos os ingredientes pertencem ao usuário logado
    if (d.items.length > 0) {
      const ownRs = await db.execute({
        sql: 'SELECT id FROM ingredients WHERE user_id = ?',
        args: [userId],
      });
      const validIds = new Set(ownRs.rows.map((r) => String(r.id)));
      for (const item of d.items) {
        if (!validIds.has(item.ingredientId)) {
          res.status(400).json({error: 'Um dos insumos selecionados não foi encontrado na sua conta.'});
          return;
        }
      }
    }

    const stmts: InStatement[] = [
      {
        sql: `INSERT INTO products (id, user_id, name, category, sale_price, delivery_price, target_margin_pct, packaging_cost, notes, active, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          userId,
          d.name,
          d.category,
          roundMoney(d.salePrice),
          roundMoney(d.deliveryPrice),
          roundMoney(d.targetMarginPct),
          roundMoney(d.packagingCost),
          d.notes,
          d.active ? 1 : 0,
          now,
        ],
      },
      ...d.items.map((item) => ({
        sql: 'INSERT INTO product_items (id, product_id, user_id, ingredient_id, qty_used) VALUES (?, ?, ?, ?, ?)',
        args: [crypto.randomUUID(), id, userId, item.ingredientId, roundQty(item.qtyUsed)],
      })),
      bumpVersionStmt(userId),
    ];

    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.status(201).json({workspace, id});
  } catch {
    res.status(500).json({error: 'Erro ao salvar ficha técnica.'});
  }
});

app.put('/api/products/:id', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const d = parsed.data;
    const now = new Date().toISOString();
    const db = getDb();

    const existsRs = await db.execute({
      sql: 'SELECT id FROM products WHERE id = ? AND user_id = ? LIMIT 1',
      args: [id, userId],
    });
    if (existsRs.rows.length === 0) {
      res.status(404).json({error: 'Produto não encontrado.'});
      return;
    }

    if (d.items.length > 0) {
      const ownRs = await db.execute({
        sql: 'SELECT id FROM ingredients WHERE user_id = ?',
        args: [userId],
      });
      const validIds = new Set(ownRs.rows.map((r) => String(r.id)));
      for (const item of d.items) {
        if (!validIds.has(item.ingredientId)) {
          res.status(400).json({error: 'Um dos insumos selecionados não pertence à sua conta.'});
          return;
        }
      }
    }

    const stmts: InStatement[] = [
      {
        sql: `UPDATE products
              SET name = ?, category = ?, sale_price = ?, delivery_price = ?, target_margin_pct = ?,
                  packaging_cost = ?, notes = ?, active = ?, updated_at = ?
              WHERE id = ? AND user_id = ?`,
        args: [
          d.name,
          d.category,
          roundMoney(d.salePrice),
          roundMoney(d.deliveryPrice),
          roundMoney(d.targetMarginPct),
          roundMoney(d.packagingCost),
          d.notes,
          d.active ? 1 : 0,
          now,
          id,
          userId,
        ],
      },
      {
        sql: 'DELETE FROM product_items WHERE product_id = ? AND user_id = ?',
        args: [id, userId],
      },
      ...d.items.map((item) => ({
        sql: 'INSERT INTO product_items (id, product_id, user_id, ingredient_id, qty_used) VALUES (?, ?, ?, ?, ?)',
        args: [crypto.randomUUID(), id, userId, item.ingredientId, roundQty(item.qtyUsed)],
      })),
      bumpVersionStmt(userId),
    ];

    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao atualizar ficha técnica.'});
  }
});

app.delete('/api/products/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const db = getDb();
    const [delRs] = await db.batch(
      [
        {sql: 'DELETE FROM product_items WHERE product_id = ? AND user_id = ?', args: [id, userId]},
        {sql: 'DELETE FROM products WHERE id = ? AND user_id = ?', args: [id, userId]},
        bumpVersionStmt(userId),
      ],
      'write',
    );
    if (delRs.rowsAffected === 0) {
      // Verifica se foi realmente removido no segundo statement
      const check = await db.execute({
        sql: 'SELECT id FROM products WHERE id = ? AND user_id = ?',
        args: [id, userId],
      });
      if (check.rows.length > 0) {
        res.status(500).json({error: 'Não foi possível excluir o produto.'});
        return;
      }
    }
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao excluir produto.'});
  }
});

// ==================== SALES (COM BAIXA AUTOMÁTICA NO ESTOQUE + AGREGAÇÃO DIÁRIA) ====================
app.post('/api/sales', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = saleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados de venda inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const d = parsed.data;
    const saleDate = d.saleDate || todayISO();
    const db = getDb();

    const [prodRs, itemsRs, settings] = await Promise.all([
      db.execute({
        sql: 'SELECT id, name, sale_price, delivery_price, packaging_cost FROM products WHERE id = ? AND user_id = ? LIMIT 1',
        args: [d.productId, userId],
      }),
      db.execute({
        sql: `SELECT pi.ingredient_id, pi.qty_used, i.name, i.base_unit, i.unit_cost
              FROM product_items pi
              JOIN ingredients i ON i.id = pi.ingredient_id
              WHERE pi.product_id = ? AND pi.user_id = ?`,
        args: [d.productId, userId],
      }),
      getUserSettings(userId),
    ]);

    const prod = prodRs.rows[0];
    if (!prod) {
      res.status(404).json({error: 'Produto não encontrado.'});
      return;
    }

    const defaultUnitPrice =
      d.channel === 'delivery' && Number(prod.delivery_price) > 0
        ? Number(prod.delivery_price)
        : Number(prod.sale_price);
    const unitPrice = roundMoney(d.unitPriceOverride ?? defaultUnitPrice);
    const grossTotal = roundMoney(unitPrice * d.qty);

    let cmvUnit = Number(prod.packaging_cost || 0);
    const snapshot: SaleSnapshotItem[] = [];
    const stmts: InStatement[] = [];
    const now = new Date().toISOString();

    for (const row of itemsRs.rows) {
      const qtyDeducted = roundQty(Number(row.qty_used) * d.qty);
      const itemCost = roundMoney(Number(row.unit_cost) * qtyDeducted);
      cmvUnit += Number(row.unit_cost) * Number(row.qty_used);
      snapshot.push({
        ingredientId: String(row.ingredient_id),
        ingredientName: String(row.name),
        qtyDeducted,
        baseUnit: String(row.base_unit) as BaseUnit,
        cost: itemCost,
      });
      stmts.push({
        sql: 'UPDATE ingredients SET current_stock = MAX(0, current_stock - ?), updated_at = ? WHERE id = ? AND user_id = ?',
        args: [qtyDeducted, now, String(row.ingredient_id), userId],
      });
    }

    const cmvTotal = roundMoney(cmvUnit * d.qty);
    const feePct = getFeePctForPayment(d.paymentMethod, settings);
    const feeAmount = roundMoney(grossTotal * (feePct / 100));
    const netProfit = roundMoney(grossTotal - cmvTotal - feeAmount);

    const saleId = crypto.randomUUID();
    stmts.push({
      sql: `INSERT INTO sales (
              id, user_id, sale_date, created_at, product_id, product_name, qty, unit_price, channel,
              payment_method, gross_total, cmv_total, fee_amount, net_profit, items_snapshot_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        saleId,
        userId,
        saleDate,
        now,
        String(prod.id),
        String(prod.name),
        d.qty,
        unitPrice,
        d.channel,
        d.paymentMethod,
        grossTotal,
        cmvTotal,
        feeAmount,
        netProfit,
        JSON.stringify(snapshot),
      ],
    });
    stmts.push(upsertDailyDeltaStmt(userId, saleDate, grossTotal, cmvTotal, feeAmount, 0, d.qty));
    stmts.push(bumpVersionStmt(userId));

    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.status(201).json({workspace, id: saleId});
  } catch (err) {
    console.error('Sale error:', err);
    res.status(500).json({error: 'Erro ao registrar venda.'});
  }
});

app.delete('/api/sales/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const db = getDb();

    const rs = await db.execute({
      sql: `SELECT sale_date, qty, gross_total, cmv_total, fee_amount, items_snapshot_json
            FROM sales WHERE id = ? AND user_id = ? LIMIT 1`,
      args: [id, userId],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(404).json({error: 'Venda não encontrada.'});
      return;
    }

    let snapshot: SaleSnapshotItem[] = [];
    try {
      snapshot = JSON.parse(String(row.items_snapshot_json || '[]')) as SaleSnapshotItem[];
    } catch {
      snapshot = [];
    }

    const now = new Date().toISOString();
    const stmts: InStatement[] = [
      {sql: 'DELETE FROM sales WHERE id = ? AND user_id = ?', args: [id, userId]},
      upsertDailyDeltaStmt(
        userId,
        String(row.sale_date),
        -Number(row.gross_total),
        -Number(row.cmv_total),
        -Number(row.fee_amount),
        0,
        -Number(row.qty),
      ),
    ];

    for (const item of snapshot) {
      stmts.push({
        sql: 'UPDATE ingredients SET current_stock = current_stock + ?, updated_at = ? WHERE id = ? AND user_id = ?',
        args: [item.qtyDeducted, now, item.ingredientId, userId],
      });
    }

    stmts.push(bumpVersionStmt(userId));
    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao estornar venda.'});
  }
});

// ==================== EXPENSES ====================
app.post('/api/expenses', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: parsed.error.issues[0]?.message || 'Dados da despesa inválidos.'});
    return;
  }
  try {
    const userId = req.auth!.userId;
    const d = parsed.data;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const amount = roundMoney(d.amount);
    const db = getDb();

    const stmts: InStatement[] = [
      {
        sql: `INSERT INTO expenses (id, user_id, expense_date, category, description, amount, expense_type, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, userId, d.expenseDate, d.category, d.description, amount, d.expenseType, d.status, now],
      },
    ];
    if (d.status === 'paid') {
      stmts.push(upsertDailyDeltaStmt(userId, d.expenseDate, 0, 0, 0, amount, 0));
    }
    stmts.push(bumpVersionStmt(userId));
    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.status(201).json({workspace, id});
  } catch {
    res.status(500).json({error: 'Erro ao registrar despesa.'});
  }
});

app.patch('/api/expenses/:id/toggle-status', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const db = getDb();
    const rs = await db.execute({
      sql: 'SELECT expense_date, amount, status FROM expenses WHERE id = ? AND user_id = ? LIMIT 1',
      args: [id, userId],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(404).json({error: 'Despesa não encontrada.'});
      return;
    }

    const oldStatus = String(row.status);
    const nextStatus = oldStatus === 'paid' ? 'pending' : 'paid';
    const amount = Number(row.amount);
    const expDate = String(row.expense_date);
    const delta = nextStatus === 'paid' ? amount : -amount;

    await db.batch(
      [
        {
          sql: 'UPDATE expenses SET status = ? WHERE id = ? AND user_id = ?',
          args: [nextStatus, id, userId],
        },
        upsertDailyDeltaStmt(userId, expDate, 0, 0, 0, delta, 0),
        bumpVersionStmt(userId),
      ],
      'write',
    );
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao atualizar status da despesa.'});
  }
});

app.delete('/api/expenses/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const id = String(req.params.id);
    const db = getDb();
    const rs = await db.execute({
      sql: 'SELECT expense_date, amount, status FROM expenses WHERE id = ? AND user_id = ? LIMIT 1',
      args: [id, userId],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(404).json({error: 'Despesa não encontrada.'});
      return;
    }

    const stmts: InStatement[] = [{sql: 'DELETE FROM expenses WHERE id = ? AND user_id = ?', args: [id, userId]}];
    if (String(row.status) === 'paid') {
      stmts.push(upsertDailyDeltaStmt(userId, String(row.expense_date), 0, 0, 0, -Number(row.amount), 0));
    }
    stmts.push(bumpVersionStmt(userId));
    await db.batch(stmts, 'write');
    invalidateUserCache(userId);
    const workspace = await loadWorkspace(userId);
    res.json({workspace});
  } catch {
    res.status(500).json({error: 'Erro ao excluir despesa.'});
  }
});

// ==================== FRONTEND (VITE DEV / STATIC PROD) ====================
async function start() {
  await initDatabase();

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DevARO ADM ativo na porta ${PORT} (banco: ${dbInfo.mode})`);
  });
}

start().catch((err) => {
  console.error('Falha ao iniciar servidor DevARO ADM:', err);
  process.exit(1);
});
