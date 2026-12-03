import { mountStage } from './ui/stage.ts';
import { initRouter, legacyScene } from './ui/router.ts';
import { titleScene } from './screens/title/scene.ts';
import { createScene } from './screens/create/scene.ts';
import { homeScene } from './screens/home/scene.ts';
import { unitsScene } from './screens/units/scene.ts';
import { placeholderScene } from './screens/placeholder/scene.ts';
import { dungeonScene } from './screens/quest/dungeon.ts';
import { missionScene } from './screens/quest/mission.ts';
import { battleScreen } from './screens/battle.ts';
import { openTitle, registerRoutes } from './screens/routes.ts';

import { createApi, type RequestClass } from './api/generated.ts';
import { initQuestService } from './game/services/quest.ts';
import { initSession, session } from './game/session.ts';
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
const stage = mountStage(document.getElementById('stage')!);
export const router = initRouter(stage);
registerRoutes({
  title: () => titleScene(session),
  create: () => createScene(session),
  home: () => homeScene(store, session.init.progression ?? []),
  units: () => unitsScene(store, session.init.progression ?? []),
  dungeon: () => dungeonScene(store, session.init.progression ?? []),
  mission: dungeon => missionScene(store, session.init.progression ?? [], dungeon),
  battle: (missionId, title, background) => ({
    ...legacyScene(() => battleScreen(missionId, title, background))(),
    // Legacy Battle leaves through its Menu so it can reconcile a confirmed abandon.
    onBack: () => false,
  }),
  placeholder: placeholderScene,
});
void openTitle(router);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e));
}
