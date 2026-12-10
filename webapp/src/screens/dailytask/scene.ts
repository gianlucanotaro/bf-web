// Daily Tasks (layout_daily_task*.csv): today's three tasks with progress and the Brave Points they pay; the Brave Rewards list
// (milestones earned by the running total) and the Redeem Prizes list (bought with spendable points). Redeeming asks first.
import { music } from '../../audio/catalog.ts';
import type { DailyTaskUserInfoResp } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { TasksService } from '../../game/services/tasks.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { openJournal } from '../routes.ts';
import { canClaim, claimsLeft, milestones, nextMilestone, rewardLabel, shopPrizes, taskDone, UNLIMITED, type Points, type Prize, type Task } from './viewModel.ts';

type Tab = 'tasks' | 'rewards' | 'redeem';
const tab: { value: Tab } = { value: 'tasks' };

export function dailyTaskScene(store: Store, progression: HeaderProgression, tasks: TasksService): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Daily Tasks', () => void router.pop());
      let data: DailyTaskUserInfoResp | undefined;
      const points = (): Points => ({ total: Number(store.get('team').brave_points_total ?? 0), current: Number(store.get('team').current_brave_points ?? 0) });

      async function reload(): Promise<void> {
        try { data = await tasks.dailyTasks(); } catch (e) { console.warn('daily tasks', e); }
        render();
      }
      async function redeem(p: Prize): Promise<void> {
        if (!canClaim(p, points())) return;
        const cost = p.milestone_prize ? '' : ` for ${p.brave_points_cost} Brave Points`;
        if (!await confirmDialog(root, `Claim ${rewardLabel(p)}${cost}?`, { signal })) return;
        try { data = await tasks.redeemPrize(p.id); } catch (e) { console.warn('redeem', e); await alertDialog(root, 'The prize could not be claimed.', { signal }); }
        render();
      }

      function chip(parent: HTMLElement, x: number, w: number, t: Tab, label: string) {
        const b = el('div', { x, y: 158, w, h: 24 }, parent);
        Object.assign(b.style, { background: tab.value === t ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button');
        b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: 5, w, h: 14 }, label, { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => { tab.value = t; render(); };
      }

      function render(): void {
        body.replaceChildren();
        chip(body, 14, 92, 'tasks', 'Tasks'); chip(body, 114, 92, 'rewards', 'Brave Rewards'); chip(body, 214, 92, 'redeem', 'Redeem');
        const pts = points();
        artButton(body, { x: 14, y: 184, w: 90, h: 22 }, { text: "Journal" }, () => void openJournal(router)).el.setAttribute('aria-label', 'journal');
        textLabel(body, { x: 110, y: 188, w: 196, h: 14 }, `Brave Points ${pts.current}  ·  Total ${pts.total}`, { size: 10, align: 'right' });
        if (!data) { textLabel(body, { x: 20, y: 240, w: 280, h: 20 }, 'Loading…', { size: 12, align: 'center' }); return; }
        const top = 208, h = STAGE_H - 57 - top;
        if (tab.value === 'tasks') {
          textLabel(body, { x: 14, y: top, w: 292, h: 14 }, `Completing a task earns Brave Points. Daily bonus: ${data.dailyTaskBonuses.bonus_brave_points}`, { size: 9, wrap: true });
          scrollList(body, { x: 0, y: top + 22, w: 320, h: h - 22 }, [...data.dailyTasks] as Task[], (t, _i, box) => {
            const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
            img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
            textLabel(c, { x: 16, y: 8, w: 200, h: 16 }, t.title, { size: 12 });
            textLabel(c, { x: 16, y: 28, w: 230, h: 28 }, t.desc, { size: 9, wrap: true });
            textLabel(c, { x: 220, y: 8, w: 86, h: 16 }, `${Math.min(t.times_completed, t.task_count)}/${t.task_count}`, { size: 12, align: 'right', color: taskDone(t) ? '#9fe6a0' : '#fff' });
            textLabel(c, { x: 220, y: 52, w: 86, h: 14 }, `+${t.task_brave_pts} BP`, { size: 10, align: 'right', color: '#ffe080' });
            return c;
          }, { pitchY: 82, cellH: 82 });
        } else {
          const prizes = tab.value === 'rewards' ? milestones(data.dailyTaskPrizes as readonly Prize[]) : shopPrizes(data.dailyTaskPrizes as readonly Prize[]);
          const next = nextMilestone(data.dailyTaskPrizes as readonly Prize[], pts);
          if (tab.value === 'rewards' && next) textLabel(body, { x: 14, y: top, w: 292, h: 14 }, `${next.brave_points_cost - pts.total} more points to the next reward`, { size: 9 });
          scrollList(body, { x: 0, y: top + 18, w: 320, h: h - 18 }, prizes, (p, _i, box) => {
            const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
            img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
            textLabel(c, { x: 16, y: 8, w: 200, h: 16 }, rewardLabel(p), { size: 12 });
            textLabel(c, { x: 16, y: 28, w: 190, h: 28 }, p.desc.trim(), { size: 9, wrap: true });
            textLabel(c, { x: 16, y: 56, w: 200, h: 14 }, `${p.brave_points_cost} points${Number(p.max_claim_count) === UNLIMITED ? '' : ` · ${claimsLeft(p)} left`}`, { size: 9, color: '#ffe080' });
            const left = claimsLeft(p);
            if (left <= 0) textLabel(c, { x: 232, y: 28, w: 74, h: 16 }, 'Claimed', { size: 10, align: 'center', color: '#9fe6a0' });
            else {
              const b = artButton(c, { x: 236, y: 16, w: 70, h: 40 }, { text: p.milestone_prize ? 'Claim' : 'Redeem' }, () => redeem(p));
              b.el.setAttribute('aria-label', `claim ${p.id}`);
              b.setDisabled(!canClaim(p, pts));
            }
            return c;
          }, { pitchY: 82, cellH: 82 });
        }
      }
      render();
      void reload();
      onDispose(store.subscribe('team', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
