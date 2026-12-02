/** Service Worker — Network-first on localhost, cache-first for production static assets */
const CACHE_NAME = 'cuti2u-v7';
const API_CACHE_NAME = 'cuti2u-api-v2';

const STATIC_ASSETS = [
  '/',
  '/app.css',
  '/app.js',
  '/modules/store.js',
  '/modules/ui.js',
  '/modules/error-overlay.js',
  '/modules/splash.js',
  '/modules/onboarding.js',
  '/modules/preferences.js',
  '/modules/location.js',
  '/modules/map-picker.js',
  '/modules/chat.js',
  '/manifest.json',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE_NAME && k !== API_CACHE_NAME).map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  // Always network-first on localhost so local edits apply immediately
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    event.respondWith(networkFirstThenCache(request, CACHE_NAME));
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstThenCache(request, API_CACHE_NAME));
    return;
  }

  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(cacheFirstThenNetwork(request, CACHE_NAME));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(caches.match('/').then(cached => cached || fetch(request)));
    return;
  }

  event.respondWith(networkFirstThenCache(request, CACHE_NAME));
});

async function cacheFirstThenNetwork(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('Offline', { status: 503 });
  }
}

async function networkFirstThenCache(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
