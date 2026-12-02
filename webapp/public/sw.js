// Bump the version when changing the cache format or retiring old bundles.
const CACHE_PREFIX = 'bf-app-shell-';
const CACHE_NAME = CACHE_PREFIX + 'v1';
const SHELL = '/index.html';
const INSTALL_FILES = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
];
const NETWORK_ONLY = /^\/(?:dls|accounts|bf|content|mst|data)(?:\/|$)/;

async function cacheAsset(cache, request) {
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok && !response.redirected && response.type === 'basic') {
    await cache.put(request, response.clone());
  }
  return response;
}

async function cacheShell(cache, response) {
  if (!response.ok || response.redirected ||
      !response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('App shell unavailable');
  }

  const html = await response.clone().text();
  const assets = new Set(
    Array.from(html.matchAll(/\b(?:src|href)="(\/assets\/[^"]+)"/g), (match) => match[1]),
  );
  // Store the HTML only once its entry scripts and styles are ready for offline use.
  await Promise.all(Array.from(assets, async (asset) => {
    const result = await cacheAsset(cache, asset);
    if (!result.ok || result.redirected) throw new Error('App shell asset unavailable');
  }));
  await cache.put(SHELL, response.clone());
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(INSTALL_FILES);
    await cacheShell(cache, await fetch(SHELL, { cache: 'no-cache' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function navigate(request) {
  const cache = await caches.open(CACHE_NAME);
  let response;
  try {
    response = await fetch(request);
  } catch {
    return (await cache.match(SHELL)) ?? Response.error();
  }
  if (response.status >= 500) return (await cache.match(SHELL)) ?? response;
  if (response.ok) {
    try {
      await cacheShell(cache, response);
    } catch (error) {
      console.warn('Could not update the offline app shell', error);
    }
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  const path = url.pathname;
  if (NETWORK_ONLY.test(path)) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
  } else if (path.startsWith('/assets/')) {
    event.respondWith(caches.open(CACHE_NAME).then((cache) => cacheAsset(cache, request)));
  } else if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
  } else if (INSTALL_FILES.includes(path)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(request)) ?? Response.error();
    }));
  }
});
