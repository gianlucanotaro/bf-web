// Not-yet-built screens: original background, header, sub-header and footer so navigation works.
import { el } from '../ui/stage.ts';
import { img } from '../ui/img.ts';
import { subHeader } from '../ui/chrome.ts';
import { go, type Screen } from '../ui/router.ts';
import { header, footer, homeScreen } from './home.ts';

export const placeholderScreen = (title: string): Screen => ({
  async mount(root) {
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, title, () => go(homeScreen()));
    const msg = el('div', { x: 0, y: 270, w: 320, textAlign: 'center', fontSize: '12px', opacity: '0.8' }, root);
    msg.className = 'label';
    msg.textContent = 'Coming soon';
    await Promise.all([header(root), footer(root)]);
  },
});
