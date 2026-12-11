import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { createGuildService } from '../src/game/services/guild.ts';
import { createSummonService } from '../src/game/services/summon.ts';
import { createUnitsService } from '../src/game/services/units.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { guildFoundingState, guildInbox, guildInviteCandidates, guildRankings, guildRequests } from '../src/screens/guild/viewModel.ts';

async function guest(name: string) {
  const storage = new Map<string, string>();
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (name, body) => client.call(name, body) }, store.applyResponse);
  const session = new Session(client, store, () => api);
  assert.equal(await session.start({
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => void storage.set(key, value),
  }), true);
  await session.createUser(name, 1);
  const identity = () => ({ user_id: session.userId, gumi_live_userid: session.gumiId });
  const guild = createGuildService(() => api, identity, store);
  return { guild, store, userId: session.userId,
    summon: createSummonService(() => api, identity),
    units: createUnitsService(() => api, identity),
  };
}

async function earnFoundingFee(owner: Awaited<ReturnType<typeof guest>>, cost: number) {
  const wallet = () => BigInt(owner.store.get('team').zel ?? '0');
  // Use the same stocked summon gate as phase1.wire.test.ts and sell only
  // the new pulls. The guest's starter squad stays available for guild cards.
  for (let batch = 0; batch < 4 && wallet() < cost; batch++) {
    const result = await owner.summon.preparePull({ gacha_id: 11960, request_count: 10, using_gacha_ticket: 0 }).confirm();
    const pulls = result.awards.flatMap(({ unit }) => unit ? [{ user_unit_id: unit.user_unit_id }] : []);
    assert.equal(pulls.length, 10);
    await owner.units.sell(pulls);
  }
}

test('LIVE: Guild discovery, founding, application, approval, board, invite, leave and disband', async t => {
  const suffix = randomBytes(3).toString('hex');
  const name = `G${suffix}`;
  const owner = await guest(`GM${suffix}`);
  const applicant = await guest(`GA${suffix}`);
  const initial = await owner.guild.info();
  assert.equal(initial.guild[0]?.id, 0);
  assert.equal(initial.creation_info[0]?.currency_type, 3);
  await earnFoundingFee(owner, initial.creation_info[0]!.required_amount);
  const fee = guildFoundingState(initial.creation_info[0], owner.store.get('team'));
  assert.equal(fee.kind, 'ready', JSON.stringify(fee));
  const zelBefore = BigInt(owner.store.get('team').zel!);

  // If a decode or assertion fails after the write, recover the ID by name.
  t.after(async () => {
    const owned = (await owner.guild.info()).guild[0];
    if (owned?.id && owned.name === name) {
      const cleared = await owner.guild.disband(owned.id);
      assert.equal(cleared.guild[0]?.id, 0);
    }
  });

  const founded = await owner.guild.create({ name, description: 'Wire test guild', emblemId: 1 });
  const id = founded.guild[0]?.id;
  assert.ok(id && id > 0);
  assert.equal(founded.guild[0]?.name, name);
  assert.equal(founded.members.find(row => row.user_id === owner.userId)?.member_type, 1);
  assert.equal(BigInt(owner.store.get('team').zel!), zelBefore - BigInt(fee.cost));
  const candidates = await owner.guild.inviteCandidates();
  assert.equal(guildInviteCandidates(candidates).length, candidates.members.length);
  assert.ok((await applicant.guild.search(name.toUpperCase())).some(row => row.id === id));
  assert.equal((await applicant.guild.memberGuild(owner.userId))?.id, id);
  assert.equal((await applicant.guild.memberGuild(applicant.userId)), undefined);

  await applicant.guild.apply(id);
  const application = guildRequests(await owner.guild.requests()).applications.find(row => row.user_id === applicant.userId);
  assert.ok(application);
  assert.equal(guildInbox(await applicant.guild.inbox()).applications[0]?.message_id, application.invite_id);
  await owner.guild.decideRequests([{ requestId: application.invite_id, accept: true }]);
  assert.equal((await applicant.guild.info()).guild[0]?.id, id);
  assert.equal((await owner.guild.requests()).length, 0);

  const saved = await owner.guild.saveSettings(id, { description: 'Edited wire guild', emblemId: 2 });
  assert.equal(saved.guild[0]?.description, 'Edited wire guild');
  assert.equal(saved.guild[0]?.guild_art_id, 2);
  const promoted = await owner.guild.setRank(id, applicant.userId, 3);
  assert.equal(promoted.members.find(row => row.user_id === applicant.userId)?.member_type, 3);
  const posts = await applicant.guild.post('Hello, Guild!');
  assert.equal(posts[0]?.user_id, applicant.userId);
  assert.equal((await owner.guild.info()).guild[0]?.board_flag, true);
  assert.equal((await owner.guild.board())[0]?.message, 'Hello, Guild!');
  assert.equal((await owner.guild.info()).guild[0]?.board_flag, false);

  const ranking = guildRankings((await owner.guild.ranking({ rankingType: 0, seasonId: 1 })).ranking);
  assert.equal(ranking.own?.guild_id, id);
  assert.ok((await applicant.guild.rankingDetail(id, 1)).detail.some(row => row.user_id === owner.userId));
  assert.deepEqual(await owner.guild.previousRanking(id, 0), {});
  assert.deepEqual(await owner.guild.researchInfo(), {});

  assert.equal((await applicant.guild.leave(id)).guild[0]?.id, 0);
  await owner.guild.invite(id, applicant.userId);
  const invite = guildInbox(await applicant.guild.inbox()).invites.find(row => row.guild_id === id);
  assert.ok(invite);
  const accepted = await applicant.guild.decideRequests([{ requestId: invite.guild_invite_id, accept: true }]);
  assert.equal(accepted.guild?.[0]?.id, id);
  assert.equal(accepted.members?.find(row => row.user_id === applicant.userId)?.member_type, 4);
  assert.equal((await applicant.guild.leave(id)).guild[0]?.id, 0);
  assert.equal((await owner.guild.disband(id)).guild[0]?.id, 0);
  assert.equal((await applicant.guild.search(name)).some(row => row.id === id), false);
});
