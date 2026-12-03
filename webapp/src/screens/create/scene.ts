import { music } from '../../audio/catalog.ts';
// New player (UserCreateScene::setLayoutControl @0x1c36bac, layout_user_create.csv):
// base window (GameScene::setBaseControl) with the note text, the name input box
// (input_text) and create_btn (sub_m_btn + sub_m_btn_decide_label). The original picks the
// starter unit in the tutorial (no layout for it in the client), so the four starters are
// shown under the window with the same frames the client uses elsewhere
// (common/base2.jpg card, attribute_mark, handle_name_frame).
import { el } from '../../ui/stage.ts';
import { Layout } from '../../ui/layout.ts';
import { img, windowFrame, elementMark, artUrl } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { STARTERS, type Session } from '../../game/session.ts';
import { loadTable } from '../../data/tables.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { centerIn, gridCell } from '../../ui/widgets/geometry.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { openHome } from '../routes.ts';
import {
  cardBackground, createAssets, createBackground, createLabel, createLayout, createPlate, nameFrame, starterArt,
} from './assets.ts';

export const createScene = (session: Pick<Session, 'createUser'>): Scene => ({
  assets: createAssets,
  bgm: music.title,
  async mount({ root, router, signal, onDispose }) {
    const [layout, units] = await Promise.all([
      Layout.load(createLayout, 'body'),
      loadTable<{ id: number; unit_name: string }>('F_UNIT_MST', 'UnitMst'),
    ]);
    signal.throwIfAborted();
    img(root, createBackground, { x: 0, y: 0, w: 320, h: 568 });
    // Window around note + input (+ create button), as setBaseControl draws it.
    const note = layout.get('note');
    const btn = layout.get('create_btn');
    windowFrame(root, { x: note.x - 10, y: note.y - 10, w: note.w + 20, h: btn.y + btn.h - note.y + 20 });
    const n = el('div', { x: note.x, y: note.y, w: note.w, h: note.h, fontSize: `${note.font + 1}px`, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' }, root);
    n.className = 'label wrap';
    n.textContent = 'Enter your Summoner name and choose a partner unit below.';

    const it = layout.nth('input_text', 0);
    img(root, nameFrame, { x: it.x - 34, y: it.y - 3, w: it.w + 68, h: it.h + 6 });
    const input = el('input', { x: it.x, y: it.y, w: it.w, h: it.h, fontSize: '14px', textAlign: 'center', background: 'transparent', border: 'none', color: '#fff', outline: 'none' }, root);
    input.className = 'label';
    input.maxLength = 12;
    input.placeholder = 'Summoner name';
    input.style.userSelect = 'text';

    // Starter cards.
    const names = new Map(units.map((u) => [u.id, u.unit_name]));
    let pending = false;
    let picked: number = STARTERS[0].element;
    const cards: HTMLElement[] = [];
    const top = btn.y + btn.h + 24;
    const cw = 74;
    const ch = 128;
    STARTERS.forEach((s, i) => {
      const card = el('div', { ...gridCell(i, { cols: STARTERS.length, pitchX: cw + 4, pitchY: 0, x0: 8, y0: top }), w: cw, h: ch, overflow: 'hidden', borderRadius: '3px' }, root);
      card.className = 'btn';
      img(card, cardBackground, { x: 0, y: 0, w: cw, h: ch }).style.objectFit = 'cover';
      const art = el('img', { x: -28, y: -4, w: 130 }, card);
      art.src = artUrl(starterArt(s.unitId));
      elementMark(card, s.element, { x: 3, y: 3, w: 16, h: 16 });
      img(card, nameFrame, { x: 0, y: ch - 20, w: cw, h: 18 });
      const label = el('div', { x: 0, y: ch - 20, w: cw, h: 18, lineHeight: '18px', textAlign: 'center', fontSize: '8px', whiteSpace: 'nowrap' }, card);
      label.className = 'label';
      label.textContent = names.get(s.unitId) ?? s.label;
      card.addEventListener('click', () => {
        if (pending) return;
        picked = s.element;
        cards.forEach((c, j) => (c.style.outline = j === i ? '2px solid #ffd76a' : 'none'));
      }, { signal });
      cards.push(card);
    });
    cards[0]!.style.outline = '2px solid #ffd76a';

    const status = textLabel(root, { x: 8, y: top + ch + 8, w: 304, h: 24 }, '', { align: 'center' });
    status.el.setAttribute('role', 'status');

    const submit = artButton(root, centerIn(btn, PLATE.subM.w, PLATE.subM.h), {
      base: createPlate, label: createLabel, text: 'Select',
    }, async () => {
      if (signal.aborted || pending) return;
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      pending = true;
      input.readOnly = true;
      status.set('');
      try {
        await session.createUser(name, picked);
      } catch {
        if (signal.aborted) return;
        pending = false;
        input.readOnly = false;
        status.set('Could not finish account creation. Tap Select to retry.');
        return;
      }
      if (signal.aborted) return;
      submit.setDisabled(true);
      await openHome(router);
    });
    onDispose(() => { submit.el.onclick = null; });
  },
});
