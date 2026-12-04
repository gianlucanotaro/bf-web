// Modal dialog and confirm: dimmed backdrop + window panel + sub_m_btn plates with the original
// label art (yes/no/ok). Mount it in the scene root so it is removed with the scene; pass the
// scene signal so a navigation away resolves it with the cancel value.
import { el } from '../stage.ts';
import { windowPanel } from './window.ts';
import { textLabel } from './label.ts';
import { artButton, PLATE, type ButtonArt } from './button.ts';
import { splitColumns, centerIn } from './geometry.ts';
import { rewardList, type Reward } from './reward.ts';

export interface DialogButton<T> { value: T; art: ButtonArt }
export interface DialogOptions<T> {
  title?: string;
  message: string;
  buttons: readonly DialogButton<T>[];
  /** Result of Escape, backdrop-less dismissal or an aborted signal. */
  cancel: T;
  signal?: AbortSignal;
  height?: number;
  /** Optional reward rows between the message and the buttons. */
  rewards?: readonly Reward[];
}

const SUB_M = '/apk/sub_m_btn';
export const DIALOG_ART = {
  yes: { base: SUB_M, label: 'common/button/yes_btn_label', size: PLATE.subM, text: 'Yes' },
  no: { base: SUB_M, label: 'common/button/no_btn_label', size: PLATE.subM, text: 'No' },
  ok: { base: SUB_M, label: '/apk/ok_btn_label', size: PLATE.subM, text: 'OK' },
} as const satisfies Record<string, ButtonArt>;

export function dialog<T>(host: HTMLElement, o: DialogOptions<T>): Promise<T> {
  return new Promise((resolve) => {
    if (o.signal?.aborted) return resolve(o.cancel);
    const backdrop = el('div', { inset: '0', zIndex: '50', background: 'rgba(0, 0, 0, 0.55)' }, host);
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    const h = o.height ?? 170;
    const box = { x: 16, y: (568 - h) / 2, w: 288, h };
    const win = windowPanel(backdrop, box, { title: o.title });
    const listH = o.rewards?.length ? Math.min(3, o.rewards.length) * 30 + 4 : 0;
    textLabel(win.content, { x: 0, y: 0, w: win.inner.w, h: win.inner.h - 48 - listH }, o.message, { size: 12, align: 'center', wrap: true });
    if (o.rewards?.length) {
      rewardList(win.content, { x: 24, y: win.inner.h - 48 - listH, w: win.inner.w - 48, h: listH }, o.rewards, 30);
    }
    const row = { x: 0, y: win.inner.h - 44, w: win.inner.w, h: 44 };
    let done = false;
    const finish = (v: T) => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      o.signal?.removeEventListener('abort', onAbort);
      backdrop.remove();
      resolve(v);
    };
    // Capture Escape before the router's Back guard (it ignores default-prevented events).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      finish(o.cancel);
    };
    const onAbort = () => finish(o.cancel);
    window.addEventListener('keydown', onKey, true);
    o.signal?.addEventListener('abort', onAbort, { once: true });
    splitColumns(row, o.buttons.length).forEach((cell, i) => {
      const b = o.buttons[i]!;
      const size = b.art.size ?? PLATE.subM;
      artButton(win.content, centerIn(cell, Math.min(size.w, cell.w), size.h), b.art, () => finish(b.value));
    });
  });
}

/** Yes/No confirmation; resolves false on No, Escape or abort. */
export function confirmDialog(host: HTMLElement, message: string, opts: { title?: string; signal?: AbortSignal } = {}): Promise<boolean> {
  return dialog(host, {
    ...opts, message, cancel: false,
    buttons: [{ value: true, art: DIALOG_ART.yes }, { value: false, art: DIALOG_ART.no }],
  });
}

/** A message with a single OK. */
export function alertDialog(
  host: HTMLElement, message: string,
  opts: { title?: string; signal?: AbortSignal; height?: number; rewards?: readonly Reward[] } = {},
): Promise<void> {
  return dialog(host, { ...opts, message, cancel: undefined, buttons: [{ value: undefined, art: DIALOG_ART.ok }] });
}
