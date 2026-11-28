/// <reference types="vite/client" />
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}

// Service Worker: only register in production; in dev mode clean up any stale SW/caches
// so Vite pre-bundled React/module chunks are never served with mismatched ?v= hashes.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          registration.onupdatefound = () => {
            const installingWorker = registration.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  console.log('[ServiceWorker] New content is available; please refresh.');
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
