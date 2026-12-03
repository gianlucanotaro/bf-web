import type { AssetLease, AssetLoader, AssetRef } from '../ui/scene.ts';

/**
 * Asset URLs and cached loaders.
 *
 * Game files are served same-origin under /content/... (Vite proxies them to the
 * game server in dev; Caddy in production). The server maps /content/<path> to
 * <document_root>/content/<path> and answers 404 for missing files, so loaders
 * below try candidates in order. (It also has a by-name fallback under
 * /content/_dlcbundle/<file> for sam effects; unit files don't need it.)
 */

export const contentUrl = (path: string) => `/content/${path.replace(/^\/+/, '')}`;
export const bundleUrls = (name: string) => [contentUrl(`_dlcbundle/${name}`), `/apk/${name}`] as const;

const CONTENT = '/content';

export const unitPaths = {
  sheet: (id: string, suffix = '') => `${CONTENT}/unit/img/unit_anime_${id}${suffix}.png`,
  cgg: (id: string) => `${CONTENT}/unit/cgg/unit_cgg_${id}.csv`,
  cgs: (file: string) => `${CONTENT}/unit/cgs/${file}`,
  cgsByName: (kind: string, id: string) => `${CONTENT}/unit/cgs/unit_${kind}_cgs_${id}.csv`,
  /** Battle portrait, full illustration, thumbnail. */
  battle: (id: string) => `${CONTENT}/unit/img/unit_ills_battle_${id}.png`,
  full: (id: string, suffix = '') => `${CONTENT}/unit/img/unit_ills_full_${id}${suffix}.png`,
  thumb: (id: string) => `${CONTENT}/unit/img/unit_ills_thum_${id}.png`,
};

export class AssetMissing extends Error {
  readonly urls: string[];
  constructor(urls: string[]) {
    super(`asset not found: ${urls.join(' | ')}`);
    this.name = 'AssetMissing';
    this.urls = urls;
  }
}

type AssetValue = HTMLImageElement | string | ArrayBuffer;
interface Entry {
  controller: AbortController;
  promise: Promise<AssetValue>;
  users: number;
  pins: number;
  ready: boolean;
  bytes: number;
}

function decodeImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const image = new Image();
  image.decoding = 'async';
  const abort = () => image.removeAttribute('src');
  signal.addEventListener('abort', abort, { once: true });
  image.src = url;
  return image.decode().then(() => image).finally(() => signal.removeEventListener('abort', abort));
}

export function createAssetLoader({
  fetcher = globalThis.fetch,
  decode = decodeImage,
  imageBudget = 64 * 1024 * 1024,
} = {}) {
  const entries = new Map<string, Entry>();
  let decodedBytes = 0;

  function evict() {
    if (decodedBytes <= imageBudget) return;
    for (const [key, entry] of entries) {
      if (!entry.bytes || entry.pins || entry.users) continue;
      entries.delete(key);
      decodedBytes -= entry.bytes;
      if (decodedBytes <= imageBudget) break;
    }
  }

  async function read(kind: string, url: string, signal: AbortSignal): Promise<AssetValue> {
    signal.throwIfAborted();
    if (kind === 'image') return decode(url, signal);
    const response = await fetcher(url, { signal });
    const type = response.headers.get('content-type') ?? '';
    if (response.status === 404 || type.toLowerCase().includes('text/html')) throw new AssetMissing([url]);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    if (kind !== 'text') return response.arrayBuffer();
    const text = await response.text();
    if (/^\s*<(?:!doctype\s+html|html[\s>])/i.test(text)) throw new AssetMissing([url]);
    return text;
  }

  async function acquire(kind: string, url: string, pins?: Set<Entry>, signal?: AbortSignal): Promise<AssetValue> {
    signal?.throwIfAborted();
    const key = `${kind}:${url}`;
    let entry = entries.get(key);
    if (!entry) {
      const controller = new AbortController();
      const created: Entry = { controller, users: 0, pins: 0, ready: false, bytes: 0,
        promise: read(kind, url, controller.signal).then(value => {
          controller.signal.throwIfAborted();
          created.ready = true;
          if (typeof value === 'object' && 'naturalWidth' in value) {
            created.bytes = value.naturalWidth * value.naturalHeight * 4;
            decodedBytes += created.bytes;
          }
          return value;
        }).catch(error => {
          if (entries.get(key) === created) entries.delete(key);
          throw error;
        }),
      };
      entry = created;
    }
    entries.delete(key);
    entries.set(key, entry);
    if (pins && !pins.has(entry)) {
      pins.add(entry);
      entry.pins++;
    }
    entry.users++;
    let abort: (() => void) | undefined;
    try {
      if (!signal) return await entry.promise;
      const cancelled = new Promise<never>((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
      });
      return await Promise.race([entry.promise, cancelled]);
    } finally {
      if (abort) signal?.removeEventListener('abort', abort);
      entry.users--;
      if (!entry.users && !entry.ready && entries.get(key) === entry) {
        entries.delete(key);
        entry.controller.abort();
      }
      evict();
    }
  }

  function access(pins?: Set<Entry>, signal?: AbortSignal) {
    return {
      image: (url: string) => acquire('image', url, pins, signal) as Promise<HTMLImageElement>,
      text: (url: string) => acquire('text', url, pins, signal) as Promise<string>,
      binary: (url: string) => acquire('binary', url, pins, signal) as Promise<ArrayBuffer>,
    };
  }

  function scope(signal: AbortSignal) {
    const controller = new AbortController();
    const pins = new Set<Entry>();
    function release() {
      signal.removeEventListener('abort', release);
      controller.abort(signal.aborted ? signal.reason : undefined);
      for (const entry of pins) entry.pins--;
      pins.clear();
      evict();
    }
    if (signal.aborted) release();
    else signal.addEventListener('abort', release, { once: true });
    return {
      ...access(pins, controller.signal),
      release,
      async load(refs: readonly AssetRef[]) {
        await Promise.all(refs.map(async ({ kind, url, fallback, optional }) => {
          const urls = [url, ...(fallback ?? [])];
          let failure: unknown;
          for (const candidate of urls) {
            try {
              await acquire(kind === 'audio' ? 'binary' : kind, candidate, pins, controller.signal);
              return;
            } catch (error) {
              controller.signal.throwIfAborted();
              failure = error;
            }
          }
          if (!optional) throw failure;
        }));
      },
    };
  }

  const loader = {
    ...access(),
    scope,
    async preload(refs: readonly AssetRef[], signal: AbortSignal): Promise<AssetLease> {
      const lease = scope(signal);
      try {
        signal.throwIfAborted();
        await lease.load(refs);
        signal.throwIfAborted();
        return lease;
      } catch (error) {
        lease.release();
        throw error;
      }
    },
  } satisfies AssetLoader & { scope: typeof scope };
  return loader;
}

export const assets = createAssetLoader();
type AssetAccess = Pick<AssetLoader, 'image' | 'text'>;

/** Fetch text with the legacy missing-file sentinel. */
export async function fetchText(url: string, loader: AssetAccess = assets): Promise<string | null> {
  try { return await loader.text(url); }
  catch (error) {
    if (error instanceof AssetMissing) return null;
    throw error;
  }
}

/** Load an image with the legacy missing-file sentinel. */
export async function loadImage(url: string, loader: AssetAccess = assets): Promise<HTMLImageElement | null> {
  try { return await loader.image(url); }
  catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    return null;
  }
}

export async function firstText(urls: string[], loader: AssetAccess = assets): Promise<{ url: string; text: string }> {
  for (const url of urls) {
    const text = await fetchText(url, loader);
    if (text !== null) return { url, text };
  }
  throw new AssetMissing(urls);
}

/**
 * Sprite sheets for a unit, in pageId order. Single-sheet units use
 * unit_anime_<id>.png; large units are split into _L (page 0) and _U (page 1),
 * matching BFFrameAnimator-js' sample input order. Some units only have _U.
 */
export async function loadUnitSheets(id: string, loader: AssetAccess = assets): Promise<HTMLImageElement[]> {
  const plain = await loadImage(unitPaths.sheet(id), loader);
  if (plain) return [plain];
  const [l, u] = await Promise.all([loadImage(unitPaths.sheet(id, '_L'), loader), loadImage(unitPaths.sheet(id, '_U'), loader)]);
  const sheets = [l, u].filter((s): s is HTMLImageElement => s !== null);
  if (!sheets.length) {
    throw new AssetMissing([unitPaths.sheet(id), unitPaths.sheet(id, '_L'), unitPaths.sheet(id, '_U')]);
  }
  return sheets;
}

/**
 * Candidate ids whose cgg/cgs a unit may borrow, most specific first.
 * - the id named by its F_UNIT_CGS_MST files (e.g. 10202 uses 60132's files);
 * - the unit itself;
 * - for 8-digit ids (evolution stage in the last digit, e.g. 10101905), stage 1
 *   (10101901), which is where those families keep their single cgg/cgs set.
 */
export function animationIdCandidates(unitId: string, manifestId?: string | null): string[] {
  const ids = [manifestId, unitId];
  if (unitId.length === 8) ids.push(unitId.slice(0, -1) + '1');
  return [...new Set(ids.filter((v): v is string => !!v))];
}
