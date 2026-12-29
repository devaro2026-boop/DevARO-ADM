import {useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {Plus, Trash2, Copy, AlertTriangle, CheckCircle2, X} from 'lucide-react';
import {computeProductEconomics, formatBRL} from '../types';
import type {Product, ProductRecipeItem, WorkspaceData} from '../types';
import {apiRequest, rememberWorkspaceVersion} from '../api';

interface ProductsViewProps {
  workspace: WorkspaceData;
  onWorkspaceUpdate: (ws: WorkspaceData, message?: string) => void;
  onError: (msg: string) => void;
}

const PRODUCT_CATEGORIES = [
  'Sanduíches',
  'Hambúrgueres',
  'Combos',
  'Pratos Executivos',
  'Pizzas',
  'Salgados e Porções',
  'Acompanhamentos',
  'Sobremesas',
  'Bebidas',
  'Outros',
];

export function ProductsView({workspace, onWorkspaceUpdate, onError}: ProductsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(workspace.products[0]?.id || null);
  const [isCreating, setIsCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  // Estado do editor
  const [name, setName] = useState('');
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [salePrice, setSalePrice] = useState('0');
  const [deliveryPrice, setDeliveryPrice] = useState('0');
  const [targetMarginPct, setTargetMarginPct] = useState(
    String(workspace.user.settings.defaultTargetMarginPct),
  );
  const [packagingCost, setPackagingCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ProductRecipeItem[]>([]);
  const [addIngId, setAddIngId] = useState(workspace.ingredients[0]?.id || '');
  const [addQty, setAddQty] = useState('1');

  const ingredientsMap = useMemo(
    () => new Map(workspace.ingredients.map((i) => [i.id, i])),
    [workspace.ingredients],
  );

  const loadIntoEditor = (prod: Product) => {
    setSelectedId(prod.id);
    setIsCreating(false);
    setName(prod.name);
    setCategory(prod.category);
    setSalePrice(String(prod.salePrice));
    setDeliveryPrice(String(prod.deliveryPrice));
    setTargetMarginPct(String(prod.targetMarginPct));
    setPackagingCost(String(prod.packagingCost));
    setNotes(prod.notes);
    setItems(prod.items.map((it) => ({...it})));
  };

  // Inicializa formulário quando há produto selecionado e ainda não foi editado
  const activeProduct = useMemo(
    () => workspace.products.find((p) => p.id === selectedId) || null,
    [workspace.products, selectedId],
  );

  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  if (!isCreating && activeProduct && hydratedKey !== `${activeProduct.id}:${activeProduct.updatedAt}`) {
    setHydratedKey(`${activeProduct.id}:${activeProduct.updatedAt}`);
    setName(activeProduct.name);
    setCategory(activeProduct.category);
    setSalePrice(String(activeProduct.salePrice));
    setDeliveryPrice(String(activeProduct.deliveryPrice));
    setTargetMarginPct(String(activeProduct.targetMarginPct));
    setPackagingCost(String(activeProduct.packagingCost));
    setNotes(activeProduct.notes);
    setItems(activeProduct.items.map((it) => ({...it})));
  }

  const startNew = () => {
    setIsCreating(true);
    setSelectedId(null);
    setHydratedKey('__new__');
    setName('');
    setCategory(PRODUCT_CATEGORIES[0]);
    setSalePrice('0');
    setDeliveryPrice('0');
    setTargetMarginPct(String(workspace.user.settings.defaultTargetMarginPct));
    setPackagingCost('0');
    setNotes('');
    setItems([]);
  };

  const duplicateCurrent = () => {
    setIsCreating(true);
    setSelectedId(null);
    setHydratedKey('__dup__');
    setName(`${name || 'Produto'} (Cópia)`);
  };

  const addRecipeItem = () => {
    const ingId = addIngId || workspace.ingredients[0]?.id;
    const qty = Number(addQty.replace(',', '.'));
    if (!ingId || !Number.isFinite(qty) || qty <= 0) return;

    setItems((prev) => {
      const idx = prev.findIndex((x) => x.ingredientId === ingId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = {...copy[idx], qtyUsed: copy[idx].qtyUsed + qty};
        return copy;
      }
      return [...prev, {ingredientId: ingId, qtyUsed: qty}];
    });
    setAddQty('1');
  };

  const updateItemQty = (ingredientId: string, val: string) => {
    const num = Number(val.replace(',', '.'));
    setItems((prev) =>
      prev.map((it) =>
        it.ingredientId === ingredientId ? {...it, qtyUsed: Number.isFinite(num) && num >= 0 ? num : 0} : it,
      ),
    );
  };

  const removeItem = (ingredientId: string) => {
    setItems((prev) => prev.filter((it) => it.ingredientId !== ingredientId));
  };

  const draftProduct: Product = {
    id: selectedId || 'draft',
    name,
    category,
    salePrice: Number(salePrice.replace(',', '.')) || 0,
    deliveryPrice: Number(deliveryPrice.replace(',', '.')) || 0,
    targetMarginPct: Number(targetMarginPct.replace(',', '.')) || 30,
    packagingCost: Number(packagingCost.replace(',', '.')) || 0,
    notes,
    active: true,
    items,
    updatedAt: '',
  };

  const liveEcon = computeProductEconomics(draftProduct, ingredientsMap, workspace.user.settings);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        salePrice: Number(salePrice.replace(',', '.')) || 0,
        deliveryPrice: Number(deliveryPrice.replace(',', '.')) || 0,
        targetMarginPct: Number(targetMarginPct.replace(',', '.')) || 30,
        packagingCost: Number(packagingCost.replace(',', '.')) || 0,
        notes: notes.trim(),
        active: true,
        items: items.filter((it) => it.qtyUsed > 0),
      };

      const isEdit = !isCreating && Boolean(selectedId);
      const res = await apiRequest<{workspace: WorkspaceData; id?: string}>(
        isEdit ? `/api/products/${selectedId}` : '/api/products',
        {method: isEdit ? 'PUT' : 'POST', body: payload},
      );
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        const nextId = isEdit ? selectedId : res.data.id || null;
        setIsCreating(false);
        setSelectedId(nextId);
        setHydratedKey(null);
        onWorkspaceUpdate(
          res.data.workspace,
          isEdit ? 'Ficha técnica atualizada.' : 'Produto e ficha técnica salvos.',
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao salvar ficha técnica.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string, prodName: string) => {
    if (!confirm(`Excluir "${prodName}" e sua ficha técnica?`)) return;
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>(`/api/products/${id}`, {
        method: 'DELETE',
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        const nextFirst = res.data.workspace.products[0]?.id || null;
        setSelectedId(nextFirst);
        setIsCreating(nextFirst === null);
        setHydratedKey(null);
        onWorkspaceUpdate(res.data.workspace, 'Produto excluído.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao excluir produto.');
    } finally {
      setBusy(false);
    }
  };

  const isLoss = draftProduct.salePrice > 0 && liveEcon.netProfitAmount < 0;
  const isThinMargin =
    draftProduct.salePrice > 0 &&
    liveEcon.netProfitAmount >= 0 &&
    liveEcon.netMarginPct < draftProduct.targetMarginPct * 0.6;

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Lista de Produtos */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#012257]">Cardápio / Produtos</h2>
            <p className="text-xs text-slate-500">{workspace.products.length} fichas cadastradas</p>
          </div>
          <button
            type="button"
            onClick={startNew}
            className="px-3 py-1.5 bg-[#FF6A00] hover:bg-[#E05C00] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo
          </button>
        </div>

        <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
          {workspace.products.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Crie sua primeira ficha técnica ao lado para calcular o preço ideal sem prejuízo.
            </div>
          ) : (
            workspace.products.map((prod) => {
              const econ = computeProductEconomics(prod, ingredientsMap, workspace.user.settings);
              const selected = !isCreating && selectedId === prod.id;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => loadIntoEditor(prod)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected ? 'bg-[#FFF4EC]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold truncate ${selected ? 'text-[#012257]' : 'text-slate-900'}`}>
                        {prod.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {prod.category} · CMV {formatBRL(econ.cmvTotal)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-sm font-mono font-semibold text-[#012257]">
                        {formatBRL(prod.salePrice)}
                      </p>
                      <p
                        className={`text-xs font-mono ${
                          econ.netProfitAmount < 0
                            ? 'text-red-700 font-semibold'
                            : econ.netMarginPct < 15
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {econ.netMarginPct.toFixed(1)}%
                      </p>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Editor de Ficha Técnica Fracionada */}
      <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <form onSubmit={handleSave} className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-[#012257]">
                {isCreating || !selectedId ? 'Nova ficha técnica' : `Ficha técnica: ${name}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Fracione cada insumo utilizado e veja o preço mínimo sem prejuízo em tempo real.
              </p>
            </div>
            {!isCreating && selectedId && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={duplicateCurrent}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplicar
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selectedId, name)}
                  className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir
                </button>
              </div>
            )}
          </div>

          {/* Dados básicos */}
          <div className="grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">Nome do produto</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: X-Bacon Artesanal, Prato Feito Frango..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Emb. extra / perdas (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={packagingCost}
                onChange={(e) => setPackagingCost(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Montagem dos insumos fracionados */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#012257]">Composição dos insumos</h3>

            {workspace.ingredients.length === 0 ? (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                Cadastre insumos na aba <strong>Estoque & Insumos</strong> antes de montar a receita.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <select
                  value={addIngId || workspace.ingredients[0]?.id || ''}
                  onChange={(e) => setAddIngId(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {workspace.ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name} ({ing.baseUnit}) — {formatBRL(ing.unitCost)}/{ing.baseUnit}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={addQty}
                  onChange={(e) => setAddQty(e.target.value)}
                  placeholder="Qtd."
                  className="w-28 px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <button
                  type="button"
                  onClick={addRecipeItem}
                  className="px-4 py-2 bg-[#012257] hover:bg-[#0A3275] text-white text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Adicionar item
                </button>
              </div>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-3">Insumo</th>
                    <th className="py-2.5 px-3 w-36">Qtd. usada</th>
                    <th className="py-2.5 px-3 text-right">Custo no item</th>
                    <th className="py-2.5 px-3 text-right w-16">% CMV</th>
                    <th className="py-2.5 px-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-3 text-center text-xs text-slate-500">
                        Nenhum insumo adicionado ainda. Escolha acima e clique em &quot;Adicionar item&quot;.
                      </td>
                    </tr>
                  ) : (
                    items.map((it) => {
                      const ing = ingredientsMap.get(it.ingredientId);
                      if (!ing) return null;
                      const lineCost = ing.unitCost * it.qtyUsed;
                      const share = liveEcon.cmvTotal > 0 ? (lineCost / liveEcon.cmvTotal) * 100 : 0;
                      return (
                        <tr key={it.ingredientId}>
                          <td className="py-2 px-3">
                            <p className="font-medium text-slate-800">{ing.name}</p>
                            <p className="text-xs text-slate-400">
                              Compra: {formatBRL(ing.purchasePrice)} ({ing.purchaseUnit})
                            </p>
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={it.qtyUsed}
                                onChange={(e) => updateItemQty(it.ingredientId, e.target.value)}
                                className="w-20 px-2 py-1 text-sm border border-slate-300 rounded font-mono tabular-nums"
                              />
                              <span className="text-xs text-slate-500">{ing.baseUnit}</span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-900 tabular-nums">
                            {formatBRL(lineCost)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                            {share.toFixed(0)}%
                          </td>
                          <td className="py-2 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeItem(it.ingredientId)}
                              aria-label="Remover insumo"
                              className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Precificação e Análise de Prejuízo */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preço de venda balcão (R$)
              </label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preço app delivery (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={deliveryPrice}
                onChange={(e) => setDeliveryPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Margem líquida alvo (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="80"
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Quadro de Precificação Segura */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">CMV total (insumos + emb.)</p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {formatBRL(liveEcon.cmvTotal)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">{liveEcon.cmvPct.toFixed(1)}% da venda</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Preço mínimo (zero prejuízo)</p>
                <p className="text-base font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  {formatBRL(liveEcon.breakEvenPrice)}
                </p>
                <p className="text-xs text-slate-500">Markup {liveEcon.markup.toFixed(2)}x</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Sugerido balcão</p>
                <p className="text-base font-bold font-mono tabular-nums text-[#012257] mt-0.5">
                  {formatBRL(liveEcon.suggestedPrice)}
                </p>
                <button
                  type="button"
                  onClick={() => setSalePrice(liveEcon.suggestedPrice.toFixed(2))}
                  className="text-xs font-medium text-[#FF6A00] hover:underline cursor-pointer"
                >
                  Aplicar preço
                </button>
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  Sugerido delivery ({workspace.user.settings.deliveryAppFeePct}%)
                </p>
                <p className="text-base font-bold font-mono tabular-nums text-[#012257] mt-0.5">
                  {formatBRL(liveEcon.suggestedDeliveryPrice)}
                </p>
                <button
                  type="button"
                  onClick={() => setDeliveryPrice(liveEcon.suggestedDeliveryPrice.toFixed(2))}
                  className="text-xs font-medium text-[#FF6A00] hover:underline cursor-pointer"
                >
                  Aplicar preço
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2">
                {isLoss ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span className="text-red-700 font-medium">
                      Atenção: preço atual gera prejuízo de {formatBRL(Math.abs(liveEcon.netProfitAmount))} por unidade!
                    </span>
                  </>
                ) : isThinMargin ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span className="text-amber-800 font-medium">
                      Margem apertada ({liveEcon.netMarginPct.toFixed(1)}%). Considere reajustar para{' '}
                      {formatBRL(liveEcon.suggestedPrice)}.
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="text-emerald-800 font-medium">
                      Lucro líquido balcão: {formatBRL(liveEcon.netProfitAmount)} ({liveEcon.netMarginPct.toFixed(1)}%)
                    </span>
                  </>
                )}
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                Taxas consideradas: Imp. {workspace.user.settings.taxPct}% · Cartão{' '}
                {workspace.user.settings.creditFeePct}% · Fixo {workspace.user.settings.fixedOverheadPct}%
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Observações de preparo / montagem
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Pesar a carne crua antes de moldar; conferir rendimento do bacon..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Salvando...' : 'Salvar ficha técnica'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
