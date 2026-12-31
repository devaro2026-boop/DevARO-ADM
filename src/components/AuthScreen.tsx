import {useState} from 'react';
import type {FormEvent} from 'react';
import {Eye, EyeOff, ArrowRight, CheckCircle2, AlertCircle, Check} from 'lucide-react';
import {BUSINESS_SEGMENTS} from '../types';
import type {BusinessSegment, WorkspaceData} from '../types';
import {apiRequest, rememberWorkspaceVersion, setAuthToken} from '../api';
import {PWAInstallButton} from './PWAInstallButton';

type AuthMode = 'login' | 'register' | 'password';

interface AuthScreenProps {
  onAuthenticated: (workspace: WorkspaceData) => void;
}

const SAMPLE_SANDWICH = [
  {item: 'Pão Brioche', detail: '1 un de pct c/ 12 (R$ 18,00)', cost: 'R$ 1,50'},
  {item: 'Blend Bovino', detail: '160 g de R$ 38,00/kg (rend. 95%)', cost: 'R$ 6,40'},
  {item: 'Cheddar Fatiado', detail: '2 un de pct c/ 48 (R$ 33,60)', cost: 'R$ 1,40'},
  {item: 'Bacon Defumado', detail: '35 g de R$ 46,00/kg (rend. 80%)', cost: 'R$ 2,01'},
  {item: 'Maionese + Caixa', detail: '25 g + embalagem kraft', cost: 'R$ 1,83'},
];

export function AuthScreen({onAuthenticated}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Campos
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [segments, setSegments] = useState<BusinessSegment[]>(['Lanchonete']);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const toggleSegment = (seg: BusinessSegment) => {
    setSegments((prev) => {
      if (prev.includes(seg)) {
        return prev.length > 1 ? prev.filter((item) => item !== seg) : prev;
      }
      return [...prev, seg];
    });
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiRequest<{token: string; workspace: WorkspaceData}>('/api/auth/login', {
          method: 'POST',
          body: {email: email.trim(), password},
        });
        if (res.data?.token && res.data.workspace) {
          setAuthToken(res.data.token);
          rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
          onAuthenticated(res.data.workspace);
        }
      } else if (mode === 'register') {
        const res = await apiRequest<{token: string; workspace: WorkspaceData}>('/api/auth/register', {
          method: 'POST',
          body: {
            name: name.trim(),
            businessName: businessName.trim(),
            segments,
            email: email.trim(),
            password,
          },
        });
        if (res.data?.token && res.data.workspace) {
          setAuthToken(res.data.token);
          rememberWorkspaceVersion(res.data.workspace.user.dataVersion);
          onAuthenticated(res.data.workspace);
        }
      } else {
        if (newPassword !== confirmNewPassword) {
          setError('A confirmação da nova senha não confere.');
          setLoading(false);
          return;
        }
        const res = await apiRequest<{ok: boolean; message: string}>('/api/auth/change-password-public', {
          method: 'POST',
          body: {
            email: email.trim(),
            currentPassword,
            newPassword,
          },
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPassword('');
        setSuccessMsg(res.data?.message || 'Senha alterada com sucesso. Agora entre com a nova senha.');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocorreu um erro. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      {/* Top Bar simples */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <img
            src="/assets/aistudio/Logo_DevARO_ADM_com_Nuvem_e_Crescimento_33d64505.png"
            alt="DevARO ADM"
            referrerPolicy="no-referrer"
            className="h-11 w-auto object-contain mix-blend-multiply"
          />
        </div>
        <div className="flex items-center gap-5">
          <div className="hidden md:flex items-center gap-5 text-sm text-slate-600 whitespace-nowrap">
            <span>Ficha técnica fracionada</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>Estoque e validade</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>Lucro líquido diário</span>
          </div>
          <PWAInstallButton variant="header" />
        </div>
      </header>

      {/* Conteúdo principal 2 colunas */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-6 lg:py-10 grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Esquerda: Proposta de valor + Demonstração real de custo de sanduíche */}
        <section className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <p className="text-sm font-medium text-[#012257]">
              Para lanchonetes, restaurantes, padarias, pizzarias e comércios
            </p>
            <h1 className="text-4xl lg:text-[2.75rem] font-bold tracking-tight text-[#012257] leading-[1.12]">
              Pare de precificar no chute e proteja o lucro de cada produto.
            </h1>
            <p className="text-base text-slate-600 max-w-xl leading-relaxed">
              Cadastre o valor bruto que você paga na compra dos insumos, fracione exatamente quanto vai em cada
              sanduíche ou prato, controle validade no estoque e acompanhe o lucro líquido real do dia.
            </p>
          </div>

          {/* Exemplo concreto de ficha técnica (sem poluição de pills) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#012257]">
                  Exemplo real: X-Bacon Artesanal
                </h2>
                <p className="text-xs text-slate-500">
                  Custo fracionado automático a partir da compra bruta
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                Venda R$ 32,00
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {SAMPLE_SANDWICH.map((row) => (
                <div
                  key={row.item}
                  className="px-5 py-2.5 flex items-center justify-between gap-4 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800">{row.item}</span>
                    <span className="text-slate-400 mx-2">·</span>
                    <span className="text-xs text-slate-500">{row.detail}</span>
                  </div>
                  <span className="font-mono text-sm text-slate-900 tabular-nums whitespace-nowrap">
                    {row.cost}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 grid grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Custo insumos</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums">R$ 13,14</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Preço mínimo</p>
                <p className="font-mono font-semibold text-amber-700 tabular-nums">R$ 15,87</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Lucro líquido est.</p>
                <p className="font-mono font-semibold text-emerald-700 tabular-nums">
                  R$ 13,36 (41,8%)
                </p>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-6 pt-2 border-t border-slate-200">
            <div>
              <h3 className="text-sm font-semibold text-[#012257]">Estoque integrado</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Cada venda dá baixa exata nas gramas, ml ou unidades usadas na receita.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#012257]">Alertas de validade</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Veja o que vence primeiro e registre perdas direto no resultado do dia.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#012257]">Economia de dados</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Resumos diários pré-agregados em SQLite Turso para leituras mínimas.
              </p>
            </div>
          </div>
        </section>

        {/* Direita: Formulário de Entrar / Criar Conta / Trocar Senha */}
        <section className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
            <div className="mb-5">
              <h2 className="text-xl font-bold text-[#012257]">
                {mode === 'login'
                  ? 'Acesse sua conta'
                  : mode === 'register'
                    ? 'Criar conta DevARO ADM'
                    : 'Trocar senha'}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {mode === 'login'
                  ? 'Entre com seu e-mail e senha para gerenciar seu negócio.'
                  : mode === 'register'
                    ? 'Comece gratuitamente em menos de 1 minuto.'
                    : 'Informe seu e-mail e a senha atual para definir uma nova.'}
              </p>
            </div>

            {/* Segmented tabs funcionais */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-[#012257] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-[#012257] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Criar conta
              </button>
              <button
                type="button"
                onClick={() => switchMode('password')}
                className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'password'
                    ? 'bg-white text-[#012257] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Trocar senha
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5 text-sm text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Seu nome
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex: Carlos Mendes"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Nome do negócio
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Ex: Burger da Praça"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        Segmentos do negócio
                      </label>
                      <span className="text-xs text-slate-500">
                        {segments.length} {segments.length === 1 ? 'selecionado' : 'selecionados'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {BUSINESS_SEGMENTS.map((seg) => {
                        const selected = segments.includes(seg);
                        return (
                          <button
                            key={seg}
                            type="button"
                            onClick={() => toggleSegment(seg)}
                            aria-pressed={selected}
                            className={`px-3 py-2 text-xs font-medium rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#012257] border-[#012257] text-white'
                                : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                            }`}
                          >
                            <span className="truncate">{seg}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-[#FF6A00] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">
                      Você pode marcar mais de um segmento (ex.: Lanchonete e Pizzaria).
                    </p>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@empresa.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                />
              </div>

              {mode !== 'password' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Senha {mode === 'register' && <span className="text-slate-400">(mín. 8 caracteres)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Ver senha'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'password' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Senha atual
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Digite sua senha atual"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Nova senha
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mín. 8 caracteres"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Confirmar nova senha
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Repita a senha"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#FF6A00] focus:ring-2 focus:ring-[#FF6A00]/20"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-xs text-slate-500 hover:text-[#012257] underline"
                  >
                    {showPassword ? 'Ocultar senhas' : 'Mostrar senhas'}
                  </button>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-[#FF6A00] hover:bg-[#E05C00] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Aguarde...'
                    : mode === 'login'
                      ? 'Entrar no painel'
                      : mode === 'register'
                        ? 'Criar minha conta'
                        : 'Atualizar senha'}
                </span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          </div>
          <PWAInstallButton variant="card" />
        </section>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-6 py-5 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>© {new Date().getFullYear()} DevARO ADM</span>
        <span>Gestão financeira, fichas técnicas e estoque</span>
      </footer>
    </div>
  );
}
