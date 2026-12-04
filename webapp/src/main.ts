import { audioCatalog } from './audio/catalog.ts';
import { browserAudio, createAudioPlayer } from './audio/player.ts';
import { mountStage } from './ui/stage.ts';
import { initRouter } from './ui/router.ts';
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
import { openEvolution, openEvolutionDetail, openFusion, openPlaceholder, openSell, openSquad, openTitle, openUnitList, registerRoutes } from './screens/routes.ts';
import { giftBoxScene } from './screens/gifts/scene.ts';
import type { CampaignData } from './screens/gifts/loginCampaign.ts';
import { squadPickScene, squadScene } from './screens/squad/scene.ts';
import { evolutionDetailScene } from './screens/evolution/scene.ts';
import { evolutionSelectScene } from './screens/evolution/select.ts';
import { sellScene } from './screens/sell/scene.ts';
import { unitMenuScene } from './screens/unitmenu/scene.ts';
import { fusionPickScene, fusionScene } from './screens/fusion/scene.ts';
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
let account = 0;
let queue = Promise.resolve();
const mutations = new Set<RequestClass>([
  'CreateUserRequest', 'DeckEditRequest', 'GachaActionRequest', 'MissionStartRequest', 'MissionEndRequest',
  'TutorialUpdateRequest', 'PresentReceiptRequest', 'FixGiftInfoRequest', 'DailyLoginRequest',
  'UserLoginCampaignInfoRequest', 'UnitMixRequest', 'UnitEvoRequest', 'UnitSellRequest', 'UnitFavoriteRequest',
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
export const router = initRouter(stage, audio.setBgm);
registerRoutes({
  title: () => titleScene(session),
  create: () => createScene(session),
  home: () => homeScene(store, session.init.progression ?? [], () => session.takeTutorialGifts(), takeLoginCampaign),
  units: () => unitsScene(store, session.init.progression ?? []),
  unitMenu: () => unitMenuScene(store, session.init.progression ?? [], {
    list: r => void openUnitList(r), squad: r => void openSquad(r), fusion: r => void openFusion(r), sell: r => void openSell(r), evolve: r => void openEvolution(r),
    soon: (r, title) => void openPlaceholder(r, title),
  }),
  unitDetail: id => unitDetailScene(store, session.init.progression ?? [], () => session.init.expPattern ?? [], id, unitOps),
  dungeon: () => dungeonScene(store, session.init.progression ?? []),
  mission: dungeon => missionScene(store, session.init.progression ?? [], dungeon),
  battle: (missionId, title, background) => battleScene(missionId, title, background,
    activeParty(store).units.map(unit => ({ ...unit, is_new: unit.is_new ? '1' : '0' })), quests, audio.playSe),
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
  sell: () => sellScene(store, session.init.progression ?? [], unitOps),
  giftBox: () => giftBoxScene(store, session.init.progression ?? [], gifts),
});
void openTitle(router);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e));
}
