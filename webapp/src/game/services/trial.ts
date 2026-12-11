import type { Api, LoginInfoReq, ReinforcementInfo, TrialDeckRow } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';
import type { createQuestService } from './quest.ts';

export const STRATEGY_DECK_NUMBER = 99;
export const EP3_TRIAL_DECK_NUMBER = 10;
export const EP3_TRIAL_SLOTS = 5;
export const SUMMONER_SLOT_ID = '-1';

export function ep3DeckFromRows(rows: readonly TrialDeckRow[]): string[] {
  const slots = new Map<number, string>();
  const used = new Set<string>();
  for (const row of [...rows].sort((a, b) => a.disp_order - b.disp_order)) {
    if (row.deck_num !== EP3_TRIAL_DECK_NUMBER || !Number.isInteger(row.disp_order)
      || row.disp_order < 0 || row.disp_order >= EP3_TRIAL_SLOTS
      || (row.member_type !== 0 && row.member_type !== 1)
      || slots.has(row.disp_order) || used.has(row.user_unit_id)) continue;
    slots.set(row.disp_order, row.user_unit_id);
    used.add(row.user_unit_id);
  }
  return [...slots.values()];
}

export function ep3DeckRows(ids: readonly string[]): TrialDeckRow[] {
  if (!ids.length || ids.length > EP3_TRIAL_SLOTS || new Set(ids).size !== ids.length
    || ids.some(id => id !== SUMMONER_SLOT_ID && !/^[1-9]\d*$/.test(id))) {
    throw new Error('Invalid Ep3 trial deck');
  }
  return ids.map((user_unit_id, disp_order) => ({
    deck_num: EP3_TRIAL_DECK_NUMBER, user_unit_id, disp_order, member_type: disp_order === 0 ? 0 : 1,
  }));
}

export function isFreeTrialReplay(dungeonType: number, missionId: number, cleared: { has(id: number): boolean }): boolean {
  return (dungeonType === 2 || dungeonType === 8) && cleared.has(missionId);
}

type TrialQuest = Pick<ReturnType<typeof createQuestService>, 'start'>;
type TrialHelper = Pick<ReinforcementInfo, 'user_id' | 'friend_point'>;

export interface StrategyDeck {
  /** Own user-unit IDs in field order, starting with the leader. */
  main: readonly string[];
  reserves: readonly string[];
}

export function strategyDeckFromRows(rows: readonly TrialDeckRow[]): StrategyDeck {
  const main: string[] = [];
  const reserves: string[] = [];
  const used = new Set<string>();
  const sorted = rows.filter(row => row.deck_num === STRATEGY_DECK_NUMBER).sort((a, b) => a.disp_order - b.disp_order);
  const leader = sorted.find(row => row.member_type === 0);
  for (const row of leader ? [leader, ...sorted.filter(row => row !== leader)] : sorted) {
    const id = row.user_unit_id;
    if (used.has(id)) continue;
    if (row.disp_order >= 5 && row.member_type === 2) reserves.push(id);
    else if (row.disp_order >= 0 && row.disp_order < 5 && (row.member_type === 0 || row.member_type === 1)) main.push(id);
    else continue;
    used.add(id);
  }
  return { main, reserves };
}

export function strategyDeckRows({ main, reserves }: StrategyDeck, maxReserves: number): TrialDeckRow[] {
  const ids = [...main, ...reserves];
  if (!main.length || main.length > 5 || reserves.length > maxReserves
    || ids.some(id => !/^[1-9]\d*$/.test(id)) || new Set(ids).size !== ids.length) {
    throw new Error('Invalid Strategy Zone deck');
  }
  return [
    ...main.map((user_unit_id, disp_order) => ({ deck_num: STRATEGY_DECK_NUMBER, user_unit_id, disp_order, member_type: disp_order === 0 ? 0 : 1 })),
    ...reserves.map((user_unit_id, i) => ({ deck_num: STRATEGY_DECK_NUMBER, user_unit_id, disp_order: i + 5, member_type: 2 })),
  ];
}

/** Trial Zone squads: TrialDeckGet returns them (a player with none gets the active normal squad as squad 1), TrialDeckEdit replaces them. */
export function createTrialService(getApi: () => Pick<Api, 'trialDeckGet' | 'trialDeckEdit'>, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  const load = () => getApi().trialDeckGet({ loginInfo: identity() });
  const save = singleFlight(async (decks: readonly TrialDeckRow[]) => {
    const api = getApi();
    const loginInfo = identity();
    await api.trialDeckEdit({ loginInfo, decks });
    return api.trialDeckGet({ loginInfo });
  });
  const saveEp3 = async (ids: readonly string[]) => {
    const stored = ep3DeckFromRows((await save(ep3DeckRows(ids))).decks ?? []);
    if (stored.length !== ids.length || stored.some((id, i) => id !== ids[i])) {
      throw new Error('The server did not save the Ep3 trial deck');
    }
    return stored;
  };
  return {
    load: async () => { await load(); },
    /** Save the touched trial groups and refresh after the edit acknowledgment. */
    save: async (decks: readonly TrialDeckRow[]) => { await save(decks); },
    loadStrategy: async () => strategyDeckFromRows((await load()).decks ?? []),
    async saveStrategy(deck: StrategyDeck, maxReserves: number): Promise<StrategyDeck> {
      return strategyDeckFromRows((await save(strategyDeckRows(deck, maxReserves))).decks ?? []);
    },
    loadEp3: async () => ep3DeckFromRows((await load()).decks ?? []),
    saveEp3,
    async startEp3(quests: TrialQuest, missionId: number, ids: readonly string[], summonerDeckNumber: number, helper?: TrialHelper) {
      await saveEp3(ids);
      return quests.start(missionId, helper, undefined, undefined, { summonerDeckNumber });
    },
    /** Uses the ordinary mission route. The server checks the prior clear before charging energy. */
    async startReplay(quests: TrialQuest, missionId: number, dungeonType: number, cleared: { has(id: number): boolean }, helper?: TrialHelper) {
      if (!isFreeTrialReplay(dungeonType, missionId, cleared)) throw new Error('This trial has no free replay');
      return quests.start(missionId, helper);
    },
  };
}
export type TrialService = ReturnType<typeof createTrialService>;
