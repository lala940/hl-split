/**
 * public/service-worker.js
 *
 * Two responsibilities:
 *  1. App-shell caching for fast repeat loads (network-first, never
 *     caches /api/* so financial data is always fetched live).
 *  2. Push notifications — receives a push event from the server (see
 *     utils/pushSender.js) and shows it as a native OS notification, and
 *     focuses/opens the app if the notification is clicked.
 *
 * IF YOU ALREADY HAVE A service-worker.js: don't overwrite it blindly —
 * just add the two `self.addEventListener('push', ...)` and
 * `self.addEventListener('notificationclick', ...)` blocks near the
 * bottom of this file to your existing one instead.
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

// ---------------------------------------------------------------------
// Push notifications
// ---------------------------------------------------------------------

self.addEventListener('push', (event) => {
  let data = { title: 'HL Split', body: 'You have a new update.', icon: '/icons/icon-192.png', url: '/notifications.html' };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch (err) {
    // If the payload isn't JSON for some reason, fall back to the
    // generic notification above rather than letting the whole push
    // event silently fail to show anything at all.
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon,
      badge: '/icons/icon-192.png',
      data: { url: data.url },
      // Groups notifications from the same feature so the OS collapses
      // rapid-fire ones (e.g. several expenses added back to back)
      // instead of stacking a wall of separate alerts.
      tag: 'hl-split-notification',
      renotify: true,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/notifications.html';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Reuse an already-open tab if there is one instead of opening a duplicate.
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});