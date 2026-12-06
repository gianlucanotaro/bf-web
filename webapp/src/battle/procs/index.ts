import { damage } from './damage.ts';
import { healing } from './heal.ts';
import { buffs } from './buffs.ts';
import { status } from './status.ts';
import type { Proc } from './types.ts';

export const PROC_REGISTRY: ReadonlyMap<number, Proc> = new Map([...damage, ...healing, ...buffs, ...status]);
