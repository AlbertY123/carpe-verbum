/**
 * Service worker: makes the app installable and fully usable offline.
 *
 * The cache name carries a build stamp and every old cache is deleted on
 * activate. This matters: words.json gets revised, and a cache-first worker
 * with a fixed cache name would keep serving the stale copy to installed
 * devices forever, with no way for a player to get the correction.
 */

const BUILD = 'cv-2026-07-26-1';
const CACHE = `carpe-verbum-${BUILD}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/ui.js',
  './js/store.js',
  './js/srs.js',
  './js/checker.js',
  './js/distractors.js',
  './js/progression.js',
  './js/audio.js',
  './js/install.js',
  './js/modes/run.js',
  './js/modes/match.js',
  './js/modes/learn.js',
  './js/modes/warmup.js',
  './js/modes/translate.js',
  './js/modes/boss.js',
  './data/words.json',
  './data/sentences.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // addAll fails the whole install if any single file 404s, which would
    // leave the app with no offline copy at all. Add them individually so one
    // missing icon cannot break the rest.
    await Promise.all(ASSETS.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch {
        // Logged nowhere on purpose: a missing optional asset must not stop
        // the install, and the fetch handler falls back to the network.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((n) => n.startsWith('carpe-verbum-') && n !== CACHE)
        .map((n) => caches.delete(n)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations fall back to the shell, so a deep link still opens offline.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(request);
      if (res.ok && res.type === 'basic') cache.put(request, res.clone());
      return res;
    } catch {
      return hit || Response.error();
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});
