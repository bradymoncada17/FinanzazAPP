const CACHE_NAME = 'finanzapp-v10-realtime-source-cards-20261213';
const CACHE_PREFIX = 'finanzapp-';
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './financeService.js',
  './runtime-config.js',
  './styles.css',
  './premium-ui.css',
  './local-auth.js',
  './finance-workspaces.js',
  './finance-assistant.js',
  './sync-safety.js',
  './manifest.json',
  './icons/finanzapp-icon-32-v2.png',
  './icons/finanzapp-icon-180-v2.png',
  './icons/finanzapp-icon-192-v2.png',
  './icons/finanzapp-icon-512-v2.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || /(?:^|\/)api\//.test(url.pathname)) return;

  const appCodeOrDocument = request.mode === 'navigate' || /\.(?:html|js|css|json)$/i.test(url.pathname);
  event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(request);
    if (appCodeOrDocument) {
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok && fresh.type === 'basic') cache.put(request, fresh.clone()).catch(() => {});
        return fresh;
      } catch (error) {
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const shell = await cache.match('./index.html');
          if (shell) return shell;
        }
        throw error;
      }
    }
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') cache.put(request, response.clone()).catch(() => {});
    return response;
  }));
});
