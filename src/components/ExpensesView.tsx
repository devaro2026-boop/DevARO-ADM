import {useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {Plus, Trash2, CheckCircle2, Clock} from 'lucide-react';
import {EXPENSE_CATEGORIES, formatBRL, formatDateBR, todayISO} from '../types';
import type {ExpenseStatus, ExpenseType, WorkspaceData} from '../types';
import {apiRequest, rememberWorkspaceVersion} from '../api';

interface ExpensesViewProps {
  workspace: WorkspaceData;
  onWorkspaceUpdate: (ws: WorkspaceData, message?: string) => void;
  onError: (msg: string) => void;
}

export function ExpensesView({workspace, onWorkspaceUpdate, onError}: ExpensesViewProps) {
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseType, setExpenseType] = useState<ExpenseType>('fixed');
  const [status, setStatus] = useState<ExpenseStatus>('paid');
  const [filterType, setFilterType] = useState<'all' | 'fixed' | 'variable'>('all');
  const [busy, setBusy] = useState(false);

  const totals = useMemo(() => {
    let fixed = 0;
    let variable = 0;
    let pending = 0;
    for (const e of workspace.expenses) {
      if (e.status === 'pending') pending += e.amount;
      if (e.expenseType === 'fixed') fixed += e.amount;
      else variable += e.amount;
    }
    return {fixed, variable, pending, total: fixed + variable};
  }, [workspace.expenses]);

  const filtered = useMemo(
    () =>
      workspace.expenses.filter((e) => (filterType === 'all' ? true : e.expenseType === filterType)),
    [workspace.expenses, filterType],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>('/api/expenses', {
        method: 'POST',
        body: {
          expenseDate,
          category,
          description: description.trim(),
          amount: Number(amount.replace(',', '.')),
          expenseType,
          status,
        },
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        setDescription('');
        setAmount('');
        onWorkspaceUpdate(res.data.workspace, 'Despesa lançada com sucesso.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao lançar despesa.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (id: string) => {
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>(
        `/api/expenses/${id}/toggle-status`,
        {method: 'PATCH'},
      );
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, 'Status atualizado.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string, desc: string) => {
    if (!confirm(`Excluir a despesa "${desc}"?`)) return;
    setBusy(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>(`/api/expenses/${id}`, {
        method: 'DELETE',
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        onWorkspaceUpdate(res.data.workspace, 'Despesa removida.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao excluir despesa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Custos fixos (90 dias)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#012257] mt-1">
            {formatBRL(totals.fixed)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Custos variáveis e perdas</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatBRL(totals.variable)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">A pagar (pendentes)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {formatBRL(totals.pending)}
          </p>
        </div>
      </div>

      {/* Formulário */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[#012257] mb-4">Lançar despesa</h2>
        <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Conta de luz, gás, diária chapeiro..."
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
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Valor (R$)</label>
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Data</label>
            <input
              required
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={expenseType}
              onChange={(e) => setExpenseType(e.target.value as ExpenseType)}
              className="flex-1 px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="fixed">Fixa</option>
              <option value="variable">Variável</option>
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ExpenseStatus)}
              className="flex-1 px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="paid">Pago</option>
              <option value="pending">Pendente</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-6 flex justify-end pt-1">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {busy ? 'Salvando...' : 'Adicionar despesa'}
            </button>
          </div>
        </form>
      </section>

      {/* Tabela */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#012257]">Lançamentos</h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'Todas'],
                ['fixed', 'Fixas'],
                ['variable', 'Variáveis'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterType(k)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  filterType === k ? 'bg-white text-[#012257] shadow-sm' : 'text-slate-600'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4">Descrição</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-4 text-right">Valor</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                    Nenhuma despesa registrada neste filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateBR(exp.expenseDate)}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{exp.description}</p>
                      <p className="text-xs text-slate-500">{exp.category}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {exp.expenseType === 'fixed' ? 'Fixa' : 'Variável'}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggle(exp.id)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                          exp.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {exp.status === 'paid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {exp.status === 'paid' ? 'Pago' : 'Pendente'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatBRL(exp.amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(exp.id, exp.description)}
                        className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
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
