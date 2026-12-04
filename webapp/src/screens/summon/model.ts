// Pure summon view models (no DOM): gate catalogue, prices, the reveal plan read from the
// original gacha effect scripts, and the rich-text markup the gate captions use.
// Evidence: work/re/SUMMON_SPEC.md#ui-evidence.
import type { GachaEffectMst, GachaInfoMst, GachaListResp, UserTeamInfo } from '../../api/generated.ts';

export interface SummonBanner {
  readonly id: number;
  readonly img: string;
  readonly gates: readonly GachaInfoMst[];
}

/**
 * Category rail (SummonsCategorizationScene): tiles in disp_order, each with the currency gates
 * it pages through, in list order. Selector gates use their own ticket flow and are left out,
 * as are tiles whose gates the server did not send.
 */
export function summonBanners(catalogue: Pick<GachaListResp, 'gachaCategories' | 'gachaInfo' | 'unitSelectorGacha'>): SummonBanner[] {
  const gates = new Map(catalogue.gachaInfo.map(gate => [gate.id, gate]));
  const selector = new Set(catalogue.unitSelectorGacha.map(row => row.gacha_id));
  return [...catalogue.gachaCategories]
    .sort((a, b) => a.disp_order - b.disp_order || a.id - b.id)
    .map(category => ({
      id: category.id,
      img: category.img,
      gates: category.gacha_id_list.split(',').map(Number)
        .filter(id => !selector.has(id))
        .flatMap(id => gates.get(id) ?? []),
    }))
    .filter(banner => banner.gates.length > 0);
}

export interface SummonPrice {
  readonly currency: 'gem' | 'honor';
  readonly cost: number;
  readonly have: number;
  /** How many single pulls the balance pays for (SUMMON_COUNT). */
  readonly times: number;
}

/** Gem gates charge need_gems; Honor gates (need_gems 0) charge Honor points. */
export function summonPrice(gate: Pick<GachaInfoMst, 'gems' | 'friend_points'>, team: Partial<UserTeamInfo>): SummonPrice {
  const honor = gate.gems <= 0 && gate.friend_points > 0;
  const cost = honor ? gate.friend_points : gate.gems;
  const have = (honor ? team.friend_point : team.free_gems) ?? 0;
  return { currency: honor ? 'honor' : 'gem', cost, have, times: cost > 0 ? Math.floor(have / cost) : (have >= 0 ? 1 : 0) };
}

/** SUMMON_BRAVE_COIN_REQUIRED / SUMMON_FRIEND_POINT_REQUIRED and the matching _AVAILABLE lines. */
export function priceLines(price: SummonPrice) {
  const unit = price.currency === 'gem' ? 'Gem(s)' : 'Honor Pt(s)';
  return {
    need: `<color=102:255:204>Summon once for ${price.cost} ${unit}.</color>`,
    have: `Available: ${price.have} ${unit}`,
    more: price.times > 0
      ? `You can summon <color=255:255:0>${price.times}</color> time(s).`
      : `<color=255:0:0>${price.currency === 'gem' ? 'Insufficient Gems.' : 'Insufficient Honor Points.'}</color>`,
  };
}

/** One "place a SAM" command (type=PARAM,id=42,param=name:x:y:sam:add) from a gacha script. */
export interface ScriptSam {
  readonly name: string;
  /** Script coordinates: a 320x480 screen with y up (cocos2d). */
  readonly x: number;
  readonly y: number;
  readonly sam: string;
  readonly add?: string;
}

const SAM_FILE = /^[\w-]+\.sam$/;

/** SAM placements of a content/gacha/*.txt effect script, in order. Unknown commands are ignored. */
export function scriptSams(text: string): ScriptSam[] {
  const out: ScriptSam[] = [];
  for (const command of text.split('#')) {
    const match = /type=PARAM,id=42,param=([^,]*)/.exec(command);
    if (!match) continue;
    const [name = '', x = '', y = '', sam = '', add = ''] = match[1]!.split(':');
    if (!SAM_FILE.test(sam) || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) continue;
    out.push({ name, x: Number(x), y: Number(y), sam: sam.slice(0, -4), add: SAM_FILE.test(add) ? add.slice(0, -4) : undefined });
  }
  return out;
}

/** content/gacha/ file names the effect master may reference. */
export const isScriptName = (file: string) => /^g[A-Za-z]+(\([\w-]+\))?\.txt$/.test(file);

export interface RevealPlan {
  /** Closed gate shown until the player taps (effect_before, e.g. gWaitGold.txt). */
  readonly wait: readonly ScriptSam[];
  /** Optional colour change (effect, e.g. gChange(Gold-Red).txt). */
  readonly change: readonly ScriptSam[];
  /** Gate opening (effect_after, e.g. gOpenGold(R).txt). */
  readonly open: readonly ScriptSam[];
}

/** Split each script into its door placements; the touch prompt is drawn by the scene. */
export function revealPlan(scripts: { before: string; change: string; after: string }): RevealPlan {
  const doors = (text: string) => scriptSams(text).filter(sam => sam.name.startsWith('door_'));
  return { wait: doors(scripts.before), change: doors(scripts.change), open: doors(scripts.after) };
}

/** The effect row the server picked for an award (ope_user_unit.gacha_effect_id). */
export function effectFor(effects: readonly GachaEffectMst[], id: number): GachaEffectMst | undefined {
  return effects.find(effect => effect.id === id);
}

/**
 * Unit-get animation by rarity (UnitDetailCommentScene::setUnitInfo @0x1bb626c): an end circle
 * behind the unit and a "get" SAM over it, each with an additive layer. The exact rarity split is
 * a jump table we have not decoded; this mapping follows the asset names (Get, ReaGet, GekiRea).
 */
export function unitGetSams(rarity: number) {
  if (rarity >= 7) return { circle: 'GachaEndCircleSuperGekiRea', get: 'GachaSuperGekiRea' };
  if (rarity >= 5) return { circle: 'GachaEndCircleGekiReaGet', get: 'GachaGekiRea' };
  if (rarity >= 4) return { circle: 'GachaEndCircleReaGet', get: 'GachaReaGet' };
  return { circle: 'GachaEndCircleGet', get: 'GachaGet' };
}

/** Script y (320x480, y up) to stage y (320x568, 44px body offset). */
export const scriptToStage = (x: number, y: number) => ({ x, y: 44 + 480 - y });

export interface RichRun { text: string; color?: string; center: boolean; br?: boolean }

/** The client's label markup: <center>, <color=r:g:b>, <br>. Other tags are dropped. */
export function richRuns(markup: string): RichRun[] {
  const runs: RichRun[] = [];
  const colors: string[] = [];
  let center = false;
  for (const part of markup.split(/(<[^>]*>)/)) {
    if (!part) continue;
    const tag = /^<(\/?)([a-z]+)(?:=([^>]*))?>$/i.exec(part);
    if (!tag) {
      runs.push({ text: part, color: colors.at(-1), center });
      continue;
    }
    const [, close, name = '', value = ''] = tag;
    switch (name.toLowerCase()) {
      case 'center': center = !close; break;
      case 'br': runs.push({ text: '', center, br: true }); break;
      case 'color': {
        if (close) { colors.pop(); break; }
        const rgb = value.split(':').map(Number);
        colors.push(rgb.length === 3 && rgb.every(v => Number.isInteger(v) && v >= 0 && v <= 255)
          ? `rgb(${rgb.join(',')})` : colors.at(-1) ?? '');
        break;
      }
      default: break;
    }
  }
  return runs;
}
