import {useMemo, useState} from 'react';
import {AlertTriangle, ArrowUpRight, PackageX, TrendingUp} from 'lucide-react';
import type {WorkspaceData} from '../types';
import {
  computeProductEconomics,
  daysUntilDate,
  formatBRL,
  formatDateBR,
  formatStock,
  todayISO,
} from '../types';
import {ProfitChart} from './ProfitChart';

export type NavTab =
  | 'overview'
  | 'ingredients'
  | 'products'
  | 'sales'
  | 'expenses'
  | 'reports'
  | 'tools';

interface OverviewViewProps {
  workspace: WorkspaceData;
  onNavigate: (tab: NavTab) => void;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
}

export function OverviewView({workspace, onNavigate, onSeedDemo, seeding}: OverviewViewProps) {
  const [chartDays, setChartDays] = useState<7 | 14 | 30>(7);

  const today = todayISO();
  const todaySummary = useMemo(
    () =>
      workspace.dailySummaries.find((s) => s.summaryDate === today) || {
        summaryDate: today,
        revenue: 0,
        cmv: 0,
        fees: 0,
        expensesTotal: 0,
        netProfit: 0,
        salesCount: 0,
      },
    [workspace.dailySummaries, today],
  );

  const periodTotals = useMemo(() => {
    const slice = workspace.dailySummaries.slice(-chartDays);
    return slice.reduce(
      (acc, d) => {
        acc.revenue += d.revenue;
        acc.cmv += d.cmv;
        acc.fees += d.fees;
        acc.expenses += d.expensesTotal;
        acc.net += d.netProfit;
        acc.sales += d.salesCount;
        return acc;
      },
      {revenue: 0, cmv: 0, fees: 0, expenses: 0, net: 0, sales: 0},
    );
  }, [workspace.dailySummaries, chartDays]);

  const cmvPctToday = todaySummary.revenue > 0 ? (todaySummary.cmv / todaySummary.revenue) * 100 : 0;
  const netMarginToday =
    todaySummary.revenue > 0 ? (todaySummary.netProfit / todaySummary.revenue) * 100 : 0;

  const alertDays = workspace.user.settings.expiryAlertDays;

  const expiryAlerts = useMemo(() => {
    return workspace.ingredients
      .map((ing) => ({ing, days: daysUntilDate(ing.expiryDate)}))
      .filter((x) => x.days !== null && x.days <= alertDays)
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
  }, [workspace.ingredients, alertDays]);

  const lowStockAlerts = useMemo(
    () =>
      workspace.ingredients
        .filter((ing) => ing.minStock > 0 && ing.currentStock <= ing.minStock)
        .sort((a, b) => a.currentStock / a.minStock - b.currentStock / b.minStock),
    [workspace.ingredients],
  );

  const topProducts = useMemo(() => {
    const map = new Map(workspace.ingredients.map((i) => [i.id, i]));
    return workspace.products
      .filter((p) => p.active)
      .map((p) => ({
        product: p,
        econ: computeProductEconomics(p, map, workspace.user.settings),
      }))
      .sort((a, b) => b.econ.netProfitAmount - a.econ.netProfitAmount)
      .slice(0, 5);
  }, [workspace.products, workspace.ingredients, workspace.user.settings]);

  const isEmpty = workspace.ingredients.length === 0 && workspace.products.length === 0;

  if (isEmpty) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl">
        <h2 className="text-2xl font-bold text-[#012257]">
          Bem-vindo ao DevARO ADM, {workspace.user.name.split(' ')[0]}
        </h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Sua conta para <strong>{workspace.user.businessName}</strong> está pronta. Para começar, você pode
          cadastrar seus próprios insumos e fichas técnicas ou carregar um modelo pronto de lanchonete para
          explorar os cálculos de custo fracionado, estoque, validade e lucro líquido diário.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onSeedDemo}
            disabled={seeding}
            className="px-4 py-2.5 bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {seeding ? 'Carregando exemplo...' : 'Carregar exemplo de lanchonete'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ingredients')}
            className="px-4 py-2.5 border border-slate-300 hover:border-[#012257] text-[#012257] text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            Cadastrar primeiro insumo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Linha de KPIs principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Receita de hoje</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#012257] mt-1.5">
            {formatBRL(todaySummary.revenue)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {todaySummary.salesCount} {todaySummary.salesCount === 1 ? 'item vendido' : 'itens vendidos'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Lucro líquido de hoje</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              todaySummary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatBRL(todaySummary.netProfit)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            Margem líquida {netMarginToday.toFixed(1)}% · Desp. {formatBRL(todaySummary.expensesTotal)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">CMV de hoje (insumos)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {cmvPctToday.toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {formatBRL(todaySummary.cmv)} · Taxas {formatBRL(todaySummary.fees)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Alertas de atenção</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              expiryAlerts.length + lowStockAlerts.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {expiryAlerts.length + lowStockAlerts.length}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {expiryAlerts.length} validade · {lowStockAlerts.length} estoque baixo
          </p>
        </div>
      </div>

      {/* Gráfico + Ranking de Produtos */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#012257]">
                Desempenho financeiro ({chartDays} dias)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Receita {formatBRL(periodTotals.revenue)} · Lucro líquido{' '}
                <span className={periodTotals.net >= 0 ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                  {formatBRL(periodTotals.net)}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setChartDays(d)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    chartDays === d
                      ? 'bg-white text-[#012257] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d} dias
                </button>
              ))}
            </div>
          </div>

          <ProfitChart summaries={workspace.dailySummaries} days={chartDays} />
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-[#012257]">Mais lucrativos (un.)</h2>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-[#FF6A00] hover:text-[#E05C00] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              Fichas
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topProducts.length === 0 ? (
            <p className="text-sm text-slate-500">Cadastre um produto com ficha técnica para ver o ranking.</p>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {topProducts.map(({product, econ}) => (
                <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{product.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Venda {formatBRL(product.salePrice)} · CMV {formatBRL(econ.cmvTotal)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-mono font-semibold tabular-nums ${
                        econ.netProfitAmount >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatBRL(econ.netProfitAmount)}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {econ.netMarginPct.toFixed(1)}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Alertas de Validade e Estoque Baixo */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <h2 className="text-base font-semibold text-[#012257]">
                Validade próxima ({alertDays} dias)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ingredients')}
              className="text-xs font-medium text-slate-600 hover:text-[#012257] whitespace-nowrap cursor-pointer"
            >
              Ver estoque
            </button>
          </div>
          {expiryAlerts.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum insumo próximo do vencimento.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {expiryAlerts.slice(0, 6).map(({ing, days}) => (
                <div key={ing.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 truncate">{ing.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Estoque {formatStock(ing.currentStock, ing.baseUnit)} · Val. {formatDateBR(ing.expiryDate)}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      (days ?? 0) < 0 ? 'text-red-700' : (days ?? 0) <= 2 ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    {(days ?? 0) < 0
                      ? `Vencido há ${Math.abs(days!)}d`
                      : days === 0
                        ? 'Vence hoje'
                        : `Vence em ${days}d`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <PackageX className="w-4 h-4 text-red-700" />
              <h2 className="text-base font-semibold text-[#012257]">Estoque no limite ou abaixo</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ingredients')}
              className="text-xs font-medium text-slate-600 hover:text-[#012257] whitespace-nowrap cursor-pointer"
            >
              Repor agora
            </button>
          </div>
          {lowStockAlerts.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-emerald-700">
              <TrendingUp className="w-4 h-4" />
              <span>Todos os insumos estão acima do estoque mínimo.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowStockAlerts.slice(0, 6).map((ing) => (
                <div key={ing.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 truncate">{ing.name}</p>
                    <p className="text-xs text-slate-500">
                      {ing.supplier || ing.category}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-xs font-semibold text-red-700">
                      {formatStock(ing.currentStock, ing.baseUnit)}
                    </p>
                    <p className="text-xs text-slate-400">
                      Mín. {formatStock(ing.minStock, ing.baseUnit)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
