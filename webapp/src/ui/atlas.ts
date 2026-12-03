// Cocos2d / TexturePacker "format 2" plist atlases (content/<screen>/<name>.plist + .png).
// Each frame is cut out once into an object URL, so screens can use plain <img>/CSS.
import { assets, contentUrl } from '../gfx/assets.ts';

interface Frame { x: number; y: number; w: number; h: number; rotated: boolean; srcW: number; srcH: number; ox: number; oy: number }
export interface Atlas { frames: Map<string, Frame>; image: HTMLImageElement }

const framesByPath = new Map<string, Map<string, Promise<string>>>();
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

async function loadAtlas(path: string): Promise<Atlas> {
  const [xml, image] = await Promise.all([
    assets.text(contentUrl(`${path}.plist`)),
    assets.image(contentUrl(`${path}.png`)),
  ]);
  return { frames: parsePlist(xml), image };
}

/** Object URL of one frame at its original (untrimmed) size. */
export async function frameUrl(path: string, frame: string): Promise<string> {
  let urls = framesByPath.get(path);
  if (!urls) framesByPath.set(path, urls = new Map());
  let u = urls.get(frame);
  if (!u) {
    u = (async () => {
      const atlas = await loadAtlas(path);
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
    urls.set(frame, u);
    const pending = urls;
    void u.catch(() => pending.delete(frame));
  }
  return u;
}
