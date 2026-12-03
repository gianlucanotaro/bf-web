// Live quest against the running server (BF_SERVER, default 127.0.0.1:9960).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Battle } from '../src/battle/engine.ts';
import { setTableSource } from '../src/data/tables.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { decode, encode, type Row } from '../src/data/schema.ts';
import { missionStart, missionEnd, type DeckRow } from '../src/battle/protocol.ts';
import { buildParty, buildWaves } from '../src/battle/setup.ts';
import type { UserInfo } from '../src/game/session.ts';

setTableSource(async (url) => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));
const SERVER = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';

test('LIVE: new player clears quest 1 with the engine and gets rewards', async () => {
  const c = new BfClient(() => metadata, SERVER);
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
