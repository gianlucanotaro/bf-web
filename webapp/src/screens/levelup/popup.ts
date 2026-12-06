// Level-up popup: shown over whatever scene is on screen when the team level rises (a quest reward, a bonus).
// LevelUp.sam plays over a window with the new level and the EXP still needed.
// Logic: game/levelUp.ts. The original client has no dedicated popup scene symbol we ported; this uses its
// LevelUp.sam clip and the standard dialog art.
import { se } from '../../audio/cues.ts';
import type { levelUp } from '../../game/levelUp.ts';
import { windowFrame } from '../../ui/img.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { DIALOG_ART } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { loadClip, samCanvas } from '../summon/sam.ts';

export function levelUpPopup(host: HTMLElement, info: ReturnType<typeof levelUp>, signal: AbortSignal = new AbortController().signal): Promise<void> {
  return new Promise(resolve => {
    const dim = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '40', background: 'rgba(0,0,0,0.65)' }, host);
    const top = Math.round(STAGE_H / 2 - 95);
    windowFrame(dim, { x: 20, y: top, w: 280, h: 190 });
    textLabel(dim, { x: 20, y: top + 60, w: 280, h: 20 }, `Lv. ${info.from}  ▶  Lv. ${info.to}`, { size: 16, align: 'center' });
    textLabel(dim, { x: 20, y: top + 92, w: 280, h: 14 }, `EXP to next level: ${info.expToNext}`, { size: 10, align: 'center', color: '#9fe6ff' });
    // Energy is infinite (ui/chromeModel INFINITE_ENERGY), so the max-energy gain is not announced.
    const close = () => { dim.remove(); resolve(); };
    artButton(dim, { x: 109, y: top + 140, w: 102, h: 42 }, { ...DIALOG_ART.ok }, close);
    signal.addEventListener('abort', close, { once: true });
    se('levelUp');
    void loadClip('LevelUp', signal).then(clip => {
      const fx = samCanvas(dim, { x: 0, y: 0, w: 320, h: STAGE_H }, signal);
      fx.play(clip, { cx: 160, cy: top + 30 });
    }).catch(() => undefined);
  });
}
