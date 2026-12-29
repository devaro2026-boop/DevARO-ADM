import {useState} from 'react';
import {Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'card';
}

export function PWAInstallButton({variant = 'header'}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Já está rodando como aplicativo instalado
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="mt-4 bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#FFF4EC] text-[#FF6A00] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#012257]">Instale o DevARO ADM</p>
              <p className="text-xs text-slate-500">
                Abra direto da tela inicial do celular ou computador.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="px-3.5 py-2 bg-[#012257] hover:bg-[#0A3275] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Instalar app
          </button>
        </div>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-2 px-3 text-xs font-semibold text-[#012257] bg-[#F4F6F9] hover:bg-slate-200/80 border border-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#FF6A00]" />
          Instalar aplicativo
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="px-3 py-2 text-xs font-medium text-[#012257] border border-slate-300 bg-white hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#FF6A00]" />
          <span className="hidden sm:inline">Instalar app</span>
          <span className="sm:hidden">Instalar</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="DevARO ADM"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-lg border border-slate-200 object-contain"
                />
                <div>
                  <h3 className="text-base font-bold text-[#012257]">
                    Instalar DevARO ADM
                  </h3>
                  <p className="text-xs text-slate-500">
                    Acesso rápido sem barra do navegador
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar instruções"
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
                <p>No Safari do iPhone ou iPad:</p>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-600">
                  <li>
                    Toque no botão{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <Share className="w-3.5 h-3.5" /> Compartilhar
                    </span>{' '}
                    na barra do Safari.
                  </li>
                  <li>
                    Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.
                  </li>
                  <li>
                    Confirme em <strong>Adicionar</strong> no canto superior direito.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
                <div>
                  <p className="font-semibold text-[#012257]">Android (Chrome / Edge)</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Toque no menu <strong>⋮</strong> do navegador e escolha{' '}
                    <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-100">
                  <p className="font-semibold text-[#012257]">Computador (Chrome / Edge)</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Clique no ícone de instalação na barra de endereços (canto direito da URL) e
                    confirme em <strong>Instalar</strong>.
                  </p>
                </div>
                <div className="pt-2 border-t border-slate-100">
                  <p className="font-semibold text-[#012257]">iPhone / iPad (Safari)</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Toque em <strong>Compartilhar</strong> e depois em{' '}
                    <strong>Adicionar à Tela de Início</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 bg-[#012257] hover:bg-[#0A3275] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
