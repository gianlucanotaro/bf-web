// Gift box (PresentTopScene) and login calendar (LoginCampaignScene) art and layouts.
// Evidence: work/re/GIFTS_SPEC.md. Unit/item thumbnails and campaign day icons load per row.
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import { THUMB_ART } from './viewModel.ts';

export const presentLayout = 'layout_present_top';
export const campaignLayout = 'layout_login_campaign';
export const background = 'common/base.jpg';
/** setPresentList @0x193ba6c: list_frame1.png row panel (base_panel), list_frame2b.png separator. */
export const rowPanel = 'common/list_frame1.png';
export const separator = 'common/list_frame2b.png';
export const itemFrameBg = 'common/item_frame_bg.png';
/** receive_btn: sub_square1_btn plate + gift_do_recieve_btn_label. */
export const receiveArt = { base: 'common/button/sub_square1_btn', label: 'common/button/gift_do_recieve_btn_label', size: { w: 56, h: 45 }, text: 'Receive' } as const;
/** package_btn (receive all): sub_s_btn plate + package_receipt_btn_label. */
export const receiveAllArt = { base: 'common/button/sub_s_btn', label: 'common/button/package_receipt_btn_label', size: { w: 94, h: 32 }, text: 'Receive all' } as const;

/** setMainWindow @0x1e85514: sub_m_btn with claim_btn_label / close_btn_label. */
export const claimArt = { base: '/apk/sub_m_btn', label: 'common/button/claim_btn_label', size: { w: 102, h: 42 }, text: 'Claim' } as const;
export const closeArt = { base: '/apk/sub_m_btn', label: 'title/close_btn_label', size: { w: 102, h: 42 }, text: 'Close' } as const;
export const claimStamp = 'logincampaign/claim_stamp.png';

const states = (base: string) => ['1.png', '2.png'].map(s => imageAsset(base + s));

export const giftBoxAssets = [
  ...chromeAssets,
  ...subHeaderAssets,
  layoutAsset(presentLayout),
  ...[background, rowPanel, separator, itemFrameBg, ...Object.values(THUMB_ART)].map(imageAsset),
  ...[receiveArt, receiveAllArt].flatMap(a => [...states(a.base), ...states(a.label)]),
];

export const campaignAssets = [
  layoutAsset(campaignLayout),
  imageAsset(claimStamp),
  ...[claimArt, closeArt].flatMap(a => [...states(a.base), ...states(a.label)]),
];
