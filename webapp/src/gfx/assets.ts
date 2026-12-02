/**
 * Asset URLs and cached loaders.
 *
 * Game files are served same-origin under /content/... (Vite proxies them to the
 * game server in dev; Caddy in production). The server maps /content/<path> to
 * <document_root>/content/<path> and answers 404 for missing files, so loaders
 * below try candidates in order. (It also has a by-name fallback under
 * /content/_dlcbundle/<file> for sam effects; unit files don't need it.)
 */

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

const textCache = new Map<string, Promise<string | null>>();
const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Fetch text; resolves null on 404 (cached either way). Other HTTP errors reject. */
export function fetchText(url: string): Promise<string | null> {
  let p = textCache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      const type = r.headers.get('content-type') ?? '';
      // A misrouted request (e.g. an SPA fallback) would return HTML; treat as missing.
      if (type.startsWith('text/html')) return null;
      return r.text();
    });
    p.catch(() => textCache.delete(url));
    textCache.set(url, p);
  }
  return p;
}

/** Load an image; resolves null if it fails to load (cached). */
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  let p = imageCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

/** First candidate URL whose text exists. */
export async function firstText(urls: string[]): Promise<{ url: string; text: string }> {
  for (const url of urls) {
    const text = await fetchText(url);
    if (text !== null) return { url, text };
  }
  throw new AssetMissing(urls);
}

/**
 * Sprite sheets for a unit, in pageId order. Single-sheet units use
 * unit_anime_<id>.png; large units are split into _L (page 0) and _U (page 1),
 * matching BFFrameAnimator-js' sample input order. Some units only have _U.
 */
export async function loadUnitSheets(id: string): Promise<HTMLImageElement[]> {
  const plain = await loadImage(unitPaths.sheet(id));
  if (plain) return [plain];
  const [l, u] = await Promise.all([loadImage(unitPaths.sheet(id, '_L')), loadImage(unitPaths.sheet(id, '_U'))]);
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
