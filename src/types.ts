export type BusinessSegment =
  | 'Lanchonete'
  | 'Restaurante'
  | 'Padaria'
  | 'Pizzaria'
  | 'Cafeteria'
  | 'Açaí e Sorveteria'
  | 'Marmitaria'
  | 'Outro';

export type BaseUnit = 'g' | 'ml' | 'un';
export type SaleChannel = 'balcao' | 'mesa' | 'retirada' | 'delivery';
export type PaymentMethod = 'pix' | 'debito' | 'credito' | 'dinheiro' | 'delivery_app';
export type ExpenseType = 'fixed' | 'variable';
export type ExpenseStatus = 'paid' | 'pending';

export interface BusinessSettings {
  pixFeePct: number;
  debitFeePct: number;
  creditFeePct: number;
  cashFeePct: number;
  deliveryAppFeePct: number;
  taxPct: number;
  fixedOverheadPct: number;
  defaultTargetMarginPct: number;
  expiryAlertDays: number;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  businessName: string;
  segment: string;
  segments: BusinessSegment[];
  settings: BusinessSettings;
  dataVersion: number;
}

export interface Ingredient {
  id: string;
  name: string;
  category: string;
  purchaseUnit: string;
  purchasePrice: number;
  packageQty: number;
  baseUnit: BaseUnit;
  yieldPct: number;
  unitCost: number;
  currentStock: number;
  minStock: number;
  expiryDate: string | null;
  batchCode: string | null;
  supplier: string | null;
  updatedAt: string;
}

export interface ProductRecipeItem {
  ingredientId: string;
  qtyUsed: number;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  salePrice: number;
  deliveryPrice: number;
  targetMarginPct: number;
  packagingCost: number;
  notes: string;
  active: boolean;
  items: ProductRecipeItem[];
  updatedAt: string;
}

export interface SaleSnapshotItem {
  ingredientId: string;
  ingredientName: string;
  qtyDeducted: number;
  baseUnit: BaseUnit;
  cost: number;
}

export interface SaleRecord {
  id: string;
  saleDate: string;
  createdAt: string;
  productId: string | null;
  productName: string;
  qty: number;
  unitPrice: number;
  channel: SaleChannel;
  paymentMethod: PaymentMethod;
  grossTotal: number;
  cmvTotal: number;
  feeAmount: number;
  netProfit: number;
  itemsSnapshot: SaleSnapshotItem[];
}

export interface ExpenseRecord {
  id: string;
  expenseDate: string;
  category: string;
  description: string;
  amount: number;
  expenseType: ExpenseType;
  status: ExpenseStatus;
  createdAt: string;
}

export interface DailySummary {
  summaryDate: string;
  revenue: number;
  cmv: number;
  fees: number;
  expensesTotal: number;
  netProfit: number;
  salesCount: number;
}

export interface WorkspaceData {
  user: UserProfile;
  dbMode: 'turso' | 'local';
  ingredients: Ingredient[];
  products: Product[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  dailySummaries: DailySummary[];
  stats: {
    lastSyncedAt: string;
    dataVersion: number;
  };
}

export const DEFAULT_SETTINGS: BusinessSettings = {
  pixFeePct: 0,
  debitFeePct: 1.5,
  creditFeePct: 3.2,
  cashFeePct: 0,
  deliveryAppFeePct: 15,
  taxPct: 4,
  fixedOverheadPct: 10,
  defaultTargetMarginPct: 30,
  expiryAlertDays: 7,
};

export const BUSINESS_SEGMENTS: BusinessSegment[] = [
  'Lanchonete',
  'Restaurante',
  'Padaria',
  'Pizzaria',
  'Cafeteria',
  'Açaí e Sorveteria',
  'Marmitaria',
  'Outro',
];

export function parseSegments(raw: unknown): BusinessSegment[] {
  if (Array.isArray(raw)) {
    const valid = raw.filter((s): s is BusinessSegment =>
      BUSINESS_SEGMENTS.includes(s as BusinessSegment),
    );
    const unique = Array.from(new Set(valid));
    return unique.length > 0 ? unique : ['Lanchonete'];
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parts = raw
      .split(/[,·|]/)
      .map((s) => s.trim())
      .filter((s): s is BusinessSegment => BUSINESS_SEGMENTS.includes(s as BusinessSegment));
    const unique = Array.from(new Set(parts));
    return unique.length > 0 ? unique : ['Lanchonete'];
  }
  return ['Lanchonete'];
}

export function serializeSegments(segments: BusinessSegment[]): string {
  const unique = Array.from(
    new Set(segments.filter((s): s is BusinessSegment => BUSINESS_SEGMENTS.includes(s))),
  );
  return (unique.length > 0 ? unique : ['Lanchonete']).join(', ');
}

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  debito: 'Débito',
  credito: 'Crédito',
  dinheiro: 'Dinheiro',
  delivery_app: 'App Delivery',
};

export const CHANNEL_LABELS: Record<SaleChannel, string> = {
  balcao: 'Balcão',
  mesa: 'Mesa',
  retirada: 'Retirada',
  delivery: 'Delivery',
};

export const INGREDIENT_CATEGORIES = [
  'Pães e Massas',
  'Carnes e Frios',
  'Queijos e Laticínios',
  'Hortifruti',
  'Molhos e Temperos',
  'Bebidas',
  'Embalagens',
  'Secos e Mercearia',
  'Outros',
];

export const EXPENSE_CATEGORIES = [
  'Aluguel',
  'Energia Elétrica',
  'Água e Gás',
  'Funcionários',
  'Impostos Fixos',
  'Internet e Sistemas',
  'Limpeza e Higiene',
  'Marketing',
  'Manutenção',
  'Desperdício / Validade',
  'Outros',
];

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatUnitCost(value: number, unit: BaseUnit): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (unit === 'un') {
    return `${formatBRL(safe)} / un`;
  }
  const per100 = safe * 100;
  return `R$ ${safe.toLocaleString('pt-BR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  })} / ${unit} (${formatBRL(per100)} / 100${unit})`;
}

export function formatStock(qty: number, unit: BaseUnit): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  if (unit === 'g' && Math.abs(safe) >= 1000) {
    return `${(safe / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 2})} kg`;
  }
  if (unit === 'ml' && Math.abs(safe) >= 1000) {
    return `${(safe / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 2})} L`;
  }
  return `${safe.toLocaleString('pt-BR', {maximumFractionDigits: 2})} ${unit}`;
}

export function todayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 10);
}

export function daysUntilDate(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatDateBR(dateStr: string | null): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function calcIngredientUnitCost(purchasePrice: number, packageQty: number, yieldPct: number): number {
  const safeQty = packageQty > 0 ? packageQty : 1;
  const safeYield = yieldPct > 0 && yieldPct <= 100 ? yieldPct / 100 : 1;
  return purchasePrice / (safeQty * safeYield);
}

export function getFeePctForPayment(method: PaymentMethod, settings: BusinessSettings): number {
  switch (method) {
    case 'pix':
      return settings.pixFeePct;
    case 'debito':
      return settings.debitFeePct;
    case 'credito':
      return settings.creditFeePct;
    case 'dinheiro':
      return settings.cashFeePct;
    case 'delivery_app':
      return settings.deliveryAppFeePct;
  }
}

export interface ProductEconomics {
  ingredientsCost: number;
  packagingCost: number;
  cmvTotal: number;
  cmvPct: number;
  taxAmount: number;
  cardFeeAmount: number;
  overheadAmount: number;
  breakEvenPrice: number;
  suggestedPrice: number;
  suggestedDeliveryPrice: number;
  netProfitAmount: number;
  netMarginPct: number;
  deliveryNetProfit: number;
  deliveryNetMarginPct: number;
  markup: number;
  itemBreakdown: Array<{
    ingredient: Ingredient;
    qtyUsed: number;
    lineCost: number;
    sharePct: number;
  }>;
}

export function computeProductEconomics(
  product: Product,
  ingredientsMap: Map<string, Ingredient>,
  settings: BusinessSettings,
): ProductEconomics {
  let ingredientsCost = 0;
  const rawLines: Array<{ingredient: Ingredient; qtyUsed: number; lineCost: number}> = [];

  for (const item of product.items) {
    const ing = ingredientsMap.get(item.ingredientId);
    if (!ing) continue;
    const lineCost = ing.unitCost * item.qtyUsed;
    ingredientsCost += lineCost;
    rawLines.push({ingredient: ing, qtyUsed: item.qtyUsed, lineCost});
  }

  const packagingCost = Math.max(0, product.packagingCost || 0);
  const cmvTotal = ingredientsCost + packagingCost;

  const salePrice = Math.max(0, product.salePrice || 0);
  const variablePct = (settings.taxPct + settings.creditFeePct + settings.fixedOverheadPct) / 100;
  const deliveryVariablePct = (settings.taxPct + settings.deliveryAppFeePct + settings.fixedOverheadPct) / 100;
  const targetMargin = Math.max(0, Math.min(80, product.targetMarginPct || settings.defaultTargetMarginPct)) / 100;

  const denomBreakEven = Math.max(0.05, 1 - variablePct);
  const breakEvenPrice = cmvTotal / denomBreakEven;

  const denomSuggested = Math.max(0.08, 1 - variablePct - targetMargin);
  const suggestedPrice = cmvTotal / denomSuggested;

  const denomDelivery = Math.max(0.08, 1 - deliveryVariablePct - targetMargin);
  const suggestedDeliveryPrice = cmvTotal / denomDelivery;

  const taxAmount = salePrice * (settings.taxPct / 100);
  const cardFeeAmount = salePrice * (settings.creditFeePct / 100);
  const overheadAmount = salePrice * (settings.fixedOverheadPct / 100);
  const netProfitAmount = salePrice - cmvTotal - taxAmount - cardFeeAmount - overheadAmount;
  const netMarginPct = salePrice > 0 ? (netProfitAmount / salePrice) * 100 : 0;
  const cmvPct = salePrice > 0 ? (cmvTotal / salePrice) * 100 : 0;

  const effectiveDeliveryPrice = product.deliveryPrice > 0 ? product.deliveryPrice : suggestedDeliveryPrice;
  const deliveryNetProfit =
    effectiveDeliveryPrice - cmvTotal - effectiveDeliveryPrice * deliveryVariablePct;
  const deliveryNetMarginPct =
    effectiveDeliveryPrice > 0 ? (deliveryNetProfit / effectiveDeliveryPrice) * 100 : 0;

  const markup = cmvTotal > 0 ? salePrice / cmvTotal : 0;

  const itemBreakdown = rawLines
    .map((line) => ({
      ...line,
      sharePct: cmvTotal > 0 ? (line.lineCost / cmvTotal) * 100 : 0,
    }))
    .sort((a, b) => b.lineCost - a.lineCost);

  return {
    ingredientsCost,
    packagingCost,
    cmvTotal,
    cmvPct,
    taxAmount,
    cardFeeAmount,
    overheadAmount,
    breakEvenPrice,
    suggestedPrice,
    suggestedDeliveryPrice,
    netProfitAmount,
    netMarginPct,
    deliveryNetProfit,
    deliveryNetMarginPct,
    markup,
    itemBreakdown,
  };
}
