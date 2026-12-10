// Trial party (TrialPartyTopScene, layout_new_trial_party_set.csv spirit): three squads of five slots; tap a slot to choose a unit,
// Start saves the squads (TrialDeckEdit) and begins the battle. The first squad fights first and the others step in as each one is wiped.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { TrialService } from '../../game/services/trial.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { openSortFilter, viewUnits } from '../unitList/view.ts';
import { trialPlan } from './plan.ts';
import { assign, canStart, compact, fromRows, SLOTS, SQUADS, squadUnits, toRows, usedUnits, type Squads } from './viewModel.ts';

interface UnitRow { id: number; unit_name: string; rarity?: number; element?: number }
let working: Squads | undefined;

export function trialPartyScene(
  store: Store, progression: HeaderProgression, trial: TrialService, mission: { id: number; title: string; background: string },
  start: (router: import('../../ui/scene.ts').Router) => Promise<void>,
): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const unitRows = await loadTable<UnitRow>('F_UNIT_MST', 'UnitMst');
      signal.throwIfAborted();
      const mst = new Map(unitRows.map(u => [u.id, u]));
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Trial Squads', () => void router.pop());
      const owned = () => new Set([...store.get('units').values()].map(u => u.user_unit_id));
      const unitOf = (id: number) => store.get('units').get(String(id));

      async function load(): Promise<void> {
        if (!working) {
          try { await trial.load(); } catch (e) { console.warn('trial deck', e); }
          working = fromRows(store.get('trialDecks'), owned());
        }
        render();
      }

      function pick(squad: number, slot: number): void {
        const dim = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '40', background: 'rgba(0,0,0,0.88)' }, root);
        const used = usedUnits(working!);
        const draw = () => {
          dim.replaceChildren();
          textLabel(dim, { x: 14, y: 100, w: 292, h: 16 }, `Squad ${squad + 1} · slot ${slot + 1}`, { size: 13, align: 'center' });
          const units = viewUnits(store, mst as never).filter(u => !used.has(u.user_unit_id) || working![squad]![slot] === u.user_unit_id);
          scrollList(dim, { x: 0, y: 124, w: 320, h: STAGE_H - 57 - 124 - 56 }, units, (u, _i, box) => {
            const m = mst.get(u.unit_id);
            const icon = unitIcon(undefined, { ...box, h: 51 }, { unitId: u.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: u.unit_lvl });
            icon.className = 'btn';
            icon.setAttribute('aria-label', `pick ${u.user_unit_id}`);
            if (working![squad]![slot] === u.user_unit_id) icon.style.outline = '2px solid #ffe060';
            icon.onclick = () => { working = assign(working!, squad, slot, u.user_unit_id); dim.remove(); render(); };
            return icon;
          }, { cols: 5, pitchX: 60, pitchY: 62, x0: 10, y0: 4, cellW: 51, cellH: 56 });
          artButton(dim, { x: 20, y: STAGE_H - 57 - 48, w: 130, h: 38 }, { text: 'Empty slot' }, () => { working = assign(working!, squad, slot, undefined); dim.remove(); render(); });
          artButton(dim, { x: 170, y: STAGE_H - 57 - 48, w: 130, h: 38 }, { text: 'Cancel' }, () => dim.remove());
          const sort = artButton(dim, { x: 250, y: 96, w: 62, h: 22 }, { text: 'Sort' }, () => openSortFilter(dim, draw));
          sort.el.style.zIndex = '12';
        };
        draw();
      }

      function render(): void {
        body.replaceChildren();
        if (!working) { textLabel(body, { x: 20, y: 240, w: 280, h: 20 }, 'Loading…', { size: 12, align: 'center' }); return; }
        textLabel(body, { x: 14, y: 156, w: 292, h: 28 }, `${mission.title}: three squads fight in turn. When one is wiped the next steps in.`, { size: 9, wrap: true });
        for (let s = 0; s < SQUADS; s++) {
          const y = 190 + s * 96;
          const c = el('div', { x: 0, y, w: 320, h: 92 }, body);
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 92 });
          textLabel(c, { x: 14, y: 4, w: 120, h: 12 }, `Squad ${s + 1}`, { size: 10, color: '#ffe080' });
          for (let slot = 0; slot < SLOTS; slot++) {
            const id = working[s]![slot];
            const u = id === undefined ? undefined : unitOf(id);
            const x = 10 + slot * 60;
            if (u) {
              const m = mst.get(u.unit_id);
              const icon = unitIcon(c, { x, y: 22, w: 51, h: 51 }, { unitId: u.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: u.unit_lvl });
              icon.className = 'btn';
              icon.setAttribute('aria-label', `slot ${s}:${slot}`);
              icon.onclick = () => pick(s, slot);
            } else {
              const e = el('div', { x, y: 22, w: 51, h: 51, background: 'rgba(0,0,0,.45)', border: '1px solid #6a5a2a', borderRadius: '3px', boxSizing: 'border-box' }, c);
              e.className = 'btn';
              e.setAttribute('aria-label', `slot ${s}:${slot}`);
              e.onclick = () => pick(s, slot);
            }
          }
          textLabel(c, { x: 14, y: 76, w: 292, h: 12 }, slot0Label(working[s]!), { size: 8, color: '#c8b88a' });
        }
        const go = artButton(body, { x: 100, y: 190 + SQUADS * 96 + 6, w: 120, h: 38 }, { text: 'Start' }, async () => {
          const squads = compact(working!);
          if (!canStart(squads)) { await alertDialog(root, 'Put at least one unit in the first squad.', { signal }); return; }
          working = squads;
          try { await trial.save(toRows(squads)); } catch (e) { console.warn('trial save', e); await alertDialog(root, 'The squads could not be saved.', { signal }); return; }
          trialPlan.missionId = mission.id;
          trialPlan.squads = squadUnits(squads).filter(s => s.length);
          await start(router);
        });
        go.el.setAttribute('aria-label', 'start trial');
      }
      const slot0Label = (squad: readonly (number | undefined)[]) => {
        const lead = squad.find(u => u !== undefined);
        const u = lead === undefined ? undefined : unitOf(lead);
        return u ? `Leader: ${mst.get(u.unit_id)?.unit_name ?? `Unit ${u.unit_id}`}` : 'Empty';
      };
      render();
      void load();
      onDispose(store.subscribe('units', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
