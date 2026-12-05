/* Jippen Ambience · service worker (offline + installable)
   Install: cache every app file. Requests: answer from the cache right away, and refresh
   that file in the background, so a new version is picked up on the next visit
   (stale-while-revalidate). Bump CACHE only when files are removed or renamed. */
'use strict';
const CACHE = 'jippen-ambience-v1';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'fonts/martian-mono-latin.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/engine.js',
  'js/dsp.js',
  'js/sounds/rain.js',
  'js/sounds/thunder.js',
  'js/sounds/wind.js',
  'js/sounds/chimes.js',
  'js/sounds/birds.js',
  'js/sounds/river.js',
  'js/sounds/waves.js',
  'js/sounds/fire.js',
  'js/sounds/noise.js',
  'js/ui.js',
  'js/scenes.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('jippen-ambience-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });   // ?out=... still works offline
      const fresh = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (cached) { e.waitUntil(fresh); return cached; }
      return (await fresh) || new Response('Offline', { status: 503, statusText: 'Offline' });
    }),
  );
});
