// Global header and footer, as built by GameScene::setHeaderControl (@0x1627650) and
// GameScene::setFooterControl (@0x163553c) from layout_header.csv / layout_footer.csv.
import { el } from './stage.ts';
import { Layout } from './layout.ts';
import { sprite } from './img.ts';
import { bmText } from './bmfont.ts';
import { frameUrl } from './atlas.ts';
import { session } from '../game/session.ts';

const HEADER_UI = 'header/header_ui.png';
// header_ui.png: frame 644x174 on top, gauge fills (140x24) in a strip at y=180.
const GAUGE = { exp: { x: 2, y: 180 }, stamina: { x: 146, y: 180 } };

function expFraction(): number {
  const t = session.team;
  const prog = (session.init.progression as { level: number; exp: number }[] | undefined) ?? [];
  if (!t || !prog.length) return 0;
  const cur = prog.find((p) => p.level === t.level)?.exp ?? 0;
  const next = prog.find((p) => p.level === t.level + 1)?.exp;
  if (!next || next <= cur) return 1;
  return Math.max(0, Math.min(1, (t.exp - cur) / (next - cur)));
}

export async function header(root: HTMLElement): Promise<HTMLElement> {
  const L = await Layout.load('layout_header', 'top');
  const h = el('div', { x: 0, y: 0, w: 320, h: 88, zIndex: '10' }, root);
  const t = session.team;
  const g = L.get('exp_gage');
  // Gauges sit under the frame (the frame has transparent bar slots).
  sprite(h, HEADER_UI, { ...GAUGE.exp, w: Math.max(1, Math.round(140 * expFraction())), h: 24 }, { x: g.x, y: g.y });
  const s = L.get('stamina_gage');
  const energyFrac = t ? Math.min(1, t.energy / Math.max(1, t.max_action_point)) : 0;
  sprite(h, HEADER_UI, { ...GAUGE.stamina, w: Math.max(1, Math.round(140 * energyFrac)), h: 24 }, { x: s.x, y: s.y });
  const base = L.get('header_base');
  sprite(h, HEADER_UI, { x: 0, y: 0, w: 644, h: 174 }, { x: base.x, y: base.y, w: 320, h: base.h });

  const name = L.get('user_name');
  const n = el('div', { x: name.x, y: name.y, w: name.w + 40, h: name.h, lineHeight: `${name.h}px`, fontSize: `${name.font}px` }, h);
  n.className = 'label';
  n.textContent = session.name;
  bmText(h, 'num16_font', String(t?.level ?? 1), L.get('level_num'), 'right');
  bmText(h, 'num16_font', String((t?.free_gems ?? 0) + (t?.paid_gems ?? 0)), L.get('coin_num'), 'right');
  bmText(h, 'num16_font', String(t?.zel ?? 0), L.get('zel_num'), 'right');
  bmText(h, 'num16_font', String(t?.karma ?? 0), L.get('karma_num'), 'right');
  // Energy as "cur/max" over the stamina gauge (recover_time slot shows it when full).
  const rt = L.get('recover_time');
  const e = el('div', { x: s.x, y: s.y, w: s.w, h: s.h, lineHeight: `${s.h}px`, fontSize: '9px', textAlign: 'center' }, h);
  e.className = 'label';
  e.textContent = `${t?.energy ?? 0}/${t?.max_action_point ?? 0}`;
  void rt;
  return h;
}

/**
 * Sub-screen title plate + back button (GameScene::setSubHeaderTitle / setSubHeaderBackBtn):
 * header_title_base.png behind the title text, header_back_btn1/2.png on the left.
 * Positions from the screens' layouts: title (120,144,400,60), back_btn (13,152,95,44) in 2x,
 * i.e. title centre y = 72 + 15 + 44 (body offset) = 131; the 42px plate spans 110..152.
 */
export function subHeader(root: HTMLElement, title: string, onBack?: () => void): HTMLElement {
  const s = el('div', { x: 0, y: 108, w: 320, h: 46, zIndex: '9' }, root);
  const plate = el('img', { x: 56, y: 2, w: 207.5, h: 42 }, s);
  plate.src = '/apk/header_title_base.png';
  const t = el('div', { x: 56, y: 2, w: 207.5, h: 42, lineHeight: '42px', textAlign: 'center', fontSize: '14px' }, s);
  t.className = 'label';
  t.textContent = title;
  if (onBack) {
    const b = el('img', { x: 2, y: 2, w: 55, h: 44 }, s);
    b.src = '/apk/header_back_btn1.png';
    b.className = 'btn';
    b.onpointerdown = () => (b.src = '/apk/header_back_btn2.png');
    b.onpointerup = b.onpointerleave = () => (b.src = '/apk/header_back_btn1.png');
    b.onclick = onBack;
  }
  return s;
}

export interface FooterTarget { id: string; frame: string; go: () => void }

/** Footer: footer_base atlas (button_base / ticker_base) + footer_btn atlas buttons. */
export async function footer(root: HTMLElement, targets: FooterTarget[]): Promise<HTMLElement> {
  const L = await Layout.load('layout_footer', 'bottom');
  const f = el('div', { x: 0, y: 0, w: 320, h: 568, pointerEvents: 'none', zIndex: '10' }, root);
  const help = L.get('help_area');
  const [baseUrl, tickerUrl] = await Promise.all([frameUrl('footer/footer_base', 'button_base.png'), frameUrl('footer/footer_base', 'ticker_base.png')]);
  const ticker = el('img', { x: 0, y: help.y - 2, w: 320, h: 19 }, f);
  ticker.src = tickerUrl;
  const base = el('img', { x: 0, y: 568 - 57, w: 320, h: 57 }, f);
  base.src = baseUrl;
  await Promise.all(targets.map(async (b) => {
    const it = L.get(b.id);
    const img = el('img', { x: it.x, y: it.y - 1, w: it.w, h: it.h + 2, pointerEvents: 'auto' }, f);
    img.className = 'btn';
    const [up, down] = await Promise.all([frameUrl('footer/footer_btn', `${b.frame}_01.png`), frameUrl('footer/footer_btn', `${b.frame}_02.png`)]);
    img.src = up;
    img.onpointerdown = () => (img.src = down);
    img.onpointerup = img.onpointerleave = () => (img.src = up);
    img.onclick = b.go;
  }));
  return f;
}
