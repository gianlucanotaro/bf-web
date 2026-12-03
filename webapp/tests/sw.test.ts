import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://game.test';
const artCache = 'bf-content-art-v1';
const shellCache = 'bf-app-shell-v1';
const art = '/content/unit/img/unit.png';

function reply(status = 200, options = {}) {
  const response = new Response('payload', { status });
  for (const [key, value] of Object.entries({ type: 'basic', ...options })) {
    Object.defineProperty(response, key, { value });
  }
  return response;
}

function worker({ artEnabled = true } = {}) {
  const listeners = new Map();
  const stores = new Map<string, Map<string, Response>>();
  const network: Array<{ path: string; cache?: string }> = [];
  let next = () => reply();
  let claimed = false;
  const key = (request: string | { url: string }) => typeof request === 'string' ? request : new URL(request.url).pathname;
  const store = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  runInNewContext(artEnabled ? source : source.replace("const ART_CACHE = ART_CACHE_PREFIX + 'v1';", 'const ART_CACHE = null;'), {
    URL, Response, console,
    self: {
      location: { origin },
      addEventListener: (name: string, callback: unknown) => listeners.set(name, callback),
      clients: { claim: async () => { claimed = true; } },
    },
    caches: {
      async keys() { return [...stores.keys()]; },
      async delete(name: string) { return stores.delete(name); },
      async open(name: string) {
        return {
          async match(request: string) { return store(name).get(key(request))?.clone(); },
          async put(request: string, response: Response) { store(name).set(key(request), response); },
        };
      },
    },
    async fetch(request: { url: string }, options?: RequestInit) {
      network.push({ path: key(request), cache: options?.cache });
      return next();
    },
  });
  return {
    stores, store, network,
    respond(fn: typeof next) { next = fn; },
    get claimed() { return claimed; },
    activate() {
      let done: Promise<void> | undefined;
      listeners.get('activate')({ waitUntil: (p: Promise<void>) => { done = p; } });
      return done;
    },
    request(path: string, { method = 'GET', mode = 'same-origin', headers = {} } = {}) {
      let result: Promise<Response> | undefined;
      listeners.get('fetch')({
        request: { url: new URL(path, origin).href, method, mode, headers: new Headers(headers) },
        respondWith: (p: Promise<Response>) => { result = p; },
      });
      return result;
    },
  };
}

test('same-origin GET art populates its own cache and hits it offline', async () => {
  const sw = worker();
  assert.equal(await (await sw.request(art))!.text(), 'payload');
  assert.equal(sw.store(artCache).size, 1);
  assert.equal(sw.stores.has(shellCache), false);
  sw.respond(() => { throw new Error('offline'); });
  assert.equal(await (await sw.request(art))!.text(), 'payload');
  assert.equal(sw.network.length, 1);
});

test('unsuitable art responses never populate the cache', async () => {
  const sw = worker();
  for (const response of [
    reply(404), reply(500), reply(200, { redirected: true }),
    reply(200, { type: 'opaque' }), reply(206),
    reply(200, { headers: new Headers({ 'content-range': 'bytes 0-6/20' }) }),
    reply(200, { headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }) }),
  ]) {
    sw.respond(() => response);
    assert.equal(await sw.request(art), response);
    assert.equal(sw.store(artCache).size, 0);
  }
});

test('art cache excludes navigations, range requests, other origins and methods', async () => {
  const sw = worker();
  await sw.request(art);
  await sw.request(art, { mode: 'navigate' });
  await sw.request(art, { headers: { range: 'bytes=0-1' } });
  await sw.request('/content/help.html');
  assert.equal(sw.request(art, { method: 'POST' }), undefined);
  assert.equal(sw.request('https://elsewhere.test' + art), undefined);
  assert.deepEqual(sw.network.slice(1).map(r => r.cache), ['no-store', 'no-store', 'no-store']);
});

test('API and table routes stay on the network and app navigation keeps the offline shell', async () => {
  const sw = worker();
  for (const path of ['/dls', '/accounts/guest/login/', '/bf/gme/action.php', '/mst/a', '/data/index.json', '/content']) {
    sw.store(artCache).set(path, new Response('stale'));
    assert.equal(await (await sw.request(path))!.text(), 'payload');
    assert.deepEqual(sw.network.at(-1), { path, cache: 'no-store' });
  }
  sw.store(shellCache).set('/index.html', new Response('shell'));
  sw.respond(() => { throw new Error('offline'); });
  assert.equal(await (await sw.request('/', { mode: 'navigate' }))!.text(), 'shell');
  assert.equal(sw.request('/file.html'), undefined);
});

test('activation removes retired caches and disabling art retires the active art cache', async () => {
  for (const artEnabled of [true, false]) {
    const sw = worker({ artEnabled });
    for (const name of [artCache, shellCache, 'bf-content-art-v0', 'bf-app-shell-v0', 'other']) sw.store(name);
    await sw.activate();
    assert.deepEqual([...sw.stores.keys()], artEnabled ? [artCache, shellCache, 'other'] : [shellCache, 'other']);
    assert.equal(sw.claimed, true);
    if (!artEnabled) {
      await sw.request(art);
      assert.equal(sw.network.at(-1)?.cache, 'no-store');
    }
  }
});
