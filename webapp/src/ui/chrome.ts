// Global header and footer, as built by GameScene::setHeaderControl (@0x1627650) and
// GameScene::setFooterControl (@0x163553c) from layout_header.csv / layout_footer.csv.
import { el, STAGE_H } from './stage.ts';
import { Layout } from './layout.ts';
import { sprite, button } from './img.ts';
import { bindLayout } from './widgets/bind.ts';
import { textLabel } from './widgets/label.ts';
import { headerView, observeHeader, type HeaderProgression } from './chromeModel.ts';
import type { Store } from '../game/store.ts';
import type { SceneContext } from './scene.ts';
import { frameUrl } from './atlas.ts';
import { session } from '../game/session.ts';

const HEADER_UI = 'header/header_ui.png';
// header_ui.png: frame 644x174 on top, gauge fills (140x24) in a strip at y=180.
const GAUGE = { exp: { x: 2, y: 180 }, stamina: { x: 146, y: 180 } };

async function mountHeader(root: HTMLElement) {
  const layout = await Layout.load('layout_header', 'top');
  const h = el('div', { x: 0, y: 0, w: 320, h: 88, zIndex: '10' }, root);
  const ui = bindLayout(layout, h);
  const g = ui.box('exp_gage');
  const s = ui.box('stamina_gage');
  // Keep both fills under the frame and crop their widths in place.
  const exp = sprite(h, HEADER_UI, { ...GAUGE.exp, w: 140, h: 24 }, g);
  const stamina = sprite(h, HEADER_UI, { ...GAUGE.stamina, w: 140, h: 24 }, s);
  const base = ui.box('header_base');
  sprite(h, HEADER_UI, { x: 0, y: 0, w: 644, h: 174 }, { ...base, w: 320 });

  const nameBox = ui.box('user_name');
  const name = textLabel(h, { ...nameBox, w: nameBox.w + 40 }, '');
  const level = ui.number('level_num', 'num16_font', '');
  const gems = ui.number('coin_num', 'num16_font', '');
  const zel = ui.number('zel_num', 'num16_font', '');
  const karma = ui.number('karma_num', 'num16_font', '');
  const energy = textLabel(h, s, '', { size: 9, align: 'center' });

  return {
    el: h,
    render(view: ReturnType<typeof headerView>) {
      exp.style.width = `${view.expWidth}px`;
      stamina.style.width = `${view.energyWidth}px`;
      name.set(view.name);
      level.set(view.level);
      gems.set(view.gems);
      zel.set(view.zel);
      karma.set(view.karma);
      energy.set(view.energy);
    },
  };
}

export async function header(root: HTMLElement): Promise<HTMLElement> {
  const handle = await mountHeader(root);
  const team = session.team;
  handle.render(headerView({ handle_name: session.name }, team
    ? { ...team, zel: team.zel?.toString(), karma: team.karma?.toString() } : {}, session.init.progression ?? []));
  return handle.el;
}

export async function sceneHeader(ctx: SceneContext, store: Store, progression: HeaderProgression): Promise<void> {
  const handle = await mountHeader(ctx.root);
  ctx.signal.throwIfAborted();
  ctx.onDispose(observeHeader(store, progression, handle.render));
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
  if (onBack) button(s, '/apk/header_back_btn', { x: 2, y: 2, w: 55, h: 44 }, onBack).setAttribute('aria-label', 'Back');
  return s;
}

export interface FooterTarget { id: string; frame: string; go: () => void }

/** Footer: footer_base atlas (button_base / ticker_base) + footer_btn atlas buttons. */
export async function footer(root: HTMLElement, targets: FooterTarget[]): Promise<HTMLElement> {
  const layout = await Layout.load('layout_footer', 'bottom');
  const f = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, pointerEvents: 'none', zIndex: '10' }, root);
  const ui = bindLayout(layout, f);
  const help = ui.box('help_area');
  const [baseUrl, tickerUrl] = await Promise.all([frameUrl('footer/footer_base', 'button_base.png'), frameUrl('footer/footer_base', 'ticker_base.png')]);
  const ticker = el('img', { x: 0, y: help.y - 2, w: 320, h: 19 }, f);
  ticker.src = tickerUrl;
  const base = el('img', { x: 0, y: STAGE_H - 57, w: 320, h: 57 }, f);
  base.src = baseUrl;
  await Promise.all(targets.map(async (b) => {
    const it = ui.box(b.id);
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
