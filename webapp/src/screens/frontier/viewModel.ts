// Frontier Gate / Frontier Hunter lobby rules (work/re/FRONTIER_SPEC.md).
export interface Gate { frogate_id: number; score: number; state: number; progress: number; progress_max: number; mission_id: string; start_date: string; end_date: string; ranking: number; support_id_list?: readonly number[] }
export interface GateMst { id: number; name: string; description: string; start_date?: string; end_date?: string; dungeon_id?: number }

/** A gate is offered while the current time is inside its window (the server sends the dates as "YYYY-MM-DD HH:MM:SS" UTC). */
export function gateOpen(g: Pick<Gate, 'start_date' | 'end_date'>, now = Date.now()): boolean {
  const t = (s: string) => Date.parse(s.replace(' ', 'T') + 'Z');
  const start = t(g.start_date), end = t(g.end_date);
  return (Number.isNaN(start) || start <= now) && (Number.isNaN(end) || now <= end);
}

/** Open gates first (by id), then closed ones. */
export const orderedGates = (gates: readonly Gate[], now = Date.now()) =>
  [...gates].sort((a, b) => Number(gateOpen(b, now)) - Number(gateOpen(a, now)) || a.frogate_id - b.frogate_id);

export const floorText = (g: Pick<Gate, 'progress' | 'progress_max'>) => (g.progress_max > 0 ? `Floor ${Math.min(g.progress, g.progress_max)}/${g.progress_max}` : '');

/** Project the charge after a successful Retry from the current Hunter header. */
export function frontierRetryState(
  team: { aube: number; aube_rest_timer: number },
  refillSeconds: number,
) {
  const cost = team.aube > 0 ? 1 : 0;
  return {
    cost,
    aube: Math.max(0, team.aube - cost),
    aube_rest_timer: cost && team.aube_rest_timer <= 0 ? refillSeconds : team.aube_rest_timer,
  };
}

/** Survey Office phase (ChallengeUserInfo.frohun_stat). */
export const HUNTER_PHASE: Record<number, string> = { 1: 'Survey in progress', 2: 'Calculating results', 3: 'Rewards ready to claim', 4: 'Results' };
export const phaseText = (stat: number) => HUNTER_PHASE[stat] ?? 'Survey Office';
/** The event the lobby asks about: the newest row of the challenge master (the server keeps one event open). */
export const currentEvent = (rows: readonly { id?: number; frohun_id?: number }[]) => rows.reduce((m, r) => Math.max(m, Number(r.id ?? r.frohun_id ?? 0)), 0);

/** One receipt line of a claim (ChallengeReceiptScene cards): a Hunter Rank step or a reward. */
export function receiptLine(card: { kind: string; hr_id: string; reward_type: string; reward_id: string; reward_count: string }): string {
  const hr = Number(card.hr_id);
  if (hr > 1) return `Hunter Rank ${hr - 1} -> ${hr}`;
  return `${card.kind === '2' ? 'MVP reward' : 'Reward'}: type ${card.reward_type} #${card.reward_id} x${card.reward_count}`;
}
