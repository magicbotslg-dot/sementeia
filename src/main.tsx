import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __SEMENTIA_MOUNTED__?: boolean;
    __SEMENTIA_SHOW_BOOT_ERROR__?: (title: string, detail: string) => void;
  }
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Elemento raiz #root não encontrado no DOM.');
  }

  createRoot(rootEl).render(
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );

  window.__SEMENTIA_MOUNTED__ = true;
} catch (err) {
  const detail =
    err instanceof Error ? `${err.name}: ${err.message}\n${err.stack || ''}` : String(err);
  if (typeof window.__SEMENTIA_SHOW_BOOT_ERROR__ === 'function') {
    window.__SEMENTIA_SHOW_BOOT_ERROR__('Falha ao montar o SementIA', detail);
  }
  console.error('SementIA boot error:', err);
}

// Register PWA Service Worker only in production top-level contexts (never inside cross-origin preview iframes)
try {
  if (
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    window.self === window.top
  ) {
    registerSW({
      immediate: true,
      onRegisterError(error) {
        console.warn('SementIA SW registration skipped:', error);
      },
    });
  }
} catch {
  // Ignore service worker registration errors in restricted mobile WebView/iframe environments
}
