import type { Api, ArenaBattleEndEntry, ArenaDeckEntry, LoginInfoReq } from '../../api/generated.ts';
import type { Store } from '../store.ts';
import { singleFlight } from './mutation.ts';

type ArenaApi = Pick<Api, 'arenaInfo' | 'arenaStart' | 'arenaMatching' | 'arenaBattleStart'
  | 'arenaBattleRestart' | 'arenaBattleEnd' | 'arenaRetire' | 'arenaFriendList' | 'shopUse' | 'deckEdit' | 'getUserInfo'>;

export interface ArenaBattleReport {
  battleId: number;
  won: boolean;
  /** Optional decimal strings and the comma-separated defeated unit master IDs. */
  stats?: Omit<ArenaBattleEndEntry, 'battle_id' | 'result'>;
}

export function createArenaService(getApi: () => ArenaApi, getIdentity: () => LoginInfoReq, store: Pick<Store, 'get'>) {
  const loginInfo = () => [{ ...getIdentity() }] as const;
  const deck = (bonus: Omit<ArenaDeckEntry, 'deck_num'>) => {
    const team = store.get('team');
    return [{ ...bonus, deck_num: String(team.arena_deck_num ?? team.active_deck ?? 0) }];
  };

  // The same endpoint serves both ranked tabs. Share the fetch if both open together.
  const loadRanking = singleFlight((_input: void) => getApi().arenaFriendList({ loginInfo: loginInfo() }));

  const matching = singleFlight((bonus: Omit<ArenaDeckEntry, 'deck_num'>) =>
    getApi().arenaMatching({ loginInfo: loginInfo(), deck: deck(bonus) }));

  return {
    info: () => getApi().arenaInfo({ loginInfo: loginInfo() }),
    start: singleFlight((_input: void) => getApi().arenaStart({ loginInfo: loginInfo() })),
    matching: (bonus: Omit<ArenaDeckEntry, 'deck_num'> = {}) => matching(bonus),
    battleStart: singleFlight((input: { enemyUserId: string; randomRule?: boolean; bonus?: Omit<ArenaDeckEntry, 'deck_num'> }) =>
      getApi().arenaBattleStart({
        loginInfo: loginInfo(),
        enemy: [{ enemy_user_id: input.enemyUserId, random_rule: input.randomRule ? '1' : '0' }],
        deck: deck(input.bonus ?? {}),
      })),
    battleRestart: singleFlight((_input: void) => getApi().arenaBattleRestart({ loginInfo: loginInfo() })),
    battleEnd: singleFlight(({ battleId, won, stats }: ArenaBattleReport) =>
      getApi().arenaBattleEnd({
        loginInfo: loginInfo(),
        result: [{ ...stats, battle_id: String(battleId), result: won ? '1' : '0' }],
      })),
    retire: singleFlight((battleId: number) =>
      getApi().arenaRetire({ loginInfo: loginInfo(), result: [{ battle_id: String(battleId) }] })),
    ranking: async () => (await loadRanking()).list.filter(row => row.info_type === 0),
    friends: async () => (await loadRanking()).list.filter(row => row.info_type === 1),
    /** Choose which of your ten decks the Arena fights with (DeckEdit's team node carries it; no deck rows change). */
    setArenaDeck: singleFlight(async (deckNum: number) => {
      const api = getApi();
      const login = loginInfo();
      await api.deckEdit({ loginInfo: login, partyDeckInfo: [], teamInfo: [{ activeDeck: store.get('team').active_deck ?? 0, arenaDeck: String(deckNum) }] });
      const refreshed = await api.getUserInfo({ loginInfo: login });
      if (refreshed.teamInfo?.[0].arena_deck_num !== deckNum) throw new Error('Could not confirm the Arena squad after saving');
      return refreshed;
    }),
    refillOrbs: singleFlight((cost: number) =>
      getApi().shopUse({
        loginInfo: loginInfo(),
        shop_use: [{ shop_use_type: 4, cost, ext_cnt: 0, unk_ra9j: 0, user_unit_id: '' }],
      })),
  };
}

export type ArenaService = ReturnType<typeof createArenaService>;
