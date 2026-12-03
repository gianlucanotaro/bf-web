// Original bitmap number fonts drawn straight onto the battle canvas (AngelCode .fnt text format).
//  - battle_damage_font: damage pop-ups (BattleUnit damage numbers)
//  - battle_recover_font: heal pop-ups (same glyph grid as the damage font, green; it ships no .fnt)
//  - battle_ui_font01: unit HP in the panel ('0'-'9', 'X', '/')
//  - battle_ui_font02: reward counters in the header ('0'-'9', '/')
import { bundleUrls, loadBundleImage, loadText } from './assets.ts';

interface Glyph { x: number; y: number; w: number; h: number; xo: number; yo: number; adv: number }
export interface BmFont { glyphs: Map<number, Glyph>; image: HTMLImageElement; lineHeight: number }

const fonts = new Map<string, Promise<BmFont>>();

function parseFnt(text: string) {
  const glyphs = new Map<number, Glyph>();
  let file = '';
  let lineHeight = 0;
  for (const line of text.split(/\r?\n/)) {
    const kv = Object.fromEntries([...line.matchAll(/(\w+)=("[^"]*"|\S+)/g)].map((m) => [m[1], m[2]!.replace(/"/g, '')]));
    if (line.startsWith('page ')) file = kv.file ?? file;
    if (line.startsWith('common ')) lineHeight = Number(kv.lineHeight ?? 0);
    if (line.startsWith('char ')) {
      const g = { x: +kv.x!, y: +kv.y!, w: +kv.width!, h: +kv.height!, xo: +(kv.xoffset ?? 0), yo: +(kv.yoffset ?? 0), adv: +kv.xadvance! };
      glyphs.set(Number(kv.id), g);
      lineHeight = Math.max(lineHeight, g.h + g.yo);
    }
  }
  return { glyphs, file, lineHeight };
}

/** Load a .fnt font. `imageName` overrides the page file (battle_recover_font reuses the damage grid). */
export function loadBmFont(name: string, imageName?: string): Promise<BmFont> {
  const key = `${name}:${imageName ?? ''}`;
  let p = fonts.get(key);
  if (!p) {
    p = (async () => {
      const f = parseFnt(await loadText(bundleUrls(`${name}.fnt`)));
      const image = await loadBundleImage(imageName ?? (f.file || `${name}.png`));
      return { glyphs: f.glyphs, image, lineHeight: f.lineHeight };
    })();
    fonts.set(key, p);
  }
  return p;
}

export function textWidth(f: BmFont, text: string): number {
  let w = 0;
  for (const ch of text) w += f.glyphs.get(ch.charCodeAt(0))?.adv ?? 0;
  return w;
}

/** Draw text with its top at y; `scale` 0.5 = art pixels to stage points. */
export function drawText(g: CanvasRenderingContext2D, f: BmFont, text: string, x: number, y: number, scale = 0.5, align: 'left' | 'center' | 'right' = 'left') {
  const w = textWidth(f, text) * scale;
  let cx = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  for (const ch of text) {
    const gl = f.glyphs.get(ch.charCodeAt(0));
    if (!gl) continue;
    g.drawImage(f.image, gl.x, gl.y, gl.w, gl.h, cx + gl.xo * scale, y + gl.yo * scale, gl.w * scale, gl.h * scale);
    cx += gl.adv * scale;
  }
}

/** A small <canvas> element showing bitmap text, re-rendered by set(). Sized in stage points. */
export class BmLabel {
  readonly canvas = document.createElement('canvas');
  private font?: BmFont;
  private text = '';
  constructor(parent: HTMLElement, private readonly box: { x: number; y: number; w: number; h: number }, fontP: Promise<BmFont>,
    private readonly align: 'left' | 'center' | 'right' = 'right', private readonly scale = 0.5) {
    const c = this.canvas;
    c.style.position = 'absolute';
    c.style.left = `${box.x}px`;
    c.style.top = `${box.y}px`;
    c.style.width = `${box.w}px`;
    c.style.height = `${box.h}px`;
    c.style.pointerEvents = 'none';
    c.width = Math.ceil(box.w * 2);
    c.height = Math.ceil(box.h * 2);
    parent.appendChild(c);
    fontP.then((f) => { this.font = f; this.draw(); }).catch((e) => console.warn('font', e));
  }
  set(text: string) {
    if (text === this.text) return;
    this.text = text;
    this.draw();
  }
  private draw() {
    const f = this.font;
    if (!f) return;
    const g = this.canvas.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, this.box.w, this.box.h);
    const h = f.lineHeight * this.scale;
    const x = this.align === 'left' ? 0 : this.align === 'right' ? this.box.w : this.box.w / 2;
    drawText(g, f, this.text, x, (this.box.h - h) / 2, this.scale, this.align);
  }
}
