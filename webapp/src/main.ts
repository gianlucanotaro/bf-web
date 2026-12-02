import { mountStage } from './ui/stage.ts';
import { initRouter, go } from './ui/router.ts';
import { titleScreen } from './screens/title.ts';

const stage = mountStage(document.getElementById('stage')!);
initRouter(stage);
go(titleScreen());

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e));
}
