// Battle screen with the original battle art and controls (see work/re/BATTLE_UI_SPEC.md):
// field canvas (battle/view/field.ts), unit panels (view/panel.ts), header/AUTO/items (view/hud.ts).
// Input like the original: tap a unit panel = that unit attacks now (Battle.act); swipe it up =
// Brave Burst when its gauge is full; tap an enemy to target it. When every living unit has acted
// (or on AUTO) the enemy phase runs (Battle.endPlayerPhase) and is animated.
import { el } from '../ui/stage.ts';
import { contentUrl } from '../ui/paths.ts';
import { go, showError, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { Battle, type BattleEvent, type Fighter } from '../battle/engine.ts';
import { missionStart, missionEnd, type DeckRow, type MissionStartData } from '../battle/protocol.ts';
import { buildParty, buildWaves } from '../battle/setup.ts';
import { Field, FIELD_H, TICK_MS, type Actor } from '../battle/view/field.ts';
import { UnitPanel, emptyPanel } from '../battle/view/panel.ts';
import { Hud } from '../battle/view/hud.ts';
import { loadBattleLayout, PARTY_POS, OFFSET_Y } from '../battle/view/layout.ts';
import { resultScreen } from './result.ts';
import { questScreen } from './quest.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const battleScreen = (missionId: number, title: string, bgImg: string): Screen => {
  let stopped = false;
  let field: Field | undefined;
  return {
    async mount(root) {
      root.style.background = '#000';
      const bg = el('img', { x: 0, y: 40, w: 320, h: FIELD_H - 40, objectFit: 'cover', objectPosition: 'center bottom' }, root);
      bg.src = contentUrl(`dungeon/${bgImg || 'dungeon_battle_10100.jpg'}`);
      const panelBg = el('div', { x: 0, y: FIELD_H, w: 320, h: 568 - FIELD_H, background: '#05060a' }, root);
      void panelBg;

      const back = (e: unknown) => {
        showError(e);
        setTimeout(() => { if (!stopped) go(questScreen()); }, 2500);
      };
      const id = { gumiId: session.gumiId, userId: session.userId };
      let start: MissionStartData;
      let battle: Battle;
      let party: Fighter[];
      let L: Awaited<ReturnType<typeof loadBattleLayout>>;
      try {
        start = await missionStart(session.client, id, missionId);
      } catch (e) {
        back(e);
        return;
      }
      try {
        // BattleSetupError (bad table data / mission without monsters) lands here too.
        party = await buildParty(session.units);
        battle = new Battle(party, buildWaves(start));
        L = await loadBattleLayout();
      } catch (e) {
        back(e);
        return;
      }
      if (stopped) return;

      const f = new Field(root);
      field = f;
      // Display state lags the engine so numbers and gauges change when the animation shows it.
      const shown = new Map<string, { hp: number; bc: number }>();
      const show = (x: Fighter) => { let s = shown.get(x.key); if (!s) shown.set(x.key, (s = { hp: x.hp, bc: x.bc })); return s; };
      party.forEach(show);
      let zel = 0, karma = 0;
      let auto = false;
      const acting = new Set<string>();

      const hud = new Hud(root, L, () => { auto = !auto; hud.setAuto(auto); if (auto) autoStep(); }, () => {
        if (!finished && window.confirm('Give up this quest?')) go(questScreen());
      });
      hud.rewards(0, 0, 0);
      const panels = new Map<string, UnitPanel>();
      const refresh = () => {
        for (const p of party) {
          const s = show(p);
          panels.get(p.key)?.update({ hp: s.hp, bc: s.bc, acting: acting.has(p.key), acted: battle.acted.has(p.key) && !acting.has(p.key) }, battle.canBurst(p) && s.bc >= (p.burst?.cost ?? Infinity));
        }
        const t = f.targetKey ? f.actors.get(f.targetKey)?.f : undefined;
        hud.showEnemy(t ? { ...t, hp: show(t).hp } : undefined);
      };
      party.forEach((p, i) => {
        const [x, y] = PARTY_POS[i] ?? PARTY_POS[0]!;
        f.addActor(p, x, y + OFFSET_Y, 1);
        panels.set(p.key, new UnitPanel(root, p, i, L, (k) => command(k, 'attack'), (k) => command(k, 'burst')));
      });
      for (let i = party.length; i < 6; i++) emptyPanel(root, i, L);
      const placeWave = (enemies: Fighter[]) => {
        f.removeEnemies();
        for (const e of enemies) {
          show(e);
          f.addActor(e, (e.pos?.x ?? 240) / 2, (e.pos?.y ?? 300) / 2 + OFFSET_Y, -1);
        }
        f.targetKey = undefined;
      };

      // Tap an enemy to target it (PlayerParty::setLockMark + battle_target_mark.png).
      f.canvas.onpointerdown = (ev) => {
        const r = f.canvas.getBoundingClientRect();
        const a = f.enemyAt(((ev.clientX - r.left) / r.width) * 320, ((ev.clientY - r.top) / r.height) * FIELD_H);
        if (a) { f.targetKey = a.f.key; refresh(); }
      };

      // ---------------- event playback ----------------
      const tasks = new Set<Promise<void>>();
      let lock = false; // wave change / end / enemy phase in progress
      let finished = false;

      const actorOf = (k: string) => f.actors.get(k);
      const play = async (events: BattleEvent[], me: { p?: Promise<void> }) => {
        let cur: { a: Actor; start: number; done: Promise<void>; moved: boolean; burst: boolean } | undefined;
        const finishAction = async () => {
          if (!cur) return;
          const c = cur;
          cur = undefined;
          await c.done;
          if (c.moved) await f.moveTo(c.a, c.a.homeX, c.a.homeY, 220);
          f.idle(c.a);
          f.setDark(false);
          acting.delete(c.a.f.key);
          refresh();
        };
        for (let i = 0; i < events.length; i++) {
          if (stopped) return;
          const e = events[i]!;
          switch (e.t) {
            case 'attack': {
              await finishAction();
              const a = actorOf(e.actor), t = actorOf(e.target);
              if (!a) break;
              acting.add(a.f.key);
              if (e.burst) {
                f.setDark(true);
                panels.get(a.f.key)?.pulse();
                if (a.f.side === 'player') hud.burstName(a.f.burst?.name ?? 'Brave Burst');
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
                setTimeout(() => (a.x = a.homeX), 300);
              }
              const p = f.playOnce(a, e.burst ? 'skill' : 'atk');
              cur = { a, start: p.start, done: p.done, moved, burst: !!e.burst };
              break;
            }
            case 'hit': {
              const t = actorOf(e.target);
              if (cur) {
                const at = cur.start + (e.frame ?? 0) * TICK_MS;
                const wait = at - performance.now();
                if (wait > 0) await sleep(wait);
              }
              if (!t) break;
              void f.hitEffect(t, e.crit || !!cur?.burst);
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
              const add = () => { zel += e.zel; karma += e.karma; hud.rewards(zel, karma, 0); };
              if (from && e.zel) void f.flyCrystal('zel', from, [40, 30]).then(() => { zel += e.zel; hud.rewards(zel, karma, 0); });
              if (from && e.karma) void f.flyCrystal('karma', from, [168, 30]).then(() => { karma += e.karma; hud.rewards(zel, karma, 0); });
              if (!from) add();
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
            case 'wave': {
              await finishAction();
              await Promise.all([...tasks].filter((x) => x !== me.p));
              await sleep(700);
              placeWave(e.enemies);
              hud.setWave(e.wave + 1, battle.waves.length);
              refresh();
              await sleep(400);
              break;
            }
            case 'enemyPhase': await finishAction(); await sleep(250); break;
            case 'turn': await finishAction(); refresh(); break;
            case 'end': {
              await finishAction();
              await Promise.all([...tasks].filter((x) => x !== me.p));
              await finish(e.win);
              return;
            }
            default: break; // spark / guard / buff: no extra visuals yet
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

      const command = (key: string, action: 'attack' | 'burst') => {
        if (lock || finished || battle.over) return;
        const p = party.find((x) => x.key === key);
        if (!p || !battle.canAct(p)) return;
        const ev = battle.act(key, action === 'burst' && battle.canBurst(p) ? 'burst' : 'attack', f.targetKey);
        if (!ev.length) return;
        if (ev.some((x) => x.t === 'wave' || x.t === 'end')) lock = true;
        refresh();
        void run(ev).then(() => { if (ev.some((x) => x.t === 'wave' || x.t === 'end')) lock = false; afterAction(); });
      };

      let phaseRunning = false;
      const afterAction = () => {
        if (stopped || finished || phaseRunning || tasks.size || lock) return;
        if (battle.over) return;
        if (battle.allActed) {
          phaseRunning = true;
          lock = true;
          const ev = battle.endPlayerPhase();
          void run(ev).then(() => { phaseRunning = false; lock = false; refresh(); if (auto) autoStep(); });
        } else if (auto) autoStep();
      };
      const autoStep = () => {
        if (!auto || lock || finished || battle.over) return;
        battle.autoOrders().forEach((o, i) => setTimeout(() => { if (auto) command(o.key, o.action); }, i * 120));
      };

      const finish = async (win: boolean) => {
        if (finished) return;
        finished = true;
        hud.showBanner(win);
        await sleep(1800);
        if (stopped) return;
        const deck = ((session.user?.partyDeckInfo ?? []) as unknown as DeckRow[]).filter((d) => Number(d.deck_num) === 0 && Number(d.deck_type) === 1);
        try {
          const end = await missionEnd(session.client, id, start, battle.result, deck);
          await session.refresh();
          go(resultScreen(title, battle.result, end));
        } catch (e) {
          showError(e);
        }
      };

      // start() may already contain 'end' (decided battle); play it like any other events.
      lock = true;
      hud.setWave(1, battle.waves.length);
      refresh();
      void run(battle.start()).then(() => { lock = false; refresh(); });
    },
    unmount() { stopped = true; field?.stop(); },
  };
};
