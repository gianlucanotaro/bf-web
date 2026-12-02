// Title: background art + logo, tap to start, then login. New players go to CreateUser.
import { el } from '../ui/stage.ts';
import { contentUrl } from '../ui/paths.ts';
import { go, showError, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { createScreen } from './create.ts';
import { homeScreen } from './home.ts';

export const titleScreen = (): Screen => ({
  mount(root) {
    const bg = el('img', { x: 0, y: -40, w: 320, h: 480 }, root);
    bg.src = contentUrl('title/title_logo.jpg');
    bg.style.objectFit = 'cover';
    const tap = el('div', { x: 0, y: 470, w: 320, textAlign: 'center', fontSize: '16px' }, root);
    tap.className = 'label blink';
    tap.textContent = 'TAP TO START';
    const status = el('div', { x: 0, y: 520, w: 320, textAlign: 'center', fontSize: '10px', opacity: '0.8' }, root);
    status.className = 'label';
    let busy = false;
    root.onclick = async () => {
      if (busy) return;
      busy = true;
      tap.textContent = 'CONNECTING…';
      tap.classList.remove('blink');
      try {
        status.textContent = 'Logging in';
        const isNew = await session.start();
        await go(isNew ? createScreen() : homeScreen());
      } catch (e) {
        busy = false;
        tap.textContent = 'TAP TO RETRY';
        status.textContent = '';
        showError(new Error(`Server unreachable or login failed: ${e instanceof Error ? e.message : e}`));
      }
    };
  },
  unmount() {},
});
