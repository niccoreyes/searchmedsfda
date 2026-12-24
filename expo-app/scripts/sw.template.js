/* Keeps every file of one app version for offline use. Filled in by finish-web.mts. */
const CACHE = 'rx-expo-' + __VERSION__;
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  // Files with a content hash in their name may come from the browser's cache; others must be fresh.
  const fresh = (url) =>
    new Request(url, { cache: /^\/(_expo|assets)\//.test(url) ? 'default' : 'reload' });
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        FILES.map(async (url) => (await caches.match(url, { cacheName: CACHE })) || cache.add(fresh(url))),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Also clears the caches of the earlier app at this address.
      for (const name of await caches.keys()) {
        if (name !== CACHE && /^rx-(expo|builder)-/.test(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'activate') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const wanted = request.mode === 'navigate' ? '/' : request;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(wanted, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit || fetch(request)),
  );
});
