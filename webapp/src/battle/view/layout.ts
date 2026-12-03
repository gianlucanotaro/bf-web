// Original battle layout, from the client's own data and code (see work/re/BATTLE_UI_SPEC.md).
//
// - layout_battle.csv (BattleManager::getLayoutFile @0x105c39c): "x,y,w,h,fontSize,name" in the
//   640x960 design space (2x). We use points (/2) on the 320x568 stage.
// - iPhone-5 screens: GameLayer::getOffsetY() = -(568-480)/2, i.e. the 480-high layout is shifted
//   down by 44 points; the field background is extended to the top.
// - Sprite rects on battle_ui.png are the CCRect constants in MissionBattleManager::initializeChild
//   (@0x10603e0) / setUnitPanel (@0x106ce0c) / ArenaUnit::setHpGage (@0x10ea620), in points (x2 = pixels).
import { contentUrl } from '../../ui/paths.ts';

export const OFFSET_Y = 44;

export interface Box { x: number; y: number; w: number; h: number; font: number }

/** Parse a layout_*.csv into points (already offset for the 568-high stage). */
export function parseLayout(text: string, offsetY = OFFSET_Y): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const line of text.split(/\r?\n/)) {
    const p = line.split(',');
    if (p.length < 6 || !p[5]) continue;
    const [x, y, w, h, f] = p.slice(0, 5).map(Number);
    m.set(p[5].trim(), { x: x! / 2, y: y! / 2 + offsetY, w: w! / 2, h: h! / 2, font: f! / 2 });
  }
  return m;
}

export async function loadBattleLayout(): Promise<Map<string, Box>> {
  const r = await fetch(contentUrl('_dlcbundle/layout_battle.csv'));
  if (!r.ok) throw new Error(`layout_battle.csv: HTTP ${r.status}`);
  return parseLayout(await r.text());
}

/** Pixel rects [x, y, w, h] on battle/battle_ui.png (700x1350). */
export const UI = {
  frameNormal: [2, 0, 320, 116],        // CCRect(1,0,160,58): gold unit panel
  frameActive: [2, 122, 320, 116],      // CCRect(1,61,160,58): pressed / acting
  frameDead: [326, 590, 320, 116],      // CCRect(163,295,160,58): KO
  frameLow: [0, 590, 320, 116],         // red-tinted panel background (low HP)
  statusBase: [436, 2, 190, 76],        // CCRect(218,1,95,38): HP label + bar slots
  skillBase: [436, 78, 190, 30],        // CCRect(218,39,95,15)
  enemyBanner: [2, 240, 640, 120],      // CCRect(1,120,320,60): dragon name plate
  enemyHpBase: [2, 509, 596, 14],       // CCRect(1,254,298,7)
  enemyHpFill: [2, 527, 596, 14],       // CCRect(1,263,298,7)
  barGreen: [2, 545, 176, 11],          // HP (CCRect(1,273,..))
  barBlue: [182, 545, 176, 11],         // BB gauge
  barGold: [362, 545, 176, 11],         // BB gauge full (CCRect(181,..) in setSkillGage)
  barYellow: [2, 560, 176, 11],
  barGrey: [182, 560, 176, 11],
  barRed: [2, 575, 176, 11],            // HP low
  barDark: [182, 575, 176, 11],         // gauge base
  zelPlate: [324, 118, 158, 34],        // CCRect(162,59,79,17) reward_zel
  karmaPlate: [324, 154, 158, 34],      // CCRect(162,77,79,17) reward_karma
  unitPlate: [324, 190, 100, 34],       // CCRect(162,95,50,17) reward_unit
  itemFrame: [2, 710, 640, 138],        // CCRect(1,355,320,69)
  labelBB: [298, 860, 114, 14],         // CCRect(149,430,57,7)
  labelSBB: [298, 876, 170, 14],        // CCRect(149,438,85,7)
  labelUBB: [298, 926, 186, 14],        // CCRect(149,463,93,7)
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** Element icons on battle_ui.png: 25x25 at y=920 (bright) / 949 (dim); fire, water, earth, thunder, light, dark. */
export function elementIcon(element: number, dim = false): [number, number, number, number] {
  const i = Math.max(0, Math.min(5, element - 1));
  return [38 + i * 27, dim ? 949 : 920, 25, 25];
}

/**
 * Party foot positions in points inside the 320x231 field (BattleParty::setUnitPosition @0x10bbdd8,
 * int pairs at 0x2323e20..0x2323e4f): front column top/bottom/middle, then back column.
 */
export const PARTY_POS: readonly [number, number][] = [[201, 126], [213, 200], [231, 163], [261, 136], [272, 188], [298, 159]];

/** Panel frame name for party index i (frame1..frame6 in layout_battle.csv mirror the formation). */
export const PANEL_FOR = ['frame1', 'frame2', 'frame3', 'frame4', 'frame5', 'frame6'];

/** Enemy "x:y" from MissionStart is in 2x design pixels; same field space as the party. */
export function enemyPos(pos: string | undefined): [number, number] {
  const [x = 240, y = 300] = String(pos ?? '').split(':').map(Number);
  return [x / 2, y / 2];
}
