// Home: player header, leader unit, the four big menu windows and the footer bar.
import { el } from '../ui/stage.ts';
import { contentUrl } from '../ui/paths.ts';
import { frameUrl } from '../ui/atlas.ts';
import { unitView } from '../ui/unitView.ts';
import { go, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { placeholderScreen } from './placeholder.ts';
import { unitListScreen } from './units.ts';
import { questScreen } from './quest.ts';

export function header(root: HTMLElement) {
  const t = session.team;
  const bar = el('div', { x: 0, y: 0, w: 320, h: 44, background: 'linear-gradient(#2a2440,#120f1f)', borderBottom: '1px solid #b89b52' }, root);
  const name = el('div', { x: 6, y: 4, fontSize: '12px' }, bar);
  name.className = 'label';
  name.textContent = `${session.name}  Lv ${t?.level ?? 1}`;
  const stats = el('div', { x: 6, y: 22, w: 308, fontSize: '10px', display: 'flex', justifyContent: 'space-between' }, bar);
  stats.className = 'label';
  stats.innerHTML = [
    `<span style="color:#7fd3ff">Energy ${t?.energy ?? 0}/${t?.max_action_point ?? 0}</span>`,
    `<span style="color:#ffd76a">Zel ${(t?.zel ?? 0).toLocaleString()}</span>`,
    `<span style="color:#ff8ad8">Gems ${(t?.free_gems ?? 0) + (t?.paid_gems ?? 0)}</span>`,
    `<span style="color:#9eff8a">Karma ${(t?.karma ?? 0).toLocaleString()}</span>`,
  ].join('');
}

const FOOTER = [
  { frame: 'btn_home', go: () => homeScreen() },
  { frame: 'btn_unit', go: () => unitListScreen() },
  { frame: 'btn_village', go: () => placeholderScreen('Town') },
  { frame: 'btn_Summon', go: () => placeholderScreen('Summon') },
  { frame: 'btn_friend', go: () => placeholderScreen('Friends') },
  { frame: 'btn_shop', go: () => placeholderScreen('Shop') },
];

export async function footer(root: HTMLElement) {
  const bar = el('div', { x: 0, y: 514, w: 320, h: 54, background: 'linear-gradient(#1b1626,#05040a)', borderTop: '1px solid #b89b52' }, root);
  await Promise.all(FOOTER.map(async (b, i) => {
    const img = el('img', { x: 2 + i * 53, y: 0, w: 52, h: 52 }, bar);
    img.className = 'btn';
    const [up, down] = await Promise.all([
      frameUrl('footer/footer_btn', `${b.frame}_01.png`),
      frameUrl('footer/footer_btn', `${b.frame}_02.png`),
    ]);
    img.src = up;
    img.onpointerdown = () => (img.src = down);
    img.onpointerup = img.onpointerleave = () => (img.src = up);
    img.onclick = () => go(b.go());
  }));
}

const WINDOWS = [
  { img: 'home/new_home_win_quest.png', label: 'Quest', go: () => questScreen() },
  { img: 'home/home_win_arena.png', label: 'Arena', go: () => placeholderScreen('Arena') },
  { img: 'home/home_win_summoner.png', label: 'Summoner', go: () => placeholderScreen('Summoner') },
  { img: 'home/home_win_randall.png', label: 'Randall', go: () => placeholderScreen('Randall') },
];

export const homeScreen = (): Screen => ({
  async mount(root) {
    const bg = el('img', { x: 0, y: 44, w: 320, h: 175 }, root);
    bg.src = contentUrl('home/home_character_frame_bg.png');
    bg.style.objectFit = 'cover';
    const frame = el('img', { x: 0, y: 44, w: 320, h: 175 }, root);
    frame.src = contentUrl('home/home_character_frame.png');

    // The frame has five squad slots; show the first five units, one per slot.
    session.units.slice(0, 5).forEach((u, i) => {
      const v = unitView(u.unit_id, { w: 64, h: 120, scale: 0.75 });
      v.style.position = 'absolute';
      v.style.left = `${i * 64}px`;
      v.style.top = '90px';
      root.appendChild(v);
    });

    WINDOWS.forEach((w, i) => {
      const img = el('img', { x: 4 + (i % 2) * 158, y: 226 + Math.floor(i / 2) * 142, w: 154, h: 108 }, root);
      img.src = contentUrl(w.img);
      img.className = 'btn';
      img.onclick = () => go(w.go());
      const l = el('div', { x: 4 + (i % 2) * 158, y: 336 + Math.floor(i / 2) * 142, w: 154, textAlign: 'center', fontSize: '12px' }, root);
      l.className = 'label';
      l.textContent = w.label;
    });

    header(root);
    await footer(root);
  },
});
