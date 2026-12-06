// Event Bazaar: the featured event's token and what it buys. EventTokenInfo.timeleft: 0 = not featured now (the client skips
// the token), -1 = permanent, otherwise seconds left. An offer's `reward` is "type:target:quantity:0:0" with type 4 item,
// 5 material, 6 unit, 7 sphere; `remaining` is the stock left this run.
export interface Token { token_id: number; name: string; amount: number; timeleft: string }
export interface Offer { id: string; name: string; price: number; remaining: number; reward: string }

export const isActive = (t: Pick<Token, 'timeleft'>) => Number(t.timeleft) !== 0;
export const activeTokens = (tokens: Iterable<Token>) => [...tokens].filter(isActive).sort((a, b) => a.token_id - b.token_id);

export function timeLeftText(timeleft: string): string {
  const s = Number(timeleft);
  if (!Number.isFinite(s) || s < 0) return '';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d}d ${h}h left` : h > 0 ? `${h}h ${m}m left` : `${m}m left`;
}

export function parseReward(reward: string): { type: number; target: number; quantity: number } | undefined {
  const [type, target, quantity] = reward.split(':').map(Number);
  return Number.isInteger(type) && Number.isInteger(target) && Number.isInteger(quantity) ? { type: type!, target: target!, quantity: quantity! } : undefined;
}

/** How many of an offer you can buy now: stock and tokens bound it. */
export const maxBuy = (o: Pick<Offer, 'price' | 'remaining'>, tokens: number) =>
  o.price > 0 ? Math.max(0, Math.min(o.remaining, Math.floor(tokens / o.price))) : 0;
