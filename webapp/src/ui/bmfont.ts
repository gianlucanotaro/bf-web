// AngelCode BMFont (.fnt text format) number fonts from the APK (num16_font, num32_font, ...).
// Rendered into a <canvas> at the art's 2x resolution and shown at half size.
interface Glyph { x: number; y: number; w: number; h: number; xo: number; yo: number; adv: number }
interface Font { glyphs: Map<number, Glyph>; image: HTMLImageElement; lineHeight: number }

const fonts = new Map<string, Promise<Font>>();

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(url)); i.src = url; });
}

export function loadFont(name: string): Promise<Font> {
  let p = fonts.get(name);
  if (!p) {
    p = (async () => {
      const text = await (await fetch(`/apk/${name}.fnt`)).text();
      const glyphs = new Map<number, Glyph>();
      let file = `${name}.png`;
      let lineHeight = 0;
      for (const line of text.split(/\r?\n/)) {
        const kv = Object.fromEntries([...line.matchAll(/(\w+)=("[^"]*"|\S+)/g)].map((m) => [m[1], m[2]!.replace(/"/g, '')]));
        if (line.startsWith('page ')) file = kv.file ?? file;
        if (line.startsWith('common ')) lineHeight = Number(kv.lineHeight ?? 0);
        if (line.startsWith('char ')) {
          glyphs.set(Number(kv.id), { x: +kv.x!, y: +kv.y!, w: +kv.width!, h: +kv.height!, xo: +(kv.xoffset ?? 0), yo: +(kv.yoffset ?? 0), adv: +kv.xadvance! });
          lineHeight = Math.max(lineHeight, +kv.height! + +(kv.yoffset ?? 0));
        }
      }
      return { glyphs, image: await loadImg(`/apk/${file}`), lineHeight };
    })();
    fonts.set(name, p);
  }
  return p;
}

export type Align = 'left' | 'right' | 'center';

/** A canvas showing `text` in the bitmap font, positioned in stage px (box x,y,w,h; vertically centred). */
export function bmText(parent: HTMLElement, fontName: string, text: string, box: { x: number; y: number; w: number; h: number }, align: Align = 'left', scale = 0.5): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.style.position = 'absolute';
  parent.appendChild(c);
  loadFont(fontName).then((f) => {
    const chars = [...text].map((ch) => f.glyphs.get(ch.charCodeAt(0)));
    const width = chars.reduce((s, g) => s + (g?.adv ?? 8), 0);
    c.width = Math.max(1, width);
    c.height = Math.max(1, f.lineHeight);
    const g = c.getContext('2d')!;
    let x = 0;
    for (const gl of chars) {
      if (gl) g.drawImage(f.image, gl.x, gl.y, gl.w, gl.h, x + gl.xo, gl.yo, gl.w, gl.h);
      x += gl?.adv ?? 8;
    }
    const w = width * scale;
    const h = f.lineHeight * scale;
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const left = align === 'left' ? box.x : align === 'right' ? box.x + box.w - w : box.x + (box.w - w) / 2;
    c.style.left = `${left}px`;
    c.style.top = `${box.y + (box.h - h) / 2}px`;
  }).catch((e) => console.warn('font', fontName, e));
  return c;
}
