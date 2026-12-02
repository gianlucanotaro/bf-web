// New player: summoner name + starter unit (the original tutorial's first choices).
import { el } from '../ui/stage.ts';
import { contentUrl } from '../ui/paths.ts';
import { unitView } from '../ui/unitView.ts';
import { go, showError, type Screen } from '../ui/router.ts';
import { session, STARTERS } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { homeScreen } from './home.ts';

const ELEMENT_COLOR: Record<number, string> = { 1: '#e64a2e', 2: '#2e8be6', 3: '#4caf3a', 4: '#e6c22e' };

export const createScreen = (): Screen => ({
  async mount(root) {
    const bg = el('img', { x: 0, y: 0, w: 320, h: 568 }, root);
    bg.src = contentUrl('title/title_logo.jpg');
    bg.style.objectFit = 'cover';
    bg.style.filter = 'brightness(0.35)';

    const h = el('div', { x: 0, y: 24, w: 320, textAlign: 'center', fontSize: '15px' }, root);
    h.className = 'label';
    h.textContent = 'Choose your first companion';

    const names = new Map((await loadTable<{ id: number; unit_name: string }>('F_UNIT_MST', 'UnitMst'))
      .map((u) => [u.id, u.unit_name]));
    let picked: number = STARTERS[0].element;
    const cards: HTMLElement[] = [];
    STARTERS.forEach((s, i) => {
      const card = el('div', {
        x: 8 + (i % 2) * 156, y: 56 + Math.floor(i / 2) * 170, w: 148, h: 160,
        borderRadius: '8px', background: 'rgba(0,0,0,0.55)', border: '2px solid #555',
      }, root);
      card.className = 'btn';
      const view = unitView(s.unitId, { w: 148, h: 120, scale: 1 });
      view.style.position = 'absolute';
      view.style.top = '4px';
      card.appendChild(view);
      const label = el('div', { x: 0, y: 124, w: 148, textAlign: 'center', fontSize: '12px' }, card);
      label.className = 'label';
      label.innerHTML = `<span style="color:${ELEMENT_COLOR[s.element]}">${s.label}</span><br>${names.get(s.unitId) ?? ''}`;
      card.onclick = () => {
        picked = s.element;
        cards.forEach((c, j) => (c.style.borderColor = j === i ? ELEMENT_COLOR[s.element]! : '#555'));
      };
      cards.push(card);
    });
    cards[0]!.style.borderColor = ELEMENT_COLOR[1]!;

    const input = el('input', { x: 40, y: 410, w: 240, h: 32, fontSize: '16px', textAlign: 'center', borderRadius: '6px', border: '1px solid #888' }, root);
    input.maxLength = 12;
    input.placeholder = 'Summoner name';
    input.style.userSelect = 'text';

    const ok = el('div', { x: 90, y: 462, w: 140, h: 40, lineHeight: '40px', textAlign: 'center', fontSize: '15px', borderRadius: '8px', background: 'linear-gradient(#d9a441,#8a5a12)', border: '1px solid #f3d27a' }, root);
    ok.className = 'btn label';
    ok.textContent = 'START';
    let busy = false;
    ok.onclick = async () => {
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      if (busy) return;
      busy = true;
      ok.textContent = '…';
      try {
        await session.createUser(name, picked);
        await go(homeScreen());
      } catch (e) {
        busy = false;
        ok.textContent = 'START';
        showError(e);
      }
    };
  },
});
