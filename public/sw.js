// Cinemateca Pessoal — Minimal network-only Service Worker for PWA installability.
// Intentionally does NOT use CacheStorage so private PIN-protected catalog/API responses are never persisted locally.

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.cache === 'only-if-cached' && event.request.mode !== 'same-origin') {
    return;
  }
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  event.respondWith(fetch(event.request));
});
