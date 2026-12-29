import {useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {Calculator, Database, KeyRound, Layers, Save} from 'lucide-react';
import {BUSINESS_SEGMENTS, computeProductEconomics, formatBRL} from '../types';
import type {BusinessSegment, WorkspaceData} from '../types';
import {apiRequest, rememberWorkspaceVersion, setAuthToken} from '../api';

interface ToolsSettingsViewProps {
  workspace: WorkspaceData;
  onWorkspaceUpdate: (ws: WorkspaceData, message?: string) => void;
  onError: (msg: string) => void;
}

export function ToolsSettingsView({workspace, onWorkspaceUpdate, onError}: ToolsSettingsViewProps) {
  // Configurações
  const [businessName, setBusinessName] = useState(workspace.user.businessName);
  const [segment, setSegment] = useState<BusinessSegment>(workspace.user.segment);
  const [settings, setSettings] = useState(workspace.user.settings);
  const [savingSettings, setSavingSettings] = useState(false);

  // Trocar senha
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Calculadora de Ponto de Equilíbrio Mensal
  const [monthlyFixed, setMonthlyFixed] = useState('4500');
  const [avgTicket, setAvgTicket] = useState('32');
  const [avgCmvPct, setAvgCmvPct] = useState('38');
  const [avgVarFeePct, setAvgVarFeePct] = useState(
    String(workspace.user.settings.taxPct + workspace.user.settings.creditFeePct),
  );
  const [workDays, setWorkDays] = useState('26');

  // Simulador de Combo
  const [selectedComboIds, setSelectedComboIds] = useState<string[]>(
    workspace.products.slice(0, 2).map((p) => p.id),
  );
  const [comboDiscountPct, setComboDiscountPct] = useState('10');

  const ingredientsMap = useMemo(
    () => new Map(workspace.ingredients.map((i) => [i.id, i])),
    [workspace.ingredients],
  );

  const breakEvenStats = useMemo(() => {
    const fixed = Math.max(0, Number(monthlyFixed.replace(',', '.')) || 0);
    const ticket = Math.max(1, Number(avgTicket.replace(',', '.')) || 1);
    const cmvPct = Math.max(0, Math.min(90, Number(avgCmvPct.replace(',', '.')) || 0));
    const varFee = Math.max(0, Math.min(50, Number(avgVarFeePct.replace(',', '.')) || 0));
    const days = Math.max(1, parseInt(workDays, 10) || 26);

    const contribRatio = Math.max(0.05, 1 - (cmvPct + varFee) / 100);
    const monthlyRevenueNeeded = fixed / contribRatio;
    const monthlyOrders = Math.ceil(monthlyRevenueNeeded / ticket);
    const dailyOrders = Math.ceil(monthlyOrders / days);
    const dailyRevenue = monthlyRevenueNeeded / days;
    return {monthlyRevenueNeeded, monthlyOrders, dailyOrders, dailyRevenue, contribPct: contribRatio * 100};
  }, [monthlyFixed, avgTicket, avgCmvPct, avgVarFeePct, workDays]);

  const comboStats = useMemo(() => {
    let sumPrice = 0;
    let sumCmv = 0;
    for (const id of selectedComboIds) {
      const prod = workspace.products.find((p) => p.id === id);
      if (!prod) continue;
      const econ = computeProductEconomics(prod, ingredientsMap, workspace.user.settings);
      sumPrice += prod.salePrice;
      sumCmv += econ.cmvTotal;
    }
    const disc = Math.max(0, Math.min(50, Number(comboDiscountPct.replace(',', '.')) || 0));
    const comboPrice = sumPrice * (1 - disc / 100);
    const feesPct = (workspace.user.settings.taxPct + workspace.user.settings.creditFeePct) / 100;
    const comboProfit = comboPrice - sumCmv - comboPrice * feesPct;
    const comboMargin = comboPrice > 0 ? (comboProfit / comboPrice) * 100 : 0;
    return {sumPrice, sumCmv, comboPrice, comboProfit, comboMargin};
  }, [selectedComboIds, comboDiscountPct, workspace.products, ingredientsMap, workspace.user.settings]);

  const toggleComboProduct = (id: string) => {
    setSelectedComboIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>('/api/settings', {
        method: 'PUT',
        body: {businessName: businessName.trim(), segment, settings},
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, 'Taxas e configurações salvas. Fichas técnicas recalculadas.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      onError('A confirmação da nova senha não confere.');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await apiRequest<{ok: boolean; token?: string; message: string}>(
        '/api/auth/change-password',
        {method: 'POST', body: {currentPassword, newPassword}},
      );
      if (res.data?.token) {
        setAuthToken(res.data.token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onWorkspaceUpdate(workspace, res.data?.message || 'Senha alterada com sucesso.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao trocar senha.');
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Ferramentas úteis para lanchonete/restaurante */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Calculadora Ponto de Equilíbrio Mensal */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#FF6A00]" />
            <h2 className="text-base font-semibold text-[#012257]">
              Meta mensal / Ponto de equilíbrio
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Descubra quantos pedidos você precisa vender por dia para pagar todas as contas fixas antes de gerar lucro.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Custos fixos/mês (R$)
              </label>
              <input
                type="number"
                value={monthlyFixed}
                onChange={(e) => setMonthlyFixed(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ticket médio (R$)
              </label>
              <input
                type="number"
                value={avgTicket}
                onChange={(e) => setAvgTicket(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CMV médio (%)</label>
              <input
                type="number"
                value={avgCmvPct}
                onChange={(e) => setAvgCmvPct(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Taxas %</label>
                <input
                  type="number"
                  value={avgVarFeePct}
                  onChange={(e) => setAvgVarFeePct(e.target.value)}
                  className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Dias/mês</label>
                <input
                  type="number"
                  value={workDays}
                  onChange={(e) => setWorkDays(e.target.value)}
                  className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-sm tabular-nums">
            <div>
              <p className="text-xs text-slate-500">Faturamento mínimo/mês</p>
              <p className="text-lg font-bold font-mono text-[#012257]">
                {formatBRL(breakEvenStats.monthlyRevenueNeeded)}
              </p>
              <p className="text-xs text-slate-500">{breakEvenStats.monthlyOrders} pedidos/mês</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Meta mínima por dia</p>
              <p className="text-lg font-bold font-mono text-[#FF6A00]">
                {breakEvenStats.dailyOrders} pedidos/dia
              </p>
              <p className="text-xs text-slate-500">{formatBRL(breakEvenStats.dailyRevenue)} / dia</p>
            </div>
          </div>
        </section>

        {/* Simulador de Combo */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#FF6A00]" />
            <h2 className="text-base font-semibold text-[#012257]">Simulador de combo promocional</h2>
          </div>
          <p className="text-xs text-slate-500">
            Marque itens do cardápio e teste um desconto sem correr risco de vender abaixo do custo.
          </p>

          <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {workspace.products.length === 0 ? (
              <p className="p-3 text-xs text-slate-500">Cadastre produtos primeiro para simular combos.</p>
            ) : (
              workspace.products.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedComboIds.includes(p.id)}
                      onChange={() => toggleComboProduct(p.id)}
                      className="accent-[#FF6A00]"
                    />
                    <span className="text-slate-800">{p.name}</span>
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {formatBRL(p.salePrice)}
                  </span>
                </label>
              ))
            )}
          </div>

          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Desconto do combo (%)
            </label>
            <input
              type="number"
              min="0"
              max="50"
              value={comboDiscountPct}
              onChange={(e) => setComboDiscountPct(e.target.value)}
              className="w-24 px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-sm tabular-nums">
            <div>
              <p className="text-xs text-slate-500">Soma avulso</p>
              <p className="font-mono font-semibold text-slate-700">{formatBRL(comboStats.sumPrice)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Preço combo</p>
              <p className="font-mono font-bold text-[#012257]">{formatBRL(comboStats.comboPrice)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Lucro líq. combo</p>
              <p
                className={`font-mono font-bold ${
                  comboStats.comboProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatBRL(comboStats.comboProfit)} ({comboStats.comboMargin.toFixed(1)}%)
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Configurações do Negócio & Taxas */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[#012257] mb-1">
          Configurações do negócio e taxas padrão
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Essas taxas alimentam automaticamente o preço mínimo, o preço sugerido e as vendas registradas.
        </p>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Nome da empresa</label>
              <input
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Segmento</label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value as BusinessSegment)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {BUSINESS_SEGMENTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alerta validade (dias antes)
              </label>
              <input
                type="number"
                min="1"
                max="90"
                value={settings.expiryAlertDays}
                onChange={(e) =>
                  setSettings({...settings, expiryAlertDays: parseInt(e.target.value, 10) || 7})
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {(
              [
                ['pixFeePct', 'PIX %'],
                ['debitFeePct', 'Débito %'],
                ['creditFeePct', 'Crédito %'],
                ['cashFeePct', 'Dinheiro %'],
                ['deliveryAppFeePct', 'App Delivery %'],
                ['taxPct', 'Imposto %'],
                ['fixedOverheadPct', 'Rateio Fixo %'],
                ['defaultTargetMarginPct', 'Margem Alvo %'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs font-medium text-slate-700 mb-1 truncate">{label}</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="80"
                  value={settings[key]}
                  onChange={(e) =>
                    setSettings({...settings, [key]: Number(e.target.value) || 0})
                  }
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 bg-[#012257] hover:bg-[#0A3275] disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </form>
      </section>

      {/* Segurança / Troca de senha + Conexão Turso */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-3">
            <KeyRound className="w-4 h-4 text-[#012257]" />
            <h2 className="text-base font-semibold text-[#012257]">Trocar senha da conta</h2>
          </div>
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Senha atual</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nova senha</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Confirmar</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPwd}
              className="px-4 py-2 bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              {savingPwd ? 'Atualizando...' : 'Atualizar senha'}
            </button>
          </form>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#012257]" />
            <h2 className="text-base font-semibold text-[#012257]">Armazenamento & Economia</h2>
          </div>
          <p className="text-sm text-slate-700">
            Modo ativo:{' '}
            <strong>
              {workspace.dbMode === 'turso'
                ? 'Turso SQLite (Nuvem)'
                : 'SQLite local (defina TURSO_DATABASE_URL e TURSO_AUTH_TOKEN nas variáveis de ambiente)'}
            </strong>
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            O DevARO ADM utiliza pré-agregação diária (<span className="font-mono">daily_summaries</span>),
            escritas em lote único (<span className="font-mono">batch</span>) e verificação condicional por{' '}
            <span className="font-mono">ETag</span> para manter o consumo de leituras e escritas mínimo no
            Turso e garantir baixo custo no Render.com.
          </p>
          <p className="text-xs text-slate-500 font-mono">
            Versão dos dados sincronizada: v{workspace.user.dataVersion}
          </p>
        </section>
      </div>
    </div>
  );
}
