import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LocaleProvider } from './i18n/LocaleContext.tsx';
import './index.css';
import { initAnalytics } from './utils/analytics';
import { captureAmbassadorRef } from './utils/ambassador';

// Register PWA Service Worker with no-cache check & auto-refresh on new version
if ('serviceWorker' in navigator && typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    const swUrl = window.location.pathname.startsWith('/anti-gallery') ? './sw.js' : '/sw.js';
    navigator.serviceWorker
      .register(swUrl, { updateViaCache: 'none' })
      .then((reg) => {
        console.log('آرت‌گشت: PWA Service Worker فعال شد', reg.scope);
        // Force an immediate update check over network
        reg.update().catch(() => {});

        // Re-check for new versions when user returns to the tab/app
        window.addEventListener('focus', () => {
          reg.update().catch(() => {});
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch((err) => {
        console.warn('PWA Service Worker registration warning:', err);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <LocaleProvider>
      <App />
    </LocaleProvider>
  </ErrorBoundary>
);

if (typeof window !== 'undefined') {
  (window as any).__artgasht_mounted = true;

  // Ambassador link (?ref=): remember it for counting on our own server.
  captureAmbassadorRef();

  // Google Analytics: loaded only after the page is idle; never blocks the app.
  if (document.readyState === 'complete') {
    initAnalytics();
  } else {
    window.addEventListener('load', () => initAnalytics(), { once: true });
  }

  // Gracefully transition & remove initial splash screen once app renders
  const splash = document.getElementById('splash-loader');
  if (splash) {
    splash.style.opacity = '0';
    splash.style.pointerEvents = 'none';
    setTimeout(() => {
      splash.remove();
    }, 350);
  }
}
