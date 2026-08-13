/**
 * common/pwa.js — registers the service worker (public/service-worker.js).
 * Included on every page alongside the other common/* scripts.
 * Fails silently on browsers without SW support (e.g. very old Safari) —
 * this is a progressive enhancement, not something the app depends on.
 */
(function () {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch((err) => {
      console.warn('Service worker registration failed:', err.message);
    });
  });
})();