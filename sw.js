/* Jippen Ambience · service worker (offline + installable), same model as Guitar Practice.
   IMPORTANT: change CACHE with every release (any file change), or installed phones keep the
   old version. A new version installs in the background and waits; the page then shows
   "New version available — tap to reload", and the user chooses when. */
'use strict';
const CACHE = 'jippen-ambience-1.1.0';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './fonts/martian-mono-latin.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/engine.js',
  './js/dsp.js',
  './js/sounds/rain.js',
  './js/sounds/thunder.js',
  './js/sounds/wind.js',
  './js/sounds/chimes.js',
  './js/sounds/birds.js',
  './js/sounds/river.js',
  './js/sounds/waves.js',
  './js/sounds/fire.js',
  './js/sounds/night.js',
  './js/sounds/indoor.js',
  './js/sounds/scifi.js',
  './js/sounds/noise.js',
  './js/ui.js',
  './js/scenes.js',
  './js/pwa.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  // No skipWaiting here: the page offers the update and the user decides when to reload.
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('jippen-ambience-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

// The app's own files come from the cache (all stored at install). Anything else goes to the
// network untouched. Offline, any page navigation in scope gets index.html.
const APP_URLS = new Set(FILES.map((f) => new URL(f, self.location).href));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  url.search = ''; url.hash = '';                     // ?out=... still gets the cached page
  if (APP_URLS.has(url.href)) {
    e.respondWith(caches.match(url.href).then((hit) => hit || fetch(req)));
  } else if (req.mode === 'navigate' && url.href.startsWith(self.registration.scope)) {
    e.respondWith(fetch(req).catch(() => caches.match(new URL('./index.html', self.location).href)));
  }
});
