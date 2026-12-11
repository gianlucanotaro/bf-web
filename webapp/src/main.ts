import type { ArenaSuggestEnemy } from './api/generated.ts';
import { audioCatalog } from './audio/catalog.ts';
import { browserAudio, createAudioPlayer } from './audio/player.ts';
import { mountStage } from './ui/stage.ts';
import { initRouter } from './ui/router.ts';
import type { Router } from './ui/scene.ts';
import { titleScene } from './screens/title/scene.ts';
import { createScene } from './screens/create/scene.ts';
import { homeScene } from './screens/home/scene.ts';
import { unitsScene } from './screens/units/scene.ts';
import { unitDetailScene } from './screens/unitdetail/scene.ts';
import { placeholderScene } from './screens/placeholder/scene.ts';
import { dungeonScene } from './screens/quest/dungeon.ts';
import { missionScene } from './screens/quest/mission.ts';
import { battleScene } from './screens/battle/scene.ts';
import { resultScene } from './screens/result/scene.ts';
import { summonBannerScene } from './screens/summon/banner.ts';
import { summonDetailScene, summonGateScene } from './screens/summon/scene.ts';
import { summonRevealScene } from './screens/summon/reveal.ts';
import { summonResultScene } from './screens/summon/result.ts';
import { openLand, openFriendDetail, openAddFriend, openFriendCard, openIdSearch, openBattle, openFriendList, openFriendRequests, openEvolution, openEvolutionDetail, openFusion, openPlaceholder, openSell, openSpheres, openItems, openItemEdit, openItemBox, openItemSell, openItemMix, openSphereMix, openTown, openTownExt, openMusicHouse, openBazaar, openKeys, openDailyTasks, openJournal, openMenu, openAchievements, openMemoirs, openStory, openTrialParty, openLab, openVortexGate, openFrontier, openFrontierResult, openArena, openArenaResult, openArenaBattle, openArenaDeck, openColosseum, openColosseumFight, openColosseumResult, openInfo, openGiftBox, openGuild, openRaid, openRaidLobby, openStrategyParty, openRaidField, openRaidFight, openRaidResult, openSquad, openTitle, openUnitList, registerRoutes } from './screens/routes.ts';
import { giftBoxScene } from './screens/gifts/scene.ts';
import type { CampaignData } from './screens/gifts/loginCampaign.ts';
import { squadPickScene, squadScene } from './screens/squad/scene.ts';
import { evolutionDetailScene } from './screens/evolution/scene.ts';
import { evolutionSelectScene } from './screens/evolution/select.ts';
import { dailySpinScene } from './screens/dailyspin/scene.ts';
import { worldMapScene } from './screens/worldmap/scene.ts';
import { sellScene } from './screens/sell/scene.ts';
import { itemMenuScene } from './screens/itemmenu/scene.ts';
import { townScene } from './screens/town/scene.ts';
import { trialPartyScene } from './screens/trial/scene.ts';
import { strategyPartyScene } from './screens/strategy/scene.ts';
import { strategyPlan } from './screens/strategy/plan.ts';
import { buildStrategyRoster, strategyRulesForMission } from './battle/strategy.ts';
import { trialPlan } from './screens/trial/plan.ts';
import { createTrialService } from './game/services/trial.ts';
import { frontierScene } from './screens/frontier/scene.ts';
import { loadTable } from './data/tables.ts';
import { createArenaService } from './game/services/arena.ts';
import { arenaResultScene } from './screens/arena/resultScene.ts';
import { buildArenaBattle } from './battle/arena.ts';
import { arenaRankLabel } from './screens/arena/viewModel.ts';
import { createColosseumService } from './game/services/colosseum.ts';
import { buildColosseumMatch, colosseumMatchReport } from './battle/colosseum.ts';
import { colosseumScene } from './screens/colosseum/scene.ts';
import { colosseumResultScene } from './screens/colosseum/resultScene.ts';
import { colosseumRun } from './screens/colosseum/run.ts';
import { createGuildService } from './game/services/guild.ts';
import { guildScene } from './screens/guild/scene.ts';
import { createRaidService } from './game/services/raid.ts';
import { buildRaidBattle } from './battle/raid.ts';
import { raidScene } from './screens/raid/scene.ts';
import { raidFieldScene } from './screens/raid/fieldScene.ts';
import { raidResultScene } from './screens/raid/resultScene.ts';
import { raidRoom, raidRun } from './screens/raid/run.ts';
import { raidLobbyScene } from './screens/raid/lobbyScene.ts';
import { infoScene } from './screens/info/scene.ts';
import { arenaDeckScene } from './screens/arena/deckScene.ts';
import { arenaScene } from './screens/arena/scene.ts';
import { createFrontierService } from './game/services/frontier.ts';
import { createFrogateService } from './game/services/frogate.ts';
import { startGateRun, floorDone, suspendGateRun } from './screens/frontier/flow.ts';
import { gateRun, hunterRun, persistGateRun } from './screens/frontier/run.ts';
import { frontierResultScene } from './screens/frontier/resultScene.ts';
import { hunterDone } from './screens/frontier/hunter.ts';
import { vortexGateScene } from './screens/vortex/gate.ts';
import { labScene } from './screens/lab/scene.ts';
import { memoirsScene } from './screens/memoirs/scene.ts';
import { storyScene } from './screens/story/scene.ts';
import { contentUrl } from './gfx/assets.ts';
import { createStoryService } from './game/services/story.ts';
import { achievementsScene } from './screens/achievements/scene.ts';
import { createAchievementsService } from './game/services/achievements.ts';
import { menuScene } from './screens/menu/scene.ts';
import { journalScene } from './screens/journal/scene.ts';
import { dailyTaskScene } from './screens/dailytask/scene.ts';
import { createTasksService } from './game/services/tasks.ts';
import { keysScene } from './screens/vortex/scene.ts';
import { createVortexService } from './game/services/vortex.ts';
import { bazaarScene } from './screens/bazaar/scene.ts';
import { createBazaarService } from './game/services/bazaar.ts';
import { townExtScene } from './screens/town/ext.ts';
import { musicHouseScene } from './screens/town/musicHouse.ts';
import { createTownService } from './game/services/town.ts';
import { itemMixScene } from './screens/itemmix/scene.ts';
import { itemListScene } from './screens/itemlist/scene.ts';
import { itemEditScene } from './screens/itemedit/scene.ts';
import { spheresScene } from './screens/spheres/scene.ts';
import { createItemsService } from './game/services/items.ts';
import { addFriendScene, friendDetailScene, friendRequestScene, idSearchScene } from './screens/friends/add.ts';
import { friendMenuScene } from './screens/friends/menu.ts';
import { friendListScene, friendRequestsScene } from './screens/friends/list.ts';
import { helperSelectScene } from './screens/helper/scene.ts';
import { unitMenuScene } from './screens/unitmenu/scene.ts';
import { fusionPickScene, fusionScene } from './screens/fusion/scene.ts';
import { createFriendsService } from './game/services/friends.ts';
import { levelUp } from './game/levelUp.ts';
import { levelUpPopup } from './screens/levelup/popup.ts';
import { setSePlayer } from './audio/cues.ts';
import { createUnitsService } from './game/services/units.ts';
import { createSquadService } from './game/services/squad.ts';
import { createGiftsService } from './game/services/gifts.ts';

import { createApi, type RequestClass } from './api/generated.ts';
import { initQuestService, quests } from './game/services/quest.ts';
import { createSummonService } from './game/services/summon.ts';
import { initSession, session } from './game/session.ts';
import { activeParty, arenaParty } from './game/party.ts';
import { createStore } from './game/store.ts';
import { BfClient, type ProtocolMetadata } from './net/client.ts';

async function loadMetadata(): Promise<ProtocolMetadata> {
  try {
    // @ts-ignore The private module is generated locally and absent from clean checkouts.
    return await import('./net/keys.generated.ts');
  } catch (cause) {
    throw new Error('Could not load private transport metadata. Run python3 scripts/gen_net_keys.py from the repository root.', { cause });
  }
}

const client = new BfClient(loadMetadata);
const accountStore = createStore();
export const store = { ...accountStore, reset: resetAccount };
if (import.meta.env.DEV) Object.assign(window, { __store: store }); // screenshots / manual checks
let account = 0;
let queue = Promise.resolve();
const mutations = new Set<RequestClass>([
  'CreateUserRequest', 'DeckEditRequest', 'GachaActionRequest', 'MissionStartRequest', 'MissionEndRequest',
  'TutorialUpdateRequest', 'PresentReceiptRequest', 'FixGiftInfoRequest', 'DailyLoginRequest',
  'UserLoginCampaignInfoRequest', 'UnitMixRequest', 'UnitEvoRequest', 'UnitSellRequest', 'UnitFavoriteRequest', 'ItemSphereEqpRequest', 'ItemEditRequest', 'ItemSellRequest', 'ItemMixRequest', 'TownFacilityUpdateRequest', 'EventTokenExchangePurchaseRequest', 'DungeonKeyReceiptRequest', 'DailyTaskClaimRewardRequest', 'AchievementRewardReceiveRequest', 'AchievementDeliverRequest', 'AchievementTradeRequest', 'RaidUpScenarioInfoRequest', 'TrialDeckEditRequest', 'SummonerJournalTaskRewardsRequest', 'SummonerJournalMilestoneRewardsRequest', 'DungeonKeyUseRequest',
  'FriendApplyRequest', 'FriendAgreeRequest', 'FriendRefuseRequest', 'FriendDeleteRequest',
]);

function accountApi(generation: number) {
  const pending = new Set<RequestClass>();
  function checkAccount(): void {
    if (generation !== account) throw new Error('The game account changed');
  }
  return createApi({
    async call(requestClass, encoded) {
      checkAccount();
      if (pending.has(requestClass)) throw new Error(`A ${requestClass} action is already pending`);
      if (mutations.has(requestClass)) pending.add(requestClass);
      const result = queue.then(async () => {
        checkAccount();
        return client.call(requestClass, encoded);
      });
      queue = result.then(() => {}, () => {});
      try {
        return await result;
      } finally {
        pending.delete(requestClass);
      }
    },
  }, reply => {
    checkAccount();
    store.applyResponse(reply);
  });
}

export let api = accountApi(account);
function resetAccount(): void {
  api = accountApi(++account);
  accountStore.reset();
}

initSession(client, store, () => {
  resetAccount();
  return api;
});
initQuestService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const summons = createSummonService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const squads = createSquadService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const unitOps = createUnitsService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const itemOps = createItemsService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const townData = {
  facilities: () => session.init.townFacility ?? [], levels: () => session.init.townFacilityLv ?? [],
  locations: () => session.init.townLocation ?? [], locationLevels: () => (session.init.townLocationLv ?? []).map(l => ({ ...l, id: l.id })),
};
const townTargets = {
  items: (r: Router) => void openItems(r), itemMix: (r: Router) => void openItemMix(r), sphereMix: (r: Router) => void openSphereMix(r),
  musicHouse: (r: Router) => void openMusicHouse(r), bazaar: (r: Router) => void openBazaar(r), upgrades: (r: Router, select?: { kind: 'facility' | 'location'; id: number }) => void openTownExt(r, select),
};
/** Item names for result screens, filled from the item table on first use. */
const itemNames = new Map<number, string>();
void loadTable<{ id: number; name: string }>('F_ITEM_MST', 'ItemMst').then(rows => rows.forEach(r => itemNames.set(r.id, r.name))).catch(() => undefined);
/** Names, ranks and leaders of the two sides of an Arena fight (battle header and result). */
const headerOf = (enemy: ArenaSuggestEnemy) => ({
  rival: { name: enemy.handle_name, rank: arenaRankLabel(enemy.arena_rank_id, session.init.arenaRanks ?? []), abp: enemy.ranking_point, leaderUnitId: Number(enemy.unit_id) },
  player: {
    name: store.get('user').handle_name ?? '', rank: arenaRankLabel(store.get('arena').standing?.arena_rank_id ?? 0, session.init.arenaRanks ?? []),
    abp: store.get('arena').standing?.ranking_point ?? 0, leaderUnitId: arenaParty(store).units[0]?.unit_id ?? 0,
  },
});
const colosseumOps = createColosseumService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const guildOps = createGuildService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const raidOps = createRaidService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const raidFight: { args?: { point: number; bossId: string } } = {};
const arenaOps = createArenaService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const frontierOps = createFrontierService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const frogateOps = createFrogateService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const trialOps = createTrialService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const storyOps = createStoryService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const achievementOps = createAchievementsService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const taskOps = createTasksService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const vortexOps = createVortexService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const bazaarOps = createBazaarService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const townOps = createTownService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}), store);
const friendOps = createFriendsService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
const gifts = createGiftsService(() => api, () => ({
  gumi_live_userid: session.gumiId, user_id: session.userId,
}));
// GetUserInfo reports first_for_the_day once, on the reply that turned the day over (server
// LoginCampaign.hpp); later replies say false. Latch it so Home can show the calendar once.
let pendingCampaign = false;
store.subscribe('loginCampaign', info => { if (info.first_for_the_day) pendingCampaign = true; });
function takeLoginCampaign(): CampaignData | undefined {
  if (!pendingCampaign) return undefined;
  pendingCampaign = false;
  const mst = session.init.loginCampagin?.[0];
  if (!mst) return undefined;
  return { mst, rewards: session.init.loginCampaignReward ?? [], info: { ...store.get('loginCampaign'), first_for_the_day: true } };
}
// isDailyLoginAvailable: a one-shot latch per session, true while today's spin is unused (count < 1).
let dailySpinOffered = false;
function takeDailySpin(): boolean {
  if (dailySpinOffered) return false;
  dailySpinOffered = true;
  return (store.get('dailyLogin').user_current_count ?? 1) < 1;
}
const stage = mountStage(document.getElementById('stage')!);
const audio = createAudioPlayer(browserAudio(), audioCatalog(undefined, undefined, () => session.init.sound ?? []), {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
});
for (const type of ['pointerup', 'keydown'] as const) {
  window.addEventListener(type, event => {
    if (event.isTrusted) void audio.unlock();
  }, { capture: true });
}
stage.addEventListener('click', event => {
  if (!event.isTrusted) return;
  const target = event.target;
  if (target instanceof Element && target.closest('button:enabled, [role="button"]:not([aria-disabled="true"]), .btn:not([aria-disabled="true"])')) {
    void audio.unlock().then(() => audio.playSe('button'));
  }
}, { capture: true });
setSePlayer(cue => void audio.playSe(cue));
// A level gained anywhere (quest rewards, bonuses) shows the level-up popup over the current scene.
{
  let previous = store.get('team');
  let showing = false;
  store.subscribe('team', team => {
    const before = previous;
    previous = team;
    if (before.level === undefined || team.level === undefined || showing) return;
    const info = levelUp(before, team, session.init.progression ?? []);
    if (!info.leveled) return;
    showing = true;
    void levelUpPopup(stage, info).finally(() => { showing = false; });
  });
}
export const router = initRouter(stage, audio.setBgm);
if (import.meta.env.DEV) Object.assign(window, { __app: { router, openTrialParty, openStory, openMemoirs, openFrontier, openFrontierResult, openArena, openArenaResult, openArenaBattle, openArenaDeck, openColosseum, openGuild, openRaid, openInfo, openStrategyParty } }); // screenshots / manual checks
registerRoutes({
  title: () => titleScene(session),
  create: () => createScene(session),
  home: () => homeScene(store, session.init.progression ?? [], () => session.takeTutorialGifts(), takeLoginCampaign, takeDailySpin),
  units: () => unitsScene(store, session.init.progression ?? []),
  unitMenu: () => unitMenuScene(store, session.init.progression ?? [], {
    list: r => void openUnitList(r), squad: r => void openSquad(r), fusion: r => void openFusion(r), sell: r => void openSell(r), spheres: r => void openSpheres(r), evolve: r => void openEvolution(r),
    soon: (r, title) => void openPlaceholder(r, title),
  }),
  unitDetail: id => unitDetailScene(store, session.init.progression ?? [], () => session.init.expPattern ?? [], id, unitOps),
  worldMap: () => worldMapScene(store, session.init.progression ?? [], () => session.init.dungeonKeys ?? [], (r, landId) => void openLand(r, landId)),
  land: landId => dungeonScene(store, session.init.progression ?? [], () => session.init.dungeonKeys ?? [], landId),
  mission: dungeon => missionScene(store, session.init.progression ?? [], dungeon),
  battle: (missionId, title, background, helper) => {
    // A trial (three squads) uses the squads the party screen chose; everything else fights with the active squad.
    const rows = (ids: readonly number[]) => ids.flatMap(id => store.get('units').get(String(id)) ?? []).map(unit => ({ ...unit, is_new: unit.is_new ? '1' : '0' }));
    const plan = trialPlan.missionId === missionId ? trialPlan.squads : undefined;
    const squads = plan?.map(rows).filter(s => s.length);
    return battleScene(missionId, title, background,
      squads?.[0] ?? activeParty(store).units.map(unit => ({ ...unit, is_new: unit.is_new ? '1' : '0' })), quests, audio.playSe, helper,
      () => [...store.get('equip').values()].sort((a, b) => a.disp_order - b.disp_order), squads?.slice(1) ?? [],
      gateRun.current && gateRun.current.floors[gateRun.current.floor] === missionId
        ? { run: gateRun.current.run, progress: gateRun.current.floor + 1, boost: gateRun.current.boost, carry: gateRun.current.carry, save: party => { if (gateRun.current) { gateRun.current.carry = party.map(f => ({ key: f.key, hp: f.hp, bc: f.bc })); persistGateRun(); } }, done: (r, win, reward, end) => floorDone(r, document.body, frogateOps, win, reward, end) }
        : undefined,
      hunterRun.current?.missionId === missionId
        ? { eventId: hunterRun.current.eventId, mission: hunterRun.current.scoring, done: (r, win, reward, end, score, best) => hunterDone(r, document.body, win, reward, end, score, best, session.init.challenge_reward ?? []) }
        : undefined,
      undefined,
      strategyPlan.missionId === missionId
        ? { build: async () => {
          const rules = strategyRulesForMission(missionId);
          if (!rules) throw new Error('This Strategy Zone mission has no rules.');
          const units = store.get('units');
          const pick = (ids: readonly string[]) => ids.flatMap(id => units.get(id) ?? []).map(unit => ({ ...unit, is_new: unit.is_new ? '1' : '0' }));
          const roster = await buildStrategyRoster({ main: pick(strategyPlan.main), reserves: pick(strategyPlan.reserves) });
          return { roster, rules };
        } }
        : undefined);
  },
  strategyParty: mission => strategyPartyScene(store, session.init.progression ?? [], trialOps, mission, r => openBattle(r, mission.id, mission.title, mission.background, undefined, true)),
  trialParty: mission => trialPartyScene(store, session.init.progression ?? [], trialOps, mission, r => openBattle(r, mission.id, mission.title, mission.background, undefined, true)),
  helperSelect: (missionId, title, background) => helperSelectScene(store, session.init.progression ?? [], () => friendOps.list(),
    (r, helper) => void openBattle(r, missionId, title, background, helper, true)),
  result: resultScene,
  placeholder: title => placeholderScene(title, audio),
  summon: () => summonBannerScene(store, session.init.progression ?? [], summons),
  summonGate: gates => summonGateScene(store, session.init.progression ?? [], gates),
  summonDetail: gate => summonDetailScene(store, session.init.progression ?? [], summons, gate),
  summonReveal: (gate, result) => summonRevealScene(gate, result, () => session.init.gachaEffects ?? []),
  summonResult: (gate, result) => summonResultScene(store, session.init.progression ?? [], gate, result),
  squad: () => squadScene(store, session.init.progression ?? [], () => session.init.progression ?? [],
    () => session.init.defines?.max_party_deck_count, squads,
    (r, deck, slot) => r.push(() => squadPickScene(store, session.init.progression ?? [], () => session.init.progression ?? [], squads, deck, slot))),
  fusion: () => fusionScene(store, session.init.progression ?? [], () => session.init.expPattern ?? [], unitOps,
    (r, mode, selected, baseId, done) => r.push(() => fusionPickScene(store, session.init.progression ?? [], mode, selected, baseId, done))),
  evolution: () => evolutionSelectScene(store, session.init.progression ?? [], (r, id) => void openEvolutionDetail(r, id)),
  evolutionDetail: id => evolutionDetailScene(store, session.init.progression ?? [], id, unitOps),
  friendMenu: () => friendMenuScene(store, session.init.progression ?? [], {
    list: r => void openFriendList(r), requests: r => void openFriendRequests(r), add: r => void openAddFriend(r), soon: (r, title) => void (title === 'Gifts' ? openGiftBox(r) : openPlaceholder(r, title)),
  }),
  addFriend: () => addFriendScene(store, session.init.progression ?? [], { search: r => void openIdSearch(r) }),
  idSearch: () => idSearchScene(store, session.init.progression ?? [], friendOps, { found: (r, f) => void openFriendCard(r, f) }),
  friendCard: friend => friendRequestScene(store, session.init.progression ?? [], friendOps, friend),
  friendList: () => friendListScene(store, session.init.progression ?? [], friendOps, (r, f) => void openFriendDetail(r, f)),
  friendDetail: friend => friendDetailScene(store, session.init.progression ?? [], friendOps, friend),
  friendRequests: () => friendRequestsScene(store, session.init.progression ?? [], friendOps),
  dailySpin: () => dailySpinScene(store, session.init.progression ?? [], gifts),
  sell: () => sellScene(store, session.init.progression ?? [], unitOps),
  spheres: () => spheresScene(store, session.init.progression ?? [], itemOps),
  items: () => itemMenuScene(store, session.init.progression ?? [], {
    item_box: r => void openItemBox(r), item_edit: r => void openItemEdit(r),
    item_sell: r => void openItemSell(r), item_mix: r => void openItemMix(r),
  }),
  sphereMix: () => itemMixScene('sphere', store, session.init.progression ?? [], itemOps),
  town: () => townScene(store, session.init.progression ?? [], townData, townOps, townTargets),
  townExt: select => townExtScene(store, session.init.progression ?? [], townData, townOps, select),
  arena: () => arenaScene(store, session.init.progression ?? [], arenaOps, () => session.init.arenaRanks ?? [], () => session.init.defines?.fight_point_heal_count, openArenaBattle),
  arenaBattle: enemy => battleScene(0, 'Arena', 'dungeon_battle_arena.jpg', [], quests, audio.playSe, undefined, () => [], [], undefined, undefined, {
    header: headerOf(enemy),
    build: async () => buildArenaBattle(await arenaOps.battleStart({ enemyUserId: enemy.user_id }),
      arenaParty(store).units.map(unit => ({ ...unit, is_new: unit.is_new ? '1' : '0' }))),
    done: async (r, result, fight) => {
      const end = await arenaOps.battleEnd(result);
      const side = (fighters: readonly { unitId: number; element: number; hp: number; maxHp: number }[], s: { name: string; rank: string; leaderUnitId: number }, damage: number) => ({
        ...s, level: undefined, units: fighters.map(f => ({ unitId: f.unitId, element: f.element })),
        hpPct: (100 * fighters.reduce((a, f) => a + Math.max(0, f.hp), 0)) / Math.max(1, fighters.reduce((a, f) => a + f.maxHp, 0)), damage,
      });
      await openArenaResult(r, {
        end, player: { ...side(fight.party, headerOf(enemy).player, result.counters.player.totalDamage), level: store.get('team').level },
        rival: { ...side(fight.rivals, headerOf(enemy).rival, result.counters.enemy.totalDamage), level: enemy.lv },
      });
    },
    abort: async id => { await arenaOps.retire(id); },
  }),
  colosseum: () => colosseumScene(store, session.init.progression ?? [], colosseumOps, async (r, classId, tickets) => {
    const reply = await colosseumOps.battleStart({ classId, tickets });
    const match = await buildColosseumMatch(reply);
    const enemy = reply.enemy_info[0]!;
    const units = JSON.parse(enemy.units) as { P_USER_UNIT_ID: string; P_UNIT_ID: string }[];
    const lead = (JSON.parse(enemy.atk_party) as { P_USER_UNIT_ID: string; P_MEMBER_TYPE: string }[]).find(m => String(m.P_MEMBER_TYPE) === '0') ?? (JSON.parse(enemy.atk_party) as { P_USER_UNIT_ID: string }[])[0];
    const leaderUnitId = Number(units.find(u => u.P_USER_UNIT_ID === lead?.P_USER_UNIT_ID)?.P_UNIT_ID ?? 0);
    colosseumRun.current = { classId, match, stage: 'attack', opponent: { name: enemy.handle_name, rank: `Rank #${enemy.position || '-'}`, abp: enemy.total_cbp, leaderUnitId } };
    await openColosseumFight(r);
  }, () => ({ ticketsPerGem: Number((session.init.defines as { colosseum_shop_ticket?: number } | undefined)?.colosseum_shop_ticket ?? 5), capacity: Number((session.init.defines as { max_colosseum_ticket?: number } | undefined)?.max_colosseum_ticket ?? 99) })),
  colosseumFight: () => {
    const run = colosseumRun.current;
    if (!run) return placeholderScene('Colosseum', audio)();
    const fight = run.match[run.stage];
    return battleScene(0, 'Colosseum', 'dungeon_battle_arena.jpg', [], quests, audio.playSe, undefined, () => [], [], undefined, undefined, {
      header: {
        rival: { name: run.opponent.name, rank: run.opponent.rank, abp: run.opponent.abp, leaderUnitId: run.opponent.leaderUnitId },
        player: { name: store.get('user').handle_name ?? '', rank: run.stage === 'attack' ? 'Attack' : 'Defence', abp: 0, leaderUnitId: arenaParty(store).units[0]?.unit_id ?? 0 },
      },
      build: async () => fight.battle,
      done: async (r) => {
        if (run.stage === 'attack') { run.stage = 'defence'; return void await openColosseumFight(r, true); }
        const end = await colosseumOps.battleEnd(colosseumMatchReport(run.match, run.classId));
        colosseumRun.current = undefined;
        const name = (await loadTable<{ id: number; name: string }>('F_COLOSSEUM_CLASS_MST', 'ColosseumClassMst').catch(() => [])).find(c => c.id === run.classId)?.name ?? `Class ${run.classId}`;
        await openColosseumResult(r, end, name);
      },
      abort: async () => {
        const left = colosseumRun.current;
        colosseumRun.current = undefined;
        if (left) await colosseumOps.battleEnd(colosseumMatchReport(left.match, left.classId, true)).catch(error => console.warn('Colosseum give-up failed', error));
      },
    });
  },
  colosseumResult: (end, className) => colosseumResultScene(end, className),
  guild: () => guildScene(store, session.init.progression ?? [], guildOps),
  raid: () => raidScene(store, session.init.progression ?? [], raidOps, async (r, missionId, title) => {
    const world = (await raidOps.worlds()).worlds.find(w => w.open_flg === 1);
    if (!world) throw new Error('No raid world is open right now.');
    const me = session.userId;
    const quick = await raidOps.quickStart({ worldId: world.world_id, missionId });
    const room = { worldId: world.world_id, roomId: quick.rooms[0]!.room_id };
    const field = await raidOps.start({ ...room, masterId: me });
    const runId = String(field.members.find(m => m.user_id === me)?.current_room_mission_id ?? '');
    if (!runId) throw new Error('The raid did not start.');
    raidRun.set({ ref: { ...room, runId }, missionId, masterId: me, quick: true, title });
    await openRaidField(r);
  }, r => openRaidField(r), { open: async (r, ref) => { raidRoom.ref = ref; await openRaidLobby(r); } }),
  raidLobby: () => raidLobbyScene(store, session.init.progression ?? [], raidOps, {
    enterField: r => openRaidField(r),
    collect: async (r, runId, title, room) => {
      const reply = await raidOps.collect({ ...room, runId, quick: false });
      raidRoom.ref = undefined;
      await raidOps.refreshAccount().catch(() => undefined);
      await openRaidResult(r, reply, title);
    },
  }),
  raidField: () => raidFieldScene(store, session.init.progression ?? [], raidOps, {
    battle: async (r, point, bossId) => { raidFight.args = { point, bossId }; await openRaidFight(r); },
    result: async (r, reply, title) => { await openRaidResult(r, reply, title); },
  }),
  raidFight: () => {
    const run = raidRun.get(), args = raidFight.args;
    if (!run || !args) return placeholderScene('Raid', audio)();
    return battleScene(0, run.title, 'dungeon_battle_arena.jpg', [], quests, audio.playSe, undefined, () => [], [], undefined, undefined, undefined, undefined, {
      build: async () => buildRaidBattle(raidOps, run.ref, session.userId,
        await raidOps.startBattle({ ...run.ref, missionId: run.missionId, point: args.point, bossId: args.bossId }), {}),
      done: async r => { await r.back(); },
    });
  },
  raidResult: (reply, title) => raidResultScene(reply, title, { item: id => itemNames.get(id) }),
  info: kind => infoScene(kind, store, session.init.progression ?? [], audio),
  arenaDeck: () => arenaDeckScene(store, session.init.progression ?? [], arenaOps),
  arenaResult: view => arenaResultScene(view, session.init.arenaRanks ?? [], id => itemNames.get(id)),
  frontierResult: result => frontierResultScene(result),
  frontier: () => { void suspendGateRun(frogateOps); return frontierScene(store, session.init.progression ?? [], frontierOps, () => (session.init.challenge ?? []) as never, (r, host, gate) => startGateRun(r, host, frogateOps, gate), () => ({ missions: session.init.challenge_mis ?? [], events: session.init.challenge ?? [] })); },
  vortexGate: () => vortexGateScene(store, () => session.init.dungeonKeys ?? []),
  lab: () => labScene(store, session.init.progression ?? [], () => session.init.dungeonKeys ?? []),
  memoirs: () => memoirsScene(store, session.init.progression ?? [], (r, scene) => void openStory(r, scene.script_file, scene.id)),
  story: (file, scenarioId, next) => storyScene(file, {
    next,
    handleName: () => session.name || 'Summoner',
    setBgm: track => audio.setBgm(track),
    playSe: file => { void new Audio(contentUrl(`sound/${file}`)).play().catch(() => {}); },
    onFinished: async () => { if (scenarioId !== undefined) await storyOps.markSeen(scenarioId); },
  }),
  achievements: () => achievementsScene(store, session.init.progression ?? [], achievementOps, () => session.init.defines),
  menu: () => menuScene(store, session.init.progression ?? [], {
    player: r => void openInfo(r, 'player'), dailyTasks: r => void openDailyTasks(r), official: r => void openInfo(r, 'official'),
    unitDict: r => void openInfo(r, 'unitDict'), itemDict: r => void openInfo(r, 'itemDict'), config: r => void openInfo(r, 'settings'),
    help: r => void openInfo(r, 'help'), credit: r => void openInfo(r, 'credits'), achievements: r => void openAchievements(r), memoirs: r => void openMemoirs(r), frontier: r => void openFrontier(r), guild: r => void openGuild(r), raid: r => void openRaid(r),
  }),
  journal: () => journalScene(store, session.init.progression ?? [], taskOps),
  dailyTasks: () => dailyTaskScene(store, session.init.progression ?? [], taskOps),
  keys: () => keysScene(store, session.init.progression ?? [], () => session.init.dungeonKeys ?? [], vortexOps),
  bazaar: () => bazaarScene(store, session.init.progression ?? [], bazaarOps),
  musicHouse: () => musicHouseScene(store, session.init.progression ?? [], () => session.init.sound ?? [], townOps),
  itemMix: () => itemMixScene('item', store, session.init.progression ?? [], itemOps),
  itemBox: () => itemListScene('box', store, session.init.progression ?? [], itemOps),
  itemSell: () => itemListScene('sell', store, session.init.progression ?? [], itemOps),
  itemEdit: () => itemEditScene(store, session.init.progression ?? [], itemOps),
  giftBox: () => giftBoxScene(store, session.init.progression ?? [], gifts),
});
void openTitle(router);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e));
}
