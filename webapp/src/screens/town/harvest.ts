// Resource tiles (MyTownTopScene::collectItem): the server pre-rolls a period's loot as "<itemId>:<zel>:<karma>,..." with one
// element per tap; the tile sparkles while tap_cnt (taps REMAINING) >= 1 and each tap consumes element `count - tap_cnt`.
export interface Drop { item: number; zel: number; karma: number }
export interface TileDetail { location_id: number; tap_cnt: number; drop_item_info: string }

export function parseDrops(info: string): Drop[] {
  if (info.trim() === '') return [];
  return info.split(',').map(e => {
    const [item, zel, karma] = e.split(':').map(Number);
    return { item: Number.isFinite(item) ? item! : 0, zel: Number.isFinite(zel) ? zel! : 0, karma: Number.isFinite(karma) ? karma! : 0 };
  });
}

/** A tile can be tapped while taps remain and the loot list covers them (the client indexes it without bounds checks). */
export function tappable(d: TileDetail | undefined): d is TileDetail {
  return d !== undefined && d.tap_cnt >= 1 && parseDrops(d.drop_item_info).length >= d.tap_cnt;
}

/** The loot the next tap yields. */
export function nextDrop(d: TileDetail | undefined): Drop | undefined {
  if (!tappable(d)) return undefined;
  const drops = parseDrops(d.drop_item_info);
  return drops[drops.length - d.tap_cnt];
}

/** Local result of one tap (the next GetUserInfo is authoritative). */
export const afterTap = (d: TileDetail): TileDetail => ({ ...d, tap_cnt: Math.max(0, d.tap_cnt - 1) });

export const dropText = (drop: Drop, itemName: (id: number) => string | undefined) =>
  [drop.item > 0 && itemName(drop.item) ? itemName(drop.item) : '', drop.zel > 0 ? `${drop.zel} Zel` : '', drop.karma > 0 ? `${drop.karma} Karma` : ''].filter(Boolean).join(' · ');
