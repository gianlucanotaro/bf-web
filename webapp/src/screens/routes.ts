import type { InfoKind } from './info/scene.ts';
import type { RaidMissionEndResp, ColosseumBattleEndResp, ArenaBattleEndResp, ArenaSuggestEnemy, FriendInfo, GachaInfoMst, MissionRewardInfo } from '../api/generated.ts';
import type { SummonResult } from '../game/services/summon.ts';
import type { HelperChoice } from './helper/scene.ts';
import { stackRouter } from '../ui/router.ts';
import type { ArenaResultView } from './arena/resultScene.ts';
import type { FrontierResult } from './frontier/resultModel.ts';
import type { Router, Scene } from '../ui/scene.ts';

export interface DungeonSelection {
  dungeon_id: number;
  name: string;
  img: string;
  /** 2 = Trial Zone (three squads), 8 = Strategy Zone. */
  dungeon_type?: number;
  /** 99 = the Vortex: its mission lists keep the Vortex Gate look (purple background, the dungeon's banner card on top). */
  land_id?: number;
  room_asset?: string;
}

interface Routes {
  title: () => Scene;
  create: () => Scene;
  home: () => Scene;
  units: () => Scene;
  unitMenu: () => Scene;
  unitDetail: (userUnitId: string) => Scene;
  worldMap: () => Scene;
  land: (landId: number) => () => Scene;
  mission: (dungeon: DungeonSelection) => () => Scene;
  battle: (missionId: number, title: string, background: string, helper?: HelperChoice) => Scene;
  helperSelect: (missionId: number, title: string, background: string) => Scene;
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
  spheres: () => Scene;
  items: () => Scene;
  itemEdit: () => Scene;
  itemBox: () => Scene;
  itemMix: () => Scene;
  sphereMix: () => Scene;
  town: () => Scene;
  townExt: (select?: { kind: 'facility' | 'location'; id: number }) => Scene;
  musicHouse: () => Scene;
  bazaar: () => Scene;
  keys: () => Scene;
  dailyTasks: () => Scene;
  journal: () => Scene;
  menu: () => Scene;
  achievements: () => Scene;
  memoirs: () => Scene;
  lab: () => Scene;
  vortexGate: () => Scene;
  frontier: () => Scene;
  arena: () => Scene;
  strategyParty: (mission: { id: number; title: string; background: string }) => Scene;
  info: (kind: InfoKind) => Scene;
  raid: () => Scene;
  raidLobby: () => Scene;
  raidField: () => Scene;
  raidFight: () => Scene;
  raidResult: (reply: RaidMissionEndResp, title: string) => Scene;
  guild: () => Scene;
  colosseum: () => Scene;
  colosseumFight: () => Scene;
  colosseumResult: (end: ColosseumBattleEndResp, className: string) => Scene;
  arenaDeck: () => Scene;
  arenaBattle: (enemy: ArenaSuggestEnemy) => Scene;
  arenaResult: (view: ArenaResultView) => Scene;
  frontierResult: (result: FrontierResult) => Scene;
  trialParty: (mission: { id: number; title: string; background: string }) => Scene;
  story: (file: string, scenarioId?: number, next?: (router: Router) => Promise<void>) => Scene;
  itemSell: () => Scene;
  dailySpin: () => Scene;
  friendMenu: () => Scene;
  friendList: () => Scene;
  friendRequests: () => Scene;
  addFriend: () => Scene;
  idSearch: () => Scene;
  friendCard: (friend: FriendInfo) => Scene;
  friendDetail: (friend: FriendInfo) => Scene;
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

/** Quest: the world map (LandScene); a land opens its areas and dungeons. */
export function openQuest(router: Router): Promise<void> {
  return router.push(routes.worldMap);
}

export function openLand(router: Router, landId: number): Promise<void> {
  return router.push(routes.land(landId));
}

export function openMissions(router: Router, dungeon: DungeonSelection, replace = false): Promise<void> {
  return replace ? router.replace(routes.mission(dungeon)) : router.push(routes.mission(dungeon));
}

export function openBattle(router: Router, missionId: number, title: string, background: string, helper?: HelperChoice, replace = false): Promise<void> {
  const scene = () => routes.battle(missionId, title, background, helper);
  return replace ? router.replace(scene) : router.push(scene);
}

/** Mission tap: the helper list first (ReinforcementSelectScene2); choosing replaces it with the battle. */
export function openHelperSelect(router: Router, missionId: number, title: string, background: string): Promise<void> {
  return router.push(() => routes.helperSelect(missionId, title, background));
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

export function openItems(router: Router, replace = false): Promise<void> {
  return replace ? router.replace(routes.items) : router.push(routes.items);
}

export function openItemBox(router: Router): Promise<void> {
  return router.push(routes.itemBox);
}

export function openSphereMix(router: Router): Promise<void> {
  return router.push(routes.sphereMix);
}

export function openTownExt(router: Router, select?: { kind: 'facility' | 'location'; id: number }): Promise<void> {
  return router.push(() => routes.townExt(select));
}

/** A Trial Zone mission: choose the three squads first; the battle replaces this screen. */
export function openTrialParty(router: Router, mission: { id: number; title: string; background: string }): Promise<void> {
  return router.push(() => routes.trialParty(mission));
}

export function openVortexGate(router: Router): Promise<void> {
  return router.push(routes.vortexGate);
}

export function openFrontier(router: Router): Promise<void> {
  return router.push(routes.frontier);
}

export function openLab(router: Router): Promise<void> {
  return router.push(routes.lab);
}

export function openMemoirs(router: Router): Promise<void> {
  return router.push(routes.memoirs);
}

/** Play a story script (content/event/<file>); `scenarioId` is reported as seen when it ends. */
export function openStory(router: Router, file: string, scenarioId?: number, next?: (router: Router) => Promise<void>): Promise<void> {
  return router.push(() => routes.story(file, scenarioId, next));
}

export function openAchievements(router: Router): Promise<void> {
  return router.push(routes.achievements);
}

export function openMenu(router: Router): Promise<void> {
  return router.push(routes.menu);
}

export function openJournal(router: Router): Promise<void> {
  return router.push(routes.journal);
}

export function openDailyTasks(router: Router): Promise<void> {
  return router.push(routes.dailyTasks);
}

export function openKeys(router: Router): Promise<void> {
  return router.push(routes.keys);
}

export function openBazaar(router: Router): Promise<void> {
  return router.push(routes.bazaar);
}

export function openMusicHouse(router: Router): Promise<void> {
  return router.push(routes.musicHouse);
}

export function openTown(router: Router, replace = false): Promise<void> {
  return replace ? router.replace(routes.town) : router.push(routes.town);
}

export function openItemMix(router: Router): Promise<void> {
  return router.push(routes.itemMix);
}

export function openItemSell(router: Router): Promise<void> {
  return router.push(routes.itemSell);
}

export function openItemEdit(router: Router): Promise<void> {
  return router.push(routes.itemEdit);
}

export function openSpheres(router: Router): Promise<void> {
  return router.push(routes.spheres);
}

export function openEvolution(router: Router): Promise<void> {
  return router.push(routes.evolution);
}

export function openEvolutionDetail(router: Router, userUnitId: string): Promise<void> {
  return router.push(() => routes.evolutionDetail(userUnitId));
}

/** Footer Friends: the friends menu (FriendTop2Scene) over a fresh Home. */
export function openFriends(router: Router): Promise<void> {
  return router.reset(routes.friendMenu, routes.home);
}

export function openFriendList(router: Router): Promise<void> {
  return router.push(routes.friendList);
}

export function openFriendRequests(router: Router): Promise<void> {
  return router.push(routes.friendRequests);
}

export function openAddFriend(router: Router): Promise<void> {
  return router.push(routes.addFriend);
}

export function openIdSearch(router: Router): Promise<void> {
  return router.push(routes.idSearch);
}

export function openFriendCard(router: Router, friend: FriendInfo): Promise<void> {
  return router.push(() => routes.friendCard(friend));
}

/** Home opens the wheel over itself when today's spin is unused (isDailyLoginAvailable). */
export function openDailySpin(router: Router): Promise<void> {
  return router.push(routes.dailySpin);
}

export function openFriendDetail(router: Router, friend: FriendInfo): Promise<void> {
  return router.push(() => routes.friendDetail(friend));
}

/** The Frontier result replaces the finished battle; Back pops to the lobby. */
export function openFrontierResult(router: Router, result: FrontierResult): Promise<void> {
  return router.replace(() => routes.frontierResult(result));
}

export function openArena(router: Router): Promise<void> {
  return router.push(routes.arena);
}

/** The Arena result replaces the finished battle; Back returns to the hub. */
export function openArenaResult(router: Router, view: ArenaResultView): Promise<void> {
  return router.replace(() => routes.arenaResult(view));
}

/** Accepting an opponent: the battle replaces the offer screen's place on the stack top. */
export function openArenaBattle(router: Router, enemy: ArenaSuggestEnemy): Promise<void> {
  return router.push(() => routes.arenaBattle(enemy));
}

export function openArenaDeck(router: Router): Promise<void> {
  return router.push(routes.arenaDeck);
}

export function openColosseum(router: Router): Promise<void> {
  return router.push(routes.colosseum);
}

/** A Colosseum fight (Attack then Defence); the first replaces the lobby's top, the second replaces the first. */
export function openColosseumFight(router: Router, replace = false): Promise<void> {
  return replace ? router.replace(routes.colosseumFight) : router.push(routes.colosseumFight);
}

export function openColosseumResult(router: Router, end: ColosseumBattleEndResp, className: string): Promise<void> {
  return router.replace(() => routes.colosseumResult(end, className));
}

export function openGuild(router: Router): Promise<void> {
  return router.push(routes.guild);
}

export function openRaid(router: Router): Promise<void> {
  return router.push(routes.raid);
}
export function openRaidField(router: Router): Promise<void> {
  return router.push(routes.raidField);
}
export function openRaidFight(router: Router): Promise<void> {
  return router.push(routes.raidFight);
}
export function openRaidResult(router: Router, reply: RaidMissionEndResp, title: string): Promise<void> {
  return router.replace(() => routes.raidResult(reply, title));
}

export function openInfo(router: Router, kind: InfoKind): Promise<void> {
  return router.push(() => routes.info(kind));
}

/** A Strategy Zone mission: choose the field and reserve squads first; the battle replaces this screen. */
export function openStrategyParty(router: Router, mission: { id: number; title: string; background: string }): Promise<void> {
  return router.push(() => routes.strategyParty(mission));
}

export function openRaidLobby(router: Router): Promise<void> {
  return router.push(routes.raidLobby);
}
