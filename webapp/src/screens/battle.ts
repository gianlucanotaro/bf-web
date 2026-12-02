// Battle screen: field canvas (background, enemies left, party right) + unit cards.
// Tap a card = attack; swipe it up when its BB gauge is full = Brave Burst. AUTO plays for you.
import { el } from '../ui/stage.ts';
import { contentUrl } from '../ui/paths.ts';
import { go, showError, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { UnitAnimator } from '../gfx/unitAnimator.ts';
import { Battle, type BattleEvent, type Fighter } from '../battle/engine.ts';
import { missionStart, missionEnd, type DeckRow, type MissionStartData } from '../battle/protocol.ts';
import { buildParty, buildWaves } from '../battle/setup.ts';
import { resultScreen } from './result.ts';
import { questScreen } from './quest.ts';

const FIELD_H = 330;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Party stands on the right (sprites face left); slots in a staggered 2x3 formation.
const PARTY_POS = [[250, 170], [290, 205], [240, 240], [285, 275], [235, 310], [280, 320]] as const;

interface Actor { f: Fighter; anim?: UnitAnimator; x: number; y: number; facing: 1 | -1; alpha: number; flash: number }

export const battleScreen = (missionId: number, title: string, bgImg: string): Screen => {
  let stopped = false;
  return {
    async mount(root) {
      const bg = el('img', { x: 0, y: 0, w: 320, h: FIELD_H }, root);
      bg.src = contentUrl(`dungeon/${bgImg || 'dungeon_battle_10100.jpg'}`);
      bg.style.objectFit = 'cover';
      const canvas = el('canvas', { x: 0, y: 0, w: 320, h: FIELD_H }, root);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = 320 * dpr;
      canvas.height = FIELD_H * dpr;
      const g = canvas.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      const fx = el('div', { x: 0, y: 0, w: 320, h: FIELD_H, pointerEvents: 'none' }, root);
      const banner = el('div', { x: 0, y: 8, w: 320, textAlign: 'center', fontSize: '12px' }, root);
      banner.className = 'label';
      banner.textContent = `${title} — loading…`;

      const id = { gumiId: session.gumiId, userId: session.userId };
      let start: MissionStartData;
      try {
        start = await missionStart(session.client, id, missionId);
      } catch (e) {
        showError(e);
        setTimeout(() => go(questScreen()), 2500);
        return;
      }
      const party = await buildParty(session.units);
      const battle = new Battle(party, buildWaves(start));
      const actors = new Map<string, Actor>();
      const addActor = (f: Fighter, x: number, y: number, facing: 1 | -1) => {
        const a: Actor = { f, x, y, facing, alpha: 1, flash: 0 };
        actors.set(f.key, a);
        UnitAnimator.load(String(f.unitId)).then((an) => { a.anim = an; an.play('idle'); }).catch(() => {});
      };
      party.forEach((p, i) => addActor(p, PARTY_POS[i]![0], PARTY_POS[i]![1] - 40, 1));
      const placeWave = (enemies: Fighter[]) => enemies.forEach((e) => addActor(e, Math.min(150, (e.pos?.x ?? 120) * 0.6), Math.min(FIELD_H - 10, (e.pos?.y ?? 300) * 0.9), -1));

      // Render loop.
      let last = performance.now();
      const frame = (t: number) => {
        if (stopped) return;
        const dt = t - last;
        last = t;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, canvas.width, canvas.height);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const list = [...actors.values()].sort((a, b) => a.y - b.y);
        for (const a of list) {
          if (!a.anim || a.alpha <= 0) continue;
          a.anim.update(dt);
          g.globalAlpha = a.alpha;
          a.anim.draw(g, a.x, a.y, { facing: a.facing, scale: 1 });
          if (a.flash > 0) {
            a.flash -= dt;
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = Math.min(0.6, a.flash / 200);
            a.anim.draw(g, a.x, a.y, { facing: a.facing });
            g.globalCompositeOperation = 'source-over';
          }
          g.globalAlpha = 1;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);

      // Unit cards.
      const cards = new Map<string, { root: HTMLElement; hp: HTMLElement; bb: HTMLElement; mark: HTMLElement }>();
      const panel = el('div', { x: 0, y: FIELD_H, w: 320, h: 568 - FIELD_H, background: 'linear-gradient(#1d1830,#07060c)', borderTop: '1px solid #b89b52' }, root);
      party.forEach((p, i) => {
        const c = el('div', { x: 4 + (i % 2) * 158, y: 6 + Math.floor(i / 2) * 62, w: 154, h: 58, borderRadius: '6px', background: 'rgba(50,42,80,0.95)', border: '1px solid #6b5a2e', touchAction: 'none' }, panel);
        c.className = 'btn';
        const n = el('div', { x: 6, y: 4, w: 142, fontSize: '11px' }, c);
        n.className = 'label';
        n.textContent = p.name;
        const hpBack = el('div', { x: 6, y: 22, w: 142, h: 8, background: '#300', borderRadius: '3px' }, c);
        const hp = el('div', { x: 0, y: 0, w: 142, h: 8, background: 'linear-gradient(#7f7,#2a2)', borderRadius: '3px' }, hpBack);
        const bbBack = el('div', { x: 6, y: 36, w: 142, h: 6, background: '#113', borderRadius: '3px' }, c);
        const bb = el('div', { x: 0, y: 0, w: 0, h: 6, background: 'linear-gradient(#ffe36e,#d99b00)', borderRadius: '3px' }, bbBack);
        const mark = el('div', { x: 6, y: 44, w: 142, fontSize: '9px', color: '#9fd' }, c);
        mark.className = 'label';
        cards.set(p.key, { root: c, hp, bb, mark });
        // Tap = attack, swipe up = burst.
        let y0 = 0;
        c.onpointerdown = (ev) => { y0 = ev.clientY; };
        c.onpointerup = (ev) => order(p.key, y0 - ev.clientY > 25 ? 'burst' : 'attack');
      });
      const auto = el('div', { x: 250, y: FIELD_H - 26, w: 64, h: 22, lineHeight: '22px', textAlign: 'center', fontSize: '11px', borderRadius: '4px', background: 'rgba(0,0,0,0.6)', border: '1px solid #b89b52' }, root);
      auto.className = 'btn label';
      auto.textContent = 'AUTO';

      const refresh = () => {
        for (const p of party) {
          const c = cards.get(p.key)!;
          c.hp.style.width = `${(142 * p.hp) / p.maxHp}px`;
          c.bb.style.width = `${p.burst ? Math.min(142, (142 * p.bc) / p.burst.cost) : 0}px`;
          c.root.style.opacity = p.hp > 0 ? '1' : '0.35';
          c.root.style.boxShadow = battle.canBurst(p) ? '0 0 8px #ffd700' : 'none';
          const o = orders.find((x) => x.key === p.key);
          c.mark.textContent = o ? (o.action === 'burst' ? `▲ ${p.burst?.name ?? 'BB'}` : '● attack') : battle.canBurst(p) ? 'BB ready — swipe up' : '';
        }
      };
      const popup = (key: string, text: string, color: string) => {
        const a = actors.get(key);
        if (!a) return;
        const d = el('div', { x: a.x - 30, y: a.y - 70, w: 60, textAlign: 'center', fontSize: '14px', color, transition: 'transform .8s, opacity .8s' }, fx);
        d.className = 'label';
        d.textContent = text;
        requestAnimationFrame(() => { d.style.transform = 'translateY(-24px)'; d.style.opacity = '0'; });
        setTimeout(() => d.remove(), 900);
      };

      let orders: { key: string; action: 'attack' | 'burst' }[] = [];
      let busy = false;
      let autoOn = false;
      auto.onclick = () => { autoOn = !autoOn; auto.style.color = autoOn ? '#ffd76a' : '#fff'; if (autoOn && !busy) runTurn(battle.autoOrders()); };

      const animate = async (events: BattleEvent[]) => {
        for (const e of events) {
          if (stopped) return;
          if (e.t === 'attack') {
            const a = actors.get(e.actor);
            if (a?.anim) {
              a.anim.play('atk', { loop: false, onEnd: () => a.anim?.play('idle') });
              if (e.burst) { banner.textContent = a.f.burst?.name ?? 'Brave Burst'; }
              await sleep(Math.min(700, a.anim.durationMs('atk') * 0.6));
            }
          } else if (e.t === 'hit') {
            const t = actors.get(e.target);
            if (t) t.flash = 200;
            popup(e.target, String(e.dmg), e.weak ? '#ffb347' : e.crit ? '#ff6b6b' : '#fff');
            refresh();
            await sleep(90);
          } else if (e.t === 'heal') {
            popup(e.target, `+${e.amount}`, '#7f7');
          } else if (e.t === 'death') {
            const t = actors.get(e.target);
            if (t) for (let i = 10; i >= 0; i--) { t.alpha = i / 10; await sleep(30); }
          } else if (e.t === 'wave') {
            banner.textContent = `${title} — Battle ${e.wave + 1}/${battle.waves.length}`;
            placeWave(e.enemies);
            await sleep(500);
          } else if (e.t === 'end') {
            await finish(e.win);
          }
        }
        refresh();
      };

      const runTurn = async (o: { key: string; action: 'attack' | 'burst' }[]) => {
        if (busy || battle.over) return;
        busy = true;
        orders = o;
        refresh();
        await animate(battle.playTurn(o));
        orders = [];
        busy = false;
        refresh();
        if (autoOn && !battle.over && !stopped) setTimeout(() => runTurn(battle.autoOrders()), 300);
      };
      const order = (key: string, action: 'attack' | 'burst') => {
        if (busy || battle.over) return;
        const p = party.find((x) => x.key === key);
        if (!p || p.hp <= 0 || orders.some((x) => x.key === key)) return;
        orders.push({ key, action: action === 'burst' && battle.canBurst(p) ? 'burst' : 'attack' });
        refresh();
        if (orders.length >= battle.alive(party).length) runTurn(orders);
      };

      let finished = false;
      const finish = async (win: boolean) => {
        if (finished) return;
        finished = true;
        banner.textContent = win ? 'VICTORY' : 'DEFEAT';
        banner.style.fontSize = '22px';
        await sleep(1200);
        const deck = ((session.user?.partyDeckInfo ?? []) as unknown as DeckRow[]).filter((d) => Number(d.deck_num) === 0 && Number(d.deck_type) === 1);
        try {
          const end = await missionEnd(session.client, id, start, battle.result, deck);
          await session.refresh();
          go(resultScreen(title, battle.result, end));
        } catch (e) {
          showError(e);
        }
      };

      for (const e of battle.start()) if (e.t === 'wave') { placeWave(e.enemies); banner.textContent = `${title} — Battle 1/${battle.waves.length}`; }
      refresh();
    },
    unmount() { stopped = true; },
  };
};
