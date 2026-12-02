// Not-yet-built screens: keeps navigation working while features land one by one.
import { el } from '../ui/stage.ts';
import { type Screen } from '../ui/router.ts';
import { header, footer } from './home.ts';

export const placeholderScreen = (title: string): Screen => ({
  async mount(root) {
    const msg = el('div', { x: 0, y: 250, w: 320, textAlign: 'center', fontSize: '14px' }, root);
    msg.className = 'label';
    msg.innerHTML = `${title}<br><span style="font-size:11px;opacity:.7">coming soon</span>`;
    header(root);
    await footer(root);
  },
});
