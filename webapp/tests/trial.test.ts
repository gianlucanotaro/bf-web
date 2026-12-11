import assert from 'node:assert/strict';
import test from 'node:test';
import { assign, canStart, compact, emptySquads, ep3TrialDeckState, fromRows, squadUnits, toRows, trialEntryState, usedUnits } from '../src/screens/trial/viewModel.ts';
import { codecs, type Api, type TrialDeckRow } from '../src/api/generated.ts';
import { createQuestService } from '../src/game/services/quest.ts';
import { createTrialService, ep3DeckFromRows, ep3DeckRows } from '../src/game/services/trial.ts';
import { createStore } from '../src/game/store.ts';

test('rows -> squads skip unowned, duplicate and out-of-range rows; toRows marks the leader', () => {
  const rows = [
    { deck_num: 0, user_unit_id: '11', member_type: 0, disp_order: 0 }, { deck_num: 0, user_unit_id: '12', member_type: 1, disp_order: 1 },
    { deck_num: 1, user_unit_id: '12', member_type: 0, disp_order: 0 }, // already in squad 1
    { deck_num: 1, user_unit_id: '99', member_type: 0, disp_order: 1 }, // not owned
    { deck_num: 2, user_unit_id: '13', member_type: 0, disp_order: 7 }, // slot out of range
    { deck_num: 10, user_unit_id: '14', member_type: 0, disp_order: 0 }, // the Ep3 squad is another group
  ];
  const s = fromRows(rows, new Set([11, 12, 13, 14]));
  assert.deepEqual(squadUnits(s), [[11, 12], [], []]);
  assert.deepEqual(toRows(s), [{ deck_num: 0, user_unit_id: '11', member_type: 0, disp_order: 0 }, { deck_num: 0, user_unit_id: '12', member_type: 1, disp_order: 1 }]);
});
test('assign moves a unit between squads; compact closes gaps', () => {
  let s = assign(emptySquads(), 0, 0, 5);
  s = assign(s, 0, 2, 6);
  s = assign(s, 1, 0, 5);
  assert.deepEqual(squadUnits(s), [[6], [5], []]);
  assert.deepEqual(squadUnits(compact(s))[0], [6]);
  assert.equal(compact(s)[0]![0], 6);
  assert.deepEqual([...usedUnits(s)].sort(), [5, 6]);
  assert.equal(canStart(s), true);
  assert.equal(canStart(emptySquads()), false);
});

test('Ep3 uses one deck 10 with a virtual Summoner and distinct units', () => {
  const ids = ['-1', '12', '9007199254740993'];
  const rows = ep3DeckRows(ids);
  assert.deepEqual(rows, [
    { deck_num: 10, user_unit_id: '-1', member_type: 0, disp_order: 0 },
    { deck_num: 10, user_unit_id: '12', member_type: 1, disp_order: 1 },
    { deck_num: 10, user_unit_id: '9007199254740993', member_type: 1, disp_order: 2 },
  ]);
  assert.deepEqual(ep3DeckFromRows([
    ...rows.toReversed(), ...rows.map(row => ({ ...row, deck_num: 99 })),
    { ...rows[1]!, disp_order: 3 }, { ...rows[1]!, user_unit_id: '51', disp_order: 5 },
  ]), ids);
  assert.throws(() => ep3DeckRows([]), /Invalid Ep3/);
  assert.throws(() => ep3DeckRows(['1', '2', '3', '4', '5', '6']), /Invalid Ep3/);
  assert.throws(() => ep3DeckRows(['12', '12']), /Invalid Ep3/);
  const costs = new Map([['12', 15], ['9007199254740993', 20]]);
  assert.deepEqual(ep3TrialDeckState(ids, costs, 35), { cost: 35, canStart: true });
  assert.deepEqual(ep3TrialDeckState(ids, costs, 34), { cost: 35, canStart: false });
  assert.equal(ep3TrialDeckState(['99'], costs, 35).canStart, false);
});

test('only cleared Research Lab trials replay free', async () => {
  const mission = { id: 123, energy_use: 50 };
  const cleared = new Set([123]);
  assert.deepEqual(trialEntryState(mission, 2, cleared, 0), { freeReplay: true, energyCost: 0, enoughEnergy: true });
  assert.equal(trialEntryState(mission, 8, cleared, 0).energyCost, 0);
  assert.deepEqual(trialEntryState(mission, 9, cleared, 49), { freeReplay: false, energyCost: 50, enoughEnergy: false });
  assert.equal(trialEntryState(mission, 2, new Set(), 26, 0.51).energyCost, 26);
  const trial = createTrialService(() => { throw new Error('No deck request expected'); }, () => ({}));
  const replay = { start: async (id: number) => { assert.equal(id, mission.id); return {} as Awaited<ReturnType<ReturnType<typeof createQuestService>['start']>>; } };
  await assert.rejects(trial.startReplay(replay, mission.id, 2, new Set()), /no free replay/);
  await assert.rejects(trial.startReplay(replay, mission.id, 9, cleared), /no free replay/);
  await trial.startReplay(replay, mission.id, 2, cleared);
});

test('Ep3 saves the Battle Hall deck and starts and settles using the Ep3 mission tags', async () => {
  let stored: readonly TrialDeckRow[] = [];
  const calls: string[] = [];
  const api = {
    async trialDeckEdit(request: Parameters<Api['trialDeckEdit']>[0]) {
      calls.push('edit');
      stored = request.decks;
      return {};
    },
    async trialDeckGet() {
      calls.push('get');
      return { decks: stored };
    },
    async missionStart(request: Parameters<Api['missionStart']>[0]) {
      calls.push('start');
      const wire = codecs.MissionStartReq.encode(request);
      assert.deepEqual(wire['9Q1Lq5FS'], [{
        jkldTrhL: '1', Z0Y4RoD7: '2', j28VNcUW: '600000', J3stQ7jd: '0', h7eY3sAK: '', '1VagK32J': '',
      }]);
      return { mission_num: [{ serial_id: 17, drop_info: '' }], battle_groups: [], battle_monster_groups: [], monsters: [] };
    },
    async missionEnd(request: Parameters<Api['missionEnd']>[0]) {
      calls.push('end');
      const wire = codecs.MissionEndReq.encode(request);
      assert.deepEqual(wire['0xgIw1Ns'], []);
      assert.deepEqual(wire['ZYSWU9V1'], [{ TPR79fyI: '100', '7cev0fzQ': 'battle:1', pG2n1A28: '1', gUvjqu39: '2' }]);
      assert.equal((wire['rXvA1E5y'] as Record<string, unknown>[])[0]!['6Xd2b0Iy'], '1234');
      assert.equal(wire['cvg8hzp9'], undefined);
      return { reward_info: [{}] };
    },
  } as Api;
  const identity = () => ({ user_id: '1', gumi_live_userid: 'guest' });
  const trial = createTrialService(() => api, identity);
  const quests = createQuestService(() => api, identity, createStore());
  const attempt = await trial.startEp3(quests, 600000, ['-1', '12'], 2);
  await attempt.finish({ win: true, turns: 1, zel: 0, karma: 0, bcCollected: 0, hcCollected: 0,
    maxTurnDamage: 0, oneAttackDamage: 0, burstsUsed: 0, sparks: 0, itemsUsed: {} },
    undefined, { summonerOneAttackDamage: '1234', challengeResult: { score: '100', progress: 1, note: 'battle:1', set_id: 2 } });
  assert.deepEqual(calls, ['edit', 'get', 'start', 'end']);
});
