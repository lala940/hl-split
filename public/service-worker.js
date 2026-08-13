/**
 * public/service-worker.js
 *
 * A deliberately simple, safe service worker:
 *  - Never intercepts /api/* requests — the app's data must always come
 *    from the network live, never a stale cache, so balances/expenses are
 *    never shown wrong because of an offline cache.
 *  - For everything else (HTML pages, CSS-in-HTML, JS, icons, fonts),
 *    uses a network-first strategy: try the network so people always get
 *    the latest version when online, and only fall back to whatever was
 *    last cached if the network request fails (offline, or Render's free
 *    tier waking up from sleep).
 *  - Caches opportunistically as pages are visited, rather than
 *    pre-caching a fixed list — so it never goes stale by listing files
 *    that changed since the service worker itself was last updated.
 */

const CACHE_NAME = 'hl-split-shell-v1';
const NEVER_CACHE_PREFIXES = ['/api/', '/uploads/reports/'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Only handle same-origin GETs — never touch cross-origin calls (fonts
  // CDN, the exchange-rate API, etc.) or anything that isn't a simple read.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (NEVER_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || Response.error()))
  );
});