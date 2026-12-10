// Battle screen with the original battle art and controls (see work/re/BATTLE_UI_SPEC.md):
// field canvas (battle/view/field.ts), unit panels (view/panel.ts), header/AUTO/items (view/hud.ts).
// Input like the original: tap a unit panel = that unit attacks now (Battle.act); swipe it up =
// Brave Burst when its gauge is full; tap an enemy to target it. When every living unit has acted
// (or on AUTO) the enemy phase runs (Battle.endPlayerPhase) and is animated.
import { el, STAGE_H } from '../../ui/stage.ts';
import { contentUrl } from '../../ui/paths.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { Battle, type BattleEvent, type Fighter } from '../../battle/engine.ts';
import type { FrontierRun, quests } from '../../game/services/quest.ts';
import type { MissionEndResp, MissionRewardInfo, ReinforcementInfo } from '../../api/generated.ts';
import { helperUnit } from '../../game/services/friends.ts';
import type { AiTable } from '../../battle/ai.ts';
import { attachEnemyBehaviour, buildParty, buildWaves } from '../../battle/setup.ts';
import { BattleFx } from '../../battle/view/effects.ts';
import { AILMENT_NAMES, popBadge, StatusLayer } from '../../battle/view/statusIcons.ts';
import { Field, FIELD_H, TICK_MS, type Actor } from '../../battle/view/field.ts';
import { UnitPanel, emptyPanel } from '../../battle/view/panel.ts';
import { Hud } from '../../battle/view/hud.ts';
import { loadBattleLayout, PARTY_POS, OFFSET_Y } from '../../battle/view/layout.ts';
import { loadTable } from '../../data/tables.ts';
import { itemDef, type ItemRow } from '../../battle/items.ts';
import { openResult } from '../routes.ts';
import { createTally } from '../../frontier/tally.ts';
import { scoreFrontierRun, type FrontierMission } from '../../frontier/score.ts';
import { battleAssets, battleBackground, preloadBattleAssets } from './assets.ts';
import { BattleClock } from '../../battle/view/clock.ts';

export const battleScene = (
  missionId: number, title: string, bgImg: string,
  units: Parameters<typeof buildParty>[0], questService: typeof quests,
  playSe?: (cue: string) => void, helper?: ReinforcementInfo,
  loadout: () => readonly { item_id: number; item_num: number }[] = () => [],
  /** Trials: the 2nd and 3rd squads (each up to 5 units) that step in when the active squad is wiped. */
  extraSquads: Parameters<typeof buildParty>[0][] = [],
  /** Frontier Gate floor: the run it belongs to; `done` replaces the normal result screen (next floor / run result). */
  gate?: { run: FrontierRun; progress: number; boost?: { hp: number; atk: number; def: number; rec: number }; carry?: { key: string; hp: number; bc: number }[]; save?(party: Fighter[]): void; done(router: Router, win: boolean, reward: MissionRewardInfo, end: MissionEndResp | undefined): Promise<void> },
  /** Frontier Hunter: the event and quest scoring rows; the run is scored by the client (frontier/score.ts) and `done` shows the result. */
  hunter?: { eventId: number; mission: FrontierMission; done(router: Router, win: boolean, reward: MissionRewardInfo, end: MissionEndResp | undefined, score: bigint, previousBest: string | undefined): Promise<void> },
): Scene => {
  let onBack: Scene['onBack'];
  return {
    assets: battleAssets(bgImg),
    bgm: `mission:${missionId}`,
    onBack: () => onBack?.() ?? false,
    async mount({ root: stageRoot, router, signal, onDispose }) {
      stageRoot.style.background = '#000';
      // The battle is authored for 320x568. On a taller screen the extra height goes to the top: the field
      // background extends upward (as the original does) and the whole battle sits at the bottom.
      const extra = STAGE_H - 568;
      if (extra > 0) {
        const top = el('img', { x: 0, y: 0, w: 320, h: extra + 40, objectFit: 'cover', objectPosition: 'center top' }, stageRoot);
        top.src = contentUrl(battleBackground(bgImg));
      }
      const root = extra > 0 ? el('div', { x: 0, y: extra, w: 320, h: 568 }, stageRoot) : stageRoot;
      const bg = el('img', { x: 0, y: 40, w: 320, h: FIELD_H - 40, objectFit: 'cover', objectPosition: 'center bottom' }, root);
      bg.src = contentUrl(battleBackground(bgImg));
      el('div', { x: 0, y: FIELD_H, w: 320, h: 568 - FIELD_H, background: '#05060a' }, root);

      const clock = new BattleClock(signal);
      onDispose(() => {
        for (const animation of root.getAnimations({ subtree: true })) animation.cancel();
      });

      let submitted = false;
      let abandoning: Promise<void> | undefined;
      const [party, L, reserves] = await Promise.all([buildParty(units, helper ? helperUnit(helper) : undefined), loadBattleLayout(), Promise.all(extraSquads.map((squad, i) => buildParty(squad, undefined, `s${i + 1}`)))]);
      signal.throwIfAborted();
      if (gate?.boost) for (const f of party) {
        const b = gate.boost;
        f.maxHp = Math.round(f.maxHp * b.hp / 100); f.hp = f.maxHp; f.atk = Math.round(f.atk * b.atk / 100);
        f.def = Math.round(f.def * b.def / 100); f.rec = Math.round(f.rec * b.rec / 100);
      }
      for (const c of gate?.carry ?? []) {
        const f = party.find(p => p.key === c.key);
        if (f) { f.hp = Math.min(f.maxHp, c.hp); f.bc = c.bc; }
      }
      const attempt = await questService.start(missionId, helper, gate?.run, hunter?.eventId);
      const abandon = () => abandoning ??= attempt.abandon();
      onDispose(() => {
        if (!submitted) void abandon().catch(error => console.error('Quest reconciliation failed', error));
      });
      signal.throwIfAborted();
      const waves = buildWaves(attempt.waves);
      // Monster AI rows (public/ai.json) and monster skills; without the table the monsters just attack.
      await fetch('/ai.json').then(r => r.json() as Promise<AiTable>)
        .then(table => attachEnemyBehaviour(waves, table, (attempt.waves.skills ?? []) as never))
        .catch(error => console.warn('enemy AI unavailable, monsters will only attack', error));
      signal.throwIfAborted();
      const { lease, animations } = await preloadBattleAssets([...party, ...reserves.flat()], waves, signal);
      onDispose(() => lease.release());
      signal.throwIfAborted();
      const battle = new Battle(party, waves);
      battle.reserves = reserves;
      const f = new Field(root, clock);
      const fx = new BattleFx(root, signal);
      const statusLayer = new StatusLayer(root, FIELD_H);
      if (import.meta.env.DEV) Object.assign(window, { __battleFx: fx, __battleDbg: { party, field: f, refreshHud: () => refresh() } }); // screenshots / manual checks
      // Display state lags the engine so numbers and gauges change when the animation shows it.
      const shown = new Map<string, { hp: number; bc: number }>();
      const show = (x: Fighter) => { let s = shown.get(x.key); if (!s) shown.set(x.key, (s = { hp: x.hp, bc: x.bc })); return s; };
      party.forEach(show);
      let zel = 0, karma = 0;
      let auto = false;
      const acting = new Set<string>();

      let finished = false;
      let submitFailed = false;
      let leaving = false;
      onBack = async () => {
        if (leaving || signal.aborted) return false;
        if (submitFailed) return true;
        if (finished || battle.over) return false;
        const confirmed = await confirmDialog(root, 'Give up this quest?', { signal });
        if (!confirmed || battle.over || signal.aborted) return false;
        leaving = true;
        try {
          await abandon();
        } catch (error) {
          await alertDialog(root, error instanceof Error ? error.message : String(error), { signal });
        }
        return !signal.aborted;
      };
      const hud = new Hud(root, L, clock, () => {
        if (leaving || finished || battle.over) return;
        auto = !auto;
        hud.setAuto(auto);
        if (auto) autoStep();
      }, () => void router.back());
      hud.rewards(0, 0, 0);
      // Item bar: the loadout's battle items; a use runs the item's proc (Battle.useItem) and spends one.
      const itemRows = new Map((await loadTable<ItemRow>('F_ITEM_MST', 'ItemMst').catch(() => [] as ItemRow[])).map(r => [r.id, r]));
      const stock = new Map(loadout().filter(l => l.item_num > 0 && itemDef(itemRows.get(l.item_id) ?? ({} as ItemRow))).map(l => [l.item_id, l.item_num]));
      const drawItems = () => hud.setItems([...stock].filter(([, n]) => n > 0).map(([id, count]) => ({ id, count, thumb: itemRows.get(id)!.thumbnail })), useItem);
      function useItem(id: number) {
        const def = itemDef(itemRows.get(id)!);
        if (!def || signal.aborted || leaving || lock || finished || battle.over || (stock.get(id) ?? 0) <= 0) return;
        const revive = def.procs.some(p => p.id === 12 || p.id === 66);
        const pool = party.filter(x => (revive ? x.hp <= 0 : x.hp > 0));
        const target = pool.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!target) return;
        const ev = battle.useItem(id, def, target.key);
        if (!ev.length) return;
        stock.set(id, (stock.get(id) ?? 1) - 1);
        drawItems();
        refresh();
        void run(ev);
      }
      if (stock.size) drawItems();
      const panels = new Map<string, UnitPanel>();
      const refresh = () => {
        if (signal.aborted || leaving) return;
        for (const p of party) {
          const s = show(p);
          panels.get(p.key)?.update({ hp: s.hp, bc: s.bc, acting: acting.has(p.key), acted: battle.acted.has(p.key) && !acting.has(p.key) }, battle.canBurst(p) && s.bc >= (p.burst?.cost ?? Infinity));
        }
        // Buff / debuff / ailment icons above every unit on the field.
        for (const actor of f.actors.values()) statusLayer.update(actor.f, f.centre(actor), actor.f.hp > 0 && !actor.dying);
        const t = f.targetKey ? f.actors.get(f.targetKey)?.f : undefined;
        hud.showEnemy(t ? { ...t, hp: show(t).hp } : undefined);
      };
      const emptyPanels: HTMLElement[] = [];
      const placeParty = () => {
        for (const e of emptyPanels.splice(0)) e.remove();
        for (const panel of panels.values()) panel.root.remove();
        panels.clear();
        for (const [k, a] of [...f.actors]) if (a.f.side === 'player') f.actors.delete(k);
        const used = new Set<number>();
        party.forEach((p, i) => {
          const slot = p.slot ?? i;
          used.add(slot);
          const [x, y] = PARTY_POS[slot] ?? PARTY_POS[0]!;
          f.addActor(p, x, y + OFFSET_Y, 1, animations.get(String(p.unitId)));
          panels.set(p.key, new UnitPanel(root, p, slot, L, clock, (k) => command(k, 'attack'), (k) => command(k, 'burst'), (k) => command(k, 'guard')));
        });
        for (let i = 0; i < 6; i++) if (!used.has(i)) emptyPanels.push(emptyPanel(root, i, L));
      };
      placeParty();
      const placeWave = (enemies: Fighter[]) => {
        f.removeEnemies();
        for (const e of enemies) {
          show(e);
          f.addActor(e, (e.pos?.x ?? 240) / 2, (e.pos?.y ?? 300) / 2 + OFFSET_Y, -1, animations.get(String(e.unitId)));
        }
        f.targetKey = undefined;
      };

      // Tap an enemy to target it (PlayerParty::setLockMark + battle_target_mark.png).
      f.canvas.addEventListener('pointerdown', (ev) => {
        if (leaving || finished) return;
        const r = f.canvas.getBoundingClientRect();
        const a = f.enemyAt(((ev.clientX - r.left) / r.width) * 320, ((ev.clientY - r.top) / r.height) * FIELD_H);
        if (a) { f.targetKey = a.f.key; refresh(); }
      }, { signal });

      // ---------------- event playback ----------------
      const tasks = new Set<Promise<void>>();
      let lock = false; // wave change / end / enemy phase in progress

      const actorOf = (k: string) => f.actors.get(k);
      const tally = createTally(() => new Set([...party, ...reserves.flat()].map(p => p.key)));
      const play = async (events: BattleEvent[], me: { p?: Promise<void> }) => {
        if (hunter) for (const e of events) tally.feed(e);
        let cur: { a: Actor; start: number; done: Promise<void>; moved: boolean; burst: boolean } | undefined;
        const finishAction = async () => {
          if (!cur) return;
          const c = cur;
          cur = undefined;
          await c.done;
          if (signal.aborted || leaving) return;
          if (c.moved) await f.moveTo(c.a, c.a.homeX, c.a.homeY, 220);
          if (signal.aborted || leaving) return;
          f.idle(c.a);
          f.setDark(false);
          acting.delete(c.a.f.key);
          refresh();
        };
        for (let i = 0; i < events.length; i++) {
          if (signal.aborted || leaving) return;
          const e = events[i]!;
          switch (e.t) {
            case 'attack': {
              await finishAction();
              if (signal.aborted || leaving) return;
              const a = actorOf(e.actor), t = actorOf(e.target);
              if (!a) break;
              acting.add(a.f.key);
              if (e.burst) {
                f.setDark(true);
                panels.get(a.f.key)?.pulse();
                if (a.f.side === 'player') {
                  hud.burstName(a.f.burst?.name ?? 'Brave Burst');
                  await fx.burstCutin(a.f.unitId, a.f.burst?.name ?? 'Brave Burst');
                  if (signal.aborted || leaving) return;
                }
              }
              refresh();
              let moved = false;
              if (a.f.side === 'player' && t && t.f.side === 'enemy') {
                // Party units run up to the target (left of them) and strike.
                const [cx] = f.centre(t);
                await f.moveTo(a, Math.max(cx + 45, 60), t.homeY + 2, 260);
                moved = true;
              } else if (a.f.side === 'enemy' && t) {
                a.x = a.homeX + 10; // small lunge toward the party
                clock.timeout(() => (a.x = a.homeX), 300);
              }
              if (signal.aborted || leaving) return;
              const p = f.playOnce(a, e.burst ? 'skill' : 'atk');
              cur = { a, start: p.start, done: p.done, moved, burst: !!e.burst };
              break;
            }
            case 'hit': {
              const t = actorOf(e.target);
              if (cur) {
                const at = cur.start + (e.frame ?? 0) * TICK_MS;
                const wait = at - performance.now();
                if (wait > 0) await clock.sleep(wait);
              }
              if (signal.aborted || leaving) return;
              if (!t) break;
              void f.hitEffect(t, e.crit || !!cur?.burst);
              if (e.spark) playSe?.('spark');
              {
                // Popups over the target: CRITICAL, SPARK and the element advantage / disadvantage arrow.
                const [px, py] = f.centre(t);
                if (e.crit) void fx.critical(px, py - 48);
                if (e.spark) void fx.spark(px, py - 24, e.crit);
                if (e.weak) void fx.advantage(px + 28, py - 36, true);
                else if (e.resisted) void fx.advantage(px + 28, py - 36, false);
              }
              t.flash = 160;
              f.popNumber(t, e.dmg, 'dmg', e.hitIndex % 3);
              const s = show(t.f);
              s.hp = Math.max(0, s.hp - e.dmg);
              if (t.f.side === 'enemy' && !f.targetKey) f.targetKey = t.f.key;
              refresh();
              break;
            }
            case 'crystal': {
              const from = actorOf(e.from), to = actorOf(e.to);
              // The matching 'bc' / 'heal' event is applied when the crystal arrives.
              const nextIdx = events.findIndex((n, j) => j > i && ((e.kind === 'bc' && n.t === 'bc') || (e.kind === 'hc' && n.t === 'heal')) && 'target' in n && n.target === e.to);
              const next = nextIdx >= 0 ? events.splice(nextIdx, 1)[0] : undefined;
              const apply = () => {
                if (signal.aborted || leaving) return;
                const s = show(to?.f ?? party.find((p) => p.key === e.to)!);
                if (next?.t === 'bc') s.bc = next.bc;
                if (next?.t === 'heal') { s.hp = Math.min(to?.f.maxHp ?? s.hp, s.hp + next.amount); if (to) f.popNumber(to, next.amount, 'heal'); }
                panels.get(e.to)?.pulse();
                refresh();
              };
              if (from && to) void f.flyCrystal(e.kind, from, to).then(apply); else apply();
              break;
            }
            case 'drops': {
              const from = e.from ? actorOf(e.from) : undefined;
              const add = (newZel: number, newKarma: number) => {
                if (signal.aborted || leaving) return;
                zel += newZel;
                karma += newKarma;
                hud.rewards(zel, karma, 0);
              };
              if (from && e.zel) void f.flyCrystal('zel', from, [40, 30]).then(() => add(e.zel, 0));
              if (from && e.karma) void f.flyCrystal('karma', from, [168, 30]).then(() => add(0, e.karma));
              if (!from) add(e.zel, e.karma);
              break;
            }
            case 'bc': show(party.find((p) => p.key === e.target)!).bc = e.bc; refresh(); break;
            case 'heal': {
              const t = actorOf(e.target);
              if (t) { const s = show(t.f); s.hp = Math.min(t.f.maxHp, s.hp + e.amount); f.popNumber(t, e.amount, 'heal'); }
              refresh();
              break;
            }
            case 'death': {
              const t = actorOf(e.target);
              if (t) { show(t.f).hp = 0; void f.fadeOut(t, t.f.side === 'enemy' ? 600 : 400); }
              if (f.targetKey === e.target) f.targetKey = undefined;
              refresh();
              break;
            }
            case 'squad': {
              // The squad was wiped: the next one steps in (Trials); the enemies keep their state.
              await finishAction();
              await Promise.all([...tasks].filter((x) => x !== me.p));
              await clock.sleep(600);
              if (signal.aborted || leaving) return;
              placeParty();
              hud.setSquad?.(e.index + 1, e.index + 1 + battle.squadsLeft);
              refresh();
              await clock.sleep(400);
              break;
            }
            case 'wave': {
              await finishAction();
              await Promise.all([...tasks].filter((x) => x !== me.p));
              await clock.sleep(700);
              if (signal.aborted || leaving) return;
              placeWave(e.enemies);
              hud.setWave(e.wave + 1, battle.waves.length);
              refresh();
              await clock.sleep(400);
              break;
            }
            case 'enemyPhase': await finishAction(); await clock.sleep(250); break;
            case 'turn': await finishAction(); refresh(); break;
            case 'end': {
              await finishAction();
              await Promise.all([...tasks].filter((x) => x !== me.p));
              await finish(e.win);
              return;
            }
            case 'guard': {
              const g = actorOf(e.target);
              if (g) { const [gx, gy] = f.centre(g); void fx.guard(gx, gy - 30); }
              break;
            }
            case 'buff': {
              const b = actorOf(e.target);
              if (b) { const [bx, by] = f.centre(b); popBadge(root, { sheet: 'buff', index: { atk: 0, def: 2, rec: 4, crit: 6 }[e.stat] + (e.pct < 0 && e.stat !== 'crit' ? 1 : 0), label: e.stat }, bx, by); }
              refresh();
              break;
            }
            case 'ailment': {
              const b = actorOf(e.target);
              if (b && e.id >= 1 && e.id <= 6) { const [bx, by] = f.centre(b); popBadge(root, { sheet: 'bad', index: e.id - 1, label: AILMENT_NAMES[e.id - 1]! }, bx, by); }
              refresh();
              break;
            }
            case 'poison': {
              const b = actorOf(e.target);
              if (b) {
                const s2 = show(b.f);
                s2.hp = Math.max(0, s2.hp - e.amount);
                f.popNumber(b, e.amount, 'dmg');
              }
              refresh();
              break;
            }
            default: break; // spark (shown with its hit)
          }
        }
        await finishAction();
      };
      const run = (events: BattleEvent[]) => {
        const me: { p?: Promise<void> } = {};
        const p = play(events, me);
        me.p = p;
        tasks.add(p);
        p.catch((e) => console.error(e)).finally(() => { tasks.delete(p); afterAction(); });
        return p;
      };

      const command = (key: string, action: 'attack' | 'burst' | 'guard') => {
        if (signal.aborted || leaving || lock || finished || battle.over) return;
        const p = party.find((x) => x.key === key);
        if (!p || !battle.canAct(p)) return;
        const ev = battle.act(key, action === 'guard' ? 'guard' : action === 'burst' && battle.canBurst(p) ? 'burst' : 'attack', f.targetKey);
        if (!ev.length) return;
        if (ev.some((x) => x.t === 'wave' || x.t === 'end')) lock = true;
        refresh();
        void run(ev).then(() => { if (ev.some((x) => x.t === 'wave' || x.t === 'end')) lock = false; afterAction(); });
      };

      let phaseRunning = false;
      const afterAction = () => {
        if (signal.aborted || leaving || finished || phaseRunning || tasks.size || lock) return;
        if (battle.over) return;
        if (battle.allActed) {
          phaseRunning = true;
          lock = true;
          const ev = battle.endPlayerPhase();
          void run(ev).then(() => { phaseRunning = false; lock = false; refresh(); if (auto) autoStep(); });
        } else if (auto) autoStep();
      };
      const autoStep = () => {
        if (signal.aborted || leaving || !auto || lock || finished || battle.over) return;
        battle.autoOrders().forEach((o, i) => clock.timeout(() => { if (auto) command(o.key, o.action); }, i * 120));
      };

      const finish = async (win: boolean) => {
        if (finished || leaving || signal.aborted) return;
        finished = true;
        hud.showBanner(win);
        await clock.sleep(1800);
        if (signal.aborted || leaving) return;
        try {
          submitted = true;
          let hunted: bigint | undefined;
          let report: Parameters<typeof attempt.finish>[1];
          if (hunter) {
            const itemsUsed = Object.values(battle.result.itemsUsed).reduce((a, b) => a + b, 0);
            const battles = tally.battles(win, itemsUsed);
            const scored = scoreFrontierRun(hunter.mission, {
              battles, ended: true, allClear: win, clearBattleOrder: win ? battles.length : battles.length - 1,
              items: Object.entries(battle.result.itemsUsed).map(([id, quantity]) => ({ id, quantity })),
            });
            hunted = scored.score;
            report = { progress: scored.lastBattleCleared, score: 0, note: scored.note, hunter: { score: scored.score, note: scored.note } };
          } else if (gate) report = { progress: gate.progress, score: 0, note: '' };
          gate?.save?.(party);
          const reward = await attempt.finish(battle.result, report);
          if (!signal.aborted) {
            if (hunter) await hunter.done(router, win, reward, attempt.end, hunted ?? 0n, attempt.previousBest);
            else await (gate ? gate.done(router, win, reward, attempt.end) : openResult(router, title, win, reward));
          }
        } catch (e) {
          if (signal.aborted) return;
          await alertDialog(root, e instanceof Error ? e.message : String(e), { signal });
          if (!signal.aborted) {
            submitFailed = true;
            await router.back();
          }
        }
      };

      // start() may already contain 'end' (decided battle); play it like any other events.
      lock = true;
      hud.setWave(1, battle.waves.length);
      refresh();
      void run(battle.start()).then(() => { lock = false; refresh(); });
    },
  };
};
