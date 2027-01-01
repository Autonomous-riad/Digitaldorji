/// <reference types="vite/client" />
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { reloadOnceOnChunkError } from './utils/lazyWithRetry';

if (typeof window !== 'undefined') {
  (window as any).gm_authFailure = () =>
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    origConsoleError.apply(console, args);
    const msg = args.map((a) => String(a)).join(' ');
    if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  };
}

if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}

// Auto-recover once if Vite fails to preload a dynamic JS/CSS chunk after a fresh deploy
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnceOnChunkError()) {
      event.preventDefault();
    }
  });

  // Load decorative display fonts post-paint without using an inline <script>
  const loadStudioFonts = () => {
    if (document.getElementById('dd-studio-fonts')) return;
    const link = document.createElement('link');
    link.id = 'dd-studio-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@400;500;600;700&family=Outfit:wght@500;600;700;800&family=Playfair+Display:wght@600;700;800&display=swap';
    document.head.appendChild(link);
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void;
  };
  win.addEventListener(
    'load',
    () => {
      if (typeof win.requestIdleCallback === 'function') {
        win.requestIdleCallback(loadStudioFonts, { timeout: 1500 });
      } else {
        win.setTimeout(loadStudioFonts, 300);
      }
    },
    { once: true }
  );
}

// Service Worker: only register in production; in dev mode clean up any stale SW/caches
// so Vite pre-bundled React/module chunks are never served with mismatched ?v= hashes.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          void registration.update();
          registration.onupdatefound = () => {
            const installingWorker = registration.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  installingWorker.postMessage({ type: 'SKIP_WAITING' });
                }
              };
            }
          };
        })
        .catch((error) => {
          console.warn('[ServiceWorker] Registration error:', error);
        });
    });
  } else {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      const hadActive = registrations.length > 0;
      Promise.all(registrations.map((reg) => reg.unregister())).then(() => {
        if ('caches' in window) {
          caches.keys().then((keys) =>
            Promise.all(keys.map((key) => caches.delete(key)))
          ).then(() => {
            if (hadActive && !sessionStorage.getItem('sw_dev_cleaned')) {
              sessionStorage.setItem('sw_dev_cleaned', '1');
              window.location.reload();
            }
          });
        }
      });
    }).catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
