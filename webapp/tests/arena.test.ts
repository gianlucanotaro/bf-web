import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codecs, createApi } from '../src/api/generated.ts';
import { createArenaService } from '../src/game/services/arena.ts';
import { createStore } from '../src/game/store.ts';
import { arenaEntryState, arenaRankLabel, arenaRewardLines, orderArenaRanking } from '../src/screens/arena/viewModel.ts';

test('Arena labels resolve rank master rows and handle unranked or missing data', () => {
  const ranks = [{ id: 1, name: 'Rookie' }, { id: 2, name: 'Contender' }];
  assert.equal(arenaRankLabel('02', ranks), 'Contender');
  assert.equal(arenaRankLabel(3, ranks), 'Rank 3');
  assert.equal(arenaRankLabel('0', ranks), 'Unranked');
  assert.equal(arenaRankLabel('', ranks), 'Unranked');
});

test('Arena reward lines retain payout order and ignore malformed item pairs', () => {
  assert.deepEqual(arenaRewardLines([
    { dia: 0, items: '', first_flag: 0 },
    { dia: 2, items: '', first_flag: 1 },
    { dia: 0, items: '120:3,,bad,0:1,25:0,17:1:2,18:2', first_flag: 1 },
  ]), [{ kind: 'gems', quantity: 2 }, { kind: 'item', itemId: 120, quantity: 3 }, { kind: 'item', itemId: 18, quantity: 2 }]);
  assert.deepEqual(arenaRewardLines([]), []);
});

test('Arena Orb entry and Brave Coin refill shortages use separate balances', () => {
  assert.deepEqual(arenaEntryState({ fight_point: 1, brave_coin: 0 }, 1), { kind: 'fight' });
  assert.deepEqual(arenaEntryState({ fight_point: 0, brave_coin: 2 }, 3), {
    kind: 'brave-coin-shortage', cost: 3, missing: 1,
  });
  assert.deepEqual(arenaEntryState({ fight_point: 0, brave_coin: 3 }, 3), { kind: 'refill', cost: 3 });
  assert.deepEqual(arenaEntryState({ fight_point: 0, brave_coin: 0 }, 0), { kind: 'refill', cost: 0 });
  assert.deepEqual(arenaEntryState({}, 0), { kind: 'unavailable' });
  assert.deepEqual(arenaEntryState({ fight_point: 0 }, 1), { kind: 'unavailable' });
});

test('Arena ranking orders by server position with a deterministic fallback', () => {
  const rows = [
    { position: 0, ranking_point: 10, user_id: 'z' },
    { position: 2, ranking_point: 60, user_id: 'b' },
    { position: 1, ranking_point: 50, user_id: 'x' },
    { position: 0, ranking_point: 10, user_id: 'a' },
    { position: 0, ranking_point: 20, user_id: 'c' },
  ];
  assert.deepEqual(orderArenaRanking(rows).map(row => row.user_id), ['x', 'b', 'c', 'a', 'z']);
  assert.equal(rows[0]?.user_id, 'z');
});

test('Arena BattleStart sends the saved deck and coalesces repeat submissions', async () => {
  const calls: unknown[] = [];
  const store = createStore();
  const mine = { fight_point: 2, arena_deck_num: 0, active_deck: 4 };
  const reply = {
    enemy_info: [{ user_id: 'rival', battle_id: 3, team: '{}', party: '[]', units: '[]', friend_message: '', rule: 0 }],
    team_info: [mine] as const,
    ais: [],
  };
  const api = createApi({
    async call(name, body) {
      calls.push([name, body]);
      return codecs.ArenaBattleStartResp.encode(reply);
    },
  }, store.applyResponse);
  store.applyResponse({ requestClass: 'ArenaBattleRestartRequest', body: reply });
  const arena = createArenaService(() => api, () => ({ gumi_live_userid: 'guest' }), store);
  const first = arena.battleStart({ enemyUserId: 'rival' });
  assert.equal(arena.battleStart({ enemyUserId: 'rival' }), first);
  await assert.rejects(arena.battleStart({ enemyUserId: 'other' }), /already pending/);
  assert.equal((await first).enemy_info[0]?.battle_id, 3);
  assert.deepEqual(calls, [['ArenaBattleStartRequest', {
    IKqx1Cn9: [{ iN7buP2h: 'guest' }],
    '9NX83YVe': [{ h7eY3sAK: 'rival', Z7PXoxc2: '0' }],
    fq2C03jh: [{ Z0Y4RoD7: '0' }],
  }]]);
});
