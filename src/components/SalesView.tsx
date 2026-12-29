import {useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {RotateCcw, ShoppingBag} from 'lucide-react';
import {
  CHANNEL_LABELS,
  PAYMENT_LABELS,
  computeProductEconomics,
  formatBRL,
  formatDateBR,
  getFeePctForPayment,
  todayISO,
} from '../types';
import type {PaymentMethod, SaleChannel, WorkspaceData} from '../types';
import {apiRequest, rememberWorkspaceVersion} from '../api';

interface SalesViewProps {
  workspace: WorkspaceData;
  onWorkspaceUpdate: (ws: WorkspaceData, message?: string) => void;
  onError: (msg: string) => void;
}

export function SalesView({workspace, onWorkspaceUpdate, onError}: SalesViewProps) {
  const [productId, setProductId] = useState(workspace.products[0]?.id || '');
  const [qty, setQty] = useState('1');
  const [channel, setChannel] = useState<SaleChannel>('balcao');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [saleDate, setSaleDate] = useState(todayISO());
  const [priceOverride, setPriceOverride] = useState('');
  const [busy, setBusy] = useState(false);

  const ingredientsMap = useMemo(
    () => new Map(workspace.ingredients.map((i) => [i.id, i])),
    [workspace.ingredients],
  );

  const activeProd = useMemo(
    () => workspace.products.find((p) => p.id === productId) || workspace.products[0] || null,
    [workspace.products, productId],
  );

  const preview = useMemo(() => {
    if (!activeProd) return null;
    const econ = computeProductEconomics(activeProd, ingredientsMap, workspace.user.settings);
    const defaultUnit =
      channel === 'delivery' && activeProd.deliveryPrice > 0
        ? activeProd.deliveryPrice
        : activeProd.salePrice;
    const parsedOverride = Number(priceOverride.replace(',', '.'));
    const unitPrice = priceOverride && Number.isFinite(parsedOverride) && parsedOverride > 0 ? parsedOverride : defaultUnit;
    const nQty = Math.max(1, parseInt(qty, 10) || 1);
    const gross = unitPrice * nQty;
    const cmv = econ.cmvTotal * nQty;
    const feePct = getFeePctForPayment(paymentMethod, workspace.user.settings);
    const fee = gross * (feePct / 100);
    const net = gross - cmv - fee;
    return {unitPrice, nQty, gross, cmv, feePct, fee, net};
  }, [activeProd, ingredientsMap, workspace.user.settings, channel, paymentMethod, qty, priceOverride]);

  const handleChannelChange = (next: SaleChannel) => {
    setChannel(next);
    if (next === 'delivery') {
      setPaymentMethod('delivery_app');
    } else if (paymentMethod === 'delivery_app') {
      setPaymentMethod('pix');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProd) return;
    setBusy(true);
    try {
      const parsedOverride = Number(priceOverride.replace(',', '.'));
      const res = await apiRequest<{workspace: WorkspaceData}>('/api/sales', {
        method: 'POST',
        body: {
          productId: activeProd.id,
          qty: Math.max(1, parseInt(qty, 10) || 1),
          channel,
          paymentMethod,
          saleDate,
          unitPriceOverride:
            priceOverride && Number.isFinite(parsedOverride) && parsedOverride > 0
              ? parsedOverride
              : undefined,
        },
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        setQty('1');
        setPriceOverride('');
        onWorkspaceUpdate(
          res.data.workspace,
          'Venda registrada! Insumos baixados do estoque e lucro diário atualizado.',
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registrar venda.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSale = async (id: string, name: string) => {
    if (!confirm(`Estornar a venda de "${name}"? Os insumos serão devolvidos ao estoque.`)) return;
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>(`/api/sales/${id}`, {
        method: 'DELETE',
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, 'Venda estornada e estoque devolvido.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao estornar venda.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Formulário rápido */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShoppingBag className="w-4 h-4 text-[#FF6A00]" />
          <h2 className="text-base font-semibold text-[#012257]">Registrar venda rápida</h2>
        </div>

        {workspace.products.length === 0 ? (
          <p className="text-sm text-slate-500">
            Cadastre pelo menos um produto na aba <strong>Ficha Técnica</strong> para começar a lançar vendas.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Produto</label>
                <select
                  value={activeProd?.id || ''}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {workspace.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatBRL(p.salePrice)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Qtd.</label>
                <input
                  required
                  type="number"
                  min="1"
                  max="10000"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Canal</label>
                <select
                  value={channel}
                  onChange={(e) => handleChannelChange(e.target.value as SaleChannel)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(CHANNEL_LABELS) as SaleChannel[]).map((ch) => (
                    <option key={ch} value={ch}>
                      {CHANNEL_LABELS[ch]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pagamento</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((pm) => (
                    <option key={pm} value={pm}>
                      {PAYMENT_LABELS[pm]} ({getFeePctForPayment(pm, workspace.user.settings)}%)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data</label>
                <input
                  required
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-6 text-sm tabular-nums">
                {preview && (
                  <>
                    <div>
                      <span className="text-xs text-slate-500 block">Receita bruta</span>
                      <strong className="font-mono text-[#012257]">{formatBRL(preview.gross)}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">CMV (baixa estoque)</span>
                      <strong className="font-mono text-slate-800">{formatBRL(preview.cmv)}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">Taxa ({preview.feePct}%)</span>
                      <strong className="font-mono text-slate-800">{formatBRL(preview.fee)}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">Lucro da venda</span>
                      <strong
                        className={`font-mono ${preview.net >= 0 ? 'text-emerald-700' : 'text-red-700'}`}
                      >
                        {formatBRL(preview.net)}
                      </strong>
                    </div>
                  </>
                )}
                <div className="w-36">
                  <label className="text-xs text-slate-500 block">Preço unit. opcional</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={priceOverride}
                    onChange={(e) => setPriceOverride(e.target.value)}
                    placeholder={preview ? preview.unitPrice.toFixed(2) : ''}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 text-white text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                {busy ? 'Lançando...' : 'Confirmar venda'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Histórico recente */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#012257]">Histórico de vendas recentes</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Últimas {workspace.sales.length} movimentações
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4">Produto</th>
                <th className="py-3 px-4">Canal / Pagamento</th>
                <th className="py-3 px-4 text-right">Qtd.</th>
                <th className="py-3 px-4 text-right">Receita</th>
                <th className="py-3 px-4 text-right">CMV</th>
                <th className="py-3 px-4 text-right">Taxa</th>
                <th className="py-3 px-4 text-right">Lucro líq.</th>
                <th className="py-3 px-4 text-right">Estornar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workspace.sales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 px-4 text-center text-slate-500">
                    Nenhuma venda registrada ainda.
                  </td>
                </tr>
              ) : (
                workspace.sales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateBR(s.saleDate)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{s.productName}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {CHANNEL_LABELS[s.channel]} · {PAYMENT_LABELS[s.paymentMethod]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{s.qty}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatBRL(s.grossTotal)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatBRL(s.cmvTotal)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatBRL(s.feeAmount)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        s.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatBRL(s.netProfit)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleCancelSale(s.id, s.productName)}
                        title="Estornar venda e devolver insumos ao estoque"
                        className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
