const CACHE_NAME = 'cali29-pwa-v17-customer-notifications';
const APP_SHELL = [
  './index.html',
  './js/neon-snake.js?v=5',
  './js/role-bell.js?v=1',
  './css/role-bell.css?v=1',
  './manifest.webmanifest',
  './assets/images/cali29-app-icon-192.png',
  './assets/images/cali29-app-icon-512.png',
  './assets/images/cali29-app-icon-180.png',
  './assets/images/cali29-app-icon-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('cali29-pwa-') && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  // Laisse les requêtes Range des vidéos au navigateur ; Cache API refuse les réponses 206.
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await caches.match(request, { ignoreSearch: true });
    try {
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    } catch (_) {
      if (cached) return cached;
      if (request.mode === 'navigate') {
        return (await caches.match('./index.html')) || Response.error();
      }
      return Response.error();
    }
  })());
});
