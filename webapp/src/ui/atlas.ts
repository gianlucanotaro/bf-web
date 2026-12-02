// Cocos2d / TexturePacker "format 2" plist atlases (content/<screen>/<name>.plist + .png).
// Each frame is cut out once into an object URL, so screens can use plain <img>/CSS.
import { contentUrl } from './paths.ts';

interface Frame { x: number; y: number; w: number; h: number; rotated: boolean; srcW: number; srcH: number; ox: number; oy: number }
export interface Atlas { frames: Map<string, Frame>; image: HTMLImageElement; urls: Map<string, Promise<string>> }

const atlases = new Map<string, Promise<Atlas>>();
const nums = (s: string) => (s.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

function parsePlist(xml: string): Map<string, Frame> {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const top = doc.querySelector('plist > dict');
  const frames = new Map<string, Frame>();
  if (!top) return frames;
  const kids = Array.from(top.children);
  const fi = kids.findIndex((k) => k.tagName === 'key' && k.textContent === 'frames');
  const framesDict = kids[fi + 1];
  if (!framesDict) return frames;
  const entries = Array.from(framesDict.children);
  for (let i = 0; i + 1 < entries.length; i += 2) {
    const name = entries[i]!.textContent ?? '';
    const props = Array.from(entries[i + 1]!.children);
    const get = (k: string) => {
      const idx = props.findIndex((p) => p.tagName === 'key' && p.textContent === k);
      return idx >= 0 ? props[idx + 1] : undefined;
    };
    const [x = 0, y = 0, w = 0, h = 0] = nums(get('frame')?.textContent ?? get('textureRect')?.textContent ?? '');
    const rotEl = get('rotated') ?? get('textureRotated');
    const [srcW = w, srcH = h] = nums(get('sourceSize')?.textContent ?? '');
    const [cx = 0, cy = 0] = nums(get('sourceColorRect')?.textContent ?? '');
    frames.set(name, { x, y, w, h, rotated: rotEl?.tagName === 'true', srcW, srcH, ox: cx, oy: cy });
  }
  return frames;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image ${url}`));
    img.src = url;
  });
}

/** Load content/<path>.plist + .png (path without extension, e.g. 'footer/footer_btn'). */
export function loadAtlas(path: string): Promise<Atlas> {
  let p = atlases.get(path);
  if (!p) {
    p = (async () => {
      const [xml, image] = await Promise.all([
        fetch(contentUrl(`${path}.plist`)).then((r) => {
          if (!r.ok) throw new Error(`atlas ${path}: HTTP ${r.status}`);
          return r.text();
        }),
        loadImage(contentUrl(`${path}.png`)),
      ]);
      return { frames: parsePlist(xml), image, urls: new Map() };
    })();
    atlases.set(path, p);
  }
  return p;
}

/** Object URL of one frame at its original (untrimmed) size. */
export async function frameUrl(path: string, frame: string): Promise<string> {
  const atlas = await loadAtlas(path);
  let u = atlas.urls.get(frame);
  if (!u) {
    u = (async () => {
      const f = atlas.frames.get(frame);
      if (!f) throw new Error(`atlas ${path} has no frame ${frame}`);
      const c = document.createElement('canvas');
      c.width = f.srcW;
      c.height = f.srcH;
      const g = c.getContext('2d')!;
      if (f.rotated) {
        // Rotated frames are stored 90° clockwise: w/h swapped in the sheet.
        g.save();
        g.translate(f.ox, f.oy + f.h);
        g.rotate(-Math.PI / 2);
        g.drawImage(atlas.image, f.x, f.y, f.h, f.w, 0, 0, f.h, f.w);
        g.restore();
      } else {
        g.drawImage(atlas.image, f.x, f.y, f.w, f.h, f.ox, f.oy, f.w, f.h);
      }
      const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
      return URL.createObjectURL(blob);
    })();
    atlas.urls.set(frame, u);
  }
  return u;
}
