// Raid field: the run's clock, your party's HP, the map's points (tap a reachable one to move), Harvest, Camp rest, Battle when a boss stands on your
// point, and Collect when the run is over. The map is a list of points here (no map art yet). Polls every 4 seconds.
import { music } from '../../audio/catalog.ts';
import type { RaidFieldResp } from '../../api/generated.ts';
import type { RaidService } from '../../game/services/raid.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { applyRaidFieldItem } from '../../battle/raid.ts';
import { loadRaidItemMasters, loadRaidMasters, RAID_POLL_MS, raidBag, raidBagFinds, raidField, raidFieldItemTargets, raidMap, raidMixRecipes, raidPurchaseStates } from './viewModel.ts';
import { raidRun } from './run.ts';

export function raidFieldScene(
  store: Store, progression: HeaderProgression, raid: RaidService,
  actions: { battle(router: Router, point: number, bossId: string): Promise<void>; result(router: Router, collected: Awaited<ReturnType<RaidService['collect']>>, title: string): Promise<void> },
): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const run = raidRun.get();
      if (!run) { void router.back(); return; }
      const masters = await loadRaidMasters();
      const itemMasters = await loadRaidItemMasters().catch(() => undefined);
      signal.throwIfAborted();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(root, run.title, () => void retire());
      const userId = () => store.get('user').user_id ?? '';
      const fail = (e: unknown) => alertDialog(root, e instanceof Error ? e.message : String(e), { signal });
      let field: RaidFieldResp | undefined;
      let at = Date.now();
      let busy = false;
      let previousBag: RaidFieldResp['bag'];

      const button = (x: number, y: number, w: number, h: number, label: string, on: () => void | Promise<unknown>, tone = 'linear-gradient(#35c,#127)') => {
        const b = el('div', { x, y, w, h }, body);
        Object.assign(b.style, { background: tone, border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (h - 14) / 2, w, h: 14 }, label, { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => { if (busy) return; busy = true; void Promise.resolve(on()).catch(fail).finally(() => { busy = false; }); };
        return b;
      };
      async function retire(): Promise<void> {
        if (!await confirmDialog(root, 'Give up this raid? You get no rewards.', { signal })) return;
        await raid.retire({ ...run!.ref, quick: run!.quick }).catch(fail);
        raidRun.set(undefined);
        await router.back();
      }
      async function poll(point?: number): Promise<void> {
        field = point === undefined ? await raid.pollField(run!.ref) : await raid.move(run!.ref, point);
        at = Date.now();
        if (previousBag !== undefined) {
          const finds = raidBagFinds(previousBag, field.bag);
          if (finds.length) void alertDialog(root, `You found: ${finds.map(f => `${itemMasters?.items.get(f.itemId)?.name ?? `Item ${f.itemId}`} x${f.count}`).join(', ')}`, { signal });
        }
        previousBag = field.bag;
        render();
      }
      async function collect(): Promise<void> {
        const reply = await raid.collect({ ...run!.ref, quick: run!.quick });
        raidRun.set(undefined);
        await raid.refreshAccount().catch(() => undefined);
        await actions.result(router, reply, run!.title);
      }

      /** The mission bag: what you hold, field items you can use on the party, and the recipes you can mix from it. */
      function openBag(party: RaidFieldResp['party'], bagRows: RaidFieldResp['bag']): void {
        if (!itemMasters) return void alertDialog(root, 'Item data is not available.', { signal });
        const shade = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '60', background: 'rgba(0,0,0,0.9)' }, root);
        const close = () => shade.remove();
        textLabel(shade, { x: 10, y: 14, w: 300, h: 16 }, 'Mission bag', { size: 13, align: 'center', color: '#ffe080' });
        const bag = raidBag(bagRows, itemMasters.items);
        textLabel(shade, { x: 10, y: 32, w: 300, h: 12 }, `${bag.used}/${bag.capacity} slots`, { size: 9, align: 'center', color: '#cde' });
        const box = el('div', { x: 6, y: 50, w: 308, h: STAGE_H - 50 - 56 }, shade);
        Object.assign(box.style, { overflowY: 'auto' });
        let y = 0;
        const line = (text: string, sub2: string, label?: string, tap?: () => void) => {
          const r = el('div', { x: 0, y, w: 300, h: 40 }, box);
          Object.assign(r.style, { border: '1px solid #6a5a2a', borderRadius: '3px', boxSizing: 'border-box', background: 'rgba(30,50,90,0.7)' });
          textLabel(r, { x: 8, y: 5, w: 210, h: 14 }, text, { size: 11 });
          textLabel(r, { x: 8, y: 22, w: 210, h: 12 }, sub2, { size: 8, color: '#cde' });
          if (label && tap) {
            const b = el('div', { x: 228, y: 8, w: 66, h: 24 }, r);
            Object.assign(b.style, { background: 'linear-gradient(#d33,#811)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
            b.setAttribute('role', 'button'); b.setAttribute('aria-label', `${label} ${text}`);
            textLabel(b, { x: 0, y: 5, w: 66, h: 12 }, label, { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
            b.onclick = () => { close(); tap(); };
          }
          y += 44;
        };
        if (!bag.stacks.length) line('The bag is empty.', 'Harvest at points to find materials.');
        for (const s of bag.stacks) {
          const item = s.item;
          const fieldUse = item ? raidFieldItemTargets(party, item) : undefined;
          line(`${item?.name ?? `Item ${s.item_id}`} x${s.item_num}`, (item as { description?: string } | undefined)?.description ?? '', fieldUse?.available ? 'Use' : undefined, () => {
            const target = fieldUse!.targets[0]!;
            const rows = applyRaidFieldItem(party, item!, { targetSlot: target.disp_order });
            if (!rows) return;
            void raid.useItem({ ref: run!.ref, itemId: String(s.item_id), fromBag: true, targetOrCount: target.disp_order, fieldEffect: true, party: rows }).then(() => poll()).catch(fail);
          });
        }
        const recipes = raidMixRecipes(itemMasters, new Set(itemMasters.recipes.map(r => r.id)), bagRows).filter(r => r.available);
        if (recipes.length) { y += 6; textLabel(box, { x: 0, y, w: 300, h: 14 }, 'Craft', { size: 10, color: '#ffd76a' }); y += 18; }
        for (const r of recipes) {
          line(r.product.name, r.materials.map(m => `${m.item?.name ?? m.itemId} ${m.have}/${m.need}`).join(' · '), 'Mix', () => {
            void raid.mixItems({ ref: run!.ref, orders: [{ recipeId: r.recipe.id, count: 1 }] }).then(() => poll()).catch(fail);
          });
        }
        const done = el('div', { x: 110, y: STAGE_H - 46, w: 100, h: 30 }, shade);
        Object.assign(done.style, { background: 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '4px', cursor: 'pointer', color: '#fff', textAlign: 'center', lineHeight: '28px', fontSize: '12px', boxSizing: 'border-box' });
        done.textContent = 'Close'; done.setAttribute('role', 'button'); done.setAttribute('aria-label', 'Close bag');
        done.onclick = close;
      }

      function render(): void {
        body.replaceChildren();
        el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.6)' }, body);
        if (!field) return void textLabel(body, { x: 10, y: 260, w: 300, h: 16 }, 'Loading…', { size: 12, align: 'center' });
        const f = raidField(field, userId(), at);
        const mm = masters.missions.find(m => String(m.id) === run!.missionId);
        const mins = Math.floor(f.seconds / 60), secs = f.seconds % 60;
        textLabel(body, { x: 10, y: 158, w: 300, h: 16 }, f.state === 'results' ? 'Run finished' : `Time ${mins}:${String(secs).padStart(2, '0')}`, { size: 13, align: 'center', color: '#ffe9b0' });
        f.party.slice(0, 5).forEach((p, i) => {
          unitIcon(body, { x: 10 + i * 60, y: 178, w: 40, h: 40 }, { unitId: Number(p.unit_id) });
          const frac = Math.max(0, Math.min(1, Number(p.now_hp) / Math.max(1, Number(p.max_hp))));
          el('div', { x: 10 + i * 60, y: 220, w: 40, h: 4, background: '#222' }, body);
          el('div', { x: 10 + i * 60, y: 220, w: Math.round(40 * frac), h: 4, background: frac < 0.2 ? '#d33' : '#3c3' }, body);
        });
        if (f.state === 'results') {
          textLabel(body, { x: 20, y: 250, w: 280, h: 30 }, f.mission.result === 2 ? 'Quest cleared!' : 'The quest is over.', { size: 14, align: 'center', color: '#ffd76a' });
          return void button(80, 300, 160, 36, 'Collect rewards', collect, 'linear-gradient(#d33,#811)');
        }
        if (f.state === 'no-hearts') {
          textLabel(body, { x: 10, y: 228, w: 300, h: 14 }, 'No hearts left.', { size: 10, align: 'center', color: '#f88' });
          button(90, 242, 140, 24, 'Buy a heart (1 gem)', async () => {
            const states = raidPurchaseStates({ aube: 0, aube_max: 0, rest_timer: 0 }, store.get('team').brave_coin ?? 0, { result: field!.room_mission[0].result, self: f.self });
            if (states.hearts.state !== 'available') throw new Error('You can\'t buy a heart right now.');
            await raid.refill({ kind: 'hearts', cost: states.hearts.cost, ref: run!.ref });
            await raid.refreshAccount().catch(() => undefined);
            await poll();
          });
        }
        const bossHere = f.encounter;
        if (bossHere) button(20, 236, 280, 32, 'Fight the boss!', () => actions.battle(router, f.self!.now_point, bossHere.mission_boss_id), 'linear-gradient(#d33,#811)');
        const map = mm ? raidMap(mm, masters, f.self?.now_point ?? 0, f.harvests) : undefined;
        if (!map) return;
        const here = map.points.find(p => p.current);
        if (here && here.picksLeft > 0) button(20, 272, 136, 24, `Harvest (${here.picksLeft} left)`, async () => { await raid.harvest({ ref: run!.ref, point: here.id }); await poll(); });
        if (here?.camp) button(164, 272, 136, 24, 'Rest at camp', async () => {
          await raid.camp({ ref: run!.ref, step: 'start' }); await raid.camp({ ref: run!.ref, step: 'rest' }); await raid.camp({ ref: run!.ref, step: 'end' }); await poll();
        });
        button(240, 158, 70, 20, 'Bag', () => openBag(f.party, f.bag));
        textLabel(body, { x: 10, y: 302, w: 300, h: 12 }, 'Move to', { size: 9, color: '#d9c48a' });
        scrollList(body, { x: 0, y: 318, w: 320, h: STAGE_H - 78 - 318 }, map.points.filter(p => p.canMove), (p, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 34 });
          c.setAttribute('role', 'button'); c.setAttribute('aria-label', `Move to ${p.name || p.id}`);
          Object.assign(c.style, { cursor: 'pointer', borderBottom: '1px solid #6a5a2a' });
          textLabel(c, { x: 14, y: 10, w: 200, h: 14 }, `${p.name || `Point ${p.id}`}${p.camp ? ' (camp)' : ''}`, { size: 11 });
          if (p.picksLeft) textLabel(c, { x: 220, y: 10, w: 88, h: 12 }, `${p.picksLeft} to harvest`, { size: 8, align: 'right', color: '#cdbb8a' });
          c.onclick = () => { if (!busy) { busy = true; void poll(p.id).catch(fail).finally(() => { busy = false; }); } };
          return c;
        }, { pitchY: 35, cellH: 35 });
      }

      render();
      void poll().catch(fail);
      const timer = window.setInterval(() => { if (!busy) void poll().catch(() => undefined); }, RAID_POLL_MS);
      const tick = window.setInterval(() => { if (field) render(); }, 1000);
      onDispose(() => { clearInterval(timer); clearInterval(tick); });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
