import type { GachaInfoMst, MissionRewardInfo } from '../api/generated.ts';
import type { SummonResult } from '../game/services/summon.ts';
import { stackRouter } from '../ui/router.ts';
import type { Router, Scene } from '../ui/scene.ts';

export interface DungeonSelection {
  dungeon_id: number;
  name: string;
  img: string;
}

interface Routes {
  title: () => Scene;
  create: () => Scene;
  home: () => Scene;
  units: () => Scene;
  unitMenu: () => Scene;
  unitDetail: (userUnitId: string) => Scene;
  dungeon: () => () => Scene;
  mission: (dungeon: DungeonSelection) => () => Scene;
  battle: (missionId: number, title: string, background: string) => Scene;
  result: (title: string, win: boolean, reward: MissionRewardInfo) => Scene;
  placeholder: (title: string) => () => Scene;
  summon: () => () => Scene;
  summonGate: (gates: readonly GachaInfoMst[]) => () => Scene;
  summonDetail: (gate: GachaInfoMst) => () => Scene;
  summonReveal: (gate: GachaInfoMst, result: SummonResult) => Scene;
  summonResult: (gate: GachaInfoMst, result: SummonResult) => Scene;
  squad: () => Scene;
  fusion: () => Scene;
  sell: () => Scene;
  evolution: () => Scene;
  evolutionDetail: (userUnitId: string) => Scene;
  giftBox: () => () => Scene;
}

let routes: Routes;

export function registerRoutes(factories: Routes): void {
  routes = factories;
}

export function openTitle(router: Router): Promise<void> {
  return router.reset(routes.title);
}

export function openCreate(router: Router): Promise<void> {
  return router.replace(routes.create);
}

export function openHome(router: Router = stackRouter()): Promise<void> {
  return router.reset(routes.home);
}

/** Footer navigation clears previous routes and gives Units a fresh Home to return to. */
export function openUnits(router: Router, fromFooter = false): Promise<void> {
  return fromFooter ? router.reset(routes.unitMenu, routes.home) : router.push(routes.unitMenu);
}

/** The unit list (menu tile "Box"). */
export function openUnitList(router: Router): Promise<void> {
  return router.push(routes.units);
}

/** Unit detail over the list (or summon results); Back pops. */
export function openUnitDetail(router: Router, userUnitId: string): Promise<void> {
  return router.push(() => routes.unitDetail(userUnitId));
}

export function openQuest(router: Router): Promise<void> {
  return router.push(routes.dungeon());
}

export function openMissions(router: Router, dungeon: DungeonSelection): Promise<void> {
  return router.push(routes.mission(dungeon));
}

export function openBattle(router: Router, missionId: number, title: string, background: string): Promise<void> {
  return router.push(() => routes.battle(missionId, title, background));
}

export function openPlaceholder(router: Router, title: string, replace = false): Promise<void> {
  const scene = routes.placeholder(title);
  return replace ? router.replace(scene) : router.push(scene);
}

export function openResult(router: Router, title: string, win: boolean, reward: MissionRewardInfo): Promise<void> {
  return router.replace(() => routes.result(title, win, reward));
}

/** Footer Summon: the category rail (SummonsCategorizationScene) over a fresh Home. */
export function openSummon(router: Router): Promise<void> {
  return router.reset(routes.summon(), routes.home);
}

export function openSummonGate(router: Router, gates: readonly GachaInfoMst[]): Promise<void> {
  return router.push(routes.summonGate(gates));
}

export function openSummonDetail(router: Router, gate: GachaInfoMst): Promise<void> {
  return router.push(routes.summonDetail(gate));
}

/** The pull replaces the confirmation, so the results return to the gate. */
export function openSummonReveal(router: Router, gate: GachaInfoMst, result: SummonResult): Promise<void> {
  return router.replace(() => routes.summonReveal(gate, result));
}

export function openSummonResult(router: Router, gate: GachaInfoMst, result: SummonResult): Promise<void> {
  return router.replace(() => routes.summonResult(gate, result));
}

/** Home's gift button: the gift box (PresentTopScene) over Home; Back pops. */
export function openGiftBox(router: Router): Promise<void> {
  return router.push(routes.giftBox());
}

export function openSquad(router: Router): Promise<void> {
  return router.push(routes.squad);
}

export function openFusion(router: Router): Promise<void> {
  return router.push(routes.fusion);
}

export function openSell(router: Router): Promise<void> {
  return router.push(routes.sell);
}

export function openEvolution(router: Router): Promise<void> {
  return router.push(routes.evolution);
}

export function openEvolutionDetail(router: Router, userUnitId: string): Promise<void> {
  return router.push(() => routes.evolutionDetail(userUnitId));
}
