// Karma injection (MyTownFacilityExtScene2, layout_mytown_facility_ext.csv): pick a facility or resource area on the right,
// see its level, the karma gauge and what the next level brings on the left, and inject karma (TownFacilityUpdate).
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { TownLocationMst } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { TownService } from '../../game/services/town.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { button, img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { EXT, extAssets, extLayout, LOCATE_ICON } from './assets.ts';
import { costToNext, inject, karmaToNext, maxLevel, minLevel, recipesAt, type FacilityMst, type LevelLike, type LevelMst } from './viewModel.ts';

export interface ExtData { facilities: () => readonly FacilityMst[]; levels: () => readonly LevelMst[]; locations: () => readonly TownLocationMst[]; locationLevels: () => readonly (LevelLike & { lvup_description?: string })[] }
export type ExtSelect = { kind: 'facility' | 'location'; id: number };
interface Entry { kind: 'facility' | 'location'; id: number; name: string; icon: string }

// The router re-creates a popped-to scene from its factory, so the selection lives outside it.
const picked: { value?: ExtSelect } = {};

export function townExtScene(store: Store, progression: HeaderProgression, data: ExtData, town: TownService, start?: ExtSelect): Scene {
  return {
    assets: extAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, recipes, itemRows] = await Promise.all([
        Layout.load(extLayout, 'fit'),
        loadTable<{ id: number; item_id: number }>('F_RECIPE_MST', 'ReceipeMst').catch(() => []),
        loadTable<{ id: number; name: string }>('F_ITEM_MST', 'ItemMst').catch(() => []),
      ]);
      signal.throwIfAborted();
      const resultOf = new Map(recipes.map(r => [Number(r.id), Number(r.item_id)]));
      const itemName = new Map(itemRows.map(r => [Number(r.id), r.name]));
      if (start) picked.value = start;
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Upgrades', () => { picked.value = undefined; void router.pop(); });

      const entries = (): Entry[] => [
        ...data.facilities().filter(f => maxLevel(data.levels(), f.id) > 0).map(f => ({ kind: 'facility' as const, id: f.id, name: f.name, icon: f.id === 1 ? 'facility_sphere' : 'facility_item' })),
        ...data.locations().map(l => ({ kind: 'location' as const, id: l.id, name: l.name, icon: LOCATE_ICON[l.id] ?? 'locate_field' })),
      ];
      const levelsOf = (e: Entry): readonly LevelLike[] => (e.kind === 'facility' ? data.levels() : data.locationLevels());
      const stateOf = (e: Entry) => {
        const own = e.kind === 'facility' ? store.get('townFacilities').get(e.id) : store.get('townLocations').get(e.id);
        return { facility_id: e.id, lv: own?.lv ?? minLevel(levelsOf(e), e.id), karma: own?.karma ?? 0 };
      };
      let index = Math.max(0, entries().findIndex(e => e.kind === (picked.value?.kind ?? 'facility') && e.id === picked.value?.id));

      function render(): void {
        body.replaceChildren();
        const list = entries();
        if (!list.length) { textLabel(body, { x: 20, y: 200, w: 280, h: 30 }, 'The town has nothing to upgrade yet.', { size: 12, align: 'center' }); return; }
        index = Math.min(index, list.length - 1);
        const e = list[index]!;
        picked.value = { kind: e.kind, id: e.id };
        const ui = bindLayout(layout, body);
        const levels = levelsOf(e), state = stateOf(e);
        const top = maxLevel(levels, e.id), need = karmaToNext(levels, state);
        const cost = costToNext(levels, state);
        const karma = Number(store.get('team').karma ?? 0);

        // Left panel: frame, name, level, gauge, what the next level brings, karma cost.
        const fr = ui.box('exp_frame');
        img(body, `${EXT}/exp_frame1.png`, { x: fr.x + (fr.w - 231) / 2, y: fr.y + (fr.h - 278.5) / 2, w: 231, h: 278.5 });
        const label = (id: string, text: string, size: number, align: 'left' | 'center' | 'right' = 'left') => { const b = ui.box(id); textLabel(body, { x: b.x, y: b.y, w: b.w, h: b.h }, text, { size, align }); };
        label('facility_name', e.name, 14, 'center');
        label('facility_lv', `Lv ${state.lv}${state.lv >= top ? ' (max)' : ''}`, 12, 'center');
        const g = ui.box('exp_gauge'), gb = ui.box('exp_gauge_bar');
        img(body, `${EXT}/exp_frame2.png`, { x: g.x, y: g.y, w: g.w, h: g.h });
        const ratio = state.lv >= top ? 1 : cost > 0 ? Math.min(1, state.karma / cost) : 0;
        const bar = el('div', { x: gb.x, y: gb.y + gb.h * (1 - ratio), w: gb.w, h: gb.h * ratio, overflow: 'hidden' }, body);
        img(bar, `${EXT}/exp_full.png`, { x: 0, y: -(gb.h * (1 - ratio)) + (gb.h - 160), w: gb.w, h: 160 });
        label('next_level_cap', state.lv >= top ? 'Maximum level' : 'Next level', 10, 'center');
        if (state.lv < top) {
          const lines = e.kind === 'facility'
            ? recipesAt(data.levels(), e.id, state.lv + 1).map(r => `${itemName.get(resultOf.get(r) ?? 0) ?? `Recipe ${r}`} recipe`).slice(0, 3)
            : String(data.locationLevels().find(l => l.id === e.id && l.lv === state.lv + 1)?.lvup_description ?? '').split(/<br\s*\/?>/i).filter(Boolean).slice(0, 3);
          lines.forEach((t, i) => label(`next_lv_item${i + 1}`, t, 10, 'center'));
          label('next_level_exp_cap', 'Karma to next level', 9, 'center');
          label('next_level_exp', `${state.karma}/${cost}`, 11, 'center');
        }
        const amount = Math.min(need, karma);
        const kb = ui.box('karma_injection_btn');
        const inj = button(body, `${EXT}/karma_injection_btn`, { x: kb.x + (kb.w - 44) / 2, y: kb.y - 6, w: 44, h: 44 }, async () => {
          const r = inject(levels, state, amount);
          if (r.spent <= 0) return;
          if (!await confirmDialog(root, `Inject ${r.spent} Karma into ${e.name}?`, { signal })) return;
          try {
            await town.upgrade(e.kind === 'facility' ? { changes: [r.state], spent: r.spent } : { locationChanges: [r.state], spent: r.spent });
          } catch (err) {
            console.warn('town upgrade', err);
            await alertDialog(root, 'The upgrade could not be saved.', { signal });
          }
        }, ['1.png', '2.png']);
        inj.setAttribute('aria-label', 'inject');
        if (amount <= 0) { inj.style.filter = 'grayscale(1) brightness(.6)'; inj.style.pointerEvents = 'none'; }

        // Right column: the facility / area selector with its highlight frame and up / down arrows.
        const sf = ui.box('select_facility_frame');
        img(body, `${EXT}/select_facility_frame.png`, { x: sf.x, y: sf.y, w: sf.w, h: sf.h });
        for (const off of [-1, 0, 1]) {
          const t = list[index + off];
          if (!t) continue;
          const icon = img(body, `${EXT}/${t.icon}.png`, { x: sf.x + (sf.w - 77) / 2, y: sf.y + (sf.h - 77) / 2 + off * 92, w: 77, h: 77 });
          icon.className = 'btn';
          icon.setAttribute('aria-label', `select ${t.name}`);
          if (off) { icon.style.opacity = '0.55'; icon.onclick = () => { index += off; render(); }; }
        }
        for (const [id, dir] of [['arrow_up', -1], ['arrow_down', 1]] as const) {
          const b = ui.box(id);
          const a = img(body, `${EXT}/select_facility_arrow.png`, { x: b.x + (b.w - 34) / 2, y: b.y + (b.h - 18) / 2, w: 34, h: 18 });
          if (dir > 0) a.style.transform = 'scaleY(-1)';
          a.className = 'btn';
          a.setAttribute('aria-label', id);
          a.onclick = () => { index = (index + dir + list.length) % list.length; render(); };
        }
      }
      render();
      for (const s of ['townFacilities', 'townLocations', 'team'] as const) onDispose(store.subscribe(s, render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
