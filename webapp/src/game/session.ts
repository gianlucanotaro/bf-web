// Login flow and player state, mirroring the original client:
//   /dls → guest login (device id) → Initialize → [CreateUser for a new player] → GetUserInfo
import type { BfClient } from '../net/client.ts';
import { decode, encode, type Row } from '../data/schema.ts';

export interface TeamInfo {
  user_id: string; level: number; exp: number; energy: number; max_action_point: number;
  fight_point: number; max_fight_point: number; zel: number; karma: number;
  free_gems: number; paid_gems: number; friend_point: number; deck_cost: number;
  active_deck: number; add_unit_count: number; warehouse_count: number;
}
export interface UserUnit {
  user_unit_id: number; unit_id: number; unit_lvl: number; exp: number;
  base_hp: number; add_hp: number; ext_hp: number; base_atk: number; add_atk: number; ext_atk: number;
  base_def: number; add_def: number; ext_def: number; base_rec: number; add_rec: number; ext_rec: number;
  bb_id: string; bb_lvl: number; sbb_id: string; sbb_lvl: number; leader_skill_id: number;
  unit_type_id: number; is_new: string;
}
export interface LoginInfo { user_id: string; handle_name: string; tutorial_status?: number; tutorial_end_flag?: number }
export interface UserInfo {
  loginInfo: LoginInfo[]; teamInfo: TeamInfo[]; unitInfo: UserUnit[]; partyDeckInfo: Row[];
  [k: string]: unknown;
}

export const STARTERS = [
  { element: 1, unitId: 10011, label: 'Fire' },
  { element: 2, unitId: 20011, label: 'Water' },
  { element: 3, unitId: 30011, label: 'Earth' },
  { element: 4, unitId: 40011, label: 'Thunder' },
] as const;

class Session {
  readonly client: BfClient;
  gumiId = '';
  init: Row = {};
  user?: UserInfo;

  constructor(client: BfClient, private readonly onAccountStart?: () => void) {
    this.client = client;
  }

  /** Discovery + login + Initialize. Returns true when the account still needs CreateUser. */
  async start(): Promise<boolean> {
    this.onAccountStart?.();
    await this.client.dls();
    const login = await this.client.guestLogin(this.client.getDeviceId());
    this.gumiId = String(login.game_user_id);
    const raw = await this.client.call('InitializeRequest', { IKqx1Cn9: [{ iN7buP2h: this.gumiId }] });
    this.init = decode(raw as Row, 'InitializeResp');
    const li = (this.init.loginInfo as LoginInfo[] | undefined)?.[0];
    if (!li?.user_id) return true;
    await this.refresh();
    return false;
  }

  async createUser(name: string, element: number): Promise<void> {
    await this.client.call('CreateUserRequest', {
      IKqx1Cn9: [encode({ gumi_live_userid: this.gumiId, handle_name: name }, 'LoginInfoReq')],
      '9u45RGcV': [encode({ element }, 'TutorialSelectedElement')],
    });
    await this.refresh();
  }

  async refresh(): Promise<UserInfo> {
    const raw = await this.client.call('GetUserInfoRequest', { IKqx1Cn9: [{ iN7buP2h: this.gumiId }] });
    this.user = decode<UserInfo>(raw as Row, 'UserInfoResp');
    return this.user;
  }

  get team(): TeamInfo | undefined { return this.user?.teamInfo?.[0]; }
  get userId(): string { return this.user?.loginInfo?.[0]?.user_id ?? ''; }
  get name(): string { return this.user?.loginInfo?.[0]?.handle_name ?? ''; }
  get units(): UserUnit[] { return this.user?.unitInfo ?? []; }
}

export let session: Session;

export function initSession(client: BfClient, onAccountStart?: () => void): void {
  session = new Session(client, onAccountStart);
}
