const CACHE_PREFIX = 'astraeon-shell-';
const CACHE_VERSION = 'v1';
const SHELL_CACHE = `${CACHE_PREFIX}${CACHE_VERSION}`;
const STATIC_CACHE = 'astraeon-static-v1';
const MAX_STATIC_ENTRIES = 120;

const scopeUrl = new URL(self.registration.scope);
const inScope = (url) => url.origin === scopeUrl.origin && url.pathname.startsWith(scopeUrl.pathname);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const response = await fetch(scopeUrl, { cache: 'reload' });
    if (response.ok) await cache.put(scopeUrl, response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!inScope(url) || url.pathname.includes('/api/')) return;

  if (request.mode === 'navigate') {
    // Serve the last good app shell immediately and refresh its cache quietly.
    const refresh = caches.open(SHELL_CACHE).then(async (cache) => {
      const response = await fetch(request);
      if (response.ok) await cache.put(scopeUrl, response.clone());
      return response;
    });
    event.waitUntil(refresh.then(() => undefined, () => undefined));
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(scopeUrl);
      if (cached) return cached;
      try { return await refresh; }
      catch { return new Response('Astraeon is offline. Reconnect and try again.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    })());
    return;
  }

  // Vite emits fingerprinted assets, so a cached copy is safe until its URL changes.
  const relativePath = url.pathname.slice(scopeUrl.pathname.length);
  const isStaticAsset = relativePath.startsWith('assets/') || relativePath === 'favicon.svg' || relativePath.startsWith('menu/');
  if (!isStaticAsset) return;
  event.respondWith((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
      const entries = await cache.keys();
      if (entries.length > MAX_STATIC_ENTRIES) await cache.delete(entries[0]);
    }
    return response;
  })());
});
