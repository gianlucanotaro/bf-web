// A Colosseum match in progress (module state: scenes are rebuilt from factories). One match = two fights (Attack, then Defence).
import type { ColosseumMatch } from '../../battle/colosseum.ts';

export interface ColosseumRun { classId: number; match: ColosseumMatch; stage: 'attack' | 'defence'; opponent: { name: string; rank: string; abp: number; leaderUnitId: number } }
export const colosseumRun: { current?: ColosseumRun } = {};
