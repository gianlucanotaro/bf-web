// Login calendar popup (LoginCampaignScene, layout_login_campaign.csv; work/re/GIFTS_SPEC.md).
// setMainWindow @0x1e85514: background_mask, a SystemWindow at main_window, the campaign banner
// (LoginCampaignMst::getImage) at the top, a GOLD_LABEL bar at separate_bar1, the countdown at
// count_down_txt, a 5-column grid of LoginCampaignRewardObject icons in scroll_layer scrolled to
// the claimable row, and claim_btn (sub_m_btn + claim_btn_label, or close_btn_label).
// LoginCampaignRewardObject::claimObject is animation only: the server has already put the
// prize in the gift box, so Claim stamps today's cell and turns into Close.
import type { LoginCampaignMst, LoginCampaignReward, UserLoginCampaignInfo } from '../../api/generated.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { windowFrame } from '../../ui/img.ts';
import { campaignLayout, claimArt, claimStamp, closeArt } from './assets.ts';
import { CALENDAR_COLS, calendarCells, campaignBanner, campaignTimeLeft, claimableRow } from './viewModel.ts';

export interface CampaignData {
  mst: LoginCampaignMst | undefined;
  rewards: readonly LoginCampaignReward[];
  info: Readonly<Partial<UserLoginCampaignInfo>>;
}

/** Ours: LOGIN_CAMPAIGN_TIME_LEFT is not in the shipped text.csv. */
const timeLeftText = (t: { d: number; h: number; m: number }) => `CAMPAIGN ENDS IN ${t.d}D ${t.h}H ${t.m}M`;

/** Resolves when the player closes the popup (or the scene signal aborts). */
export async function loginCampaignPopup(host: HTMLElement, data: CampaignData, signal: AbortSignal): Promise<void> {
  const layout = await Layout.load(campaignLayout, 'body');
  if (signal.aborted) return;
  const currentDay = data.info.current_day ?? 0;
  const cells = calendarCells(data.rewards, data.mst?.id ?? data.info.id ?? 0, currentDay);
  const fresh = data.info.first_for_the_day === true;

  return new Promise<void>(resolve => {
    const overlay = el('div', { inset: '0', zIndex: '60', background: 'rgba(0, 0, 0, 0.6)' }, host);
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Login Bonus');
    const ui = bindLayout(layout, overlay);
    const win = ui.box('main_window');
    windowFrame(overlay, win);
    if (data.mst?.image) {
      const banner = campaignBanner(data.mst.image);
      const t = ui.box('title');
      img(overlay, banner, { x: win.x + (win.w - 295.5) / 2, y: t.y - 4, w: 295.5, h: 94.5 });
    }
    const bar = ui.box('separate_bar1');
    el('div', { x: bar.x, y: bar.y, w: bar.w, h: 2.5, background: '#ffd75a' }, overlay);
    const countdown = data.mst ? textLabel(overlay, { ...ui.box('count_down_txt'), x: win.x, w: win.w }, '', { size: 11, align: 'center', color: '#ffeb91' }) : undefined;
    const tick = () => { if (data.mst && countdown) countdown.set(timeLeftText(campaignTimeLeft(data.mst, Date.now() / 1000))); };
    tick();
    const timer = setInterval(tick, 30_000);

    const area = ui.box('scroll_layer');
    const icon = 51;
    const pitchX = area.w / CALENDAR_COLS;
    const pitchY = icon + 7.5; // getObjectRowHeight: icon height + 15 (2x).
    let todayStamp: HTMLElement | undefined;
    const grid = ui.list('scroll_layer', cells, (c, _i, cell) => {
      const d = el('div', { ...cell });
      const x = (cell.w - icon) / 2;
      img(d, c.art, { x, y: 0, w: icon, h: icon }).alt = `Day ${c.day}`;
      if (c.claimed) {
        const stamp = img(d, claimStamp, { x: x + 1, y: 1, w: 49, h: 49 });
        if (c.today && fresh) { stamp.style.opacity = '0'; todayStamp = stamp; }
      }
      return d;
    }, { cols: CALENDAR_COLS, pitchX, pitchY, cellW: pitchX, cellH: pitchY });
    grid.el.scrollTop = claimableRow(currentDay) * pitchY;

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      window.removeEventListener('keydown', onKey, true);
      signal.removeEventListener('abort', finish);
      overlay.remove();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); finish(); } };
    window.addEventListener('keydown', onKey, true);
    signal.addEventListener('abort', finish, { once: true });

    const btnBox = ui.box('claim_btn');
    const box = { x: btnBox.x - 51, y: btnBox.y - 21, w: 102, h: 42 };
    const close = () => artButton(overlay, box, closeArt, finish);
    if (fresh && todayStamp) {
      const stamp = todayStamp;
      const claim = artButton(overlay, box, claimArt, () => {
        claim.el.remove();
        // claimObject: CCScaleTo + CCMoveBy onto the cell.
        stamp.animate([{ opacity: 0, transform: 'scale(2.2)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 350, easing: 'ease-in', fill: 'forwards' });
        close();
      });
    } else {
      close();
    }
  });
}
