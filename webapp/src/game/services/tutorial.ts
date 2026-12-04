// Tutorial completion and the starter presents (issue #18).
//
// The original client plays tutorial chapters 1..12 and sends TutorialUpdate with the end flag
// at chapter 12 (TutorialStepScene::checkChapter @0x1B927A4, initConnect @0x1B9270C;
// BaseRequest::createTutoUserInfoTag @0x13A0B34 sends sv6BEI8X as `endFlg ? 1 : chapter > 11`).
// The server answers that call by queueing the starter pack as presents with receipt_type 1
// (server Tutorial.cpp, <balance_root>/server/starter.json). The original then shows
// POPUP_TUTORIAL_END and the player claims the presents in the Gift Box.
//
// The web client has no tutorial scripts and no Gift Box yet, so after CreateUser it reports
// the final chapter directly and claims only the tutorial presents (PresentList, then one
// PresentReceipt with a node per present: mode 1 plus its id, as PresentReceiptRequest::
// createBody @0x13ABC7C sends a single claim). Other presents (login bonuses) stay in the box.
import type { Api, LoginInfoReq, UserPresentInfo } from '../../api/generated.ts';

export const TUTORIAL_END_CHAPTER = 12;
/** user_presents.receipt_type of the tutorial-completion set (server Tutorial.cpp). */
export const TUTORIAL_GIFT_RECEIPT_TYPE = 1;
/** PresentReceipt node mode for "claim this present id". */
const CLAIM_ONE = 1;

/** POPUP_TUTORIAL_END (assets/text.csv), split into its title and body. */
export const TUTORIAL_END_TITLE = 'Tutorial Complete';
export const TUTORIAL_END_TEXT =
  'You have completed the basic tutorial, Gifts have been awarded to you. Visit your presents box to receive them.';

export type TutorialApi = Pick<Api, 'tutorialUpdate' | 'presentList' | 'presentReceipt'>;

/** Unclaimed presents from the tutorial-completion set. */
export function tutorialGifts(presents: readonly UserPresentInfo[]): UserPresentInfo[] {
  return presents.filter(p => p.receipt_type === TUTORIAL_GIFT_RECEIPT_TYPE && !p.is_receipt && p.list_op !== 3);
}

/**
 * Report the tutorial as finished, then claim the starter presents. Safe to repeat: the server
 * queues the pack once, and a second run finds nothing left to claim. Returns what was claimed.
 */
export async function finishTutorial(api: TutorialApi, login: LoginInfoReq): Promise<UserPresentInfo[]> {
  await api.tutorialUpdate({
    loginInfo: [{ ...login, tutorial_status: TUTORIAL_END_CHAPTER, tutorial_end_flag: true }],
  });
  const { presents } = await api.presentList({ loginInfo: [{ ...login }] });
  const gifts = tutorialGifts(presents);
  if (gifts.length === 0) return [];
  const reply = await api.presentReceipt({
    loginInfo: [{ ...login }],
    nodes: gifts.map(gift => ({ receipt_type: CLAIM_ONE, present_id: gift.present_id })),
  });
  const claimed = new Set(reply.presents.filter(p => p.is_receipt).map(p => p.present_id));
  return gifts.filter(gift => claimed.has(gift.present_id));
}

/** present_type (wire 30Kw4WBa) of a claimed gift, as the reward widgets name it. */
export function giftReward(gift: UserPresentInfo):
  | { kind: 'zel' | 'gem' | 'karma'; amount: number }
  | { kind: 'item'; itemId: number; amount: number }
  | { kind: 'unit'; unitId: number; amount: number }
  | undefined {
  switch (gift.present_type) {
    case 3: return { kind: 'zel', amount: gift.target_cnt };
    case 8: return { kind: 'gem', amount: gift.target_cnt };
    case 11: return { kind: 'karma', amount: gift.target_cnt };
    case 4: case 5: case 7: return { kind: 'item', itemId: Number(gift.target_id), amount: gift.target_cnt };
    case 6: return { kind: 'unit', unitId: Number(gift.target_id), amount: Math.max(1, gift.target_cnt) };
    default: return undefined;
  }
}
