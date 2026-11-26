import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        aria-label="Instalar aplicativo SementIA"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#221B15] border border-[#433326] hover:border-[#55B237] text-[#F4F3EE] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Como instalar no iPhone ou iPad"
        >
          <Share className="w-4 h-4 text-[#55B237] shrink-0" />
          <span>Instalar App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[#1A1D19] border border-[#433326] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="font-display text-lg font-bold text-[#F4F3EE]"
                >
                  Instalar o SementIA no iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#D5CBBF] hover:bg-[#221B15] cursor-pointer"
                  aria-label="Fechar instruções"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <ol className="mt-4 space-y-3 text-sm text-[#F4F3EE]/90 leading-relaxed">
                <li className="flex gap-2.5">
                  <span className="font-display font-bold text-[#55B237]">1.</span>
                  <span>
                    Toque no botão <strong>Compartilhar</strong> na barra inferior do Safari.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-display font-bold text-[#55B237]">2.</span>
                  <span>
                    Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-display font-bold text-[#55B237]">3.</span>
                  <span>
                    Toque em <strong>Adicionar</strong> para usar o SementIA em campo.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] text-sm font-bold transition-colors cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
