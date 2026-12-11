// Strategy Zone party (the original's "New Trial" party set): up to five field units (the first is the leader) plus the mission's reserve bench.
// Tap a slot to choose a unit, Auto fills it from your best units, Start saves deck 99 (TrialDeckEdit) and begins the fight.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import { strategyRulesForMission } from '../../battle/strategy.ts';
import type { Store } from '../../game/store.ts';
import type { TrialService } from '../../game/services/trial.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { strategyPlan } from './plan.ts';

interface UnitRow { id: number; unit_name: string; rarity?: number; element?: number }
let working: { main: (string | null)[]; reserves: (string | null)[] } | undefined;

export function strategyPartyScene(
  store: Store, progression: HeaderProgression, trial: TrialService, mission: { id: number; title: string },
  start: (router: Router) => Promise<void>,
): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const rules = strategyRulesForMission(mission.id);
      if (!rules) { await alertDialog(root, 'This Strategy Zone mission has no rules in the client data.'); void router.back(); return; }
      const unitRows = await loadTable<UnitRow>('F_UNIT_MST', 'UnitMst');
      signal.throwIfAborted();
      const mst = new Map(unitRows.map(u => [u.id, u]));
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(root, 'Strategy Squad', () => void router.pop());
      const fail = (e: unknown) => alertDialog(root, e instanceof Error ? e.message : String(e), { signal });

      if (!working) {
        const saved = await trial.loadStrategy().catch(() => ({ main: [] as string[], reserves: [] as string[] }));
        working = { main: [...saved.main, ...Array(5).fill(null)].slice(0, 5), reserves: [...saved.reserves, ...Array(rules.maxReserves).fill(null)].slice(0, rules.maxReserves) };
      } else working = { main: working.main.slice(0, 5), reserves: [...working.reserves, ...Array(rules.maxReserves).fill(null)].slice(0, rules.maxReserves) };
      const w = working;
      const owned = () => [...store.get('units').values()];
      const used = () => new Set([...w.main, ...w.reserves].filter((x): x is string => !!x));

      function render(): void {
        body.replaceChildren();
        el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.62)' }, body);
        textLabel(body, { x: 10, y: 160, w: 300, h: 14 }, `${mission.title}`, { size: 12, align: 'center', color: '#ffe9b0' });
        textLabel(body, { x: 10, y: 178, w: 300, h: 12 }, `Field (the first is the leader)`, { size: 10, color: '#d9c48a' });
        w.main.forEach((id, i) => slot(8 + i * 61, 194, id, () => pick('main', i)));
        textLabel(body, { x: 10, y: 262, w: 300, h: 12 }, `Reserves (up to ${rules!.maxReserves}) · rest ${rules!.restTurns} turns after a swap`, { size: 10, color: '#d9c48a' });
        w.reserves.forEach((id, i) => slot(8 + (i % 5) * 61, 278 + Math.floor(i / 5) * 62, id, () => pick('reserves', i)));
        button(10, 424, 100, 28, 'Auto fill', () => { auto(); render(); }, 'linear-gradient(#35c,#127)');
        button(116, 424, 96, 28, 'Clear', () => { w.main.fill(null); w.reserves.fill(null); render(); }, 'linear-gradient(#555,#222)');
        button(218, 424, 92, 28, 'Start', async () => {
          const main = w.main.filter((x): x is string => !!x);
          if (!main.length) return void await alertDialog(root, 'Choose at least one field unit.', { signal });
          const reserves = w.reserves.filter((x): x is string => !!x);
          await trial.saveStrategy({ main, reserves }, rules!.maxReserves);
          strategyPlan.missionId = mission.id; strategyPlan.main = main; strategyPlan.reserves = reserves;
          await start(router);
        }, 'linear-gradient(#d33,#811)');
      }
      function slot(x: number, y: number, id: string | null, tap: () => void): void {
        const c = el('div', { x, y, w: 56, h: 58 }, body);
        c.setAttribute('role', 'button'); c.setAttribute('aria-label', id ? 'Change unit' : 'Choose unit');
        Object.assign(c.style, { border: '1px solid #6a5a2a', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer', background: 'rgba(0,0,0,0.4)' });
        const u = id ? store.get('units').get(id) : undefined;
        if (u) unitIcon(c, { x: 3, y: 3, w: 50, h: 50 }, { unitId: u.unit_id, rarity: mst.get(u.unit_id)?.rarity, element: mst.get(u.unit_id)?.element });
        else textLabel(c, { x: 0, y: 20, w: 56, h: 14 }, '+', { size: 16, align: 'center', color: '#888' });
        c.onclick = tap;
      }
      function auto(): void {
        const taken = new Set<string>();
        const ranked = owned().sort((a, b) => (mst.get(b.unit_id)?.rarity ?? 0) - (mst.get(a.unit_id)?.rarity ?? 0) || (b.base_atk ?? 0) - (a.base_atk ?? 0));
        const take = () => { const u = ranked.find(r => !taken.has(String(r.user_unit_id))); if (!u) return null; taken.add(String(u.user_unit_id)); return String(u.user_unit_id); };
        for (let i = 0; i < 5; i++) w.main[i] = take();
        for (let i = 0; i < w.reserves.length; i++) w.reserves[i] = take();
      }
      function pick(kind: 'main' | 'reserves', index: number): void {
        const shade = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '60', background: 'rgba(0,0,0,0.88)' }, root);
        const done = () => shade.remove();
        textLabel(shade, { x: 10, y: 14, w: 300, h: 16 }, kind === 'main' ? (index === 0 ? 'Choose the leader' : 'Choose a field unit') : 'Choose a reserve', { size: 13, align: 'center', color: '#ffe080' });
        const list = el('div', { x: 6, y: 40, w: 308, h: STAGE_H - 40 - 56 }, shade);
        Object.assign(list.style, { overflowY: 'auto' });
        const taken = used();
        const current = (kind === 'main' ? w.main : w.reserves)[index];
        const rows = owned().filter(u => !taken.has(String(u.user_unit_id)) || String(u.user_unit_id) === current)
          .sort((a, b) => (mst.get(b.unit_id)?.rarity ?? 0) - (mst.get(a.unit_id)?.rarity ?? 0) || b.unit_lvl - a.unit_lvl);
        rows.forEach((u, i) => {
          const r = el('div', { x: 0, y: i * 54, w: 300, h: 50 }, list);
          r.setAttribute('role', 'button'); r.setAttribute('aria-label', `${mst.get(u.unit_id)?.unit_name ?? u.unit_id} ${u.user_unit_id}`);
          Object.assign(r.style, { border: '1px solid #6a5a2a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer', background: 'rgba(30,60,120,0.6)' });
          unitIcon(r, { x: 3, y: 3, w: 44, h: 44 }, { unitId: u.unit_id, rarity: mst.get(u.unit_id)?.rarity, element: mst.get(u.unit_id)?.element });
          textLabel(r, { x: 56, y: 8, w: 230, h: 14 }, mst.get(u.unit_id)?.unit_name ?? String(u.unit_id), { size: 12 });
          textLabel(r, { x: 56, y: 26, w: 230, h: 12 }, `Lv ${u.unit_lvl}`, { size: 9, color: '#cde' });
          r.onclick = () => { (kind === 'main' ? w.main : w.reserves)[index] = String(u.user_unit_id); done(); render(); };
        });
        const rm = el('div', { x: 10, y: STAGE_H - 46, w: 140, h: 30, zIndex: '61' }, shade);
        Object.assign(rm.style, { background: 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '4px', cursor: 'pointer', color: '#fff', textAlign: 'center', lineHeight: '28px', fontSize: '12px', boxSizing: 'border-box' });
        rm.textContent = 'Empty this slot'; rm.setAttribute('role', 'button'); rm.setAttribute('aria-label', 'Empty slot');
        rm.onclick = () => { (kind === 'main' ? w.main : w.reserves)[index] = null; done(); render(); };
        const cancel = el('div', { x: 170, y: STAGE_H - 46, w: 140, h: 30, zIndex: '61' }, shade);
        Object.assign(cancel.style, { background: 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '4px', cursor: 'pointer', color: '#fff', textAlign: 'center', lineHeight: '28px', fontSize: '12px', boxSizing: 'border-box' });
        cancel.textContent = 'Cancel'; cancel.setAttribute('role', 'button'); cancel.setAttribute('aria-label', 'Cancel');
        cancel.onclick = done;
      }
      function button(x: number, y: number, bw: number, bh: number, label: string, on: () => void | Promise<unknown>, tone: string): void {
        const b = el('div', { x, y, w: bw, h: bh }, body);
        Object.assign(b.style, { background: tone, border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (bh - 14) / 2, w: bw, h: 14 }, label, { size: 11, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => void Promise.resolve(on()).catch(fail);
      }
      render();
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
