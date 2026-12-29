import {useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {Plus, Search, Pencil, Trash2, ArrowDownToLine, AlertOctagon, X} from 'lucide-react';
import {
  INGREDIENT_CATEGORIES,
  calcIngredientUnitCost,
  daysUntilDate,
  formatBRL,
  formatDateBR,
  formatStock,
  formatUnitCost,
  todayISO,
} from '../types';
import type {BaseUnit, Ingredient, WorkspaceData} from '../types';
import {apiRequest, rememberWorkspaceVersion} from '../api';

interface IngredientsViewProps {
  workspace: WorkspaceData;
  onWorkspaceUpdate: (ws: WorkspaceData, message?: string) => void;
  onError: (msg: string) => void;
}

type StockFilter = 'all' | 'low' | 'expiring' | 'expired';

export function IngredientsView({workspace, onWorkspaceUpdate, onError}: IngredientsViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [purchaseTarget, setPurchaseTarget] = useState<Ingredient | null>(null);
  const [wasteTarget, setWasteTarget] = useState<Ingredient | null>(null);
  const [busy, setBusy] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [category, setCategory] = useState(INGREDIENT_CATEGORIES[0]);
  const [purchaseUnit, setPurchaseUnit] = useState('Pacote 1 kg');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [packageQty, setPackageQty] = useState('1000');
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('g');
  const [yieldPct, setYieldPct] = useState('100');
  const [currentStock, setCurrentStock] = useState('0');
  const [minStock, setMinStock] = useState('0');
  const [expiryDate, setExpiryDate] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [supplier, setSupplier] = useState('');

  // Purchase modal
  const [pQty, setPQty] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pWeighted, setPWeighted] = useState(true);
  const [pExpiry, setPExpiry] = useState('');
  const [pBatch, setPBatch] = useState('');

  // Waste modal
  const [wQty, setWQty] = useState('');
  const [wReason, setWReason] = useState('Vencimento');
  const [wDate, setWDate] = useState(todayISO());

  const alertDays = workspace.user.settings.expiryAlertDays;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategory(INGREDIENT_CATEGORIES[0]);
    setPurchaseUnit('Pacote 1 kg');
    setPurchasePrice('');
    setPackageQty('1000');
    setBaseUnit('g');
    setYieldPct('100');
    setCurrentStock('1000');
    setMinStock('300');
    setExpiryDate('');
    setBatchCode('');
    setSupplier('');
    setShowForm(true);
  };

  const openEdit = (ing: Ingredient) => {
    setEditing(ing);
    setName(ing.name);
    setCategory(ing.category);
    setPurchaseUnit(ing.purchaseUnit);
    setPurchasePrice(String(ing.purchasePrice));
    setPackageQty(String(ing.packageQty));
    setBaseUnit(ing.baseUnit);
    setYieldPct(String(ing.yieldPct));
    setCurrentStock(String(ing.currentStock));
    setMinStock(String(ing.minStock));
    setExpiryDate(ing.expiryDate || '');
    setBatchCode(ing.batchCode || '');
    setSupplier(ing.supplier || '');
    setShowForm(true);
  };

  const openPurchase = (ing: Ingredient) => {
    setPurchaseTarget(ing);
    setPQty(String(ing.packageQty));
    setPPrice(String(ing.purchasePrice));
    setPWeighted(true);
    setPExpiry(ing.expiryDate || '');
    setPBatch(ing.batchCode || '');
  };

  const openWaste = (ing: Ingredient) => {
    setWasteTarget(ing);
    setWQty('');
    setWReason('Vencimento');
    setWDate(todayISO());
  };

  const liveUnitCost = calcIngredientUnitCost(
    Number(purchasePrice.replace(',', '.')) || 0,
    Number(packageQty.replace(',', '.')) || 1,
    Number(yieldPct.replace(',', '.')) || 100,
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.ingredients.filter((ing) => {
      if (q && !`${ing.name} ${ing.category} ${ing.supplier || ''} ${ing.batchCode || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      const d = daysUntilDate(ing.expiryDate);
      if (filter === 'low') return ing.minStock > 0 && ing.currentStock <= ing.minStock;
      if (filter === 'expiring') return d !== null && d >= 0 && d <= alertDays;
      if (filter === 'expired') return d !== null && d < 0;
      return true;
    });
  }, [workspace.ingredients, search, filter, alertDays]);

  const inventoryValue = useMemo(
    () => workspace.ingredients.reduce((sum, i) => sum + i.currentStock * i.unitCost, 0),
    [workspace.ingredients],
  );

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        purchaseUnit: purchaseUnit.trim(),
        purchasePrice: Number(purchasePrice.replace(',', '.')),
        packageQty: Number(packageQty.replace(',', '.')),
        baseUnit,
        yieldPct: Number(yieldPct.replace(',', '.')) || 100,
        currentStock: Number(currentStock.replace(',', '.')) || 0,
        minStock: Number(minStock.replace(',', '.')) || 0,
        expiryDate: expiryDate || null,
        batchCode: batchCode.trim() || null,
        supplier: supplier.trim() || null,
      };
      const res = await apiRequest<{workspace: WorkspaceData}>(
        editing ? `/api/ingredients/${editing.id}` : '/api/ingredients',
        {method: editing ? 'PUT' : 'POST', body: payload},
      );
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, editing ? 'Insumo atualizado.' : 'Insumo cadastrado.');
        setShowForm(false);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao salvar insumo.');
    } finally {
      setBusy(false);
    }
  };

  const handlePurchase = async (e: FormEvent) => {
    e.preventDefault();
    if (!purchaseTarget) return;
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>(
        `/api/ingredients/${purchaseTarget.id}/purchase`,
        {
          method: 'POST',
          body: {
            addedQty: Number(pQty.replace(',', '.')),
            purchasePrice: Number(pPrice.replace(',', '.')),
            useWeightedAverage: pWeighted,
            expiryDate: pExpiry || null,
            batchCode: pBatch.trim() || null,
          },
        },
      );
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, 'Entrada de compra registrada e custo atualizado.');
        setPurchaseTarget(null);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registrar compra.');
    } finally {
      setBusy(false);
    }
  };

  const handleWaste = async (e: FormEvent) => {
    e.preventDefault();
    if (!wasteTarget) return;
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData; lossAmount: number}>(
        `/api/ingredients/${wasteTarget.id}/waste`,
        {
          method: 'POST',
          body: {
            qty: Number(wQty.replace(',', '.')),
            reason: wReason.trim(),
            date: wDate,
          },
        },
      );
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(
          res.data.workspace,
          `Perda registrada (${formatBRL(res.data.lossAmount || 0)}) e descontada do lucro do dia.`,
        );
        setWasteTarget(null);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registrar baixa por perda.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (ing: Ingredient) => {
    if (!confirm(`Excluir o insumo "${ing.name}"?`)) return;
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>(`/api/ingredients/${ing.id}`, {
        method: 'DELETE',
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, 'Insumo removido.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao excluir insumo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e barra de ações */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-600 tabular-nums">
            {workspace.ingredients.length} insumos cadastrados · Valor imobilizado em estoque:{' '}
            <strong className="font-mono text-[#012257]">{formatBRL(inventoryValue)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 bg-[#FF6A00] hover:bg-[#E05C00] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo insumo
        </button>
      </div>

      {/* Filtros e busca */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar insumo, lote ou fornecedor..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              ['all', 'Todos'],
              ['low', 'Estoque baixo'],
              ['expiring', `Vence em ${alertDays}d`],
              ['expired', 'Vencidos'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                filter === id ? 'bg-white text-[#012257] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela densa */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Insumo</th>
                <th className="py-3 px-4">Compra bruta</th>
                <th className="py-3 px-4 text-right">Custo fracionado</th>
                <th className="py-3 px-4 text-right">Estoque atual</th>
                <th className="py-3 px-4">Validade / Lote</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                    Nenhum insumo encontrado com este filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((ing) => {
                  const days = daysUntilDate(ing.expiryDate);
                  const isLow = ing.minStock > 0 && ing.currentStock <= ing.minStock;
                  const isExpired = days !== null && days < 0;
                  const isExpiring = days !== null && days >= 0 && days <= alertDays;

                  return (
                    <tr key={ing.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{ing.name}</p>
                        <p className="text-xs text-slate-500">
                          {ing.category}
                          {ing.supplier ? ` · ${ing.supplier}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <p className="font-mono text-slate-900">{formatBRL(ing.purchasePrice)}</p>
                        <p className="text-xs text-slate-500">
                          {ing.purchaseUnit} · Rend. {ing.yieldPct}%
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {formatUnitCost(ing.unitCost, ing.baseUnit)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                        <p className={`font-mono font-medium ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                          {formatStock(ing.currentStock, ing.baseUnit)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {isLow ? 'Abaixo do mín.' : `Mín. ${formatStock(ing.minStock, ing.baseUnit)}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p
                          className={`text-xs font-medium ${
                            isExpired ? 'text-red-700' : isExpiring ? 'text-amber-700' : 'text-slate-700'
                          }`}
                        >
                          {ing.expiryDate ? formatDateBR(ing.expiryDate) : 'Sem validade'}
                          {isExpired && ` (Vencido)`}
                          {!isExpired && isExpiring && ` (${days === 0 ? 'Hoje' : `${days}d`})`}
                        </p>
                        <p className="text-xs text-slate-400">
                          {ing.batchCode ? `Lote ${ing.batchCode}` : '—'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Registrar entrada de compra"
                            onClick={() => openPurchase(ing)}
                            className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                          >
                            <ArrowDownToLine className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Registrar perda / vencimento"
                            onClick={() => openWaste(ing)}
                            className="p-2 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                          >
                            <AlertOctagon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Editar insumo"
                            onClick={() => openEdit(ing)}
                            className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Excluir insumo"
                            onClick={() => handleDelete(ing)}
                            className="p-2 text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Cadastro / Edição de Insumo */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-[#012257]">
                {editing ? 'Editar insumo' : 'Cadastrar novo insumo'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nome do insumo</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Pão Brioche, Blend Bovino, Queijo Cheddar..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {INGREDIENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fornecedor</label>
                  <input
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Ex: Atacadão, Feira local..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <p className="text-xs font-semibold text-[#012257]">
                  Dados da compra bruta (para fracionamento automático)
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Descrição da embalagem</label>
                    <input
                      required
                      value={purchaseUnit}
                      onChange={(e) => setPurchaseUnit(e.target.value)}
                      placeholder="Ex: Pacote c/ 12 un ou Peça 1 kg"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Valor pago bruto (R$)</label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Quantidade na embalagem
                    </label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={packageQty}
                      onChange={(e) => setPackageQty(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Unidade</label>
                      <select
                        value={baseUnit}
                        onChange={(e) => setBaseUnit(e.target.value as BaseUnit)}
                        className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="g">g (gramas)</option>
                        <option value="ml">ml</option>
                        <option value="un">un (unid.)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Rendimento %</label>
                      <input
                        type="number"
                        step="1"
                        min="5"
                        max="100"
                        value={yieldPct}
                        onChange={(e) => setYieldPct(e.target.value)}
                        title="Ex: 80% se 20% se perde ao descascar ou fritar"
                        className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 font-mono tabular-nums pt-1">
                  Custo fracionado real:{' '}
                  <strong className="text-[#012257]">{formatUnitCost(liveUnitCost, baseUnit)}</strong>
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Estoque atual ({baseUnit})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={currentStock}
                    onChange={(e) => setCurrentStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Estoque mínimo alerta ({baseUnit})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Data de validade</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lote (opcional)</label>
                  <input
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    placeholder="Ex: LT-102"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {busy ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar insumo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Entrada de Compra */}
      {purchaseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#012257]">Entrada de compra</h3>
              <button
                type="button"
                onClick={() => setPurchaseTarget(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              <strong>{purchaseTarget.name}</strong> · Estoque atual:{' '}
              {formatStock(purchaseTarget.currentStock, purchaseTarget.baseUnit)}
            </p>
            <form onSubmit={handlePurchase} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quantidade comprada ({purchaseTarget.baseUnit})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={pQty}
                    onChange={(e) => setPQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Valor total pago (R$)
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nova validade</label>
                  <input
                    type="date"
                    value={pExpiry}
                    onChange={(e) => setPExpiry(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lote</label>
                  <input
                    value={pBatch}
                    onChange={(e) => setPBatch(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pWeighted}
                  onChange={(e) => setPWeighted(e.target.checked)}
                  className="mt-0.5 accent-[#FF6A00]"
                />
                <span>
                  Usar custo médio ponderado (recomendado para não distorcer as fichas técnicas quando o preço
                  varia entre compras)
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPurchaseTarget(null)}
                  className="px-4 py-2 text-sm text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                >
                  {busy ? 'Registrando...' : 'Confirmar entrada'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Baixa por Perda / Vencimento */}
      {wasteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#012257]">Registrar perda / validade</h3>
              <button
                type="button"
                onClick={() => setWasteTarget(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              A perda de <strong>{wasteTarget.name}</strong> será abatida do estoque e lançada como despesa de
              desperdício no lucro líquido do dia.
            </p>
            <form onSubmit={handleWaste} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quantidade ({wasteTarget.baseUnit})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={wQty}
                    onChange={(e) => setWQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Data</label>
                  <input
                    required
                    type="date"
                    value={wDate}
                    onChange={(e) => setWDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Motivo</label>
                <input
                  required
                  value={wReason}
                  onChange={(e) => setWReason(e.target.value)}
                  placeholder="Ex: Vencimento, quebra, queimado..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                Prejuízo estimado:{' '}
                <strong className="text-red-700">
                  {formatBRL(
                    Math.min(wasteTarget.currentStock, Number(wQty.replace(',', '.')) || 0) *
                      wasteTarget.unitCost,
                  )}
                </strong>
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setWasteTarget(null)}
                  className="px-4 py-2 text-sm text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
                >
                  {busy ? 'Registrando...' : 'Confirmar baixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
