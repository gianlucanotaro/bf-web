// Login flow and player state, mirroring the original client:
//   /dls → guest login (device id) → Initialize → [CreateUser for a new player] → GetUserInfo
//   → [TutorialUpdate end + claim the starter presents while the tutorial is unfinished]
import type { Api, InitializeResp, LoginInfoReq, UserInfoResp, UserPresentInfo, UserTeamInfo } from '../api/generated.ts';
import type { BfClient, DeviceStorage } from '../net/client.ts';
import { finishTutorial } from './services/tutorial.ts';
import type { Store } from './store.ts';

export interface TeamInfo extends Omit<UserTeamInfo, 'zel' | 'karma'> {
  level: number;
  exp: number;
  energy: number;
  max_action_point: number;
  zel?: number;
  karma?: number;
}
export interface UserUnit {
  user_unit_id: number; unit_id: number; unit_lvl: number; exp: number;
  base_hp: number; add_hp: number; ext_hp: number; base_atk: number; add_atk: number; ext_atk: number;
  base_def: number; add_def: number; ext_def: number; base_rec: number; add_rec: number; ext_rec: number;
  bb_id: string; bb_lvl: number; sbb_id: string; sbb_lvl: number; leader_skill_id: number;
  unit_type_id: number; is_new: string;
}
export interface UserInfo extends Omit<UserInfoResp, 'teamInfo' | 'unitInfo'> {
  teamInfo: TeamInfo[];
  unitInfo: UserUnit[];
}

export const STARTERS = [
  { element: 1, unitId: 10011, label: 'Fire' },
  { element: 2, unitId: 20011, label: 'Water' },
  { element: 3, unitId: 30011, label: 'Earth' },
  { element: 4, unitId: 40011, label: 'Thunder' },
] as const;

export class Session {
  gumiId = '';
  init: Readonly<Partial<InitializeResp>> = {};
  private api?: Api;
  private creationAcknowledged = false;
  private tutorialGifts: UserPresentInfo[] = [];
  readonly client: BfClient;
  private readonly store: Pick<Store, 'get'>;
  private readonly beginAccount: () => Api;

  constructor(
    client: BfClient,
    store: Pick<Store, 'get'>,
    beginAccount: () => Api,
  ) {
    this.client = client;
    this.store = store;
    this.beginAccount = beginAccount;
  }

  /** Discovery + login + Initialize. Returns true when the account still needs CreateUser. */
  async start(storage?: DeviceStorage): Promise<boolean> {
    this.gumiId = '';
    this.creationAcknowledged = false;
    this.tutorialGifts = [];
    this.init = {};
    const api = this.api = this.beginAccount();
    await this.client.dls();
    const login = await this.client.guestLogin(this.client.getDeviceId(storage));
    this.gumiId = login.game_user_id;
    const initial = await api.initialize({ loginInfo: [this.loginInfo] });
    this.init = initial;
    if (!initial.loginInfo[0].user_id) return true;
    await this.refresh();
    await this.completeTutorial();
    return false;
  }

  async createUser(name: string, element: number): Promise<void> {
    // After an acknowledgment, a failed bootstrap retries GetUserInfo only.
    if (!this.creationAcknowledged) {
      await this.accountApi.createUser({
        loginInfo: [{ ...this.loginInfo, handle_name: name }],
        selectedElement: [{ element }],
      });
      this.creationAcknowledged = true;
    }
    await this.refresh();
    await this.completeTutorial();
  }

  /** Claimed starter presents not yet shown to the player (POPUP_TUTORIAL_END). */
  takeTutorialGifts(): UserPresentInfo[] {
    const gifts = this.tutorialGifts;
    this.tutorialGifts = [];
    return gifts;
  }

  /** The web client has no tutorial scripts: finish it and claim the starter pack once. */
  private async completeTutorial(): Promise<void> {
    if (this.store.get('user').tutorial_end_flag) return;
    const gifts = await finishTutorial(this.accountApi, { ...this.loginInfo, user_id: this.userId });
    this.tutorialGifts.push(...gifts);
    await this.refresh();
  }

  async refresh(): Promise<UserInfo> {
    await this.accountApi.getUserInfo({ loginInfo: [this.loginInfo] });
    const user = this.user;
    if (!user) throw new Error('GetUserInfo did not establish a user');
    return user;
  }

  private get accountApi(): Api {
    if (!this.api || !this.gumiId) throw new Error('Guest login is required');
    return this.api;
  }

  private get loginInfo(): LoginInfoReq { return { gumi_live_userid: this.gumiId }; }

  get team(): TeamInfo | undefined {
    const team = this.store.get('team');
    if (Object.keys(team).length === 0) return undefined;
    const { level = 1, exp = 0, energy = 0, max_action_point = 0, zel, karma } = team;
    return { ...team, level, exp, energy, max_action_point,
      zel: zel === undefined ? undefined : Number(zel),
      karma: karma === undefined ? undefined : Number(karma) };
  }

  get userId(): string { return this.store.get('user').user_id ?? ''; }
  get name(): string { return this.store.get('user').handle_name ?? ''; }
  get units(): UserUnit[] {
    return Array.from(this.store.get('units').values(), unit => ({
      ...unit, is_new: unit.is_new ? '1' : '0',
    }));
  }

  get user(): UserInfo | undefined {
    const profile = this.store.get('user');
    if (!profile.user_id) return undefined;
    const team = this.team;
    return {
      loginInfo: [{ ...profile, user_id: profile.user_id }],
      teamInfo: team ? [team] : [],
      unitInfo: this.units,
      partyDeckInfo: [...this.store.get('decks').values()],
      clearMissionInfo: [...this.store.get('clearMissions').values()],
      warehouseInfo: [...this.store.get('items').values()],
      giftInfo: [...this.store.get('gifts').values()],
    };
  }
}

export let session: Session;

export function initSession(client: BfClient, store: Pick<Store, 'get'>, beginAccount: () => Api): void {
  session = new Session(client, store, beginAccount);
}
