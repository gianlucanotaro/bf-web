import { assets } from '../gfx/assets.ts';
import { el } from './stage.ts';
import type { AssetLoader, Router, Scene } from './scene.ts';

type Factory = () => Scene;
type ScrollPosition = { index: number; left: number; top: number };

interface Entry {
  // A factory can close over route-local selection for the next mount.
  factory: Factory;
  scroll: ScrollPosition[];
}

interface Mounted {
  scene: Scene;
  root: HTMLElement;
  dispose(): void;
}

export interface RouterHost {
  createRoot(): HTMLElement;
  removeRoot(root: HTMLElement): void;
  showRoot(root: HTMLElement): void;
  saveScroll(root: HTMLElement): ScrollPosition[];
  restoreScroll(root: HTMLElement, scroll: readonly ScrollPosition[]): void;
  loading(): void;
  failed(error: unknown, retry: () => void): void;
  clearOverlay(): void;
}

interface RouterOptions {
  host: RouterHost;
  history: { onBack(handler: () => Promise<void>): void };
  transition(previous: HTMLElement | undefined, next: HTMLElement, signal: AbortSignal): void | Promise<void>;
  assets?: Pick<AssetLoader, 'preload'>;
}

// Let a superseded navigation settle even if its scene ignores cancellation.
function untilAborted<T>(work: T | Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(work).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
  });
}

export function createRouter({ host, history, transition, assets }: RouterOptions): Router {
  let stack: Entry[] = [];
  let current: Mounted | undefined;
  let pending: { cancel(): void } | undefined;
  let revision = 0;
  let guard: { revision: number; result: Promise<void> } | undefined;

  async function navigate(next: Entry[], saveOutgoing = false): Promise<void> {
    const entry = next.at(-1)!;
    const previous = current;
    const outgoing = stack.at(-1);
    const id = ++revision;
    const controller = new AbortController();
    const { signal } = controller;
    const cleanups: (() => void)[] = [];
    let root: HTMLElement | undefined;
    let scene: Scene | undefined;
    let mounting = false;

    function cleanup(fn: () => void) {
      try {
        fn();
      } catch (error) {
        console.error('Scene cleanup failed', error);
      }
    }

    function onDispose(fn: () => void) {
      if (signal.aborted) cleanup(fn);
      else cleanups.push(fn);
    }

    function dispose() {
      if (signal.aborted) return;
      controller.abort();
      if (mounting) cleanup(() => scene?.unmount?.());
      for (const fn of cleanups.splice(0).reverse()) cleanup(fn);
      if (root) host.removeRoot(root);
    }

    const stale = pending;
    pending = { cancel: dispose };
    stale?.cancel();
    if (signal.aborted) return;
    host.loading();
    try {
      scene = entry.factory();
      signal.throwIfAborted();
      root = host.createRoot();
      if (assets && scene.assets.length) {
        await untilAborted(assets.preload(scene.assets, signal).then(lease => {
          onDispose(() => lease.release());
        }), signal);
        signal.throwIfAborted();
      }
      mounting = true;
      await untilAborted(scene.mount({ root, signal, router, onDispose }), signal);
      signal.throwIfAborted();
      host.restoreScroll(root, entry.scroll);
      await untilAborted(transition(previous?.root, root, signal), signal);
      signal.throwIfAborted();
      if (saveOutgoing && previous && outgoing) outgoing.scroll = host.saveScroll(previous.root);
      host.showRoot(root);
    } catch (error) {
      dispose();
      if (revision === id) {
        pending = undefined;
        host.failed(error, () => {
          if (revision === id) void navigate(next, saveOutgoing);
        });
      }
      return;
    }

    stack = next;
    current = { scene, root, dispose };
    pending = undefined;
    host.clearOverlay();
    previous?.dispose();
  }

  const entry = (factory: Factory): Entry => ({ factory, scroll: [] });
  const router: Router = {
    push: factory => navigate([...stack, entry(factory)], true),
    replace: factory => navigate([...stack.slice(0, -1), entry(factory)]),
    reset: (factory, parent) => navigate(parent ? [entry(parent), entry(factory)] : [entry(factory)]),
    pop: () => stack.length > 1 ? navigate(stack.slice(0, -1)) : Promise.resolve(),
    back() {
      if (!current) return Promise.resolve();
      const id = revision;
      if (guard?.revision === id) return guard.result;
      const scene = current.scene;
      const result = Promise.resolve().then(async () => {
        if (revision !== id) return;
        let allowed: boolean | undefined;
        try {
          allowed = await scene.onBack?.();
        } catch (error) {
          if (revision === id && !pending) host.failed(error, () => {
            if (revision === id) void router.back();
          });
          return;
        }
        if (revision === id && current?.scene === scene && allowed !== false) await router.pop();
      }).finally(() => {
        if (guard?.result === result) guard = undefined;
      });
      guard = { revision: id, result };
      return result;
    },
  };
  history.onBack(router.back);
  return router;
}

export interface Screen {
  mount(root: HTMLElement): void | Promise<void>;
  unmount?(): void;
}

let legacyRouter: Router;
let stage: HTMLElement;
let legacyError: HTMLElement | undefined;

export function browserBack(browser: Pick<Window, 'history' | 'addEventListener'>): RouterOptions['history'] {
  return {
    onBack(handler) {
      // A single same-document entry lets the router own stack depth and handle vetoes.
      const marker = 'bfRouter';
      const arm = () => browser.history.pushState({ [marker]: true }, '');
      if (browser.history.state?.[marker] !== true) arm();
      browser.addEventListener('popstate', event => {
        if (event.state?.[marker] === true) return;
        arm();
        void handler();
      });
      browser.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
        event.preventDefault();
        void handler();
      });
    },
  };
}

export function initRouter(root: HTMLElement): Router {
  stage = root;
  let overlay: HTMLElement | undefined;
  function clearOverlay() {
    overlay?.remove();
    overlay = undefined;
  }
  legacyRouter = createRouter({
    host: {
      createRoot() {
        const sceneRoot = el('div', { inset: '0', zIndex: '0', visibility: 'hidden' }, stage);
        sceneRoot.inert = true;
        return sceneRoot;
      },
      removeRoot: root => root.remove(),
      showRoot(root) {
        root.style.visibility = '';
        root.inert = false;
      },
      saveScroll(root) {
        return [root, ...root.querySelectorAll('*')].flatMap(({ scrollLeft, scrollTop }, index) =>
          scrollLeft || scrollTop ? [{ index, left: scrollLeft, top: scrollTop }] : []);
      },
      restoreScroll(root, positions) {
        const elements = [root, ...root.querySelectorAll('*')];
        for (const { index, left, top } of positions) elements[index]?.scrollTo(left, top);
      },
      loading() {
        legacyError?.remove();
        clearOverlay();
        overlay = el('div', {
          inset: '0', zIndex: '1', background: 'rgba(0, 0, 0, 0.55)',
          display: 'grid', placeItems: 'center', fontSize: '14px',
        }, stage);
        overlay.setAttribute('role', 'status');
        overlay.textContent = 'Loading…';
      },
      failed(error, retry) {
        clearOverlay();
        overlay = errorBox(error, retry);
      },
      clearOverlay,
    },
    assets,
    history: browserBack(window),
    transition() {},
  });
  return legacyRouter;
}

/** Adapter: run a legacy Screen as a Scene (until its own scene module exists). */
export function legacyScene(screen: () => Screen): () => Scene {
  return () => {
    const s = screen();
    return { assets: [], mount: ({ root }) => s.mount(root), unmount: () => s.unmount?.() };
  };
}

export function go(screen: Screen): Promise<void> {
  return legacyRouter.replace(legacyScene(() => screen));
}

/** The browser's stack router, for legacy screens that push ported scenes. */
export function stackRouter(): Router {
  return legacyRouter;
}

function errorBox(error: unknown, retry: () => void): HTMLElement {
  const box = el('div', { zIndex: '2' }, stage);
  box.className = 'error-box';
  box.textContent = error instanceof Error ? error.message : String(error);
  const button = document.createElement('button');
  button.textContent = 'Retry';
  button.onclick = retry;
  box.appendChild(button);
  return box;
}

export function showError(error: unknown) {
  legacyError?.remove();
  legacyError = errorBox(error, () => location.reload());
}
