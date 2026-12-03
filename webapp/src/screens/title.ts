// Title (TitleScene::setLayoutControl @0x1b86c6c, layout_title.csv): title_bg is ONE full-screen
// image, SaveData::getEp3TitleLogoFlg() ? title2_logo.png : title_logo2.jpg (we use the Ep3 art,
// its 640x1136 _iph5 variant), and title_msg.png "TOUCH SCREEN" centred on start_btn.
// The info button (news) is omitted: there is no news feed on the private server.
import { Layout } from '../ui/layout.ts';
import { img } from '../ui/img.ts';
import { go, showError, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { createScreen } from './create.ts';
import { homeScreen } from './home.ts';

export const titleScreen = (): Screen => ({
  async mount(root) {
    const L = await Layout.load('layout_title', 'top');
    // Full-height (640x1136) art covers the tall screen directly.
    img(root, 'title/title2_logo_iph5.png', { x: 0, y: 0, w: 320, h: 568 });
    const sb = L.get('start_btn');
    const msg = img(root, 'title/title_msg.png', { x: 0, y: sb.y + 44, w: 320, h: 56 });
    msg.classList.add('blink');
    let busy = false;
    root.onclick = async () => {
      if (busy) return;
      busy = true;
      msg.classList.remove('blink');
      msg.style.opacity = '0.5';
      try {
        const isNew = await session.start();
        root.onclick = null;
        await go(isNew ? createScreen() : homeScreen());
      } catch (e) {
        busy = false;
        msg.style.opacity = '1';
        msg.classList.add('blink');
        showError(new Error(`Server unreachable or login failed: ${e instanceof Error ? e.message : e}`));
      }
    };
  },
});
