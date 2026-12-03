import type { AudioPlayer } from '../../audio/player.ts';
import { el } from '../../ui/stage.ts';
import { music } from '../../audio/catalog.ts';
import { placeholderAssets } from './assets.ts';
// "Coming soon" placeholder for features not built yet (Town, Summon, Friends, Shop, Arena, …).
// Our own screen, not an original one: original background (common/base.jpg), the shared header,
// sub-header plate with Back, and footer, so navigation works. No original spec or layout CSV.
//
// Pushed on top of the current scene; Back (sub-header arrow, Escape, browser Back) pops it once.
// Footer: Home/Units reset the stack, another "coming soon" entry replaces this placeholder.
import type { Scene } from '../../ui/scene.ts';
import { img } from '../../ui/img.ts';
import { subHeader } from '../../ui/chrome.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { header, footerWith } from '../home.ts';

export function placeholderScene(title: string, audio?: Pick<AudioPlayer, 'isMuted' | 'setMuted'>): () => Scene {
  return () => ({
    assets: placeholderAssets,
    bgm: music.home,
    async mount({ root, router }) {
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, title, () => void router.back());
      if (title === 'Menu' && audio) {
        const toggle = el('button', { x: 85, y: 245, w: 150, h: 38 }, root);
        toggle.type = 'button';
        toggle.setAttribute('aria-label', 'Mute game audio');
        const refresh = () => {
          const muted = audio.isMuted();
          toggle.setAttribute('aria-pressed', String(muted));
          toggle.textContent = muted ? 'Sound off' : 'Sound on';
        };
        toggle.onclick = () => {
          audio.setMuted(!audio.isMuted());
          refresh();
        };
        refresh();
      } else {
        textLabel(root, { x: 0, y: 269, w: 320, h: 16 }, 'Coming soon', { size: 12, align: 'center' }).el.style.opacity = '0.8';
      }
      await Promise.all([header(root), footerWith(root, router, title)]);
    },
  });
}
