import { mountStage } from './ui/stage.ts';
import { initRouter, go } from './ui/router.ts';
import { titleScreen } from './screens/title.ts';

import { initSession } from './game/session.ts';
import { BfClient, type ProtocolMetadata } from './net/client.ts';

async function loadMetadata(): Promise<ProtocolMetadata> {
  try {
    // @ts-ignore The private module is generated locally and absent from clean checkouts.
    return await import('./net/keys.generated.ts');
  } catch (cause) {
    throw new Error('Could not load private transport metadata. Run python3 scripts/gen_net_keys.py from the repository root.', { cause });
  }
}

initSession(new BfClient(loadMetadata));
const stage = mountStage(document.getElementById('stage')!);
initRouter(stage);
go(titleScreen());

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e));
}
