// Counts the Hunter score counters from battle events. These are plain rules (the original's exact counting lives in DamageData::update,
// PlayerParty::sparkLog and BattleParty::exitTurn and was not decoded); the score itself is computed by score.ts. One FrontierBattle per wave.
import type { BattleEvent, Fighter } from '../battle/engine.ts';
import type { FrontierBattle } from './score.ts';

export function createTally(playerKeys: () => ReadonlySet<string>) {
  const battles: FrontierBattle[] = [];
  let cur: Required<Pick<FrontierBattle, 'sparkCnt' | 'overKillCnt' | 'multiKillCnt' | 'bbKillCnt' | 'weakAtkCnt' | 'heartCrystalCnt' | 'battleCrystalCnt' | 'deadCnt' | 'turnCnt' | 'totalEnemyHp'>> & { totalDmg: number } | undefined;
  let hp = new Map<string, number>(), taken = new Map<string, number>();
  let burst = false, phaseKills = 0, dead = 0;

  const flushPhase = () => { if (cur && phaseKills >= 2) cur.multiKillCnt++; phaseKills = 0; };
  return {
    feed(e: BattleEvent): void {
      switch (e.t) {
        case 'wave':
          cur = { sparkCnt: 0, overKillCnt: 0, multiKillCnt: 0, bbKillCnt: 0, weakAtkCnt: 0, heartCrystalCnt: 0, battleCrystalCnt: 0, deadCnt: 0, turnCnt: 0, totalDmg: 0, totalEnemyHp: 0 };
          hp = new Map((e.enemies as Fighter[]).map(f => [f.key, f.hp])); taken = new Map();
          cur.totalEnemyHp = [...hp.values()].reduce((a, b) => a + b, 0);
          battles.push(cur as unknown as FrontierBattle); phaseKills = 0;
          break;
        case 'turn': flushPhase(); if (cur) cur.turnCnt++; break;
        case 'enemyPhase': flushPhase(); break;
        case 'attack': burst = !!e.burst; break;
        case 'hit':
          if (!cur || !hp.has(e.target) || playerKeys().has(e.target)) break;
          cur.totalDmg += e.dmg; taken.set(e.target, (taken.get(e.target) ?? 0) + e.dmg);
          if (e.spark) cur.sparkCnt++;
          if (e.weak) cur.weakAtkCnt++;
          break;
        case 'death':
          if (!cur) break;
          if (playerKeys().has(e.target)) { cur.deadCnt++; dead++; break; }
          phaseKills++;
          if (burst) cur.bbKillCnt++;
          if ((taken.get(e.target) ?? 0) > (hp.get(e.target) ?? Infinity)) cur.overKillCnt++;
          break;
        case 'drops': if (cur) { cur.battleCrystalCnt += e.bc; cur.heartCrystalCnt += e.hc; } break;
      }
    },
    /** The run so far; `cleared` marks every wave but an unfinished last one as won. */
    battles(win: boolean, itemsUsed = 0): FrontierBattle[] {
      flushPhase();
      return battles.map((b, i) => ({
        ...b, winCnt: win || i < battles.length - 1 ? 1 : 0,
        oneTurnWin: (b.turnCnt ?? 0) <= 1, threeTurnWin: (b.turnCnt ?? 0) <= 3,
        itemUseCnt: i === battles.length - 1 ? itemsUsed : 0,
      }));
    },
    deaths: () => dead,
  };
}
