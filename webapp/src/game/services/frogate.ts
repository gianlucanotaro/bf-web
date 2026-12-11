import type { Api, FrontierGateNum, FrontierGatePartyDeckInfo, FrontierGateUserUnitInfo, LoginInfoReq, UserUnitInfo } from '../../api/generated.ts';
import { activeParty } from '../party.ts';
import type { Store } from '../store.ts';
import { singleFlight } from './mutation.ts';

type GateApi = Pick<Api, 'frontierGateStart' | 'frontierGateEnd' | 'frontierGateSave' | 'frontierGateContinue' | 'frontierGateRetry' | 'frontierGateRestart' | 'frontierGateInfo' | 'getUserInfo'>;

const STRING_FIELDS = new Set(['user_id', 'user_unit_id', 'friend_id', 'bb_id', 'sbb_id', 'unit_img_type', 'omni_level', 'fe_skill_info', 'element', 'hair_id', 'arm_id', 'ability_info', 'unk_summoner']);
const FIELDS = [
  'user_id', 'user_unit_id', 'friend_id', 'unit_id', 'unit_type_id', 'unit_lvl', 'exp', 'total_exp', 'base_hp', 'add_hp', 'ext_hp', 'base_atk', 'add_atk', 'ext_atk', 'base_def', 'add_def', 'ext_def',
  'base_rec', 'add_rec', 'ext_rec', 'leader_skill_id', 'bb_id', 'bb_lvl', 'sbb_id', 'sbb_lvl', 'equipitem_id', 'equipitem_frame_id', 'equipitem_id2', 'equipitem_frame_id2',
  'extra_passive_skill_id', 'extra_passive_skill_id2', 'add_extra_passive_skill_id', 'unit_img_type', 'omni_level', 'fe_skill_info', 'ep3_flg', 'sex', 'element', 'hair_id', 'arm_id', 'arm_lv', 'arm_exp', 'ability_info', 'unk_summoner',
] as const;

/** A unit of the squad as the run's snapshot row: the stat fields come from the roster row, the rest (summoner gear, Elgif flags) are sent neutral. */
export function unitSnapshot(u: Readonly<UserUnitInfo>, userId: string): FrontierGateUserUnitInfo {
  const src: Record<string, unknown> = { ...u, user_id: userId, user_unit_id: String(u.user_unit_id), friend_id: '0' };
  const out: Record<string, unknown> = {};
  for (const key of FIELDS) {
    const v = src[key];
    out[key] = STRING_FIELDS.has(key) ? (v === undefined || v === null ? '' : String(v)) : (typeof v === 'number' ? v : 0);
  }
  return out as unknown as FrontierGateUserUnitInfo;
}

/** Frontier Gate runs: Start opens a run (the server stores it and returns its handle), Retire ends it. Floors are normal battles (quest.ts). */
export function createFrogateService(getApi: () => GateApi, getIdentity: () => LoginInfoReq, store: Store) {
  const identity = () => [{ ...getIdentity() }] as const;
  const snapshot = () => {
    const { deck, units } = activeParty(store);
    const userId = getIdentity().user_id ?? '';
    const party_deck: FrontierGatePartyDeckInfo[] = deck.map(r => ({
      deck_num: r.deck_num, user_unit_id: String(r.user_unit_id), friend_id: '0', member_type: r.member_type, disporder: r.disp_order,
      now_hp: 0, max_hp: 0, bb_gauge: 0, sb_gauge: 0,
    }));
    return { party_deck, units: units.map(u => unitSnapshot(u, userId)) };
  };
  return {
    start: singleFlight(async ({ gateId, supportId }: { gateId: number; supportId: number }): Promise<FrontierGateNum> => {
      const api = getApi();
      const { party_deck, units } = snapshot();
      const reply = await api.frontierGateStart({ loginInfo: identity(), frogate: [{ frogate_id: gateId, support_id: supportId }], party_deck, units });
      return reply.num;
    }),
    /** Pause: the server keeps the run and the party it was suspended with (status 4). */
    pause: singleFlight(async (gateId: number): Promise<void> => {
      const { party_deck, units } = snapshot();
      await getApi().frontierGateSave({ loginInfo: identity(), run: [{ frogate_id: gateId, mission_status: 4 }], party_deck, units });
    }),
    /** Continue a paused run: the same run handle and power-up rates come back. */
    resume: singleFlight(async (frogateNum: number): Promise<FrontierGateNum> =>
      (await getApi().frontierGateContinue({ loginInfo: identity(), run: [{ frogate_num: frogateNum }] })).num),
    /** The squad rows a Retry re-uploads (the active squad, at full HP). */
    partyDeck: (): readonly FrontierGatePartyDeckInfo[] => snapshot().party_deck,
    /** Retry a lost floor using the run's deck reset for the next attempt. */
    retry: singleFlight(async ({ frogateNum, partyDeck }: { frogateNum: number; partyDeck: readonly FrontierGatePartyDeckInfo[] }) =>
      getApi().frontierGateRetry({
        loginInfo: identity(),
        run: [{ frogate_num: frogateNum, mission_status: 3 }],
        party_deck: partyDeck,
      })),
    /** Restart abandons the run (no rewards); Start then opens a new one. */
    restart: singleFlight(async (gateId: number): Promise<void> => {
      await getApi().frontierGateRestart({ loginInfo: identity(), run: [{ frogate_id: gateId }] });
    }),
    /** Retire (or finish) a run; the reply carries the result: grade, Zel, Karma, score and the paid rewards. */
    end: singleFlight(async ({ frogateNum, missionStatus }: { frogateNum: number; missionStatus: number }) => {
      const api = getApi();
      const reply = await api.frontierGateEnd({ loginInfo: identity(), run: [{ frogate_num: frogateNum, mission_status: missionStatus }] });
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
    gates: async () => (await getApi().frontierGateInfo({ loginInfo: identity() })).gates,
  };
}
export type FrogateService = ReturnType<typeof createFrogateService>;
