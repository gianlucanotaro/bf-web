// Squad edit (PartyEditTopScene2 / PartyEditListScene2; work/re/SQUAD_SPEC.md).
// Top: five slots on layout_party_edit_top2 (party_unit0..4 = disp_order 0..4), leader mark, total
// cost vs. the cap on plate_total_cost, leader skill panel, deck pages with arrows and page marks.
// Tapping a slot pushes the unit picker (layout_party_edit_list); like PartyEditListScene2::
// exchangeUnit -> requestConnect, every change is sent at once through the squad service.
import { music } from '../../audio/catalog.ts';
import type { UserLevelMst, UserUnitInfo } from '../../api/generated.ts';
import { unitStats } from '../unitdetail/viewModel.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { elementMark, img, sprite } from '../../ui/img.ts';
import { contentUrl } from '../../ui/paths.ts';
import { Layout } from '../../ui/layout.ts';
import type { LayoutItem } from '../../ui/layoutCsv.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { PLATE } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { unitView } from '../../ui/unitView.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import {
  arrowLeft, arrowRight, costPlate, leaderLabel, leaderMark, listLayout, nameLabel, pageMark, pickAssets, removeFrame,
  costChar, positionLabel, skillPanel, squadAssets, squadBackground, squareBase, statChar, topLayout, unitTable,
} from './assets.ts';
import { footerWith } from '../home.ts';
import {
  assign, canRemove, checkDeck, costCap, deckCost, deckRows, readDeck, remove, setLeader, stepDeck, swapSlots, type Deck,
} from './viewModel.ts';

export interface SquadUnitMst { id: number; unit_name: string; rarity: number; element?: number; cost?: number; leader_skill_id?: number }
interface LeaderSkillRow { leader_skill_id: number; name: string; description: string }

export interface SquadSaver {
  edit(selection: { partyDeckInfo: ReturnType<typeof deckRows>; teamInfo: readonly [{ activeDeck: number }] }): Promise<unknown>;
}

const DEFAULT_DECKS = 10;
const REASON = {
  cost: 'The total cost exceeds the cost limit.',
  leader: 'The squad needs a leader.',
  empty: 'The squad needs at least one unit.',
} as const;

function costLookup(store: Store, mst: Map<number, SquadUnitMst>) {
  return (id: string) => mst.get(store.get('units').get(id)?.unit_id ?? 0)?.cost ?? 0;
}

/** Validate and send one deck; shows the original-style alert on refusal or failure. */
async function saveDeck(root: HTMLElement, signal: AbortSignal, saver: SquadSaver, deck: Deck, cost: (id: string) => number, cap: number): Promise<boolean> {
  const check = checkDeck(deck, cost, cap);
  if (!check.ok) {
    await alertDialog(root, REASON[check.reason], { signal });
    return false;
  }
  try {
    await saver.edit({ partyDeckInfo: deckRows(deck), teamInfo: [{ activeDeck: deck.num }] });
    return true;
  } catch (e) {
    console.warn('squad save', e);
    await alertDialog(root, 'The squad could not be saved.', { signal });
    return false;
  }
}

export function squadScene(
  store: Store, progression: HeaderProgression, levels: () => readonly UserLevelMst[], deckCount: () => number | undefined,
  saver: SquadSaver, openSquadPick: (router: Router, deck: number, slot: number) => Promise<void>,
): Scene {
  let page = store.get('team').active_deck ?? 0;
  return {
    assets: squadAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, rows, leaders] = await Promise.all([
        Layout.load(topLayout, 'fit'),
        loadTable<SquadUnitMst>('F_UNIT_MST', 'UnitMst'),
        loadTable<LeaderSkillRow>('F_LEADER_SKILL_MST', 'LeaderSkillMst'),
      ]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(rows.map(u => [u.id, u]));
      const ls = new Map(leaders.map(s => [s.leader_skill_id, s]));
      const cost = costLookup(store, mst);
      const count = deckCount() || DEFAULT_DECKS;
      img(root, squadBackground, { x: 0, y: 0, w: 320, h: 568 });

      // moveBackScene: leaving keeps the page on screen as the active deck (saveActiveDeckNum).
      const leave = async () => {
        if (page !== (store.get('team').active_deck ?? 0)) {
          try {
            await saver.edit({ partyDeckInfo: [], teamInfo: [{ activeDeck: page }] });
          } catch (e) {
            console.warn('active deck', e);
          }
        }
        await router.pop();
      };
      const head = subHeader(root, 'Manage Squad', () => void leave());
      // The original title bar is short so Change Leader / Change Position fit beside it.
      for (const part of [head.children[0], head.children[1]] as HTMLElement[]) part.style.width = '128px';

      const layer = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      let leaderMode = false;
      let moveFrom = -1;
      let positionMode = false;
      const leaderBtn = ui.button('leader_change_btn', { base: squareBase, label: leaderLabel, size: PLATE.square2, text: 'Change Leader' }, () => {
        leaderMode = !leaderMode;
        positionMode = false;
        moveFrom = -1;
        draw();
      });
      const posBtn = ui.button('draw_change_btn', { base: squareBase, label: positionLabel, size: PLATE.square2, text: 'Change Position' }, () => {
        positionMode = !positionMode;
        leaderMode = false;
        moveFrom = -1;
        draw();
      });
      posBtn.el.style.zIndex = '12';
      leaderBtn.el.style.zIndex = '12';
      const arrow = (id: string, art: string, delta: number) => {
        const b = ui.box(id);
        const a = img(root, art, { x: b.x, y: b.y, w: 25.5, h: 27.5 });
        a.className = 'btn';
        a.setAttribute('role', 'button');
        a.setAttribute('aria-label', delta < 0 ? 'Previous squad' : 'Next squad');
        a.onclick = () => { page = stepDeck(page, delta, count); leaderMode = false; positionMode = false; moveFrom = -1; draw(); };
      };
      arrow('arrow_left', arrowLeft, -1);
      arrow('arrow_right', arrowRight, 1);

      const plates: (() => void)[] = [];
      function draw(): void {
        layer.replaceChildren();
        const deck = readDeck(store.get('decks').values(), page);
        const units = store.get('units');
        leaderBtn.el.style.outline = leaderMode ? '1px solid #ff0' : '';
        posBtn.el.style.outline = positionMode ? '1px solid #ff0' : '';

        // Cost plate: total / cap, red when over (setPartyCost's <color=255:0:0>).
        const c = ui.box('cost_num');
        const cap = costCap(store.get('team'), levels());
        const total = deckCost(deck, cost);
        img(layer, costPlate, { x: c.x, y: c.y - 2, w: 98, h: 23.5 });
        textLabel(layer, { x: c.x + 36, y: c.y + 2, w: 58, h: 16 }, `${total}/${cap}`,
          { size: 12, align: 'center', color: cap && total > cap ? '#ff4040' : undefined });

        // Deck name and page marks.
        const nf = ui.box('party_name_frame');
        img(layer, nameLabel, { x: nf.x, y: nf.y, w: 79, h: 21.5 });
        textLabel(layer, { x: nf.x, y: nf.y + 2, w: 79, h: 18 }, `Squad ${page + 1}`, { size: 11, align: 'center' });
        const pm = ui.box('page_mark');
        const marks = el('div', { x: pm.x, y: pm.y, w: pm.w, h: pm.h, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1px' }, layer);
        for (let i = 0; i < count; i++) {
          const d = document.createElement('div');
          Object.assign(d.style, { width: '8px', height: '8px', backgroundImage: `url("${contentUrl(pageMark)}")`, backgroundSize: '16px 8px', backgroundPosition: i === page ? '0 0' : '-8px 0' });
          marks.appendChild(d);
        }

        plates.length = 0;
        for (let i = 0; i < deck.slots.length; i++) drawSlot(deck, i, ui.box(`party_unit${i}`));
        for (const p of plates) p();

        // Leader skill panel.
        const leaderUnit = deck.leader >= 0 ? units.get(deck.slots[deck.leader]!) : undefined;
        const m = leaderUnit ? mst.get(leaderUnit.unit_id) : undefined;
        const skill = ls.get(leaderUnit?.leader_skill_id || m?.leader_skill_id || 0);
        sprite(layer, skillPanel, { x: 0, y: 0, w: 640, h: 95 }, ui.box('leader_skill_label'));
        textLabel(layer, ui.box('leader_skill_name'), skill?.name ?? 'None', { size: 11 });
        textLabel(layer, ui.box('leader_skill_desc'), skill?.description ?? '', { size: 9, wrap: true });
      }

      function drawSlot(deck: Deck, i: number, b: LayoutItem): void {
        // unit_table (194x104 at 2x) sits on the slot's lower part; the unit thumbnail stands on it.
        const tw = 97, th = 52;
        const tx = b.x + (b.w - tw) / 2, ty = b.y + b.h - th + 4;
        const slot = el('div', { x: b.x, y: b.y - 24, w: b.w, h: b.h + 24 }, layer);
        slot.className = 'btn';
        slot.setAttribute('role', 'button');
        slot.setAttribute('aria-label', `Slot ${i + 1}`);
        img(layer, unitTable, { x: tx, y: ty, w: tw, h: th }).style.pointerEvents = 'none';
        const id = deck.slots[i];
        const unit = id ? store.get('units').get(id) : undefined;
        if (unit) {
          const m = mst.get(unit.unit_id);
          // The original stands the unit itself (its idle animation) on the platform.
          const uw = 100, uh = 90;
          const view = unitView(unit.unit_id, { w: uw, h: uh, scale: 1.1, signal });
          Object.assign(view.style, { position: 'absolute', left: `${b.x + (b.w - uw) / 2}px`, top: `${ty + th / 2 - uh + 8}px`, pointerEvents: 'none' });
          if (positionMode && moveFrom === i) view.style.filter = 'brightness(1.6)';
          layer.appendChild(view);
          plates.push(() => statPlate(layer, { x: b.x + (b.w - 128) / 2, y: ty + th - 12, w: 128, h: 26 }, unit, m));
          if (i === deck.leader) img(layer, leaderMark, { x: b.x + (b.w - 59) / 2, y: ty - 70, w: 59, h: 16 }).style.pointerEvents = 'none';
        }
        layer.appendChild(slot);
        slot.onclick = async () => {
          if (positionMode) {
            if (moveFrom < 0) {
              if (unit) moveFrom = i;
            } else {
              const from = moveFrom;
              moveFrom = -1;
              positionMode = false;
              await saveDeck(root, signal, saver, swapSlots(deck, from, i), cost, costCap(store.get('team'), levels()));
            }
            draw();
            return;
          }
          if (leaderMode) {
            leaderMode = false;
            if (unit && i !== deck.leader) await saveDeck(root, signal, saver, setLeader(deck, i), cost, costCap(store.get('team'), levels()));
            draw();
            return;
          }
          void openSquadPick(router, page, i);
        };
      }

      draw();
      onDispose(store.subscribe('decks', draw));
      onDispose(store.subscribe('units', draw));
      onDispose(store.subscribe('team', draw));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}

/** Dark plate under a unit: Lv / HP / COST over ATK / DEF / REC with captions from party_status_char_short. */
function statPlate(parent: HTMLElement, b: { x: number; y: number; w: number; h: number }, unit: Readonly<UserUnitInfo>, m: SquadUnitMst | undefined): void {
  const plate = el('div', { x: b.x, y: b.y, w: b.w, h: b.h, pointerEvents: 'none' }, parent);
  Object.assign(plate.style, { background: 'rgba(24,18,8,0.82)', border: '1px solid #8c7a4a', borderRadius: '3px', boxSizing: 'border-box' });
  elementMark(parent, Math.max(1, Number(m?.element ?? unit.element ?? 1)), { x: b.x - 6, y: b.y - 6, w: 15, h: 15 }).style.pointerEvents = 'none';
  const s = unitStats(unit);
  // Captions: party_status_char_short rows Lv.=0 HP=1 COST=5; party_status_char rows ATK=4 DEF=5 REC=6 (glyphs ~46px wide).
  type Cap = { art: string; row: number; src: number; w: number };
  const short = (row: number): Cap => ({ art: costChar, row, src: 57, w: 21 });
  const wide = (row: number): Cap => ({ art: statChar, row, src: 46, w: 17 });
  const rows: [Cap, string][][] = [
    [[short(0), String(unit.unit_lvl)], [short(1), String(s.hp.base + s.hp.ext)], [short(5), String(m?.cost ?? 0)]],
    [[wide(4), String(s.atk.base + s.atk.ext)], [wide(5), String(s.def.base + s.def.ext)], [wide(6), String(s.rec.base + s.rec.ext)]],
  ];
  const colW = (b.w - 6) / 3;
  rows.forEach((row, r) => row.forEach(([c, value], col) => {
    const x = b.x + 3 + col * colW, y = b.y + 2 + r * 11;
    sprite(parent, c.art, { x: 0, y: c.row * 30, w: c.src, h: 30 }, { x, y, w: c.w, h: 11 }).style.pointerEvents = 'none';
    textLabel(parent, { x: x + c.w, y: y - 1, w: colW - c.w, h: 12 }, value, { size: 8, align: 'right' }).el.style.pointerEvents = 'none';
  }));
}

/** Unit picker for one slot (PartyEditListScene2): Remove first when allowed, then owned units. */
export function squadPickScene(
  store: Store, progression: HeaderProgression, levels: () => readonly UserLevelMst[], saver: SquadSaver, deckNum: number, slot: number,
): Scene {
  return {
    assets: pickAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, rows] = await Promise.all([
        Layout.load(listLayout, 'fit'),
        loadTable<SquadUnitMst>('F_UNIT_MST', 'UnitMst'),
      ]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(rows.map(u => [u.id, u]));
      const cost = costLookup(store, mst);
      img(root, squadBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Select Unit', () => void router.pop());

      const deck = readDeck(store.get('decks').values(), deckNum);
      const cap = costCap(store.get('team'), levels());
      const commit = async (next: Deck) => {
        if (await saveDeck(root, signal, saver, next, cost, cap)) await router.pop();
      };
      type Cell = { kind: 'remove' } | { kind: 'unit'; id: string };
      const cells: Cell[] = [
        ...(canRemove(deck, slot) ? [{ kind: 'remove' as const }] : []),
        ...[...store.get('units').values()].map(u => ({ kind: 'unit' as const, id: String(u.user_unit_id) })),
      ];
      const cell = ui.box('unit_thum');
      const clip = { x: 0, y: cell.y - 4, w: 320, h: STAGE_H - 122 - cell.y };
      scrollList(root, clip, cells, (c, _, box) => {
        const b = { ...box, h: cell.h };
        if (c.kind === 'remove') {
          const w = el('div', b);
          img(w, `${removeFrame}1.png`, { x: 0, y: 0, w: b.w, h: b.h });
          w.className = 'btn';
          w.setAttribute('role', 'button');
          w.setAttribute('aria-label', 'Remove');
          w.onclick = () => void commit(remove(deck, slot));
          return w;
        }
        const unit = store.get('units').get(c.id)!;
        const m = mst.get(unit.unit_id);
        const icon = unitIcon(undefined, b, {
          unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: unit.unit_lvl,
        });
        icon.title = m?.unit_name ?? '';
        icon.setAttribute('role', 'button');
        icon.style.cursor = 'pointer';
        const at = deck.slots.indexOf(c.id);
        if (at >= 0) {
          // In this squad: dimmed like the original's in-party thumbnails, with its slot number.
          icon.style.filter = at === slot ? 'brightness(0.5)' : 'brightness(0.75)';
          textLabel(icon, { x: 0, y: 2, w: b.w - 3, h: 12 }, at === deck.leader ? 'L' : String(at + 1), { size: 10, align: 'right', color: '#ffe060' });
        }
        icon.onclick = () => void commit(assign(deck, slot, c.id));
        return icon;
      }, { cols: 5, pitchX: 60, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });
      const count = ui.box('unit_num');
      textLabel(root, count, `${store.get('units').size}`, { size: 11, align: 'right' });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
