import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserBack, createRouter, type RouterHost } from '../src/ui/router.ts';
import type { AssetLease, Scene, SceneContext } from '../src/ui/scene.ts';

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function harness(options: Partial<Omit<Parameters<typeof createRouter>[0], 'host'>> = {}) {
  let active: HTMLElement | undefined;
  let overlay: 'loading' | 'failed' | undefined;
  let failure: unknown;
  let retry!: () => void;
  let browserBack!: () => Promise<void>;
  const roots = new Map<HTMLElement, { label: string; top: number }>();
  const transitions: [HTMLElement | undefined, HTMLElement][] = [];
  const removed: HTMLElement[] = [];
  const host: RouterHost = {
    createRoot() {
      const root = {} as HTMLElement;
      roots.set(root, { label: '', top: 0 });
      return root;
    },
    removeRoot(root) {
      assert(roots.delete(root), 'each root is removed once');
      removed.push(root);
    },
    showRoot(root) { active = root; },
    saveScroll: root => [{ index: 0, left: 0, top: roots.get(root)!.top }],
    restoreScroll(root, positions) { roots.get(root)!.top = positions[0]?.top ?? 0; },
    loading() { overlay = 'loading'; },
    failed(error, onRetry) { overlay = 'failed'; failure = error; retry = onRetry; },
    clearOverlay() { overlay = undefined; },
  };
  const router = createRouter({
    host,
    history: { onBack(handler) { browserBack = handler; } },
    transition(previous, next) {
      assert.equal(active, previous);
      assert.equal(overlay, 'loading');
      transitions.push([previous, next]);
    },
    ...options,
  });

  function scene(label: string, overrides: Partial<Scene> = {}): () => Scene {
    return () => ({
      assets: [],
      ...overrides,
      mount(ctx) {
        roots.get(ctx.root)!.label = label;
        return overrides.mount?.(ctx);
      },
    });
  }

  return {
    router, scene, roots, removed, transitions,
    get active() { return active!; },
    get visible() { return roots.get(active!)!; },
    get overlay() { return overlay; },
    get failure() { return failure; },
    retry: () => retry(),
    browserBack: () => browserBack(),
  };
}

test('push disposes the outgoing mount and pop remounts its factory with selection and scroll', async () => {
  const h = harness();
  let selection = 'first';
  let unmounted = 0;
  const parent = () => h.scene(selection, { unmount() { unmounted++; } })();
  await h.router.reset(parent);
  const first = h.active;
  h.visible.top = 72;
  selection = 'second';
  await h.router.push(h.scene('child'));
  const child = h.active;
  assert.equal(h.visible.label, 'child');
  assert.deepEqual(h.removed, [first]);
  assert.equal(unmounted, 1);
  await h.router.pop();
  assert.deepEqual(h.visible, { label: 'second', top: 72 });
  assert.deepEqual(h.removed, [first, child]);
  assert.deepEqual(h.transitions.map(([from]) => from), [undefined, first, child]);
  assert.notEqual(h.active, first);
});

test('root Back and pop preserve the only mounted scene', async () => {
  const h = harness();
  let checked = 0;
  await h.router.push(h.scene('root', { onBack() { checked++; return true; } }));
  const root = h.active;
  await h.router.back();
  await h.browserBack();
  await h.router.pop();
  assert.equal(checked, 2);
  assert.equal(h.active, root);
  assert.deepEqual(h.removed, []);
});

test('async veto preserves the scene and later Back can pop it', async () => {
  const h = harness();
  let guard = deferred<boolean>();
  await h.router.reset(h.scene('root'));
  await h.router.push(h.scene('child', { onBack: () => guard.promise }));
  const child = h.active;
  const back = h.router.back();
  guard.resolve(false);
  await back;
  assert.equal(h.active, child);
  assert.equal(h.roots.size, 1);
  guard = deferred<boolean>();
  const allowed = h.router.back();
  guard.resolve(true);
  await allowed;
  assert.equal(h.visible.label, 'root');
});

test('replace retains the parent and reset clears the entire stack', async () => {
  const h = harness();
  await h.router.reset(h.scene('root'));
  await h.router.push(h.scene('child'));
  await h.router.replace(h.scene('replacement'));
  assert.equal(h.visible.label, 'replacement');
  await h.router.pop();
  assert.equal(h.visible.label, 'root');
  await h.router.push(h.scene('child'));
  await h.router.reset(h.scene('new root'));
  await h.router.back();
  assert.equal(h.visible.label, 'new root');
  assert.equal(h.roots.size, 1);
});

test('a footer reset can seed Home beneath Units without mounting the discarded stack', async () => {
  const h = harness();
  await h.router.reset(h.scene('old Home'));
  await h.router.push(h.scene('placeholder'));
  await h.router.reset(h.scene('Units'), h.scene('Home'));
  assert.equal(h.visible.label, 'Units');
  await h.router.back();
  assert.equal(h.visible.label, 'Home');
  await h.router.back();
  assert.equal(h.visible.label, 'Home');
  assert.equal(h.roots.size, 1);
});

test('failure keeps the previous scene intact and Retry repeats the attempted push', async () => {
  const h = harness();
  let unmounts = 0;
  const committed = deferred();
  await h.router.reset(h.scene('root', { unmount() { unmounts++; committed.resolve(); } }));
  const previous = h.active;
  h.visible.top = 18;
  const failure = new Error('mount failed');
  let attempts = 0;
  await h.router.push(h.scene('child', {
    mount() { if (++attempts === 1) throw failure; },
  }));
  assert.equal(h.overlay, 'failed');
  assert.equal(h.failure, failure);
  assert.equal(h.active, previous);
  assert.equal(h.visible.top, 18);
  assert.equal(unmounts, 0);
  assert.equal(h.roots.size, 1);
  h.retry();
  await committed.promise;
  assert.equal(attempts, 2);
  assert.equal(unmounts, 1);
  assert.equal(h.visible.label, 'child');
  await h.router.pop();
  assert.equal(h.visible.label, 'root');
});

test('rapid navigation aborts a stale mount, disposes its root and ignores late completion', async () => {
  const h = harness();
  const waiting = deferred();
  const started = deferred<SceneContext>();
  let cleanup = 0;
  let unmount = 0;
  await h.router.reset(h.scene('root'));
  const stale = h.router.push(h.scene('stale', {
    unmount() { unmount++; },
    async mount(ctx) {
      ctx.onDispose(() => cleanup++);
      started.resolve(ctx);
      await waiting.promise;
      ctx.onDispose(() => cleanup++);
      throw new Error('late failure');
    },
  }));
  const ctx = await started.promise;
  await h.router.push(h.scene('winner'));
  await stale;
  assert(ctx.signal.aborted);
  assert(h.removed.includes(ctx.root));
  assert.equal(unmount, 1);
  assert.equal(cleanup, 1);
  waiting.resolve();
  await waiting.promise;
  assert.equal(cleanup, 2);
  assert.equal(h.overlay, undefined);
  assert.equal(h.visible.label, 'winner');
  await h.router.pop();
  assert.equal(h.visible.label, 'root');
});

test('an aborted preload releases a late lease without mounting its scene', async () => {
  const loading = deferred<AssetLease>();
  const started = deferred<AbortSignal>();
  let releases = 0;
  let mounted = false;
  const h = harness({
    assets: {
      preload(_refs, signal) {
        started.resolve(signal);
        return loading.promise;
      },
    },
  });
  const stale = h.router.push(h.scene('stale', {
    assets: [{ url: '/example', kind: 'image' }],
    mount() { mounted = true; },
  }));
  const signal = await started.promise;
  await h.router.reset(h.scene('winner'));
  await stale;
  assert(signal.aborted);
  loading.resolve({ release() { releases++; } });
  await loading.promise;
  assert.equal(releases, 1);
  assert.equal(mounted, false);
  assert.equal(h.roots.size, 1);
});

test('a failed injected transition leaves the committed scene intact', async () => {
  const failure = new Error('transition failed');
  let calls = 0;
  const h = harness({ transition() { if (++calls === 2) throw failure; } });
  await h.router.reset(h.scene('root'));
  const root = h.active;
  await h.router.replace(h.scene('next'));
  assert.equal(h.failure, failure);
  assert.equal(h.active, root);
  assert.equal(h.roots.size, 1);
});

test('browser Back and Escape use the scene guard and browser history is rearmed on veto', async () => {
  const events = new EventTarget();
  const history = {
    state: null as unknown,
    pushes: 0,
    pushState(state: unknown) { this.state = state; this.pushes++; },
  };
  const h = harness({
    history: browserBack({ history, addEventListener: events.addEventListener.bind(events) } as unknown as Window),
  });
  let allow = false;
  let checks = 0;
  await h.router.reset(h.scene('root'));
  await h.router.push(h.scene('child', { onBack() { checks++; return allow; } }));
  const back = () => {
    history.state = null;
    events.dispatchEvent(Object.assign(new Event('popstate'), { state: history.state }));
  };
  const escape = () => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' });
    events.dispatchEvent(event);
    assert(event.defaultPrevented);
  };
  back();
  await h.router.back();
  assert.equal(history.pushes, 2);
  assert.equal(h.visible.label, 'child');
  escape();
  await h.router.back();
  assert.equal(h.visible.label, 'child');
  assert.equal(checks, 2);
  allow = true;
  back();
  await h.router.back();
  assert.equal(history.pushes, 3);
  assert.equal(checks, 3);
  assert.equal(h.visible.label, 'root');
});
