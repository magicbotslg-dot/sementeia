import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorName: string;
  errorMessage: string;
  componentStack: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorName: '',
      errorMessage: '',
      componentStack: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      errorName: error?.name || 'Error',
      errorMessage: error?.message || 'Erro inesperado ao montar a interface do aplicativo.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('SementIA render error:', error, info);
    this.setState({
      errorName: error?.name || 'Error',
      errorMessage: error?.message || String(error),
      componentStack: (info?.componentStack || '').trim().slice(0, 800),
    });
  }

  handleRetry = (): void => {
    this.setState({
      hasError: false,
      errorName: '',
      errorMessage: '',
      componentStack: '',
    });
  };

  handleClearCacheAndReload = async (): Promise<void> => {
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window && typeof caches.keys === 'function') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cache/SW cleanup errors in restricted WebViews
    }
    try {
      window.location.reload();
    } catch {
      this.handleRetry();
    }
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      const currentUrl =
        typeof window !== 'undefined' ? window.location.href : 'desconhecida';

      return (
        <div className="min-h-screen bg-[#133617] text-[#F7F6F2] flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md rounded-3xl bg-[#1C201B] border-2 border-[#5E4533] p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#3D1D1A] border border-[#C96B6B]/45 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-[#F28B82]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-base sm:text-lg font-extrabold text-[#F7F6F2] leading-snug">
                  Erro técnico ao renderizar o SementIA
                </h1>
                <p className="mt-1 text-xs text-[#E2D8CA]/85 leading-relaxed">
                  Seus registros locais foram preservados. Veja os detalhes técnicos abaixo ou recarregue o aplicativo.
                </p>
              </div>
            </div>

            <details
              open
              className="mt-4 rounded-2xl bg-[#121713] border border-[#3D2E22] p-3.5 text-left"
            >
              <summary className="cursor-pointer font-display text-xs font-bold text-[#F5B8B8] select-none">
                Detalhes técnicos do erro
              </summary>
              <div className="mt-2.5 space-y-1.5 font-mono text-[11px] leading-relaxed text-[#E2D8CA] break-words">
                <p className="text-[#F5B8B8] font-semibold">
                  {this.state.errorName}: {this.state.errorMessage}
                </p>
                <p className="text-[#E2D8CA]/70">URL: {currentUrl}</p>
                {this.state.componentStack && (
                  <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl bg-[#0C100D] p-2 text-[10px] text-[#E2D8CA]/80">
                    {this.state.componentStack}
                  </pre>
                )}
              </div>
            </details>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full rounded-xl bg-[#281E17] hover:bg-[#35271E] border border-[#5E4533] text-[#F7F6F2] font-display font-bold text-xs uppercase tracking-wide cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Tentar novamente</span>
              </button>
              <button
                type="button"
                onClick={() => void this.handleClearCacheAndReload()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full rounded-xl bg-[#4EA832] hover:bg-[#5BC13B] text-[#111311] font-display font-extrabold text-xs uppercase tracking-wide cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span>Limpar cache e recarregar</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
