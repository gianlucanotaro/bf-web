// Battle engine unit tests + a live quest against the running server (BF_SERVER, default 127.0.0.1:9960).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Battle, RULES, elementMult, parseHits, parseLeaderSkill, applyLeaderSkill, type Fighter } from '../src/battle/engine.ts';
import { setTableSource } from '../src/data/tables.ts';
import { BfClient } from '../src/net/client.ts';
import { decode, encode, type Row } from '../src/data/schema.ts';
import { missionStart, missionEnd, type DeckRow } from '../src/battle/protocol.ts';
import { buildParty, buildWaves } from '../src/battle/setup.ts';
import type { UserInfo } from '../src/game/session.ts';

setTableSource(async (url) => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));
const SERVER = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';

const f = (over: Partial<Fighter>): Fighter => ({
  key: 'x', side: 'player', unitId: 1, name: 'x', element: 1, maxHp: 1000, hp: 1000, atk: 500, def: 300, rec: 100,
  hits: [{ frame: 0, pct: 100 }], dropChecks: 2, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 }, ...over,
});

test('element wheel: weak x1.5, resisted x0.5 (calcAttack/getElementRevise)', () => {
  assert.equal(elementMult(1, 3), 1.5); // fire > earth
  assert.equal(elementMult(2, 1), 1.5); // water > fire
  assert.equal(elementMult(3, 4), 1.5); // earth > thunder
  assert.equal(elementMult(4, 2), 1.5); // thunder > water
  assert.equal(elementMult(1, 2), 0.5); // fire into water is resisted
  assert.equal(elementMult(3, 1), 0.5);
  assert.equal(elementMult(5, 6), 1.5);
  assert.equal(elementMult(6, 5), 1.5);
  assert.equal(elementMult(1, 1), 1);
  assert.equal(elementMult(1, 5), 1);
});

test('hit parsing splits damage', () => {
  assert.deepEqual(parseHits('26:50:2:2,44:30:2:2,62:20:2:2').map((h) => h.pct), [50, 30, 20]);
  assert.deepEqual(parseHits(''), [{ frame: 0, pct: 100 }]);
});

test('damage formula bounds: (ATK - DEF/3) x elem x rand(0.9,1.0) + ATK/rand(25..32)', () => {
  const b = new Battle([], [], 1);
  const a = f({ atk: 1000, element: 1 });
  const d = f({ def: 300, element: 4, side: 'enemy' });
  for (let i = 0; i < 500; i++) {
    const dmg = b.calcAttack(a, d, 1, false);
    // min: 900*0.9 + 1000/32 = 841.25 ; max: 900*1.0 + 1000/25 = 940
    assert.ok(dmg >= 841 && dmg <= 940, `normal ${dmg}`);
    const crit = b.calcAttack(a, d, 1, true);
    // crit: 900*1.5 + 31.25 = 1381 ; 900*1.6 + 40 = 1480
    assert.ok(crit >= 1381 && crit <= 1480, `crit ${crit}`);
  }
  const weak = b.calcAttack(a, f({ def: 300, element: 3, side: 'enemy' }), 1, false);
  assert.ok(weak >= Math.floor(900 * 1.5 * 0.9 + 1000 / 32) && weak <= 900 * 1.5 + 40);
  const resisted = b.calcAttack(a, f({ def: 300, element: 2, side: 'enemy' }), 1, false);
  assert.ok(resisted >= Math.floor(900 * 0.5 * 0.9 + 1000 / 32) && resisted <= 450 + 40);
});

test('BB proc 1 params: ATK% adds to the ATK multiplier, damage% scales the result', () => {
  const b = new Battle([], [], 3);
  const a = f({ atk: 1000 });
  assert.equal(b.totalAtk(a, { atkPct: 150, atkAdd: 0, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 0 }), 2500);
  assert.equal(b.totalAtk(a, { atkPct: 0, atkAdd: 200, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 0 }), 1200);
  assert.equal(b.critChance(a), RULES.critBase);
});

test('leader skill passives 1 and 2 (LeaderSkillMst)', () => {
  const ls = parseLeaderSkill('2', '1,0,25,0,0,0,0')!; // "25% boost to Atk Power of Fire Types"
  assert.deepEqual(ls.elements, [1]);
  const fire = f({ key: 'a', element: 1, atk: 100 });
  const water = f({ key: 'b', element: 2, atk: 100 });
  applyLeaderSkill([fire, water], ls);
  const b = new Battle([fire, water], [], 1);
  assert.equal(b.totalAtk(fire), 125);
  assert.equal(b.totalAtk(water), 100);
  const hp = f({ maxHp: 1000, hp: 1000 });
  applyLeaderSkill([hp], parseLeaderSkill('2', '1,0,0,0,0,0,25')!);
  assert.equal(hp.maxHp, 1250);
});

test('one unit at a time: act() acts once, enemy phase only after endPlayerPhase()', () => {
  const p0 = f({ key: 'p0' });
  const p1 = f({ key: 'p1' });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 100000, maxHp: 100000, atk: 300, def: 0 });
  const b = new Battle([p0, p1], [[foe]], 9);
  b.start();
  assert.ok(b.act('p0', 'attack').some((e) => e.t === 'hit'));
  assert.deepEqual(b.act('p0', 'attack'), [], 'cannot act twice in a turn');
  assert.equal(b.allActed, false);
  b.act('p1', 'guard');
  assert.equal(b.allActed, true);
  const hpBefore = p0.hp + p1.hp;
  const ev = b.endPlayerPhase();
  assert.ok(ev.some((e) => e.t === 'enemyPhase'));
  assert.ok(p0.hp + p1.hp < hpBefore);
  assert.equal(b.turn, 2);
  assert.equal(b.allActed, false);
});

test('BC orbs fill gauges (35% per check), burst spends the cost', () => {
  const hero = f({ key: 'p0', dropChecks: 10, burst: { id: 1, name: 'b', cost: 4, procs: [{ id: 1, params: [50] }], hits: [{ frame: 0, pct: 100 }], targetAll: true, element: 1 } });
  const foe = () => f({ side: 'enemy', element: 3, maxHp: 400, hp: 400, atk: 100, def: 50, zel: 10, karma: 5, zelDrops: 1, karmaDrops: 1 });
  const b = new Battle([hero], [[{ ...foe(), key: 'w0e0' }], [{ ...foe(), key: 'w1e0', hp: 99999, maxHp: 99999 }]], 42);
  b.start();
  const ev1 = b.act('p0', 'attack');
  assert.ok(ev1.some((e) => e.t === 'crystal' && e.kind === 'bc'), 'ten checks at 35% drop at least one BC');
  while (!b.canBurst(hero) && !b.over) b.playTurn(b.autoOrders());
  if (!b.over) {
    const before = hero.bc;
    b.act('p0', 'burst');
    assert.ok(hero.bc <= before - 4 + 10);
    assert.equal(b.result.burstsUsed, 1);
  }
});

test('sparks: two units hitting the same target on the same frame get x1.5', () => {
  const p0 = f({ key: 'p0', hits: [{ frame: 10, pct: 100 }] });
  const p1 = f({ key: 'p1', hits: [{ frame: 12, pct: 100 }] });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 1e6, maxHp: 1e6 });
  const b = new Battle([p0, p1], [[foe]], 5);
  const ev = b.playTurn([{ key: 'p0', action: 'attack', target: 'w0e0' }, { key: 'p1', action: 'attack', target: 'w0e0' }]);
  assert.ok(ev.some((e) => e.t === 'spark'));
  assert.equal(b.result.sparks, 1);
});

test('a full auto battle is won, a wiped party loses', () => {
  const hero = f({ key: 'p0' });
  const mk = (k: string) => f({ key: k, side: 'enemy', element: 3, maxHp: 400, hp: 400, atk: 100, def: 50, zel: 10, karma: 5, zelDrops: 2, karmaDrops: 2 });
  const b = new Battle([hero], [[mk('w0e0')], [mk('w1e0')]], 42);
  while (!b.over) b.playTurn(b.autoOrders());
  assert.equal(b.result.win, true);
  const weak = f({ key: 'p0', hp: 10, maxHp: 10, atk: 1 });
  const boss = f({ key: 'w0e0', side: 'enemy', hp: 99999, maxHp: 99999, atk: 9999 });
  const l = new Battle([weak], [[boss]], 1);
  while (!l.over) l.playTurn(l.autoOrders());
  assert.equal(l.result.win, false);
});

test('LIVE: new player clears quest 1 with the engine and gets rewards', async () => {
  const c = new BfClient(SERVER);
  const mem = new Map<string, string>();
  const login = await c.guestLogin(c.getDeviceId({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }));
  const gumiId = String(login.game_user_id);
  await c.call('InitializeRequest', { IKqx1Cn9: [{ iN7buP2h: gumiId }] });
  await c.call('CreateUserRequest', {
    IKqx1Cn9: [encode({ gumi_live_userid: gumiId, handle_name: 'BattleTest' }, 'LoginInfoReq')],
    '9u45RGcV': [encode({ element: 1 }, 'TutorialSelectedElement')],
  });
  const ui = decode<UserInfo>((await c.call('GetUserInfoRequest', { IKqx1Cn9: [{ iN7buP2h: gumiId }] })) as Row, 'UserInfoResp');
  const id = { gumiId, userId: ui.loginInfo[0]!.user_id };
  const zelBefore = ui.teamInfo[0]!.zel;
  const start = await missionStart(c, id, 1);
  const battle = new Battle(await buildParty(ui.unitInfo), buildWaves(start), 7);
  assert.ok(battle.waves.length >= 1 && battle.waves[0]!.length >= 1);
  battle.start();
  let guard = 0;
  while (!battle.over && guard++ < 200) battle.playTurn(battle.autoOrders());
  assert.equal(battle.result.win, true, 'starter party should win the tutorial fight');
  const deck = (ui.partyDeckInfo as unknown as DeckRow[]).filter((d) => Number(d.deck_num) === 0 && Number(d.deck_type) === 1);
  const end = await missionEnd(c, id, start, battle.result, deck);
  const reward = end.reward_info?.[0] as { clear_mission_id?: number; zel?: number } | undefined;
  assert.equal(reward?.clear_mission_id, 1);
  const team = (end.team_info as { zel: number }[] | undefined)?.[0];
  assert.ok(team && team.zel > zelBefore, `zel ${zelBefore} -> ${team?.zel}`);
  console.log(`turns=${battle.result.turns} zel+${team.zel - zelBefore} bursts=${battle.result.burstsUsed}`);
});
