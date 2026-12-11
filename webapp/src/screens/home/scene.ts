import { music } from '../../audio/catalog.ts';
import { el } from '../../ui/stage.ts';
import { Layout } from '../../ui/layout.ts';
import { img } from '../../ui/img.ts';
import { sceneHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { contentUrl } from '../../ui/paths.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import type { Reward } from '../../ui/widgets/reward.ts';
import type { UserPresentInfo } from '../../api/generated.ts';
import { giftReward, TUTORIAL_END_TEXT, TUTORIAL_END_TITLE } from '../../game/services/tutorial.ts';
import { activeParty } from '../../game/party.ts';
import type { Store } from '../../game/store.ts';
import { loadTable } from '../../data/tables.ts';
import { footerWith } from '../home.ts';
import { openBazaar, openDailyTasks, openLab, openMenu, openVortexGate, openArena, openDailySpin, openGiftBox, openPlaceholder, openQuest, openUnits } from '../routes.ts';
import { loginCampaignPopup, type CampaignData } from '../gifts/loginCampaign.ts';
import { buttonStates, homeAssets, homeBackground, homeButtons, homeLayout, homeWindows, pageMark, partyFrame, slotBackground } from './assets.ts';

const START_PAGE = 1;
const PITCH = 170;

interface UnitMstArt { id: number; home_img_pos: string }

/** Full art cropped into a 64x175 slot: home_img_pos = "x,y,w,h" in unit_ills_full pixels. */
function updateSlotArt(art: HTMLImageElement, unitId: number, pos: string | undefined) {
  const url = contentUrl(`unit/img/unit_ills_full_${unitId}.png`);
  if (art.getAttribute('src') === url) return;
  const [sx = 0, sy = 0, sw = 174, sh = 475] = pos ? pos.split(',').map(Number) : [];
  const W = 64;
  const H = 175;
  const k = W / sw;
  art.onload = () => {
    Object.assign(art.style, {
      position: 'absolute', width: `${art.naturalWidth * k}px`, height: `${art.naturalHeight * k}px`,
      left: `${-sx * k}px`, top: `${-sy * k + (H - sh * k) / 2}px`,
    });
  };
  art.src = url;
}

export const homeScene = (
  store: Store, progression: HeaderProgression, takeTutorialGifts: () => readonly UserPresentInfo[] = () => [],
  takeLoginCampaign: () => CampaignData | undefined = () => undefined,
  takeDailySpin: () => boolean = () => false,
): Scene => ({
  assets: homeAssets,
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal, onDispose } = ctx;
    const [layout, rows] = await Promise.all([
      Layout.load(homeLayout, 'body'),
      loadTable<UnitMstArt>('F_UNIT_MST', 'UnitMst'),
    ]);
    signal.throwIfAborted();
    const ui = bindLayout(layout, root);
    const mst = new Map(rows.map(unit => [unit.id, unit]));
    img(root, homeBackground, { x: 0, y: 0, w: 320, h: 568 });

    const slots = Array.from({ length: 5 }, (_, i) => {
      const { x, y, w, h } = ui.box(`unit${i + 1}`);
      const slot = el('div', { x, y, w, h: h - 2, overflow: 'hidden' }, root);
      img(slot, slotBackground, { x: 0, y: 0, w, h });
      const art = new Image();
      slot.appendChild(art);
      return { slot, art };
    });
    function renderParty() {
      const party = activeParty(store).units.values();
      for (const { slot, art } of slots) {
        const unit = party.next().value;
        art.style.display = unit ? '' : 'none';
        slot.className = unit ? 'btn' : '';
        slot.onclick = unit ? () => void openUnits(router) : null;
        if (unit) updateSlotArt(art, unit.unit_id, mst.get(unit.unit_id)?.home_img_pos);
      }
    }
    renderParty();
    onDispose(store.subscribe('units', renderParty));
    onDispose(store.subscribe('decks', renderParty));
    onDispose(store.subscribe('team', renderParty));
    img(root, partyFrame, ui.box('party_frame')).style.pointerEvents = 'none';

    const openWindow = (title?: string) => title === 'Gift Box' ? openGiftBox(router) : title === 'Daily Tasks' ? openDailyTasks(router) : title === 'Menu' ? openMenu(router) : title === 'Arena' ? openArena(router) : title === 'Vortex Gate' ? openVortexGate(router) : title === 'Summoner Lab' ? openLab(router) : title === 'Exchange' ? openBazaar(router) : title ? openPlaceholder(router, title) : openQuest(router);
    for (const { id, art, title } of homeButtons) {
      ui.button(id, { base: art, suffix: buttonStates }, () => openWindow(title));
    }

    // Paged menu windows (scrolled horizontally, page marks below).
    const area = ui.box('menu_area');
    const winW = 225 * 0.62;
    const winH = 158 * 0.62;
    const strip = el('div', { x: 0, y: area.y + 4, w: 320, h: winH + 4, overflowX: 'auto', overflowY: 'hidden', scrollSnapType: 'x mandatory', display: 'flex', gap: `${PITCH - winW}px`, paddingLeft: `${(320 - winW) / 2}px`, paddingRight: `${(320 - winW) / 2}px`, boxSizing: 'border-box', scrollbarWidth: 'none' }, root);
    for (const w of homeWindows) {
      const i = document.createElement('img');
      i.src = contentUrl(w.art);
      Object.assign(i.style, { width: `${winW}px`, height: `${winH}px`, flex: '0 0 auto', scrollSnapAlign: 'center' });
      i.className = 'btn';
      i.draggable = false;
      i.onclick = () => void openWindow(w.title);
      strip.appendChild(i);
    }
    const pm = ui.box('page_mark');
    const marks = el('div', { x: pm.x, y: pm.y, w: pm.w, h: pm.h, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '2px', zIndex: '2', pointerEvents: 'none' }, root);
    const dots = homeWindows.map(() => {
      const d = document.createElement('div');
      Object.assign(d.style, { width: '20px', height: '20px', backgroundImage: `url("${contentUrl(pageMark)}")`, backgroundSize: '40px 20px', backgroundPosition: '-20px 0' });
      marks.appendChild(d);
      return d;
    });
    const sync = () => {
      const idx = Math.round(strip.scrollLeft / PITCH);
      dots.forEach((d, j) => (d.style.backgroundPosition = j === idx ? '0 0' : '-20px 0'));
    };
    strip.onscroll = sync;
    strip.scrollLeft = START_PAGE * PITCH;
    sync();

    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);

    // POPUP_TUTORIAL_END after the starter presents were claimed (game/services/tutorial.ts).
    // The web client claims them at once (no Gift Box yet), so the dialog lists what arrived.
    const gifts: Reward[] = takeTutorialGifts().flatMap(gift => giftReward(gift) ?? []);
    const tutorial = gifts.length
      ? alertDialog(root, TUTORIAL_END_TEXT, {
        title: TUTORIAL_END_TITLE, signal, rewards: gifts, height: 160 + Math.min(3, gifts.length) * 30,
      })
      : Promise.resolve();
    // LoginCampaignScene on the first login of the day (work/re/GIFTS_SPEC.md), after the tutorial note.
    const campaign = takeLoginCampaign();
    const afterCampaign = campaign ? tutorial.then(() => loginCampaignPopup(root, campaign, signal)) : tutorial;
    // HomeScene2::updateEvent opens the wheel over Home once per session while today's spin is unused.
    void afterCampaign.then(() => { if (!signal.aborted && takeDailySpin()) void openDailySpin(router); });
  },
});
