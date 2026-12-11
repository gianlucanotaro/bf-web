import type {
  Api, GuildResearchCategory, LoginInfoReq,
} from '../../api/generated.ts';
import type { Store } from '../store.ts';
import { singleFlight } from './mutation.ts';

type GuildApi = Pick<Api, 'guildInfo' | 'guildCreate' | 'guildSearch' | 'guildMemberGuildInfo'
  | 'guildRecomendedMember' | 'guildJoin' | 'guildJoinedList' | 'guildInviteManage'
  | 'inboxMessageManage' | 'guildMemberUpdate' | 'guildUpdate' | 'guildBoardInfo'
  | 'guildBoardPost' | 'guildRanking' | 'guildRankingDetail' | 'guildPreviousRanking'
  | 'guildTrade' | 'guildResearchInfo' | 'guildUpgrade' | 'guildUpgradeCont'
  | 'guildGuardianSummonContribute' | 'getUserInfo'>;

export type GuildRank = 1 | 2 | 3 | 4;
export type GuildSettings = { description: string; emblemId: number };
export type GuildCreation = GuildSettings & { name: string };
export type GuildRequestDecision = { requestId: number; accept: boolean };
export type GuildRankingQuery = { rankingType: number; seasonId: number };
export type GuildContribution = { currency: 'zel' | 'karma'; bonus?: boolean };

const contribution = ({ currency, bonus }: GuildContribution) => ({
  currency_type: currency === 'zel' ? 1 : 2, bonus: bonus ? 1 : 0,
});

export function createGuildService(getApi: () => GuildApi, getIdentity: () => LoginInfoReq, store: Pick<Store, 'get'>) {
  const loginInfo = () => [{ ...getIdentity() }] as const;
  const self = (identity: LoginInfoReq) => {
    const userId = identity.user_id || store.get('user').user_id;
    if (!userId) throw new Error('Sign in before changing guild membership');
    return userId;
  };

  const join = singleFlight(async (input: { guildId: number; inviteeId?: string }) => {
    const login_info = loginInfo();
    return getApi().guildJoin({
      login_info,
      nodes: [{ guild_id: input.guildId, user_id: input.inviteeId ?? self(login_info[0]),
        request_type: input.inviteeId === undefined ? 1 : 2 }],
    });
  });
  const memberUpdate = singleFlight(async ({ guildId, userId, rank }: { guildId: number; userId?: string; rank: GuildRank | 0 }) => {
    const api = getApi();
    const login_info = loginInfo();
    await api.guildMemberUpdate({
      login_info, guild: [{ guild_id: guildId }],
      members: [{ user_id: userId ?? self(login_info[0]), value: String(rank) }],
    });
    return api.guildInfo({ login_info });
  });
  const update = singleFlight(async ({ guildId, settings }: { guildId: number; settings?: GuildSettings }) => {
    const api = getApi();
    const login_info = loginInfo();
    await api.guildUpdate({
      login_info, guild: [{
        guild_id: guildId, description: settings?.description ?? '',
        guild_art_id: settings?.emblemId ?? 0, action: settings === undefined ? -1 : 0,
      }],
    });
    return api.guildInfo({ login_info });
  });
  const inboxManage = singleFlight((nodes: readonly { message_id: number; action: 0 | 2 | 91 }[]) =>
    getApi().inboxMessageManage({ login_info: loginInfo(), nodes }));

  return {
    info: () => getApi().guildInfo({ login_info: loginInfo() }),
    create: singleFlight(async ({ name, description, emblemId }: GuildCreation) => {
      const api = getApi();
      const login_info = loginInfo();
      if (!name.trim()) throw new Error('Enter a guild name');
      const hub = await api.guildCreate({
        login_info, guild: [{ guild_id: '', name, description, guild_art_id: String(emblemId) }],
      });
      // The creation response has no team block. Get the new wallet balance.
      await api.getUserInfo({ loginInfo: login_info });
      return hub;
    }),
    search: async (keyword: string) => {
      const name = keyword.trim();
      if (!name) return [];
      return (await getApi().guildSearch({ login_info: loginInfo(), search: [{ name }] })).guilds;
    },
    memberGuild: async (userId: string) =>
      (await getApi().guildMemberGuildInfo({ login_info: loginInfo(), members: [{ user_id: userId }] })).guild?.[0],
    inviteCandidates: () => getApi().guildRecomendedMember({ login_info: loginInfo() }),
    apply: (guildId: number) => join({ guildId }),
    invite: (guildId: number, inviteeId: string) => join({ guildId, inviteeId }),
    requests: async () => (await getApi().guildJoinedList({ login_info: loginInfo() })).requests ?? [],
    /** A guild decides applications or withdraws sent invites. An invitee accepts here, too. */
    decideRequests: singleFlight((decisions: readonly GuildRequestDecision[]) =>
      getApi().guildInviteManage({
        login_info: loginInfo(), nodes: decisions.map(({ requestId, accept }) => ({ user_id: requestId, action: accept ? 1 : 0 })),
      })),
    inbox: async () => (await inboxManage([{ message_id: 0, action: 2 }])).messages ?? [],
    declineInvite: (messageId: number) => inboxManage([{ message_id: messageId, action: 0 }]),
    withdrawApplication: (messageId: number) => inboxManage([{ message_id: messageId, action: 91 }]),
    setRank: (guildId: number, userId: string, rank: GuildRank) => memberUpdate({ guildId, userId, rank }),
    kick: (guildId: number, userId: string) => memberUpdate({ guildId, userId, rank: 0 }),
    leave: (guildId: number) => memberUpdate({ guildId, rank: 0 }),
    saveSettings: (guildId: number, settings: GuildSettings) => update({ guildId, settings }),
    disband: (guildId: number) => update({ guildId }),
    board: async () => (await getApi().guildBoardInfo({ login_info: loginInfo(), board: [{}] })).posts ?? [],
    post: singleFlight(async (message: string) => {
      const text = message.trim();
      if (!text || /[\r\n]/.test(text) || [...text].length > 160) throw new Error('Enter 1 to 160 characters on one line');
      return (await getApi().guildBoardPost({ login_info: loginInfo(), posts: [{ message: text }] })).posts ?? [];
    }),
    ranking: ({ rankingType, seasonId }: GuildRankingQuery) =>
      getApi().guildRanking({ login_info: loginInfo(), ranking: [{ ranking_type: rankingType, season_id: seasonId }] }),
    rankingDetail: (guildId: number, seasonId: number) =>
      getApi().guildRankingDetail({ login_info: loginInfo(), detail: [{ guild_id: guildId, season_id: seasonId }] }),
    trade: singleFlight(async ({ offerId, count }: { offerId: number; count: number }) => {
      if (!Number.isSafeInteger(count) || count < 1) throw new Error('Choose a positive exchange quantity');
      return getApi().guildTrade({ login_info: loginInfo(), nodes: [{ id: offerId, count }] });
    }),

    // The current server acknowledges these requests without performing them.
    previousRanking: (guildId: number, rankingType: number) =>
      getApi().guildPreviousRanking({ login_info: loginInfo(), history: [{ guild_id: guildId, ranking_type: rankingType }] }),
    researchInfo: () => getApi().guildResearchInfo({ login_info: loginInfo() }),
    resetContributionLimit: singleFlight((category: GuildResearchCategory) =>
      getApi().guildUpgrade({ login_info: loginInfo(), research: [{ category }] })),
    contribute: singleFlight(({ skillId, ...input }: GuildContribution & { skillId: number }) =>
      getApi().guildUpgradeCont({
        login_info: loginInfo(), research: [{ skill_id: skillId, ...contribution(input), category: 'GUILD_SKILL' }],
      })),
    contributeToGuardian: singleFlight((input: GuildContribution) =>
      getApi().guildGuardianSummonContribute({
        login_info: loginInfo(), research: [{ ...contribution(input), category: 'GUARDIAN_SUMMON' }],
      })),
  };
}

export type GuildService = ReturnType<typeof createGuildService>;
