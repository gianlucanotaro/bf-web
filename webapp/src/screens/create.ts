// New player (UserCreateScene::setLayoutControl @0x1c36bac, layout_user_create.csv):
// base window (GameScene::setBaseControl) with the note text, the name input box
// (input_text) and create_btn (sub_m_btn + sub_m_btn_decide_label). The original picks the
// starter unit in the tutorial (no layout for it in the client), so the four starters are
// shown under the window with the same frames the client uses elsewhere
// (common/base2.jpg card, attribute_mark, handle_name_frame).
import { el } from '../ui/stage.ts';
import { Layout } from '../ui/layout.ts';
import { img, windowFrame, labeledButton, elementMark } from '../ui/img.ts';
import { contentUrl } from '../ui/paths.ts';
import { go, showError, type Screen } from '../ui/router.ts';
import { session, STARTERS } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { homeScreen } from './home.ts';

export const createScreen = (): Screen => ({
  async mount(root) {
    const L = await Layout.load('layout_user_create', 'body');
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });

    // Window around note + input (+ create button), as setBaseControl draws it.
    const note = L.get('note');
    const btn = L.get('create_btn');
    windowFrame(root, { x: note.x - 10, y: note.y - 10, w: note.w + 20, h: btn.y + btn.h - note.y + 20 });
    const n = el('div', { x: note.x, y: note.y, w: note.w, h: note.h, fontSize: `${note.font + 1}px`, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' }, root);
    n.className = 'label wrap';
    n.textContent = 'Enter your Summoner name and choose a partner unit below.';

    const it = L.items.find((i) => i.id === 'input_text' && i.y > 50) ?? L.get('input_text');
    img(root, 'common/handle_name_frame.png', { x: it.x - 34, y: it.y - 3, w: it.w + 68, h: it.h + 6 });
    const input = el('input', { x: it.x, y: it.y, w: it.w, h: it.h, fontSize: '14px', textAlign: 'center', background: 'transparent', border: 'none', color: '#fff', outline: 'none' }, root);
    input.className = 'label';
    input.maxLength = 12;
    input.placeholder = 'Summoner name';
    input.style.userSelect = 'text';

    // Starter cards.
    const names = new Map((await loadTable<{ id: number; unit_name: string }>('F_UNIT_MST', 'UnitMst')).map((u) => [u.id, u.unit_name]));
    let picked: number = STARTERS[0].element;
    const cards: HTMLElement[] = [];
    const top = btn.y + btn.h + 24;
    const cw = 74;
    const ch = 128;
    STARTERS.forEach((s, i) => {
      const card = el('div', { x: 8 + i * (cw + 4), y: top, w: cw, h: ch, overflow: 'hidden', borderRadius: '3px' }, root);
      card.className = 'btn';
      img(card, 'common/base2.jpg', { x: 0, y: 0, w: cw, h: ch }).style.objectFit = 'cover';
      const art = new Image();
      art.src = contentUrl(`unit/img/unit_ills_full_${s.unitId}.png`);
      Object.assign(art.style, { position: 'absolute', width: '130px', left: '-28px', top: '-4px' });
      card.appendChild(art);
      elementMark(card, s.element, { x: 3, y: 3, w: 16, h: 16 });
      img(card, 'common/handle_name_frame.png', { x: 0, y: ch - 20, w: cw, h: 18 });
      const label = el('div', { x: 0, y: ch - 20, w: cw, h: 18, lineHeight: '18px', textAlign: 'center', fontSize: '8px', whiteSpace: 'nowrap' }, card);
      label.className = 'label';
      label.textContent = names.get(s.unitId) ?? s.label;
      card.onclick = () => {
        picked = s.element;
        cards.forEach((c, j) => (c.style.outline = j === i ? '2px solid #ffd76a' : 'none'));
      };
      cards.push(card);
    });
    cards[0]!.style.outline = '2px solid #ffd76a';

    let busy = false;
    labeledButton(root, '/apk/sub_m_btn', 'common/button/sub_m_btn_decide_label', { x: btn.x + (btn.w - 102) / 2, y: btn.y + (btn.h - 42) / 2, w: 102, h: 42 }, async () => {
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      if (busy) return;
      busy = true;
      try {
        await session.createUser(name, picked);
        await go(homeScreen());
      } catch (e) {
        busy = false;
        showError(e);
      }
    });
  },
});
