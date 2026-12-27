/* Keeps every file of one app version for offline use. Filled in by finish-web.mts. */
const CACHE = 'rx-expo-' + __VERSION__;
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  // Files with a content hash in their name may come from the browser's cache; others must be fresh.
  const fresh = (url) =>
    new Request(url, { cache: /^\/(_expo|assets)\//.test(url) ? 'default' : 'reload' });
  event.waitUntil(
    (async () => {
      // The app that was here before has no way to offer this one, so this one takes over at once.
      if ((await caches.keys()).some((name) => name.startsWith('rx-builder-'))) self.skipWaiting();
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
      // The version before stays for tabs that still run it. The earlier app's caches go.
      const names = await caches.keys();
      const previous = names.filter((name) => name !== CACHE && name.startsWith('rx-expo-')).pop();
      for (const name of names) {
        if (name !== CACHE && name !== previous && /^rx-(expo|builder)-/.test(name)) await caches.delete(name);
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
  // The page for health records comes with its own security headers, so it is kept on its own. The policy and the support page are no part of the app.
  const path = new URL(request.url).pathname.replace(/\/$/, '');
  const page = ['/ehr.html', '/privacy', '/support'].includes(path) ? path : '/';
  const wanted = request.mode === 'navigate' ? page : request;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(wanted, { ignoreSearch: true, ignoreVary: true }))
      // A tab still on the version before asks for files only that cache has.
      .then((hit) => hit || caches.match(request, { ignoreVary: true }))
      .then((hit) => hit || fetch(request)),
  );
});
