const CACHE_NAME = 'quivra-atlas-shell-v2';
const APP_SHELL_ASSETS = [
  /* built shell assets */
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/brand/favicon.svg',
  '/assets/brand/pwa-192.png',
  '/assets/brand/pwa-512.png',
  '/assets/brand/quivra-mark.svg',
  '/assets/brand/quivra-mark-light.svg',
  '/assets/brand/quivra-lockup-dark.svg',
  '/assets/brand/quivra-lockup-light.svg',
  '/assets/backgrounds/atlas-grid.svg',
  '/assets/backgrounds/contours-dark.svg',
  '/assets/backgrounds/contours-light.svg',
  '/assets/artwork/atlas-hero.webp',
  '/assets/artwork/atlas-mobile.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('quivra-atlas-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never cache cross-origin API calls or external AI endpoints
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('Authorization') || url.pathname.startsWith('/auth/') ||
      url.search || url.pathname.startsWith('/api/') || url.pathname.startsWith('/functions/')) return;
  if (request.mode !== 'navigate' && !url.pathname.startsWith('/assets/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && url.pathname !== '/relay' && !response.headers.get('Cache-Control')?.includes('no-store')) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(cache => cache.match(request, { ignoreVary: true })).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css') || url.pathname.endsWith('.woff2'))) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
