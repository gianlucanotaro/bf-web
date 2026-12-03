// Home (AnotherHomeScene, layout_home2.csv): base.jpg background, five-slot party frame with
// each unit's full art cropped by UnitMst.home_img_pos, the button row (menu / mission /
// shortcut / exchange / notice / present, *_new_btn), the paged menu windows and the footer.
import { el } from '../ui/stage.ts';
import { Layout } from '../ui/layout.ts';
import { img, button } from '../ui/img.ts';
import { header as drawHeader, footer as drawFooter, type FooterTarget } from '../ui/chrome.ts';
import { contentUrl } from '../ui/paths.ts';
import { go, legacyScene, stackRouter, type Screen } from '../ui/router.ts';
import type { Scene } from '../ui/scene.ts';
import { session } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { placeholderScene } from './placeholder/scene.ts';
import { unitListScreen } from './units.ts';
import { questScreen } from './quest.ts';

export function header(root: HTMLElement) { return drawHeader(root); }

/** How footer taps navigate: primary destinations reset the stack; "coming soon" ones open a placeholder. */
export interface FooterNav {
  root(scene: () => Scene): Promise<void>;
  soon(title: string): Promise<void>;
}

/** From Home and the legacy screens: push the placeholder so Back returns here. */
export const pushSoon = (title: string) => stackRouter().push(placeholderScene(title));
const legacyNav: FooterNav = { root: (scene) => stackRouter().reset(scene), soon: pushSoon };

function footerTargets(nav: FooterNav): FooterTarget[] {
  return [
    { id: 'footer_home', frame: 'btn_home', go: () => void nav.root(legacyScene(homeScreen)) },
    { id: 'footer_unit', frame: 'btn_unit', go: () => void nav.root(legacyScene(unitListScreen)) },
    { id: 'footer_dungeon', frame: 'btn_village', go: () => void nav.soon('Town') },
    { id: 'footer_raid', frame: 'btn_Summon', go: () => void nav.soon('Summon') },
    { id: 'footer_friend', frame: 'btn_friend', go: () => void nav.soon('Friends') },
    { id: 'footer_shop', frame: 'btn_shop', go: () => void nav.soon('Shop') },
  ];
}
export function footer(root: HTMLElement) { return drawFooter(root, footerTargets(legacyNav)); }
export function footerWith(root: HTMLElement, nav: FooterNav) { return drawFooter(root, footerTargets(nav)); }

// The home windows in AnotherHomeScene::initialize (@0x16df200): a paged ScrlObjectList over
// menu_area (list x -48, width menu_area.w + 96, object pitch 170) holding three HomeScrlIcons in
// this order: home_win_arena2.png, new_home_win_quest.png (the page shown first),
// home_win_smn_lab(_off/_close).png. Arena and Summoner Lab are not on the private server yet.
const WINDOWS = [
  { img: 'home/home_win_arena2.png', go: () => pushSoon('Arena') },
  { img: 'home/new_home_win_quest.png', go: () => go(questScreen()) },
  { img: 'home/home_win_smn_lab_off.png', go: () => pushSoon('Summoner Lab') },
];
const START_PAGE = 1;
const PITCH = 170;

interface UnitMstArt { id: number; home_img_pos: string }

/** Full art cropped into a 64x175 slot: home_img_pos = "x,y,w,h" in unit_ills_full pixels. */
function slotArt(slot: HTMLElement, unitId: number, pos: string | undefined) {
  const [sx = 0, sy = 0, sw = 174, sh = 475] = (pos ?? '').split(',').map(Number);
  const W = 64;
  const H = 175;
  const k = W / sw;
  const art = new Image();
  art.src = contentUrl(`unit/img/unit_ills_full_${unitId}.png`);
  art.onload = () => {
    Object.assign(art.style, {
      position: 'absolute', width: `${art.naturalWidth * k}px`, height: `${art.naturalHeight * k}px`,
      left: `${-sx * k}px`, top: `${-sy * k + (H - sh * k) / 2}px`,
    });
  };
  slot.appendChild(art);
}

export const homeScreen = (): Screen => ({
  async mount(root) {
    const L = await Layout.load('layout_home2', 'body');
    img(root, '/apk/base.jpg', { x: 0, y: 0, w: 320, h: 568 });

    // Party frame + five unit slots.
    const mst = new Map((await loadTable<UnitMstArt>('F_UNIT_MST', 'UnitMst')).map((u) => [u.id, u]));
    const units = session.units.slice(0, 5);
    for (let i = 0; i < 5; i++) {
      const s = L.get(`unit${i + 1}`);
      const slot = el('div', { x: s.x, y: s.y, w: s.w, h: s.h - 2, overflow: 'hidden' }, root);
      img(slot, 'home/home_character_frame_bg.png', { x: 0, y: 0, w: s.w, h: s.h });
      const u = units[i];
      if (u) {
        slotArt(slot, u.unit_id, mst.get(u.unit_id)?.home_img_pos);
        slot.className = 'btn';
        slot.onclick = () => go(unitListScreen());
      }
    }
    const pf = L.get('party_frame');
    img(root, 'home/home_character_frame.png', { x: pf.x, y: pf.y, w: pf.w, h: pf.h }).style.pointerEvents = 'none';

    // Button row (setLayoutControl @0x16e28bc: *_new_btn use the …3/…4 images).
    const row: [string, string, () => void][] = [
      ['menu_new_btn', 'home/home_new_btn_menu', () => void pushSoon('Menu')],
      ['mission_new_btn', 'home/home_new_btn_mission', () => void pushSoon('Daily Tasks')],
      ['overlay_menu_new_btn', 'home/home_new_btn_shortcut', () => go(questScreen())],
      ['exchange_menu_new_btn', 'home/home_new_btn_exchange', () => void pushSoon('Exchange')],
      ['notice_new_btn', 'home/home_new_btn_info', () => void pushSoon('News')],
      ['present_new_btn', 'home/home_new_btn_box', () => void pushSoon('Gift Box')],
    ];
    for (const [id, base, fn] of row) {
      const b = L.get(id);
      button(root, base, { x: b.x, y: b.y, w: b.w, h: b.h }, fn, ['3.png', '4.png']);
    }

    // Paged menu windows (scrolled horizontally, page marks below).
    const area = L.get('menu_area');
    const winW = 225 * 0.62;
    const winH = 158 * 0.62;
    const strip = el('div', { x: 0, y: area.y + 4, w: 320, h: winH + 4, overflowX: 'auto', overflowY: 'hidden', scrollSnapType: 'x mandatory', display: 'flex', gap: `${PITCH - winW}px`, paddingLeft: `${(320 - winW) / 2}px`, paddingRight: `${(320 - winW) / 2}px`, boxSizing: 'border-box', scrollbarWidth: 'none' }, root);
    for (const w of WINDOWS) {
      const i = document.createElement('img');
      i.src = contentUrl(w.img);
      Object.assign(i.style, { width: `${winW}px`, height: `${winH}px`, flex: '0 0 auto', scrollSnapAlign: 'center' });
      i.className = 'btn';
      i.draggable = false;
      i.onclick = () => void w.go();
      strip.appendChild(i);
    }
    const pm = L.get('page_mark');
    const marks = el('div', { x: pm.x, y: pm.y, w: pm.w, h: pm.h, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '2px', zIndex: '2', pointerEvents: 'none' }, root);
    const dots = WINDOWS.map(() => {
      const d = document.createElement('div');
      Object.assign(d.style, { width: '20px', height: '20px', backgroundImage: `url("${contentUrl('home/home_position_mark.png')}")`, backgroundSize: '40px 20px', backgroundPosition: '-20px 0' });
      marks.appendChild(d);
      return d;
    });
    const sync = () => {
      const idx = Math.round(strip.scrollLeft / PITCH);
      dots.forEach((d, j) => (d.style.backgroundPosition = j === idx ? '0 0' : '-20px 0'));
    };
    strip.onscroll = sync;
    requestAnimationFrame(() => { strip.scrollLeft = START_PAGE * PITCH; sync(); });
    sync();

    await Promise.all([header(root), footer(root)]);
  },
});
