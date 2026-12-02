// Battle engine unit tests + a live quest against the running server (BF_SERVER, default 127.0.0.1:9960).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Battle, elementMult, parseHits, type Fighter } from '../src/battle/engine.ts';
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

test('element wheel', () => {
  assert.equal(elementMult(1, 3), 1.5); // fire > earth
  assert.equal(elementMult(2, 1), 1.5); // water > fire
  assert.equal(elementMult(3, 4), 1.5); // earth > thunder
  assert.equal(elementMult(4, 2), 1.5); // thunder > water
  assert.equal(elementMult(5, 6), 1.5);
  assert.equal(elementMult(1, 2), 1);
});

test('hit parsing splits damage', () => {
  assert.deepEqual(parseHits('26:50:2:2,44:30:2:2,62:20:2:2').map((h) => h.pct), [50, 30, 20]);
  assert.deepEqual(parseHits(''), [{ frame: 0, pct: 100 }]);
});

test('attacks fill BC, burst spends it, enemies die and battle ends in a win', () => {
  const hero = f({ key: 'p0', burst: { id: 1, name: 'b', cost: 4, procs: [{ id: 1, params: [50] }], hits: [{ frame: 0, pct: 100 }], targetAll: true, element: 1 } });
  const foe = () => f({ key: 'e', side: 'enemy', element: 3, maxHp: 400, hp: 400, atk: 100, def: 50, zel: 10, karma: 5 });
  const b = new Battle([hero], [[{ ...foe(), key: 'w0e0' }], [{ ...foe(), key: 'w1e0' }]], 42);
  b.start();
  const ev1 = b.playTurn([{ key: 'p0', action: 'attack' }]);
  assert.ok(ev1.some((e) => e.t === 'hit'));
  assert.ok(hero.bc >= 2);
  while (!b.over) b.playTurn(b.autoOrders());
  assert.equal(b.result.win, true);
  assert.ok(b.result.zel > 0);
});

test('a wiped party loses', () => {
  const weak = f({ key: 'p0', hp: 10, maxHp: 10, atk: 1 });
  const boss = f({ key: 'w0e0', side: 'enemy', hp: 99999, maxHp: 99999, atk: 9999 });
  const b = new Battle([weak], [[boss]], 1);
  while (!b.over) b.playTurn(b.autoOrders());
  assert.equal(b.result.win, false);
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
