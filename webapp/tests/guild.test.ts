import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codecs, createApi, type RequestClass } from '../src/api/generated.ts';
import { createGuildService } from '../src/game/services/guild.ts';
import { createStore } from '../src/game/store.ts';
import {
  guildEmblems, guildExchange, guildFoundingState, guildHub, guildInbox, guildMemberActions,
  guildPermissions, guildProgress, guildRankLabel, guildRankings, guildRequests,
} from '../src/screens/guild/viewModel.ts';

const guild = {
  id: 12, name: 'Arc', description: '', guild_art_id: 1, level: 1, rank: 3, prestige_point: 12,
  members_count: 3, master_name: 'Founder', experience: 20, experience_obtained: 20, board_flag: false,
  create_date: '',
};
const fee = { currency_type: 3, required_amount: 50000 };
const hub = { guild: [guild], members: [], creation_info: [] };
const login = { IKqx1Cn9: [{ h7eY3sAK: 'account', iN7buP2h: 'guest' }] };

test('Guild hub, fees, level and emblems use the current guild and master rows', () => {
  assert.deepEqual(guildHub({ ...hub, guild: [{ ...guild, id: 0 }], recommended: [guild], creation_info: [fee] }, 'account'), {
    kind: 'discovery', recommended: [guild], fee,
  });
  assert.equal(guildHub(hub, 'account').kind, 'town');
  assert.deepEqual(guildFoundingState(fee, { zel: '49999' }), { kind: 'zel-shortage', cost: 50000, missing: 1 });
  assert.deepEqual(guildFoundingState(fee, { zel: '9007199254740993' }), { kind: 'ready', cost: 50000 });
  assert.equal(guildFoundingState(fee, {}).kind, 'unavailable');

  const levels = [{ level: 1, need_exp: 0, need_exp_max: 99, max_member: 10 },
    { level: 2, need_exp: 100, need_exp_max: 200, max_member: 15 }];
  assert.deepEqual(guildProgress(guild, levels), { members: 3, capacity: 10, progress: 0.2, experienceToNextLevel: 80 });
  assert.equal(guildProgress({ ...guild, max_members: 13 }, levels).capacity, 13);
  assert.equal(guildProgress({ ...guild, level: 2 }, levels).progress, undefined);
  assert.deepEqual(guildEmblems([{ id: 2, level: 1 }, { id: 3, level: 2 }], 1).map(row => row.locked), [false, true]);
});

test('Guild Hall rank, member management, inbox and ranking projections', () => {
  const master = { user_id: 'master', member_type: 1 };
  const vice = { user_id: 'vice', member_type: 2 };
  const officer = { user_id: 'officer', member_type: 3 };
  const member = { user_id: 'member', member_type: 4 };
  assert.equal(guildRankLabel(2), 'Vice Guild Master');
  assert.equal(guildRankLabel(0), 'Unranked');
  assert.equal(guildPermissions(master, [master, member]).leave, false);
  assert.equal(guildPermissions(master, [master, vice]).leave, true);
  assert.equal(guildPermissions(officer, [master, officer]).recruit, true);
  assert.equal(guildPermissions(member, [master, member]).recruit, false);
  assert.deepEqual(guildMemberActions(vice, officer, [vice, officer]), { kick: true, promote: false, demote: true });
  assert.equal(guildMemberActions(master, officer, [master, vice, officer]).promote, false);
  assert.equal(guildMemberActions(master, officer, [master, officer]).promote, true);
  assert.equal(guildMemberActions(master, master, [master]).kick, false);
  const application = { request_type: 1 };
  const invite = { request_type: 2 };
  assert.deepEqual(guildRequests([invite, application, { request_type: 4 }]),
    { applications: [application], sentInvites: [invite] });
  const received = { message_type: 1, message_action: 90 };
  const waiting = { message_type: 1, message_action: 91 };
  assert.deepEqual(guildInbox([received, waiting, { message_type: 2, message_action: 90 }]),
    { invites: [received], applications: [waiting] });
  const first = { guild_id: 3, ranking: 1 };
  const second = { guild_id: 7, ranking: 2 };
  assert.deepEqual(guildRankings([first, second, first]), { leaderboard: [first, second], own: first });
  assert.deepEqual(guildRankings([first, second, { guild_id: 0, ranking: 0 }]), { leaderboard: [first, second], own: undefined });
  assert.deepEqual(guildRankings([]), { leaderboard: [], own: undefined });
});

test('Guild exchange joins server stock to catalog and uses the caller’s token wallet', () => {
  const offer = { id: 9, name: 'Sphere', description: '', price: 30, reward_info: ['7', '30000', '1'], limit_count: 5,
    start_date: '', end_date: '', unk1: [] };
  const stock = { id: 9, count: 2, time_left: -1, flag: 0 };
  assert.deepEqual(guildExchange([offer], [stock, { ...stock, id: 10 }], 70), [{ offer, stock, remaining: 3, maxQuantity: 2 }]);
  assert.equal(guildExchange([offer], [{ ...stock, time_left: 0 }], 120)[0]?.maxQuantity, 0);
  assert.equal(guildExchange([offer], [{ ...stock, count: 6 }], 120)[0]?.maxQuantity, 0);
});

function setup(replies: Partial<Record<RequestClass, Record<string, unknown>>> = {}) {
  const calls: unknown[] = [];
  const store = createStore();
  const api = createApi({ async call(name, request) { calls.push([name, request]); return replies[name] ?? {}; } }, store.applyResponse);
  return { calls, service: createGuildService(() => api, () => ({ user_id: 'account', gumi_live_userid: 'guest' }), store) };
}

test('Guild service sends separate account and request IDs and refreshes after member/settings ACKs', async () => {
  const { service, calls } = setup({ GuildInfoRequest: codecs.GuildInfoResp.encode(hub) });
  const first = service.apply(12);
  assert.equal(service.apply(12), first);
  await assert.rejects(service.invite(12, 'other'), /already pending/);
  assert.deepEqual(await first, {});
  await service.invite(12, 'other');
  await service.decideRequests([{ requestId: 41, accept: true }, { requestId: 42, accept: false }]);
  assert.deepEqual(await service.inbox(), []);
  await service.declineInvite(43);
  await service.withdrawApplication(44);
  assert.deepEqual(await service.leave(12), hub);
  assert.deepEqual(await service.saveSettings(12, { description: 'Hello', emblemId: 2 }), hub);
  assert.deepEqual(calls, [
    ['GuildJoinRequest', { ...login, aj38Jk10: [{ sD73jd20: '12', h7eY3sAK: 'account', xvkLFco0: '1' }] }],
    ['GuildJoinRequest', { ...login, aj38Jk10: [{ sD73jd20: '12', h7eY3sAK: 'other', xvkLFco0: '2' }] }],
    ['GuildInviteManageRequest', { ...login, aj38Jk10: [
      { '7ad38bad': '41', ad8D1kqP: '1' }, { '7ad38bad': '42', ad8D1kqP: '0' },
    ] }],
    ['InboxMessageManageRequest', { ...login, YBsNO3cI: [{ '78Zema70': '0', Hhgi79M1: '2' }] }],
    ['InboxMessageManageRequest', { ...login, YBsNO3cI: [{ '78Zema70': '43', Hhgi79M1: '0' }] }],
    ['InboxMessageManageRequest', { ...login, YBsNO3cI: [{ '78Zema70': '44', Hhgi79M1: '91' }] }],
    ['GuildMemberUpdateRequest', { ...login, IkdSufj5: [{ sD73jd20: '12' }],
      csIuech30: [{ h7eY3sAK: 'account', gr48vsdJ: '0' }] }],
    ['GuildInfoRequest', login],
    ['GuildUpdateRequest', { ...login, IkdSufj5: [{ sD73jd20: '12', qp37xTDh: 'Hello', dDKCN293: '2', ad8bdAj1: '0' }] }],
    ['GuildInfoRequest', login],
  ]);
});

test('Guild service accepts empty lists and encodes board, exchange and Research Lab envelopes', async () => {
  const { service, calls } = setup();
  assert.deepEqual(await service.search('  '), []);
  assert.deepEqual(await service.requests(), []);
  assert.equal(await service.memberGuild('other'), undefined);
  await assert.rejects(service.post('two\nlines'), /one line/);
  assert.deepEqual(await service.board(), []);
  assert.deepEqual(await service.post(' Nice! '), []);
  await assert.rejects(service.trade({ offerId: 3, count: 0 }), /positive/);
  await service.trade({ offerId: 3, count: 2 });
  await service.previousRanking(12, 0);
  await service.researchInfo();
  await service.resetContributionLimit('ACTIVE_SKILL');
  await service.contribute({ skillId: 2, currency: 'zel' });
  await service.contributeToGuardian({ currency: 'karma', bonus: true });
  assert.deepEqual(calls, [
    ['GuildJoinedListRequest', login],
    ['GuildMemberGuildInfoRequest', { ...login, csIuech30: [{ h7eY3sAK: 'other' }] }],
    ['GuildBoardInfoRequest', { ...login, adf38ba1: [{}] }],
    ['GuildBoardPostRequest', { ...login, YBsNO3cI: [{ ZC0msu2L: 'Nice!' }] }],
    ['GuildTradeRequest', { ...login, ah82D1iq: [{ Yxo3bEic: '3', H6k1LIxC: '2' }] }],
    ['GuildPreviousRankingRequest', { ...login, LoLJTlaG: [{ C6W4Vpow: '0', sD73jd20: '12' }] }],
    ['GuildResearchInfoRequest', login],
    ['GuildUpgradeRequest', { ...login, ac38ao1b: [{ h6UL9A1B: 'ACTIVE_SKILL' }] }],
    ['GuildUpgradeContRequest', { ...login, ac38ao1b: [{ ibY38bDn: '2', '1ZF3zLrC': '1', jHwRSRfL: '0', h6UL9A1B: 'GUILD_SKILL' }] }],
    ['GuildGuardianSummonContributeRequest', { ...login, ac38ao1b: [{ '1ZF3zLrC': '2', jHwRSRfL: '1', h6UL9A1B: 'GUARDIAN_SUMMON' }] }],
  ]);
});
