import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../hooks/usePWAInstall';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 px-3.5 py-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg shadow-sm inline-flex items-center gap-2 text-xs font-medium no-print"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
      <span>Sem conexão com a internet. Reconecte para salvar alterações.</span>
    </div>
  );
}
