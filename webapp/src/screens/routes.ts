import type { MissionRewardInfo } from '../api/generated.ts';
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
  dungeon: () => () => Scene;
  mission: (dungeon: DungeonSelection) => () => Scene;
  battle: (missionId: number, title: string, background: string) => Scene;
  result: (title: string, win: boolean, reward: MissionRewardInfo) => Scene;
  placeholder: (title: string) => () => Scene;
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
  return fromFooter ? router.reset(routes.units, routes.home) : router.push(routes.units);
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
