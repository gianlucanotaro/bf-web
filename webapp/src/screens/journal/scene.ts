// Summoner's Journal (layout_summoner_journal_top.csv): the starter missions with their rewards and a points ladder on top.
// Receive claims a finished mission (SummonerJournalTaskRewards, then the ladder pays what the new points earned with
// SummonerJournalMilestoneRewards). The journal retires itself once everything is claimed.
import { music } from '../../audio/catalog.ts';
import type { SummonerJournalInfoResp } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { TasksService } from '../../game/services/tasks.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { ladder, receivable, rows, type MilestoneMst, type RewardMst, type TaskMst, type UserTask } from './viewModel.ts';

export function journalScene(store: Store, progression: HeaderProgression, tasks: TasksService): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, "Summoner's Journal", () => void router.pop());
      let data: SummonerJournalInfoResp | undefined;

      async function load(): Promise<void> {
        try { data = await tasks.journal(); } catch (e) { console.warn('journal', e); }
        render();
      }
      async function claim(ids: readonly string[]): Promise<void> {
        if (!ids.length) return;
        try {
          data = await tasks.claimJournalTask(ids);
          data = await tasks.claimJournalMilestones(ids.length); // rungs the new points reached
        } catch (e) {
          console.warn('journal claim', e);
          await alertDialog(root, 'The reward could not be claimed.', { signal });
        }
        render();
      }

      function render(): void {
        body.replaceChildren();
        if (!data) { textLabel(body, { x: 20, y: 240, w: 280, h: 20 }, 'Loading…', { size: 12, align: 'center' }); return; }
        const points = data.user_info.points;
        const l = ladder(data.milestones as readonly MilestoneMst[], points);
        textLabel(body, { x: 14, y: 156, w: 292, h: 16 }, `Journal points ${points}`, { size: 13, align: 'center' });
        // The ladder: one pip per rung, filled once reached.
        const bar = el('div', { x: 20, y: 178, w: 280, h: 40 }, body);
        l.sorted.forEach((m, i) => {
          const x = l.sorted.length > 1 ? (i / (l.sorted.length - 1)) * 250 : 125;
          const reached = m.points <= points;
          const pip = el('div', { x, y: 0, w: 30, h: 22 }, bar);
          Object.assign(pip.style, { border: '1px solid #c9a44a', borderRadius: '4px', background: reached ? 'rgba(230,190,80,.9)' : 'rgba(0,0,0,.6)', boxSizing: 'border-box' });
          textLabel(pip, { x: 0, y: 4, w: 30, h: 14 }, String(m.points), { size: 8, align: 'center', color: reached ? '#222' : '#fff' }).el.style.pointerEvents = 'none';
          textLabel(bar, { x: x - 12, y: 24, w: 54, h: 12 }, m.message.replace(/^\d+x /, ''), { size: 7, align: 'center' });
        });
        const list = rows(data.tasks as readonly TaskMst[], data.user_tasks as readonly UserTask[], data.rewards as readonly RewardMst[]);
        if (!list.length) textLabel(body, { x: 20, y: 280, w: 280, h: 40 }, 'Every mission is complete. The journal has served its purpose.', { size: 11, align: 'center', wrap: true });
        const ready = receivable(list);
        const all = artButton(body, { x: 214, y: 222, w: 92, h: 26 }, { text: `Claim all (${ready.length})` }, () => claim(ready));
        all.el.setAttribute('aria-label', 'claim all');
        all.setDisabled(!ready.length);
        scrollList(body, { x: 0, y: 254, w: 320, h: STAGE_H - 57 - 254 }, list, (r, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
          textLabel(c, { x: 16, y: 8, w: 200, h: 16 }, r.task.name, { size: 12 });
          textLabel(c, { x: 220, y: 8, w: 86, h: 16 }, `${r.state === 'receive' ? r.task.value : r.progress}/${r.task.value}`, { size: 11, align: 'right', color: r.state === 'receive' ? '#9fe6a0' : '#fff' });
          textLabel(c, { x: 16, y: 28, w: 210, h: 28 }, r.task.instructions, { size: 9, wrap: true });
          textLabel(c, { x: 16, y: 58, w: 210, h: 12 }, r.reward ? `Reward: ${r.reward.message}` : '', { size: 9, color: '#ffe080' });
          if (r.state === 'receive') artButton(c, { x: 236, y: 28, w: 70, h: 34 }, { text: 'Receive' }, () => claim([r.task.task_id])).el.setAttribute('aria-label', `receive ${r.task.task_id}`);
          else textLabel(c, { x: 232, y: 36, w: 74, h: 14 }, r.state === 'locked' ? 'Locked' : 'In progress', { size: 9, align: 'center', color: '#c8b88a' });
          return c;
        }, { pitchY: 82, cellH: 82 });
      }
      render();
      void load();
      onDispose(store.subscribe('team', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
