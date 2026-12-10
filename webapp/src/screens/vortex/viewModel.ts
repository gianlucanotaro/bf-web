// Vortex keys (DungeonKeyMst / UserDungeonKeyInfo): a key is claimed once a day on the days `distribute_days` allows, and spent
// (1 / 3 / 5 of them) to open successively better parades for `limit_sec` seconds. `usage_pattern` is
// "count:cost:name:dungeonIds:type/..." (the server validates the count against it before spending anything).
export interface KeyMst { id: number; name: string; dungeon_id: number; thumbnail_img: string; limit_sec: number; possession_limit: number; distribute_flag: number; distribute_days: readonly number[]; usage_pattern: string }
export interface KeyInfo { dungeon_key_id: number; possession: number; receipt_possible_flg: number; next_receipt_possible_date: string; active_type: number }
export interface Tier { count: number; cost: number; name: string; dungeons: number[]; type: number }

export function parseUsagePattern(pattern: string): Tier[] {
  return pattern.split('/').flatMap(part => {
    const [count, cost, name, dungeons, type] = part.split(':');
    const n = Number(count);
    if (!Number.isInteger(n) || n <= 0 || !name) return [];
    return [{ count: n, cost: Number(cost) || 0, name, dungeons: (dungeons ?? '').split(',').map(Number).filter(Number.isInteger), type: Number(type) || 0 }];
  });
}

export const possession = (info: KeyInfo | undefined) => info?.possession ?? 0;
export const canReceive = (mst: KeyMst, info: KeyInfo | undefined) =>
  mst.distribute_flag !== 0 && !!info && info.receipt_possible_flg === 1 && possession(info) < mst.possession_limit;
export const canUse = (tier: Tier, info: KeyInfo | undefined) => possession(info) >= tier.count;

/** "Next key: <date>" for a key that cannot be claimed right now. */
export function nextReceiptText(info: KeyInfo | undefined): string {
  const d = info?.next_receipt_possible_date;
  return d && !d.startsWith('0000') ? `Next key: ${d}` : '';
}

export function windowText(limitSec: number): string {
  const m = Math.round(limitSec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`;
}
