import {useMemo, useState} from 'react';
import {Download, Printer} from 'lucide-react';
import {formatBRL, formatDateBR} from '../types';
import type {WorkspaceData} from '../types';
import {ProfitChart} from './ProfitChart';

interface ReportsViewProps {
  workspace: WorkspaceData;
}

export function ReportsView({workspace}: ReportsViewProps) {
  const [days, setDays] = useState<7 | 14 | 30 | 90>(30);

  const slice = useMemo(
    () => [...workspace.dailySummaries].slice(-days),
    [workspace.dailySummaries, days],
  );

  const dre = useMemo(() => {
    const agg = slice.reduce(
      (acc, d) => {
        acc.revenue += d.revenue;
        acc.cmv += d.cmv;
        acc.fees += d.fees;
        acc.expenses += d.expensesTotal;
        acc.net += d.netProfit;
        acc.salesCount += d.salesCount;
        return acc;
      },
      {revenue: 0, cmv: 0, fees: 0, expenses: 0, net: 0, salesCount: 0},
    );
    const contribution = agg.revenue - agg.cmv - agg.fees;
    const netMarginPct = agg.revenue > 0 ? (agg.net / agg.revenue) * 100 : 0;
    const cmvPct = agg.revenue > 0 ? (agg.cmv / agg.revenue) * 100 : 0;
    return {...agg, contribution, netMarginPct, cmvPct};
  }, [slice]);

  const exportCSV = () => {
    const header = ['Data', 'Itens Vendidos', 'Receita Bruta', 'CMV', 'Taxas', 'Despesas', 'Lucro Liquido', 'Margem %'];
    const rows = slice.map((d) => {
      const m = d.revenue > 0 ? (d.netProfit / d.revenue) * 100 : 0;
      return [
        formatDateBR(d.summaryDate),
        String(d.salesCount),
        d.revenue.toFixed(2).replace('.', ','),
        d.cmv.toFixed(2).replace('.', ','),
        d.fees.toFixed(2).replace('.', ','),
        d.expensesTotal.toFixed(2).replace('.', ','),
        d.netProfit.toFixed(2).replace('.', ','),
        m.toFixed(1).replace('.', ','),
      ].join(';');
    });
    const csv = `\uFEFF${[header.join(';'), ...rows].join('\n')}`;
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devaro-adm-lucro-diario-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 print-full">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {([7, 14, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                days === d ? 'bg-white text-[#012257] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {d} dias
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCSV}
            className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV (Excel)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-[#012257] hover:bg-[#0A3275] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Cabeçalho só na impressão */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <h1 className="text-xl font-bold text-[#012257]">
          Relatório de Lucro Líquido Diário — {workspace.user.businessName}
        </h1>
        <p className="text-xs text-slate-600">
          Gerado pelo DevARO ADM · Período: últimos {days} dias
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* DRE Simplificado */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[#012257] mb-1">
            DRE simplificado ({days} dias)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Leitura direta dos resumos diários consolidados
          </p>

          <dl className="divide-y divide-slate-100 text-sm tabular-nums">
            <div className="py-2.5 flex justify-between">
              <dt className="font-medium text-slate-800">Receita bruta de vendas</dt>
              <dd className="font-mono font-semibold text-[#012257]">{formatBRL(dre.revenue)}</dd>
            </div>
            <div className="py-2.5 flex justify-between text-slate-600">
              <dt>(-) CMV / Insumos ({dre.cmvPct.toFixed(1)}%)</dt>
              <dd className="font-mono">- {formatBRL(dre.cmv)}</dd>
            </div>
            <div className="py-2.5 flex justify-between text-slate-600">
              <dt>(-) Taxas de cartão / apps</dt>
              <dd className="font-mono">- {formatBRL(dre.fees)}</dd>
            </div>
            <div className="py-2.5 flex justify-between font-medium text-slate-900 bg-slate-50 px-2 -mx-2 rounded">
              <dt>(=) Margem de contribuição</dt>
              <dd className="font-mono">{formatBRL(dre.contribution)}</dd>
            </div>
            <div className="py-2.5 flex justify-between text-slate-600">
              <dt>(-) Despesas e perdas pagas</dt>
              <dd className="font-mono">- {formatBRL(dre.expenses)}</dd>
            </div>
            <div className="py-3 flex justify-between items-baseline">
              <dt className="font-bold text-[#012257]">(=) Lucro líquido real</dt>
              <dd className="text-right">
                <span
                  className={`block font-mono font-bold text-lg ${
                    dre.net >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatBRL(dre.net)}
                </span>
                <span className="text-xs font-mono text-slate-500">
                  {dre.netMarginPct.toFixed(1)}% da receita
                </span>
              </dd>
            </div>
          </dl>
        </section>

        {/* Gráfico */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[#012257] mb-4">
            Evolução diária de faturamento e lucro
          </h2>
          <ProfitChart summaries={slice} days={days} />
        </section>
      </div>

      {/* Tabela diária */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-[#012257]">Fechamento diário consolidado</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4 text-right">Itens</th>
                <th className="py-3 px-4 text-right">Receita</th>
                <th className="py-3 px-4 text-right">CMV</th>
                <th className="py-3 px-4 text-right">Taxas</th>
                <th className="py-3 px-4 text-right">Despesas</th>
                <th className="py-3 px-4 text-right">Lucro líquido</th>
                <th className="py-3 px-4 text-right">Margem %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slice.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-slate-500">
                    Nenhum dia consolidado neste período.
                  </td>
                </tr>
              ) : (
                [...slice].reverse().map((d) => {
                  const margin = d.revenue > 0 ? (d.netProfit / d.revenue) * 100 : 0;
                  return (
                    <tr key={d.summaryDate} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-medium text-slate-900 tabular-nums">
                        {formatDateBR(d.summaryDate)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {d.salesCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#012257]">
                        {formatBRL(d.revenue)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatBRL(d.cmv)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatBRL(d.fees)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatBRL(d.expensesTotal)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                          d.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatBRL(d.netProfit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                        {d.revenue > 0 ? `${margin.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
