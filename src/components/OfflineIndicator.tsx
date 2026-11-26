import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-[#221B15] border border-[#55B237]/60 px-3.5 py-2 text-xs font-medium text-[#F4F3EE] shadow-lg max-w-[92vw]"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#55B237] shrink-0" />
      <span className="truncate">
        Modo offline — banco local e Minha Galeria disponíveis.
      </span>
    </div>
  );
};
