// Plays an adventure script (story/script.ts) on a 320 x stageHeight layer: backgrounds and characters fade in and out, a message
// window types the text out and waits for a tap. PARAM semantics that are inferred from the scripts (not decoded from the binary):
// 1 defines an image alias, 2 shows it at x,y (top-left, 2x art halved) with a fade, 3 hides it, 5 moves it, 7 / 8 fade the screen
// to / from a colour, 33 / 51 BGM, 34 SE, 36 shake, 39 sets the speaker name; the other ids are accepted and ignored.
import { contentUrl } from '../gfx/assets.ts';
import { el } from '../ui/stage.ts';
import { PARAM_IDS, parseMessage, type Command, type Message } from './script.ts';

export interface StoryEnv {
  root: HTMLElement;
  signal: AbortSignal;
  height: number;
  handleName: string;
  setBgm?(file: string): void;
  playSe?(file: string): void;
}
interface Layer { el: HTMLImageElement; x: number; y: number }

const CPS = 25; // characters per second when a message carries no <speed>
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

export class StoryPlayer {
  private readonly stage: HTMLElement;
  private readonly world: HTMLElement;
  private readonly fade: HTMLElement;
  private readonly box: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly text: HTMLElement;
  private readonly layers = new Map<string, Layer>();
  private readonly files = new Map<string, string>();
  private readonly paths = new Map<string, string>();
  private pending: Promise<void>[] = [];
  private skipping = false;
  private tap?: () => void;
  private typing = false;
  private finishTyping?: () => void;

  constructor(private readonly env: StoryEnv) {
    this.stage = el('div', { x: 0, y: 0, w: 320, h: env.height, overflow: 'hidden', background: '#000' }, env.root);
    this.world = el('div', { x: 0, y: 0, w: 320, h: env.height }, this.stage);
    this.box = el('div', { x: 8, y: Math.min(env.height - 176, 330), w: 304, h: 118, display: 'none', zIndex: '50', background: 'rgba(8,10,24,.82)', border: '1px solid #c9a44a', borderRadius: '6px', boxSizing: 'border-box' }, this.stage);
    this.nameEl = el('div', { x: 14, y: Math.min(env.height - 176, 330) - 20, w: 150, h: 18, display: 'none', zIndex: '51', background: 'rgba(8,10,24,.9)', border: '1px solid #c9a44a', borderRadius: '4px', boxSizing: 'border-box', padding: '1px 6px', fontSize: '11px', lineHeight: '14px', color: '#ffe9a8' }, this.stage);
    this.text = el('div', { x: 10, y: 8, w: 284, h: 102, fontSize: '12px', lineHeight: '17px', color: '#fff', whiteSpace: 'pre-wrap', overflow: 'hidden' }, this.box);
    this.nameEl.className = 'label';
    this.text.className = 'label';
    this.fade = el('div', { x: 0, y: 0, w: 320, h: env.height, background: '#000', opacity: '1', zIndex: '100', pointerEvents: 'none' }, this.stage);
    this.stage.addEventListener('pointerdown', () => this.onTap());
    const skip = el('div', { x: 262, y: 50, w: 52, h: 20, zIndex: '120', background: 'rgba(0,0,0,.55)', border: '1px solid #c9a44a', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer', textAlign: 'center', fontSize: '10px', lineHeight: '18px', color: '#fff' }, this.stage);
    skip.className = 'label btn';
    skip.textContent = 'Skip';
    skip.setAttribute('role', 'button');
    skip.setAttribute('aria-label', 'skip story');
    skip.addEventListener('pointerdown', e => { e.stopPropagation(); this.skipping = true; this.onTap(); });
  }

  private onTap() {
    if (this.typing) this.finishTyping?.();
    else this.tap?.();
  }

  private wait(ms: number) { return this.skipping ? Promise.resolve() : sleep(ms, this.env.signal); }
  private track(p: Promise<unknown>) { this.pending.push(p.then(() => undefined, () => undefined)); }
  private animate(node: HTMLElement, frames: Keyframe[], seconds: number, fill: FillMode = 'forwards'): Promise<void> {
    if (this.skipping || seconds <= 0) { Object.assign(node.style, frames[frames.length - 1] as Record<string, string>); return Promise.resolve(); }
    const a = node.animate(frames, { duration: seconds * 1000, fill });
    const done = a.finished.then(() => { Object.assign(node.style, frames[frames.length - 1] as Record<string, string>); a.cancel(); }, () => undefined);
    this.track(done);
    return done;
  }

  /** Image candidates for an alias: the preload path, then the usual content folders. */
  private candidates(file: string): string[] {
    const preloaded = this.paths.get(file);
    return [preloaded, `event/${file}`, `dungeon/${file}`, `area/${file}`, `common/${file}`, `battle/${file}`].filter((x): x is string => !!x).map(p => contentUrl(p.replace(/^\//, '')));
  }
  private load(img: HTMLImageElement, file: string) {
    const urls = this.candidates(file);
    let i = 0;
    const next = () => { if (i < urls.length) img.src = urls[i++]!; };
    img.onerror = next;
    img.onload = () => {
      img.style.width = `${img.naturalWidth / 2}px`;
      img.style.height = `${img.naturalHeight / 2}px`;
    };
    next();
  }

  private show(alias: string, x: number, y: number, z: number, seconds: number) {
    const file = this.files.get(alias);
    if (!file) return;
    // A character appearing where another one stands replaces it (scripts rely on this: no explicit hide between speakers).
    const isBackdrop = /^(bg|ip5h|back)/i.test(alias);
    if (!isBackdrop) {
      for (const [other, l] of this.layers) if (other !== alias && !/^(bg|ip5h|back)/i.test(other) && l.x === x && l.y === y) this.remove(other, seconds);
    }
    let layer = this.layers.get(alias);
    if (!layer) {
      const img = document.createElement('img');
      img.draggable = false;
      Object.assign(img.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, opacity: '0', pointerEvents: 'none', zIndex: String(isBackdrop ? 1 : 10 + z) });
      this.load(img, file);
      this.world.appendChild(img);
      layer = { el: img, x, y };
      this.layers.set(alias, layer);
    }
    Object.assign(layer.el.style, { left: `${x}px`, top: `${y}px` });
    layer.x = x; layer.y = y;
    void this.animate(layer.el, [{ opacity: layer.el.style.opacity || '0' }, { opacity: '1' }], seconds);
  }
  private remove(alias: string, seconds: number) {
    const layer = this.layers.get(alias);
    if (!layer) return;
    this.layers.delete(alias);
    void this.animate(layer.el, [{ opacity: layer.el.style.opacity || '1' }, { opacity: '0' }], seconds).then(() => layer.el.remove());
  }

  private param(id: number, param: string) {
    const p = param.split(':');
    switch (id) {
      case PARAM_IDS.define: if (p[0] && p[1]) this.files.set(p[0], p[1]); break;
      case PARAM_IDS.preload: { const path = param.trim(); this.paths.set(path.split('/').pop() ?? path, path); break; }
      case PARAM_IDS.show: this.show(p[0]!, Number(p[1]) || 0, Number(p[2]) || 0, Number(p[3]) || 0, Number(p[4]) || 0); break;
      case PARAM_IDS.hide: this.remove(p[0]!, Number(p[2]) || 0); break;
      case PARAM_IDS.move: {
        const l = this.layers.get(p[0]!);
        if (l) {
          const x = Number(p[1]) || 0, y = Number(p[2]) || 0, t = Number(p[3]) || 0;
          void this.animate(l.el, [{ left: `${l.x}px`, top: `${l.y}px` }, { left: `${x}px`, top: `${y}px` }], t);
          l.x = x; l.y = y;
        }
        break;
      }
      case PARAM_IDS.fadeOut: this.fadeTo(1, Number(p[0]) || 0, p[1]); break;
      case PARAM_IDS.fadeIn: this.fadeTo(0, Number(p[0]) || 0, p[1]); break;
      case PARAM_IDS.name: this.nameEl.style.display = param.trim() && param.trim() !== '-1' ? '' : 'none'; this.nameEl.textContent = param.trim().replace(/<rep_handlename>/g, this.env.handleName); break;
      case PARAM_IDS.bgm: case PARAM_IDS.bgm2: this.env.setBgm?.(param.trim()); break;
      case PARAM_IDS.se: this.env.playSe?.(param.trim()); break;
      case PARAM_IDS.shake: this.shake(p.map(Number)); break;
      default: break;
    }
  }
  private fadeTo(opacity: number, seconds: number, rgb?: string) {
    const [r, g, b] = (rgb ?? '0&0&0').split('&').map(n => Number(n) || 0);
    this.fade.style.background = `rgb(${r},${g},${b})`;
    void this.animate(this.fade, [{ opacity: this.fade.style.opacity || '0' }, { opacity: String(opacity) }], seconds);
  }
  private shake([seconds = 0.1, ax = 6, ay = 6, count = 4]: number[]) {
    if (this.skipping) return;
    const frames: Keyframe[] = [{ transform: 'translate(0,0)' }];
    for (let i = 0; i < (count || 4); i++) frames.push({ transform: `translate(${i % 2 ? -ax : ax}px,${i % 2 ? ay : -ay}px)` });
    frames.push({ transform: 'translate(0,0)' });
    const a = this.world.animate(frames, { duration: Math.max(60, seconds * 1000 * (count || 4)) });
    this.track(a.finished);
  }

  /** Type a message out; resolves when it is fully shown. */
  private async draw(msg: Message) {
    this.box.style.display = '';
    this.text.replaceChildren();
    this.text.style.textAlign = msg.center ? 'center' : 'left';
    const cps = msg.speed > 0 ? Math.max(8, Math.min(60, msg.speed * (msg.speed < 5 ? 10 : 1))) : CPS;
    let skip = false;
    this.typing = true;
    this.finishTyping = () => { skip = true; };
    for (const span of msg.spans) {
      if (skip || this.skipping) break;
      if (span.br) { this.text.appendChild(document.createElement('br')); continue; }
      if (span.wait !== undefined) { await sleep((span.wait / 60) * 1000, this.env.signal); continue; }
      const node = document.createElement('span');
      if (span.size) node.style.fontSize = `${span.size}px`;
      if (span.color) node.style.color = span.color;
      this.text.appendChild(node);
      for (const ch of span.text) {
        if (skip || this.skipping || this.env.signal.aborted) break;
        node.textContent += ch;
        await sleep(1000 / cps, this.env.signal);
      }
    }
    // Skipped or finished: show everything.
    this.text.replaceChildren();
    for (const span of msg.spans) {
      if (span.br) { this.text.appendChild(document.createElement('br')); continue; }
      if (!span.text) continue;
      const node = document.createElement('span');
      if (span.size) node.style.fontSize = `${span.size}px`;
      if (span.color) node.style.color = span.color;
      node.textContent = span.text;
      this.text.appendChild(node);
    }
    this.typing = false;
  }

  async play(commands: readonly Command[]): Promise<void> {
    let msg: Message | undefined;
    for (const c of commands) {
      if (this.env.signal.aborted) return;
      switch (c.type) {
        case 'PARAM': this.param(c.id, c.param); break;
        case 'STOP': await Promise.all(this.pending.splice(0)); break;
        case 'PLAYWAIT': await this.wait(c.seconds * 1000); break;
        case 'MSGDRAW': msg = parseMessage(c.msg, this.env.handleName); await this.draw(msg); break;
        case 'MSGWAIT':
          if (!this.skipping) await new Promise<void>(resolve => { this.tap = () => { this.tap = undefined; resolve(); }; this.env.signal.addEventListener('abort', () => resolve(), { once: true }); });
          this.text.replaceChildren();
          break;
      }
    }
    await Promise.all(this.pending.splice(0));
    // Leave the way the scripts do: fade to black.
    this.fadeTo(1, 0.4);
    await Promise.all(this.pending.splice(0));
  }
}
