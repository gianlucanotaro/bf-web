// Pure view-model for the gift box and the login calendar (work/re/GIFTS_SPEC.md). No DOM, no fetch.
import type { LoginCampaignMst, LoginCampaignReward, UserPresentInfo } from '../../api/generated.ts';

/** user_presents.list_op 3 marks a deleted row (same filter as game/services/tutorial.ts). */
const DELETED = 3;

/**
 * Presents still waiting in the box, newest first. PresentTopScene sorts the list with
 * std::greater<pair<int, UserPresentInfo*>> keyed by the present date (setPresentList @0x193ba6c).
 */
export function pendingPresents(presents: Iterable<Readonly<UserPresentInfo>>): Readonly<UserPresentInfo>[] {
  return [...presents]
    .filter(p => !p.is_receipt && p.list_op !== DELETED)
    .sort((a, b) => b.present_date - a.present_date || Number(b.present_id) - Number(a.present_id));
}

export type PresentKind = 'zel' | 'gem' | 'karma' | 'unit' | 'item' | 'ticket' | 'friend' | 'other';

/** present_type (server Present.cpp dispatch, same codes as tutorial.ts giftReward). */
export function presentKind(type: number): PresentKind {
  switch (type) {
    case 3: return 'zel';
    case 8: return 'gem';
    case 11: return 'karma';
    case 6: return 'unit';
    case 4: case 5: case 7: return 'item';
    case 8000: case 8005: return 'ticket';
    case 2: return 'friend';
    default: return 'other';
  }
}

/** PresentCommon::createThumbnail @0x11c4900: the currency thumbnails it names. */
export const THUMB_ART: Partial<Record<PresentKind, string>> = {
  zel: 'common/zell_thum.png',
  gem: 'shop_buy_coin/crystal_thum.png',
  karma: 'common/karma_thum.png',
  ticket: 'shop_buy_coin/ticket_thum.png',
  friend: 'common/friend_p_thum.png',
  other: 'common/gift_thum.png',
};

/**
 * PresentTopScene::getPresentName @0x1942e2c: currencies read "<n> Zel"/"<n> Karma" (text keys ZEL,
 * KARMA); units and items use their master names. Gems have no text key in text.csv: ours.
 */
export function presentName(p: Pick<UserPresentInfo, 'present_type' | 'target_id' | 'target_cnt'>, names: {
  unit?: (id: number) => string | undefined; item?: (id: number) => string | undefined;
} = {}): string {
  const n = p.target_cnt.toLocaleString('en-US');
  const id = Number(p.target_id);
  switch (presentKind(p.present_type)) {
    case 'zel': return `${n} Zel`;
    case 'karma': return `${n} Karma`;
    case 'gem': return `${n} Gem${p.target_cnt === 1 ? '' : 's'}`;
    case 'friend': return `${n} Honor`;
    case 'ticket': return `Summon Ticket${p.target_cnt > 1 ? ` ×${n}` : ''}`;
    case 'unit': return names.unit?.(id) ?? `Unit ${id}`;
    case 'item': return `${names.item?.(id) ?? `Item ${id}`} ×${n}`;
    default: return p.target_cnt > 0 ? `Gift ×${n}` : 'Gift';
  }
}

/** ins_date text: the server's present_date_str, else the epoch seconds as YYYY/MM/DD. */
export function presentDate(p: Pick<UserPresentInfo, 'present_date' | 'present_date_str'>): string {
  if (p.present_date_str) return p.present_date_str;
  if (!p.present_date) return '';
  const d = new Date(p.present_date * 1000);
  const two = (v: number) => String(v).padStart(2, '0');
  return `${d.getUTCFullYear()}/${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())}`;
}

// ---- Login calendar (LoginCampaignScene) ----

/** LoginCampaignRewardObjectManager::initialise @0x1cb17fc divides the day count by 5 (0x33333333). */
export const CALENDAR_COLS = 5;

export interface CalendarCell { day: number; art: string; claimed: boolean; today: boolean }

/**
 * One cell per LoginCampaignReward row of the campaign, ordered by reward_day. Days up to the
 * player's current_day carry claim_stamp.png (LoginCampaignRewardObject::setIcon @0x1cb0eb4).
 */
export function calendarCells(
  rewards: readonly LoginCampaignReward[], campaignId: number, currentDay: number,
): CalendarCell[] {
  return rewards
    .filter(r => r.id === campaignId)
    .sort((a, b) => a.reward_day - b.reward_day)
    .map(r => ({
      day: r.reward_day,
      art: r.reward_img.replace(/^\//, ''),
      claimed: r.reward_day <= currentDay,
      today: r.reward_day === currentDay,
    }));
}

/** Row of the current day, which setMainWindow scrolls into view (getClaimableRowIndex). */
export const claimableRow = (currentDay: number) => Math.max(0, Math.floor((currentDay - 1) / CALENDAR_COLS));

/**
 * "CAMPAIGN ENDS IN" countdown (LOGIN_CAMPAIGN_TIME_LEFT, updateEvent @0x1e86494):
 * start_date + total_days days minus now, as days/hours/minutes, floored at zero.
 */
export function campaignTimeLeft(mst: Pick<LoginCampaignMst, 'start_date' | 'total_days'>, nowSeconds: number): { d: number; h: number; m: number } {
  const start = Number(mst.start_date);
  const end = start + mst.total_days * 86400;
  const left = Math.max(0, Math.floor(end - nowSeconds));
  return { d: Math.floor(left / 86400), h: Math.floor((left % 86400) / 3600), m: Math.floor((left % 3600) / 60) };
}

/** The original CSV lists the banner image as a parseList string; take the first path. */
export const campaignBanner = (image: string) => (image.split(',')[0] ?? '').trim().replace(/^\//, '');
