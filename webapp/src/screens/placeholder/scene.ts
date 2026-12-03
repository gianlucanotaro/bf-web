// "Coming soon" placeholder for features not built yet (Town, Summon, Friends, Shop, Arena, …).
// Our own screen, not an original one: original background (common/base.jpg), the shared header,
// sub-header plate with Back, and footer, so navigation works. No original spec or layout CSV.
//
// Pushed on top of the current scene; Back (sub-header arrow, Escape, browser Back) pops it once.
// Footer: Home/Units reset the stack, another "coming soon" entry replaces this placeholder.
import type { Router, Scene } from '../../ui/scene.ts';
import { img } from '../../ui/img.ts';
import { subHeader } from '../../ui/chrome.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { header, footerWith } from '../home.ts';

export function placeholderScene(title: string): () => Scene {
  return () => ({
    assets: [],
    async mount({ root, router }) {
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, title, () => void router.back());
      textLabel(root, { x: 0, y: 269, w: 320, h: 16 }, 'Coming soon', { size: 12, align: 'center' }).el.style.opacity = '0.8';
      await Promise.all([header(root), footerWith(root, placeholderNav(router, title))]);
    },
  });
}

function placeholderNav(router: Router, current: string) {
  return {
    root: (scene: () => Scene) => router.reset(scene),
    soon: (title: string) => (title === current ? Promise.resolve() : router.replace(placeholderScene(title))),
  };
}
