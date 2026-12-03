import { music } from '../../audio/catalog.ts';
import type { Session } from '../../game/session.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { openCreate, openHome } from '../routes.ts';
import { titleAssets, titleBackground, titleLayout, titlePrompt } from './assets.ts';

export const titleScene = (session: Pick<Session, 'start'>): Scene => ({
  assets: titleAssets,
  bgm: music.title,
  async mount({ root, router, signal }) {
    const layout = await Layout.load(titleLayout, 'top');
    signal.throwIfAborted();
    img(root, titleBackground, { x: 0, y: 0, w: 320, h: 568 });
    const start = el('button', {
      x: 0, y: 0, w: 320, h: 568, background: 'transparent', border: 'none', padding: '0',
    }, root);
    start.setAttribute('aria-label', 'Touch screen to log in');
    const prompt = img(start, titlePrompt, { x: 0, y: layout.get('start_btn').y + 44, w: 320, h: 56 });
    prompt.classList.add('blink');
    const status = textLabel(root, { x: 20, y: 480, w: 280, h: 30 }, '', { size: 12, align: 'center', wrap: true });
    status.el.setAttribute('role', 'status');
    status.el.style.pointerEvents = 'none';

    start.addEventListener('click', async () => {
      if (start.disabled || signal.aborted) return;
      start.disabled = true;
      status.set('');
      prompt.classList.remove('blink');
      prompt.style.opacity = '0.5';
      let isNew: boolean;
      try {
        isNew = await session.start();
      } catch (error) {
        if (signal.aborted) return;
        const metadataMissing = error instanceof Error && error.message.startsWith('Could not load private transport metadata.');
        status.set(metadataMissing
          ? 'Run python3 scripts/gen_net_keys.py, then tap to retry.'
          : 'Login failed. Tap to retry.');
        prompt.style.opacity = '1';
        prompt.classList.add('blink');
        start.disabled = false;
        return;
      }
      if (!signal.aborted) await (isNew ? openCreate(router) : openHome(router));
    }, { signal });
  },
});
