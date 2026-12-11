// Frontier result screens (ChallengeResultScene / FrontierGateResultScene): what they show, as plain data.
export const GRADES = ['', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
export const gradeLabel = (id: string | number | undefined): string => GRADES[Number(id)] ?? String(id ?? '');

export interface FrontierResult {
  kind: 'hunter' | 'gate';
  title: string;
  win: boolean;
  /** Score shown (Hunter: the recorded score; Gate: the run's score). */
  score: string;
  previousBest?: string;
  grade?: string;
  zel: number;
  karma: number;
  /** Hunter: Frontier Service gained. */
  service?: number;
  /** Gate: floors cleared of total. */
  floors?: { cleared: number; total: number };
  rewards: string[];
}

export const isNewRecord = (r: Pick<FrontierResult, 'win' | 'score' | 'previousBest'>): boolean => {
  if (!r.win || r.previousBest === undefined) return false;
  try { return BigInt(r.score) > BigInt(r.previousBest); } catch { return false; }
};

/** Reward row: "<name> x<count>" from the item table when the type is an item (type 3 in the point-reward master), else a generic line. */
export function rewardLine(type: number, id: number, count: number, itemName?: (id: number) => string | undefined): string {
  const name = type === 3 ? itemName?.(id) : undefined;
  return `${name ?? `Reward #${id}`}${count > 1 ? ` x${count}` : ''}`;
}
