// Memoirs: the story replay gallery. Browse the category tree, tap a scene to play it (it is reported as seen the first time).
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { allScenes, childrenOf, pathTo, scenesOf, type Category, type Scenario } from './viewModel.ts';

// The router re-creates a popped-to scene from its factory, so the current category lives outside it.
const where: { category: number } = { category: 0 };

export function memoirsScene(store: Store, progression: HeaderProgression, play: (router: Router, scene: Scenario) => void): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [cats, scenes] = await Promise.all([loadTable<Category>('F_SCENARIO_CATEGORY_MST', 'ScenarioCategoryMst'), loadTable<Scenario>('F_SCENARIO_MST', 'ScenarioMst')]);
      signal.throwIfAborted();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Memoirs', () => { if (where.category !== 0) { where.category = pathTo(cats, where.category).at(-2)?.id ?? 0; render(); } else void router.pop(); });
      type Row = { kind: 'cat'; cat: Category } | { kind: 'scene'; scene: Scenario };
      function render(): void {
        body.replaceChildren();
        const trail = pathTo(cats, where.category).map(c => c.name).join(' › ');
        textLabel(body, { x: 14, y: 160, w: 292, h: 14 }, trail || 'All memoirs', { size: 10, color: '#ffe080' });
        const seen = store.get('scenarios');
        const rows: Row[] = [...childrenOf(cats, where.category).map(cat => ({ kind: 'cat' as const, cat })), ...scenesOf(scenes, where.category).map(scene => ({ kind: 'scene' as const, scene }))];
        if (!rows.length) textLabel(body, { x: 20, y: 260, w: 280, h: 30 }, 'Nothing here.', { size: 12, align: 'center' });
        scrollList(body, { x: 0, y: 182, w: 320, h: STAGE_H - 57 - 182 }, rows, (r, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
          c.className = 'btn';
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
          if (r.kind === 'cat') {
            const all = allScenes(cats, scenes, r.cat.id);
            const done = all.filter(s => seen.has(s.id)).length;
            textLabel(c, { x: 16, y: 10, w: 250, h: 16 }, r.cat.name, { size: 12 });
            textLabel(c, { x: 16, y: 30, w: 250, h: 30 }, r.cat.description, { size: 9, wrap: true });
            textLabel(c, { x: 220, y: 52, w: 86, h: 14 }, `${done}/${all.length} seen`, { size: 9, align: 'right', color: '#ffe080' });
            c.setAttribute('aria-label', `category ${r.cat.id}`);
            c.onclick = () => { where.category = r.cat.id; render(); };
          } else {
            textLabel(c, { x: 16, y: 10, w: 250, h: 16 }, r.scene.title, { size: 12 });
            textLabel(c, { x: 16, y: 30, w: 250, h: 30 }, r.scene.description, { size: 9, wrap: true });
            textLabel(c, { x: 236, y: 52, w: 70, h: 14 }, seen.has(r.scene.id) ? 'Seen' : 'New', { size: 9, align: 'right', color: seen.has(r.scene.id) ? '#9fe6a0' : '#ffe060' });
            c.setAttribute('aria-label', `scene ${r.scene.id}`);
            c.onclick = () => play(router, r.scene);
          }
          return c;
        }, { pitchY: 82, cellH: 82 });
      }
      render();
      onDispose(store.subscribe('scenarios', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
