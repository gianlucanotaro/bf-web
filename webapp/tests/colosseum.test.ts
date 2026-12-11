import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { codecs, createApi } from '../src/api/generated.ts';
import { ArenaBattle } from '../src/battle/arena.ts';
import { buildColosseumMatch, colosseumFormationAdvantage, colosseumMatchReport, judgeColosseumTimeout } from '../src/battle/colosseum.ts';
import type { Fighter } from '../src/battle/engine.ts';
import { encode } from '../src/data/schema.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createColosseumService } from '../src/game/services/colosseum.ts';
import { createStore } from '../src/game/store.ts';
import { colosseumClasses, colosseumDecks, colosseumEntryState, colosseumExchange, colosseumRankings,
  colosseumResult, colosseumSquadState, nextColosseumRewardStage } from '../src/screens/colosseum/viewModel.ts';

const member = (id: number, slot: number) =>
  ({ P_USER_UNIT_ID: String(id), P_DISPORDER: String(slot), P_MEMBER_TYPE: slot < 5 ? '0' : '1' });
const party = (...members: ReturnType<typeof member>[]) => JSON.stringify(members);
const classRow = {
  class_id: 2, atk_party: party(member(1, 2), member(2, 6)),
  def_party: party(member(3, 0)), atk_formation_id: 102, atk_support_id: 600, def_formation_id: 201, def_support_id: 400,
} as const;

test('deck rows preserve reserve slots and the service serializes both squads in one mutation', async () => {
  const classes = colosseumClasses([classRow], [{ id: 2, name: 'Hero', max_cost: 54, description: 'Hero rules' }]);
  assert.deepEqual(classes[0], { row: classRow, name: 'Hero', maxCost: 54, description: 'Hero rules' });
  const decks = colosseumDecks(classRow);
  assert.deepEqual(decks.attack.members.map(row => row.slot), [2, 6]);
  assert.equal(decks.attack.members[1]?.leader, false);
  const costs = new Map([['1', 50], ['2', 55]]);
  const formations = new Set([102]);
  const supports = new Set([600]);
  assert.deepEqual(colosseumSquadState(decks.attack, costs, 54, 50, formations, supports),
    { kind: 'unit-cost', unitId: '2', cost: 55, limit: 54 });
  assert.deepEqual(colosseumSquadState(decks.attack, costs, 55, 50, formations, supports), { kind: 'ready', totalCost: 50 });

  const calls: unknown[] = [];
  const store = createStore();
  const api = createApi({
    async call(name, body) {
      calls.push([name, body]);
      return codecs.ColosseumDeckEditResp.encode({ user_info: [] });
    },
  }, store.applyResponse);
  const colo = createColosseumService(() => api, () => ({ gumi_live_userid: 'account', user_id: 'guest' }), store);
  const input = { classId: 2, ...decks };
  const first = colo.saveDecks(input);
  assert.equal(colo.saveDecks(input), first);
  await assert.rejects(colo.saveDecks({ ...input, classId: 1 }), /already pending/);
  await first;
  assert.deepEqual(calls, [['ColosseumDeckEditRequest', {
    IKqx1Cn9: [{ iN7buP2h: 'account', h7eY3sAK: 'guest' }],
    KtSHFZY7: [{ '3mMAn6L5': '2' }],
    Pgz43hTE: [
      { zsiAn9P1: '0', U9ABSYEp: '1', edy7fq3L: '1', gr48vsdJ: '0', XuJL4pc5: '2' },
      { zsiAn9P1: '0', U9ABSYEp: '1', edy7fq3L: '2', gr48vsdJ: '1', XuJL4pc5: '6' },
      { zsiAn9P1: '1', U9ABSYEp: '2', edy7fq3L: '3', gr48vsdJ: '0', XuJL4pc5: '0' },
    ],
    vAPeUI3X: [
      { U9ABSYEp: '1', peCeLuNq: '102', NungTq5g: '600' },
      { U9ABSYEp: '2', peCeLuNq: '201', NungTq5g: '400' },
    ],
  }]]);
  assert.deepEqual(colosseumEntryState({ colosseum_ticket: 4 }, 5), { kind: 'ticket-shortage', missing: 1 });
  assert.deepEqual(colosseumEntryState({ colosseum_ticket: 5 }, 5), { kind: 'fight', tickets: 5 });
  assert.deepEqual(colosseumEntryState({ colosseum_ticket: 100 }, 100), { kind: 'unavailable' });
});

test('rankings keep Colosseum tab types and settlement takes its verdict from row 3', () => {
  const row = (user_id: string, info_type: number, position: number) =>
    ({ user_id, info_type, position, ranking_point: 80 });
  const self = row('me', 0, 1);
  const ranks = colosseumRankings({ list: [row('c', 1, 0), self, row('a', 1, 2), row('b', 1, 1)],
    durations: [], past_rankings: [] }, 'me');
  assert.deepEqual(ranks.everyone.map(row => row.user_id), ['b', 'a', 'c']);
  assert.deepEqual(ranks.friends, [self]);
  assert.equal(ranks.self, self);

  const result = (battle_type: number, result: number) =>
    ({ battle_num: '8', battle_type, result, before_cbp: 10, after_cbp: 60 });
  const settled = colosseumResult([result(3, 1), result(1, 1), result(2, 0)]);
  assert.equal(settled.won, true);
  assert.equal(settled.doubleWin, false);
  assert.equal(settled.earnedCbp, 50);
  assert.ok(colosseumResult([result(1, 1), result(2, 1), result(3, 1)]).doubleWin);
  assert.throws(() => colosseumResult([result(1, 1), result(2, 0)]), /settlement/);

  const rewards = [{ receive_status: 1, need_cbp: 50 }, { receive_status: 2, need_cbp: 100 }];
  assert.deepEqual(colosseumExchange(rewards, 50), { available: rewards.slice(0, 1), totalCost: 50, canExchangeAll: true });
  assert.equal(colosseumExchange(rewards, 49).canExchangeAll, false);
  assert.equal(nextColosseumRewardStage([{ stage_id: 2 }, { stage_id: 3 }], 2)?.stage_id, 3);
  assert.equal(nextColosseumRewardStage([{ stage_id: 3 }], 3), undefined);
});

const fighter = (side: Fighter['side'], hp: number, maxHp: number, index = 0): Fighter => ({
  key: `${side}${index}`, side, unitId: 1, name: side, hp, maxHp, element: 0, atk: 200, def: 0, rec: 0,
  hits: [{ frame: 0, pct: 100 }], dropChecks: 0, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 },
});

test('formation triangle and weighted timeout votes, including player-favoured ties', () => {
  for (const [winner, loser] of [[1, 3], [2, 1], [3, 2]]) {
    assert.equal(colosseumFormationAdvantage(winner, loser), 'player');
    assert.equal(colosseumFormationAdvantage(loser, winner), 'enemy');
    assert.equal(colosseumFormationAdvantage(winner, winner), 'tie');
  }
  const counters = (player: number, enemy: number) => ({ player: { totalDamage: player }, enemy: { totalDamage: enemy } });
  const healthy = fighter('player', 100, 100);
  const wounded = fighter('enemy', 400, 1000);
  assert.equal(judgeColosseumTimeout([healthy], [wounded], counters(0, 99)), true);
  const twiceWounded = [wounded, fighter('enemy', 100, 1000, 1)];
  assert.equal(judgeColosseumTimeout([healthy], twiceWounded, counters(0, 99)), false);
  assert.equal(judgeColosseumTimeout([healthy], twiceWounded, counters(99, 0)), true);
  assert.equal(judgeColosseumTimeout([healthy], [fighter('enemy', 100, 100)], counters(0, 0)), true);
});

test('retaliation runs once per attack and reflection leaves at least one HP', () => {
  const p = fighter('player', 5, 100);
  p.hits = [{ frame: 0, pct: 50 }, { frame: 10, pct: 50 }];
  const e = fighter('enemy', 1000, 1000);
  e.effects = { reflectDamage: { value: 20, high: 20, chance: 100, turns: Infinity },
    counterAilment6: { value: 100, turns: Infinity } };
  const battle = new ArenaBattle(1, [p], [e]);
  const events = battle.step();
  assert.equal(events.filter(ev => ev.t === 'ailment' && ev.target === p.key && ev.id === 6).length, 1);
  assert.ok(events.some(ev => ev.t === 'hit' && ev.actor === e.key && ev.target === p.key));
  assert.equal(p.hp, 1);
  assert.equal(battle.result, undefined);
});

test('cross-pairing, starting side, formation suppression, supports and paired HP reports', async () => {
  const unitIds = [101, 102, 103, 201, 202];
  const tables: Record<string, { rows: unknown[] }> = {
    F_UNIT_MST: { rows: unitIds.map(id => encode({ id, unit_name: String(id), skill_id: 90, damage_frame: '0:100', drop_check_count: 0 }, 'UnitMst')) },
    F_SKILL_MST: { rows: [encode({ id: 90, skill_name: 'BB', process_id: '1', damage_frame: '0:100', target_area: '2', target_type: '2' }, 'SkillMst')] },
    F_SKILL_LEVEL_MST: { rows: [encode({ skill_id: 90, level_info: '1:400:0' }, 'SkillLevelMst')] },
    F_LEADER_SKILL_MST: { rows: [] },
  };
  const bundled = ['F_COLOSSEUM_FORMATION_MST', 'F_COLOSSEUM_SUPPORT_MST'];
  setTableSource(async url => {
    const file = url.split('/').at(-1)!;
    if (file === 'index.json') return Object.fromEntries([...Object.keys(tables), ...bundled].map(key => [key, { file: key }]));
    return tables[file] ?? JSON.parse(await readFile(new URL(`../public/data/${file.toLowerCase()}.json`, import.meta.url), 'utf8'));
  });
  const units = (ids: number[]) => JSON.stringify(ids.map(id => ({
    P_USER_UNIT_ID: id, P_UNIT_ID: id, P_HP: 1000, P_ATK: 100, P_DEF: 50, P_HEL: 50, P_SKILL_ID: 90, P_SKILL_LV: 1,
  })));
  const own = { ...classRow, atk_party: party(member(101, 2), member(102, 6)), def_party: party(member(103, 0)),
    units: units([101, 102, 103]) };
  const enemy = {
    battle_num: '123', extra_flg: 0, rule_id: 0, atk_party: party(member(201, 0)), def_party: party(member(202, 0)),
    units: units([201, 202]), atk_formation_id: 101, def_formation_id: 201, atk_support_id: 800, def_support_id: 700,
  };
  const match = await buildColosseumMatch({ party_info: [own], enemy_info: [enemy], ais: [] }, { timeLimitTicks: 60 });
  const attack = match.attack.battle;
  const defence = match.defence.battle;
  assert.deepEqual(attack.party.map(f => [f.unitId, f.slot, f.hp, f.bc]), [[101, 2, 2000, 2]]);
  assert.deepEqual(attack.rivals.map(f => [f.unitId, f.hp, f.bc]), [[202, 1000, 0]]);
  assert.equal(match.attack.formationAdvantage, 'player');
  assert.equal(attack.party[0]?.effects?.bcTurn?.value, 200);
  assert.equal(attack.rivals[0]?.effects?.counterAilment1?.value, 8);
  assert.deepEqual(defence.party.map(f => [f.unitId, f.hp, f.bc]), [[103, 1250, 2]]);
  assert.equal(defence.rivals[0]?.unitId, 201);
  assert.equal(defence.party[0]?.hot?.lo, 500);
  assert.equal(defence.rivals[0]?.effects?.reflectDamage?.chance, 25);
  assert.throws(() => colosseumMatchReport(match, 2), /both fights/);

  assert.equal(attack.step().find(ev => ev.t === 'attack')?.actor, attack.party[0]?.key);
  assert.equal(defence.step().find(ev => ev.t === 'attack')?.actor, defence.rivals[0]?.key);
  const report = colosseumMatchReport(match, 2);
  assert.equal(report.attack.stats?.hp_party_rest, `0:0,0:0,${attack.party[0]?.hp}:2000,0:0,0:0`);
  assert.equal(report.battleId, '123');
  const wire = codecs.ColosseumBattleEndReq.encode({
    loginInfo: [{ gumi_live_userid: 'account', user_id: 'guest' }], results: [report.attack, report.defence].map(({ won, stats }, index) => ({
      ...stats, battle_num: report.battleId, battle_type: String(index + 1), result: won ? '1' : '0',
    })),
  });
  assert.equal(wire.BZ95Eg3M[0].WDYR11jJ, report.attack.stats?.hp_party_rest);
  assert.deepEqual(colosseumMatchReport(match, 2, true).defence, {
    won: false, stats: { hp_party_rest: '0,0,0,0,0', hp_enemy_rest: '0,0,0,0,0' },
  });
});
