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
import { openLand, openFriendDetail, openAddFriend, openFriendCard, openIdSearch, openBattle, openFriendList, openFriendRequests, openEvolution, openEvolutionDetail, openFusion, openPlaceholder, openSell, openSpheres, openItems, openItemEdit, openItemBox, openItemSell, openItemMix, openSphereMix, openTown, openTownExt, openMusicHouse, openBazaar, openKeys, openDailyTasks, openJournal, openMenu, openAchievements, openMemoirs, openStory, openTrialParty, openLab, openVortexGate, openFrontier, openSquad, openTitle, openUnitList, registerRoutes } from './screens/routes.ts';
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
import { trialPlan } from './screens/trial/plan.ts';
import { createTrialService } from './game/services/trial.ts';
import { frontierScene } from './screens/frontier/scene.ts';
import { createFrontierService } from './game/services/frontier.ts';
import { createFrogateService } from './game/services/frogate.ts';
import { startGateRun, floorDone, retireGateRun } from './screens/frontier/flow.ts';
import { gateRun, hunterRun } from './screens/frontier/run.ts';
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
import { activeParty } from './game/party.ts';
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
if (import.meta.env.DEV) Object.assign(window, { __app: { router, openTrialParty, openStory, openMemoirs } }); // screenshots / manual checks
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
        ? { run: gateRun.current.run, progress: gateRun.current.floor + 1, boost: gateRun.current.boost, carry: gateRun.current.carry, save: party => { if (gateRun.current) gateRun.current.carry = party.map(f => ({ key: f.key, hp: f.hp, bc: f.bc })); }, done: (r, win, reward, end) => floorDone(r, document.body, frogateOps, win, reward, end) }
        : undefined,
      hunterRun.current?.missionId === missionId
        ? { eventId: hunterRun.current.eventId, mission: hunterRun.current.scoring, done: (r, win, reward, end, score, best) => hunterDone(r, document.body, win, reward, end, score, best) }
        : undefined);
  },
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
    list: r => void openFriendList(r), requests: r => void openFriendRequests(r), add: r => void openAddFriend(r), soon: (r, title) => void openPlaceholder(r, title),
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
  frontier: () => { void retireGateRun(frogateOps); return frontierScene(store, session.init.progression ?? [], frontierOps, () => (session.init.challenge ?? []) as never, (r, host, gate) => startGateRun(r, host, frogateOps, gate), () => ({ missions: session.init.challenge_mis ?? [], events: session.init.challenge ?? [] })); },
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
    player: r => void openPlaceholder(r, 'Player Info'), dailyTasks: r => void openDailyTasks(r), official: r => void openPlaceholder(r, 'Official Site'),
    unitDict: r => void openPlaceholder(r, 'Unit Dictionary'), itemDict: r => void openPlaceholder(r, 'Item Dictionary'), config: r => void openPlaceholder(r, 'Settings'),
    help: r => void openPlaceholder(r, 'Help'), credit: r => void openPlaceholder(r, 'Credits'), achievements: r => void openAchievements(r), memoirs: r => void openMemoirs(r), frontier: r => void openFrontier(r),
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
