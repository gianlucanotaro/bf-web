import assert from 'node:assert/strict';
import test from 'node:test';
import { createAssetLoader } from '../src/gfx/assets.ts';

const image = (url: string) => ({ src: url, naturalWidth: 2, naturalHeight: 2 }) as HTMLImageElement;
const ref = (url: string) => ({ kind: 'image' as const, url });
const live = () => new AbortController().signal;

test('preload and runtime callers share pending loads and decode each image once', async () => {
  let decodes = 0;
  let fetches = 0;
  const assets = createAssetLoader({
    async decode(url) { decodes++; return image(url); },
    async fetcher() { fetches++; return new Response('layout'); },
  });
  const preload = assets.preload([ref('/a'), { kind: 'text', url: '/layout' }], live());
  const [lease, a, b, text] = await Promise.all([
    preload, assets.image('/a'), assets.image('/a'), assets.text('/layout'),
  ]);
  lease.release();
  assert.equal(a, b);
  assert.equal(await assets.image('/a'), a);
  assert.equal(decodes, 1);
  assert.equal(fetches, 1);
  assert.equal(text, 'layout');
});

test('missing, HTML, and rejected loads can retry', async () => {
  const responses = [new Response('', { status: 404 }),
    new Response('<html>', { headers: { 'content-type': 'text/html' } }), new Response('ok')];
  let decodes = 0;
  const assets = createAssetLoader({
    async fetcher() { return responses.shift()!; },
    async decode(url) {
      if (++decodes === 1) throw new Error('broken');
      return image(url);
    },
  });
  await assert.rejects(assets.text('/layout'));
  await assert.rejects(assets.text('/layout'));
  assert.equal(await assets.text('/layout'), 'ok');
  await assert.rejects(assets.preload([ref('/a')], live()), /broken/);
  assert.equal((await assets.image('/a')).src, '/a');
});

test('a manifest can select a fallback and tolerate an optional miss', async () => {
  const fetched: string[] = [];
  const assets = createAssetLoader({
    async decode(url) {
      fetched.push(url);
      if (!url.startsWith('/apk/')) throw new Error('missing');
      return image(url);
    },
  });
  const lease = await assets.preload([
    { ...ref('/content/a'), fallback: ['/apk/a'] },
    { ...ref('/content/b'), optional: true },
  ], live());
  await assets.image('/apk/a');
  lease.release();
  assert.deepEqual(fetched, ['/content/a', '/content/b', '/apk/a']);
});

test('cancellation drops just the cancelled waiter while another consumer waits', async () => {
  let complete!: (value: HTMLImageElement) => void;
  let sharedSignal!: AbortSignal;
  const assets = createAssetLoader({
    decode(_url, signal) {
      sharedSignal = signal;
      return new Promise(resolve => { complete = resolve; });
    },
  });
  const cancel = new AbortController();
  const preload = assets.preload([ref('/a')], cancel.signal);
  const runtime = assets.image('/a');
  cancel.abort();
  await assert.rejects(preload, { name: 'AbortError' });
  assert.equal(sharedSignal.aborted, false);
  const loaded = image('/a');
  complete(loaded);
  assert.equal(await runtime, loaded);
});

test('cancelling the final waiter aborts work and permits an immediate retry', async () => {
  let requests = 0;
  let oldSignal: AbortSignal | undefined;
  let finishOld!: (response: Response) => void;
  const assets = createAssetLoader({
    async fetcher(_url, init) {
      if (++requests !== 1) return new Response('new');
      oldSignal = init?.signal ?? undefined;
      return new Promise(resolve => { finishOld = resolve; });
    },
  });
  const cancel = new AbortController();
  const preload = assets.preload([{ kind: 'text', url: '/a' }], cancel.signal);
  cancel.abort();
  await assert.rejects(preload, { name: 'AbortError' });
  assert.equal(oldSignal?.aborted, true);
  assert.equal(await assets.text('/a'), 'new');
  finishOld(new Response('old'));
  assert.equal(await assets.text('/a'), 'new');
  assert.equal(requests, 2);
});

test('pinned images survive pressure and unused images are evicted in LRU order', async () => {
  const assets = createAssetLoader({ imageBudget: 48, async decode(url) { return image(url); } });
  const controller = new AbortController();
  const lease = await assets.preload([ref('/pinned')], controller.signal);
  const pinned = await assets.image('/pinned');
  const old = await assets.image('/old');
  const recent = await assets.image('/recent');
  assert.equal(await assets.image('/old'), old);
  await assets.image('/new');
  assert.equal(await assets.image('/pinned'), pinned);
  assert.equal(await assets.image('/old'), old);
  assert.notEqual(await assets.image('/recent'), recent);

  controller.abort();
  lease.release();
  await assets.image('/another');
  assert.notEqual(await assets.image('/pinned'), pinned);
});
