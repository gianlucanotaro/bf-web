import type {
  GuildCreationInfo, GuildExchangeStock, GuildInfo, GuildInfoResp, GuildJoinRequestInfo,
  GuildMemberInfo, GuildPointExchangeMst, GuildRankingInfo, GuildRecomendedMemberResp,
  MessageInboxInfo, UserTeamInfo,
} from '../../api/generated.ts';

export type GuildLevelMaster = { level: number; need_exp: number; need_exp_max: number; max_member: number };
type GuildRoleCard = Pick<GuildMemberInfo, 'user_id' | 'member_type'>;

export function guildRankLabel(rank: number): string {
  return ['Unranked', 'Guild Master', 'Vice Guild Master', 'Officer', 'Member'][rank] ?? 'Unranked';
}

export function guildHub(reply: GuildInfoResp, userId: string) {
  const guild = reply.guild.find(row => row.id > 0);
  return guild
    ? { kind: 'town', guild, members: reply.members, self: reply.members.find(row => row.user_id === userId) } as const
    : { kind: 'discovery', recommended: (reply.recommended ?? []).filter(row => row.id > 0),
      fee: reply.creation_info[0] } as const;
}

export function guildFoundingState(fee: GuildCreationInfo | undefined, team: Pick<UserTeamInfo, 'zel'>) {
  if (fee?.currency_type !== 3 || fee.required_amount < 0 || team.zel === undefined) return { kind: 'unavailable' } as const;
  const cost = fee.required_amount;
  const missing = BigInt(cost) - BigInt(team.zel);
  return missing > 0 ? { kind: 'zel-shortage', cost, missing: Number(missing) } as const : { kind: 'ready', cost } as const;
}

export function guildProgress(
  guild: Pick<GuildInfo, 'level' | 'experience' | 'members_count' | 'max_members'>,
  levels: readonly GuildLevelMaster[],
) {
  const current = levels.find(row => row.level === guild.level);
  const next = levels.find(row => row.level === guild.level + 1);
  return {
    members: guild.members_count,
    capacity: guild.max_members || current?.max_member,
    progress: current && next && next.need_exp > current.need_exp ? Math.max(0, Math.min(1,
      (guild.experience - current.need_exp) / (next.need_exp - current.need_exp))) : undefined,
    experienceToNextLevel: next && Math.max(0, next.need_exp - guild.experience),
  };
}

export function guildEmblems<T extends { id: number; level: number }>(rows: readonly T[], level: number) {
  return rows.map(art => ({ art, locked: art.level > level }));
}

export function guildPermissions(self: GuildRoleCard | undefined, members: readonly GuildRoleCard[]) {
  const rank = self?.member_type ?? 0;
  return {
    recruit: rank >= 1 && rank <= 3,
    editSettings: rank === 1,
    disband: rank === 1,
    leave: rank >= 2 && rank <= 4 || rank === 1 && members.some(row => row.member_type === 2),
  };
}

/** Actions the Hall can show for another roster card. The server rechecks every edit. */
export function guildMemberActions(self: GuildRoleCard, target: GuildRoleCard, members: readonly GuildRoleCard[]) {
  const rank = target.member_type;
  const manages = self.user_id !== target.user_id && rank >= 2 && rank <= 4
    && (self.member_type === 1 || self.member_type === 2 && rank >= 3);
  const hasVice = members.some(row => row.member_type === 2);
  return {
    kick: manages,
    promote: manages && (rank === 4 || rank === 3 && self.member_type === 1 && !hasVice),
    demote: manages && rank < 4,
  };
}

export function guildRequests<T extends Pick<GuildJoinRequestInfo, 'request_type'>>(rows: readonly T[]) {
  return {
    applications: rows.filter(row => row.request_type === 1),
    sentInvites: rows.filter(row => row.request_type === 2),
  };
}

export function guildInbox<T extends Pick<MessageInboxInfo, 'message_type' | 'message_action'>>(rows: readonly T[]) {
  return {
    invites: rows.filter(row => row.message_type === 1 && row.message_action === 90),
    applications: rows.filter(row => row.message_type === 1 && row.message_action === 91),
  };
}

export function guildInviteCandidates({ members, friends }: GuildRecomendedMemberResp) {
  const profiles = new Map(friends.map(friend => [friend.user_id, friend]));
  return members.flatMap(member => {
    const profile = profiles.get(member.user_id);
    return profile ? [{ member, profile }] : [];
  });
}

/** The last row is the own-guild slot and may duplicate a row on the board. */
export function guildRankings<T extends Pick<GuildRankingInfo, 'guild_id'>>(rows: readonly T[]) {
  const own = rows.at(-1);
  return { leaderboard: rows.slice(0, -1), own: own && own.guild_id > 0 ? own : undefined };
}

export function guildExchange(
  catalog: readonly GuildPointExchangeMst[], stock: readonly GuildExchangeStock[], tokens: number,
) {
  const offers = new Map(catalog.map(offer => [offer.id, offer]));
  return stock.flatMap(row => {
    const offer = offers.get(row.id);
    if (!offer || offer.price <= 0) return [];
    const remaining = Math.max(0, offer.limit_count - row.count);
    const affordable = Math.max(0, Math.floor(tokens / offer.price));
    return [{ offer, stock: row, remaining, maxQuantity: row.time_left === 0 ? 0 : Math.min(remaining, affordable) }];
  });
}
