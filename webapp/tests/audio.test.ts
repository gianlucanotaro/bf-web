import assert from 'node:assert/strict';
import test from 'node:test';
import { audioCatalog } from '../src/audio/catalog.ts';
import { createAudioPlayer } from '../src/audio/player.ts';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

function harness() {
  const calls: { url: string; loop: boolean; signal: AbortSignal }[] = [];
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
  };
  let reject = false;
  let blockUnlock = false;
  const backend = {
    async unlock() { if (blockUnlock) throw new Error('Activation required'); },
    async play(url: string, loop: boolean, signal: AbortSignal) {
      calls.push({ url, loop, signal });
      if (reject) throw new Error('Missing MP3');
      if (loop) await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
    },
  };
  const catalog = { bgm: async (key: string) => key, se: (key: string) => key };
  return {
    fresh: () => createAudioPlayer(backend, catalog, storage),
    calls,
    rejectPlayback: (value: boolean) => { reject = value; },
    blockUnlock: (value: boolean) => { blockUnlock = value; },
  };
}

test('audio starts muted, persists settings, and waits for unlock', async () => {
  const { fresh, calls } = harness();
  const player = fresh();
  assert.equal(player.isMuted(), true);
  player.setBgm('home');
  player.playSe('tap');
  await player.unlock();
  assert.equal(calls.length, 0);
  player.setMuted(false);
  await tick();
  assert.equal(calls.length, 1);
  const reloaded = fresh();
  assert.equal(reloaded.isMuted(), false);
  reloaded.setBgm('title');
  reloaded.playSe('tap');
  await tick();
  assert.equal(calls.length, 1);
  player.setMuted(true);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(fresh().isMuted(), true);
});

test('shared scene tracks keep one loop, changed tracks stop it, and SE plays once', async () => {
  const { fresh, calls } = harness();
  const player = fresh();
  player.setMuted(false);
  player.setBgm('home');
  await player.unlock();
  await tick();
  player.setBgm('home');
  player.playSe('tap');
  player.setBgm('battle');
  await tick();
  assert.deepEqual(calls.map(({ url, loop }) => [url, loop]), [
    ['home', true], ['tap', false], ['battle', true],
  ]);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[2].signal.aborted, false);
  player.setBgm();
  assert.equal(calls[2].signal.aborted, true);
});

test('late catalogue results cannot start stale audio', async () => {
  const played: string[] = [];
  let resolveOld!: (url: string) => void;
  const old = new Promise<string>(resolve => { resolveOld = resolve; });
  const player = createAudioPlayer({
    async unlock() {},
    async play(url) { played.push(url); },
  }, {
    bgm: key => key === 'old' ? old : Promise.resolve(key),
    se: () => undefined,
  }, { getItem: () => 'false', setItem() {} });
  player.setBgm('old');
  await player.unlock();
  player.setBgm('new');
  resolveOld('old');
  await tick();
  assert.deepEqual(played, ['new']);
});

test('rejected unlock and playback are contained and allow retry', async () => {
  const h = harness();
  const player = h.fresh();
  player.setMuted(false);
  player.setBgm('home');
  h.blockUnlock(true);
  await player.unlock();
  assert.equal(h.calls.length, 0);
  h.blockUnlock(false);
  h.rejectPlayback(true);
  await player.unlock();
  player.playSe('tap');
  await tick();
  h.rejectPlayback(false);
  player.setBgm('home');
  await tick();
  assert.equal(h.calls.filter(call => call.loop).length, 2);
  player.setMuted(true);
});

test('catalog resolves SoundMst files and mission music under /content/sound', async () => {
  const catalog = audioCatalog(async () => [
    { id: 1, file: 'Track 1.mp3' },
    { id: 2, file: '../outside.mp3' },
  ], async () => [{ id: 9, bgm_map: 'track 1.mp3' }]);
  assert.equal(await catalog.bgm('1'), '/content/sound/Track%201.mp3');
  assert.equal(await catalog.bgm('mission:9'), '/content/sound/Track%201.mp3');
  assert.equal(await catalog.bgm('2'), undefined);
  assert.equal(await catalog.bgm('mission:999'), undefined);
  assert.match(catalog.se('button') ?? '', /^\/content\/sound\/.+\.mp3$/);
  assert.match(catalog.se('spark') ?? '', /^\/content\/sound\/.+\.mp3$/);
  assert.equal(catalog.se('unknown'), undefined);
  const fallback = audioCatalog(async () => { throw new Error('Missing index entry'); }, async () => [], () => [
    { id: 3, file: 'Remote.mp3' },
  ]);
  assert.equal(await fallback.bgm('3'), '/content/sound/Remote.mp3');
  assert.equal(await fallback.bgm('built-in.mp3'), '/content/sound/built-in.mp3');
});
