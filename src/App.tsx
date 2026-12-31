import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  BarChart3,
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Settings,
  ShoppingBag,
  Wallet,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type {WorkspaceData} from './types';
import {daysUntilDate} from './types';
import {apiRequest, fetchWorkspaceConditional, rememberWorkspaceVersion, setAuthToken} from './api';
import {AuthScreen} from './components/AuthScreen';
import {OverviewView} from './components/OverviewView';
import type {NavTab} from './components/OverviewView';
import {IngredientsView} from './components/IngredientsView';
import {ProductsView} from './components/ProductsView';
import {SalesView} from './components/SalesView';
import {ExpensesView} from './components/ExpensesView';
import {ReportsView} from './components/ReportsView';
import {ToolsSettingsView} from './components/ToolsSettingsView';
import {PWAInstallButton} from './components/PWAInstallButton';
import {OfflineBanner} from './components/OfflineBanner';

const NAV_ITEMS: Array<{id: NavTab; label: string; subtitle: string; icon: typeof LayoutDashboard}> = [
  {id: 'overview', label: 'Visão geral', subtitle: 'Resumo financeiro e alertas do dia', icon: LayoutDashboard},
  {id: 'ingredients', label: 'Estoque e insumos', subtitle: 'Compras brutas, custo fracionado e validade', icon: Package},
  {id: 'products', label: 'Ficha técnica', subtitle: 'Custo por item e preço seguro sem prejuízo', icon: BookOpen},
  {id: 'sales', label: 'Vendas rápidas', subtitle: 'Lançamento com baixa automática de estoque', icon: ShoppingBag},
  {id: 'expenses', label: 'Despesas', subtitle: 'Custos fixos, variáveis e perdas', icon: Wallet},
  {id: 'reports', label: 'Relatórios', subtitle: 'Lucro líquido diário e DRE simplificado', icon: BarChart3},
  {id: 'tools', label: 'Ferramentas e conta', subtitle: 'Simulador, metas, taxas e senha', icon: Settings},
];

interface ToastState {
  type: 'success' | 'error';
  text: string;
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({type, text});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleAuthenticated = (ws: WorkspaceData) => {
    setWorkspace(ws);
    setActiveTab('overview');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setWorkspace(null);
    setActiveTab('overview');
    setMobileMenuOpen(false);
  };

  const handleWorkspaceUpdate = (ws: WorkspaceData, message?: string) => {
    setWorkspace(ws);
    if (message) showToast('success', message);
  };

  const handleSync = async () => {
    if (!workspace) return;
    setSyncing(true);
    try {
      const result = await fetchWorkspaceConditional();
      if (result.notModified) {
        showToast('success', 'Tudo já está atualizado (0 registros extras lidos).');
      } else if (result.workspace) {
        setWorkspace(result.workspace);
        showToast('success', 'Dados sincronizados com sucesso.');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao sincronizar.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await apiRequest<{workspace: WorkspaceData}>('/api/seed-demo', {
        method: 'POST',
      });
      if (res.data?.workspace) {
        rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
        setWorkspace(res.data.workspace);
        showToast(
          'success',
          'Exemplo carregado! Quando quiser começar do zero, vá em Ferramentas e conta → Limpar dados.',
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao carregar exemplo.');
    } finally {
      setSeeding(false);
    }
  };

  const alertCount = useMemo(() => {
    if (!workspace) return 0;
    const daysLimit = workspace.user.settings.expiryAlertDays;
    return workspace.ingredients.filter((ing) => {
      const d = daysUntilDate(ing.expiryDate);
      const isExp = d !== null && d <= daysLimit;
      const isLow = ing.minStock > 0 && ing.currentStock <= ing.minStock;
      return isExp || isLow;
    }).length;
  }, [workspace]);

  if (!workspace) {
    return (
      <>
        <AuthScreen onAuthenticated={handleAuthenticated} />
        <OfflineBanner />
      </>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const selectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {/* Overlay mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static lg:z-auto no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <img
            src="/assets/aistudio/Logo_DevARO_ADM_com_Nuvem_e_Crescimento_33d64505.png"
            alt="DevARO ADM"
            referrerPolicy="no-referrer"
            className="h-10 w-auto object-contain mix-blend-multiply"
          />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
            aria-label="Fechar menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#012257] text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-[#012257]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#FF6A00]' : 'text-slate-500'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'ingredients' && alertCount > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      active ? 'text-amber-300' : 'text-amber-700 font-semibold'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#012257] truncate">
              {workspace.user.businessName}
            </p>
            <p
              className="text-xs text-slate-500 truncate"
              title={`${workspace.user.segment} · ${workspace.user.name}`}
            >
              {workspace.user.segment} · {workspace.user.name}
            </p>
          </div>
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg shrink-0"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-[#012257] truncate">{currentNav.label}</h1>
              <p className="text-xs text-slate-500 truncate hidden sm:block">{currentNav.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              title="Verificar atualizações (ETag econômico)"
              className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>
            {activeTab !== 'sales' && (
              <button
                type="button"
                onClick={() => selectTab('sales')}
                className="px-3.5 py-2 bg-[#FF6A00] hover:bg-[#E05C00] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Registrar venda
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1320px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              workspace={workspace}
              onNavigate={selectTab}
              onSeedDemo={handleSeedDemo}
              seeding={seeding}
            />
          )}
          {activeTab === 'ingredients' && (
            <IngredientsView
              workspace={workspace}
              onWorkspaceUpdate={handleWorkspaceUpdate}
              onError={(msg) => showToast('error', msg)}
            />
          )}
          {activeTab === 'products' && (
            <ProductsView
              workspace={workspace}
              onWorkspaceUpdate={handleWorkspaceUpdate}
              onError={(msg) => showToast('error', msg)}
            />
          )}
          {activeTab === 'sales' && (
            <SalesView
              workspace={workspace}
              onWorkspaceUpdate={handleWorkspaceUpdate}
              onError={(msg) => showToast('error', msg)}
            />
          )}
          {activeTab === 'expenses' && (
            <ExpensesView
              workspace={workspace}
              onWorkspaceUpdate={handleWorkspaceUpdate}
              onError={(msg) => showToast('error', msg)}
            />
          )}
          {activeTab === 'reports' && <ReportsView workspace={workspace} />}
          {activeTab === 'tools' && (
            <ToolsSettingsView
              workspace={workspace}
              onWorkspaceUpdate={handleWorkspaceUpdate}
              onError={(msg) => showToast('error', msg)}
            />
          )}
        </main>
      </div>

      {/* Notificação Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-lg border shadow-sm flex items-start gap-2.5 text-sm no-print ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
      <OfflineBanner />
    </div>
  );
}
