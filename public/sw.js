// Digital Dorji - Service Worker for Offline Fallback & Safe Asset Handling
const CACHE_NAME = 'digital-dorji-cache-v3';

// Only cache static manifest/icon assets on install (never cache index.html or hashed /assets/*)
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/icon.svg'
];

// Install Event: pre-cache lightweight non-HTML shell metadata
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        PRECACHE_ASSETS.map((url) =>
          cache.add(url).catch((err) => {
            console.warn(`[ServiceWorker] Could not pre-cache ${url}:`, err);
          })
        )
      );
    })
  );
});

// Activate Event: delete all obsolete cache versions (including poisoned v2 caches) and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event: bypass hashed build chunks and dynamic APIs; Network-First for HTML navigation
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // 1. Only intercept same-origin GET requests
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // 2. Always bypass API, SSE, uploads, Vite hashed /assets/*, JS/CSS modules, and sw.js
  // Bypassing /assets/* prevents stale or HTML-fallback responses from ever poisoning chunk caches.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    url.pathname.startsWith('/uploads/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@') ||
    url.pathname === '/sw.js' ||
    /\.(tsx?|jsx?|mjs|cjs|css|map)(\?.*)?$/.test(url.pathname)
  ) {
    return;
  }

  // 3. Navigation requests (HTML documents) - Always Network-First with cache-busting ('no-store')
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((networkResponse) => {
          const contentType = networkResponse.headers.get('content-type') || '';
          if (networkResponse && networkResponse.status === 200 && contentType.includes('text/html')) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/', responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const offlineShell = await caches.match('/');
          if (offlineShell) {
            return offlineShell;
          }
          return new Response(
            `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Digital Dorji - Offline</title><meta name="viewport" content="width=device-width,initial-scale=1.0"><style>body{font-family:sans-serif;text-align:center;padding:40px 20px;background:#f8fafc;color:#1e293b}h1{color:#1e40af}p{color:#64748b}button{background:#2563eb;color:#fff;border:none;padding:10px 20px;border-radius:8px;font-size:16px;cursor:pointer}</style></head><body><h1>ডিজিটাল দর্জি (Digital Dorji)</h1><p>You are currently offline. Please check your internet connection and refresh.</p><button onclick="window.location.reload()">Retry</button></body></html>`,
            {
              headers: { 'Content-Type': 'text/html; charset=utf-8' }
            }
          );
        })
    );
    return;
  }

  // 4. Local images/diagrams/icons - Stale-While-Revalidate (never cache HTML error fallbacks!)
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic' &&
            !contentType.includes('text/html')
          ) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});

// Support skip waiting and explicit cache purge messages
self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches.keys().then((names) => Promise.all(names.map((name) => caches.delete(name))))
    );
  }
});
