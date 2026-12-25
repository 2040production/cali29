const CACHE_NAME = 'cali29-pwa-v33-guide55';
const APP_SHELL = [
  './index.html',
  './js/compte-dashboard.js?v=20261221-contact',
  './css/compte-dashboard.css?v=20261221-contact',
  './assets/images/cali29-loyalty-satin.png',
  './js/web-push-config.js?v=1',
  './js/web-push.js?v=3',
  './js/neon-snake.js?v=6',
  './js/role-bell.js?v=20261216-app-badge-1',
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
      .then(cache => cache.addAll(APP_SHELL.map(path => new Request(path, { cache: 'reload' }))))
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
    const navigation = request.mode === 'navigate';
    const dashboard = /\/compte-dashboard\.(js|css)$/.test(url.pathname);
    let cached = null;
    try { cached = await caches.match(request, { ignoreSearch: !dashboard }); } catch (_) {}
    try {
      const response = await fetch(request, navigation ? { cache: 'no-cache' } : {});
      if (response && response.ok) {
        // A cache write failure must not turn a successful network response
        // into a failed fetch event.
        try { const cache = await caches.open(CACHE_NAME); await cache.put(request, response.clone()); } catch (_) {}
      }
      return response;
    } catch (_) {
      if (cached) return cached;
      if (request.mode === 'navigate') {
        try { const fallback = await caches.match('./index.html'); if (fallback) return fallback; } catch (_) {}
      }
      return new Response('Connexion indisponible. Vérifie ton réseau puis réessaie.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});

self.addEventListener('push', event => {
  let payload={};
  try { payload=event.data?.json() || {}; } catch (_) {}
  const icon=new URL('assets/images/cali29-app-icon-192.png',self.registration.scope).href;
  event.waitUntil((async()=>{
    await self.registration.showNotification(payload.title||'Nouvelle notification',{
      body:payload.body||'Une mise à jour est disponible.',icon,tag:payload.tag,data:{url:self.registration.scope}
    });
    try {
      const notifications=await self.registration.getNotifications();
      await self.navigator.setAppBadge?.(notifications.length || 1);
    } catch (_) {}
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target=new URL(self.registration.scope);
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(c=>c.url.startsWith(target.href));
    return existing ? existing.focus() : self.clients.openWindow(target.href);
  })());
});
