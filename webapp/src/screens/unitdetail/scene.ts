// Unit detail (UnitDetailUserUnitScene, layout_unit_detail_userunit.csv; work/re/UNIT_DETAIL_SPEC.md).
// setStatusInfo @0x1bba36c draws: full art at unit_img, status frames (type, lv, lvup with the EXP
// gauge, hp/atk/def/hel), cost; setLeaderSkill @0x1bcee18 / setBraveBurst @0x1bca314 fill the
// leader_burst_label panel; setAddExtraSkillLabel swaps in the Extra Skill panel. The evolution path
// row has no original counterpart in this scene (spec: "No original asset").
import { music } from '../../audio/catalog.ts';
import type { UnitExpPatternMst, UserUnitInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { imageAsset } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { elementMark, img, sprite, stars } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { LayoutItem } from '../../ui/layoutCsv.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import type { createUnitsService } from '../../game/services/units.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import {
  barBase, barGauge, CAPTION, detailAssets, detailBackground, detailLayout, extraPanel, frameArt, fullArt,
  skillPanel, STATUS_CHAR, statusChar, superLabel, ultimateLabel,
} from './assets.ts';
import {
  burstPages, evolutionPath, expProgress, skillId, unitStats, unitTypeName,
  type BurstKind, type EvoRow, type ExtraSkillRow, type LeaderSkillRow, type SkillRow, type UnitMstRow,
} from './viewModel.ts';

export function unitDetailScene(
  store: Store, progression: HeaderProgression, expPattern: () => readonly UnitExpPatternMst[], userUnitId: string,
  unitOps: Pick<ReturnType<typeof createUnitsService>, 'setFavorites'>,
): Scene {
  const unit = store.get('units').get(userUnitId);
  return {
    assets: unit ? [...detailAssets, imageAsset('/apk/sub_square2_btn1.png'), imageAsset('/apk/sub_square2_btn2.png'), ...['register', 'cancel'].flatMap(k => [1, 2].map(n => imageAsset(`party_edit/favorite_${k}_btn_label${n}.png`))), imageAsset(fullArt(unit.unit_id))] : detailAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, units, skills, leaders, extras, evo] = await Promise.all([
        Layout.load(detailLayout, 'body'),
        loadTable<UnitMstRow>('F_UNIT_MST', 'UnitMst'),
        loadTable<SkillRow>('F_SKILL_MST', 'SkillMst'),
        loadTable<LeaderSkillRow>('F_LEADER_SKILL_MST', 'LeaderSkillMst'),
        loadTable<ExtraSkillRow>('F_EXTRA_PASSIVE_SKILL_MST', 'ExtraPassiveSkillMst'),
        loadTable<EvoRow>('F_UNIT_EVO_MST', 'UnitEvoMst'),
      ]);
      signal.throwIfAborted();
      img(root, detailBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Unit Info', () => void router.pop());
      // Favourite toggle (party_edit/favorite_register / favorite_cancel labels on a sub_square2 plate).
      const favHolder = el('div', { x: 0, y: 0, w: 320, h: 568, pointerEvents: 'none', zIndex: '12' }, root);
      const drawFavorite = () => {
        favHolder.replaceChildren();
        const on = store.get('favorites').get(userUnitId)?.favorite === 1;
        const b = artButton(favHolder, { x: 264, y: 107, w: 52.5, h: 41.5 },
          { base: '/apk/sub_square2_btn', label: `party_edit/favorite_${on ? 'cancel' : 'register'}_btn_label`, size: PLATE.square2, text: on ? 'Unfavorite' : 'Favorite' },
          async () => {
            const rest = [...store.get('favorites').values()].filter(f => String(f.user_unit_id) !== userUnitId);
            await unitOps.setFavorites(on ? rest : [...rest, { user_unit_id: Number(userUnitId), favorite: 1, unit_img_type: 0 }]);
          });
        b.el.style.pointerEvents = 'auto';
      };
      drawFavorite();
      ctx.onDispose(store.subscribe('favorites', drawFavorite));
      if (!unit) {
        textLabel(root, { x: 0, y: 200, w: 320, h: 20 }, 'Unit not found', { align: 'center' });
        await sceneHeader(ctx, store, progression);
        return;
      }
      const ui = bindLayout(layout, root);
      const mst = new Map(units.map(u => [u.id, u]));
      const m = mst.get(unit.unit_id);
      renderUnit(root, ui.box, unit, m);
      renderStatus(root, ui, unit, m, expPattern());
      renderSkills(root, ui, unit, m, {
        skills: new Map(skills.map(s => [s.id, s])),
        leaders: new Map(leaders.map(s => [s.leader_skill_id, s])),
        extras: new Map(extras.map(s => [s.id, s])),
      });
      renderEvolution(root, ui.box('sphere_frame1'), ui.box('sphere_frame2'), evolutionPath(evo, unit.unit_id), unit.unit_id, mst);
      await sceneHeader(ctx, store, progression);
    },
  };
}

type Box = (id: string) => LayoutItem;

function renderUnit(root: HTMLElement, box: Box, unit: Readonly<UserUnitInfo>, m: UnitMstRow | undefined): void {
  // unit_img is the art anchor; the 674x526 (2x) illustration is drawn at half size behind the frames.
  const anchor = box('unit_img');
  const w = 337, h = 263;
  const art = img(root, fullArt(unit.unit_id), { x: anchor.x + anchor.w / 2 - w / 2 + 20, y: anchor.y + anchor.h / 2 - h / 2 - 50, w, h });
  art.alt = m?.unit_name ?? '';
  // Name row between the sub header and type_frame: element, name, rarity stars.
  const top = box('type_frame').y - 20;
  const rarity = m?.rarity ?? 1;
  elementMark(root, Math.max(1, Number(m?.element ?? unit.element ?? 1)), { x: 6, y: top + 2, w: 15, h: 15 });
  stars(root, rarity, { x: 23, y: top + 4 }, 11);
  textLabel(root, { x: 27 + rarity * 10, y: top, w: 200, h: 19 }, m?.unit_name ?? `Unit ${unit.unit_id}`, { size: 13 });
}

function statusFrame(root: HTMLElement, b: LayoutItem, kind: 'm' | 'up' = 'm'): void {
  const side = 5.5;
  img(root, frameArt(kind, 'l'), { x: b.x, y: b.y, w: side, h: b.h });
  img(root, frameArt(kind, 'c'), { x: b.x + side, y: b.y, w: b.w - 2 * side, h: b.h });
  img(root, frameArt(kind, 'r'), { x: b.x + b.w - side, y: b.y, w: side, h: b.h });
}

function caption(root: HTMLElement, row: number, x: number, y: number): void {
  const rh = STATUS_CHAR.pitch;
  sprite(root, statusChar, { x: 0, y: row * rh, w: STATUS_CHAR.w, h: rh }, { x, y, w: STATUS_CHAR.w / 2, h: rh / 2 });
}

function renderStatus(root: HTMLElement, ui: ReturnType<typeof bindLayout>, unit: Readonly<UserUnitInfo>, m: UnitMstRow | undefined, pattern: readonly UnitExpPatternMst[]): void {
  const mid = (b: LayoutItem) => b.y + b.h / 2 - 8;
  const row = (frame: string, cap: number, value: string) => {
    const b = ui.box(frame);
    statusFrame(root, b);
    caption(root, cap, b.x + 6, mid(b));
    textLabel(root, { x: b.x + 52, y: mid(b), w: b.w - 60, h: 16 }, value, { size: 12, align: 'right' });
  };
  row('type_frame', CAPTION.type, unitTypeName(unit.unit_type_id));
  const maxLv = m?.max_lv ?? unit.unit_lvl;
  row('lv_frame', CAPTION.lv, `${unit.unit_lvl}/${maxLv}`);

  const up = ui.box('lvup_frame');
  statusFrame(root, up, 'up');
  caption(root, CAPTION.nextLv, up.x + 6, mid(up));
  const exp = expProgress(pattern, m?.exp_pattern_id ?? 0, unit.unit_lvl, maxLv, unit.total_exp);
  const gauge = { x: up.x + 54, y: up.y + up.h / 2 - 6.5, w: 106.5 * 0.85, h: 13 };
  img(root, barBase, gauge);
  const fill = el('div', { x: gauge.x, y: gauge.y, w: gauge.w * exp.ratio, h: gauge.h, overflow: 'hidden' }, root);
  img(fill, barGauge, { x: 0, y: 0, w: gauge.w, h: gauge.h });
  textLabel(root, { x: gauge.x + gauge.w + 2, y: mid(up), w: up.x + up.w - gauge.x - gauge.w - 8, h: 16 },
    exp.max ? 'MAX' : String(exp.next), { size: 11, align: 'right' });

  const s = unitStats(unit);
  const fmt = (l: { base: number; ext: number }) => (l.ext ? `${l.base}+${l.ext}` : String(l.base));
  row('hp_frame', CAPTION.hp, fmt(s.hp));
  row('atk_frame', CAPTION.atk, fmt(s.atk));
  row('def_frame', CAPTION.def, fmt(s.def));
  row('hel_frame', CAPTION.rec, fmt(s.rec));

  const cost = ui.box('cost_frame');
  statusFrame(root, cost);
  textLabel(root, { x: cost.x + 4, y: mid(cost), w: cost.w - 8, h: 16 }, `Cost ${m?.cost ?? ''}`, { size: 11, align: 'center' });
}

interface SkillTables {
  skills: Map<number, SkillRow>;
  leaders: Map<number, LeaderSkillRow>;
  extras: Map<number, ExtraSkillRow>;
}

function renderSkills(root: HTMLElement, ui: ReturnType<typeof bindLayout>, unit: Readonly<UserUnitInfo>, m: UnitMstRow | undefined, t: SkillTables): void {
  const panelBox = ui.box('leader_skill_label');
  const holder = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
  const ids: Record<BurstKind, number> = {
    bb: skillId(unit.bb_id, m?.skill_id ?? 0),
    sbb: skillId(unit.sbb_id, m?.extra_skill_id ?? 0),
    ubb: m?.ultimate_skill_id ?? 0,
  };
  const bursts = burstPages(ids);
  const es = t.extras.get(skillId(unit.extra_passive_skill_id, m?.extra_passive_skill_id ?? 0));
  // Page 0..n-1: LS + each burst; last page: Extra Skill (only when the unit has one).
  const pages = bursts.length + (es ? 1 : 0);
  let page = 0;

  const draw = () => {
    holder.replaceChildren();
    if (page === bursts.length && es) {
      const base = ui.box('add_extra_skill_base');
      img(holder, extraPanel, base);
      textLabel(holder, { ...ui.box('leader_skill_name'), y: base.y + 2 }, es.skill_name, { size: 11 });
      textLabel(holder, ui.box('add_extra_skill_desc'), es.description, { size: 9, wrap: true });
    } else {
      img(holder, skillPanel, panelBox);
      const ls = t.leaders.get(unit.leader_skill_id || m?.leader_skill_id || 0);
      textLabel(holder, ui.box('leader_skill_name'), ls?.name ?? 'None', { size: 11 });
      textLabel(holder, ui.box('leader_skill_desc'), ls?.description ?? '', { size: 9, wrap: true });
      const kind = bursts[page] ?? 'bb';
      if (kind !== 'bb') {
        const pill = ui.box('brave_burst_name');
        img(holder, kind === 'sbb' ? superLabel : ultimateLabel, { x: 0, y: pill.y + pill.h - 76, w: kind === 'sbb' ? 109.5 : 104, h: kind === 'sbb' ? 80 : 76 });
      }
      const bb = t.skills.get(ids[kind]);
      const lvl = kind === 'bb' ? unit.bb_lvl : kind === 'sbb' ? unit.sbb_lvl : 0;
      textLabel(holder, ui.box('brave_burst_name'), bb ? `${bb.skill_name}${lvl ? `  Lv${lvl}` : ''}` : 'None', { size: 11 });
      textLabel(holder, ui.box('brave_burst_desc'), bb?.description ?? '', { size: 9, wrap: true });
    }
  };
  draw();
  if (pages > 1) {
    const hit = el('div', { x: panelBox.x, y: panelBox.y, w: panelBox.w, h: panelBox.h, cursor: 'pointer' }, root);
    hit.setAttribute('role', 'button');
    hit.setAttribute('aria-label', 'Next skill page');
    hit.onclick = () => { page = (page + 1) % pages; draw(); };
  }
}

function renderEvolution(root: HTMLElement, a: LayoutItem, b: LayoutItem, path: number[], current: number, mst: Map<number, UnitMstRow>): void {
  // No original asset: drawn over the sphere frames (spheres are not implemented yet).
  if (path.length < 2) return;
  const size = Math.min(40, b.y + b.h - a.y - 12);
  const pitch = Math.min(48, (a.w + 100) / path.length);
  textLabel(root, { x: a.x + 2, y: a.y - 2, w: 120, h: 12 }, 'Evolution', { size: 9 });
  path.forEach((id, i) => {
    const m = mst.get(id);
    const icon = unitIcon(root, { x: a.x + 4 + i * pitch, y: a.y + 10, w: size, h: size }, {
      unitId: id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)),
    });
    icon.title = m?.unit_name ?? '';
    if (id === current) icon.style.outline = '1px solid #ff0';
  });
}
