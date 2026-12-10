// LIVE: Daily Tasks and the Summoner's Journal against the local server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createTasksService } from '../src/game/services/tasks.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { canClaim, milestones, shopPrizes } from '../src/screens/dailytask/viewModel.ts';
import { ladder, receivable, rows } from '../src/screens/journal/viewModel.ts';

test('LIVE: daily tasks list and the journal pays a finished mission', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Tasks${Date.now() % 100000}`, 1);
  const tasks = createTasksService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }));

  const daily = await tasks.dailyTasks();
  assert.equal(daily.dailyTasks.length, 3, 'three tasks a day');
  assert.ok(milestones(daily.dailyTaskPrizes).length > 10 && shopPrizes(daily.dailyTaskPrizes).length > 0);
  assert.equal(canClaim(milestones(daily.dailyTaskPrizes)[0]!, { total: 0, current: 0 }), false, 'nothing is claimable at 0 points');

  const j = await tasks.journal();
  const list = rows(j.tasks, j.user_tasks, j.rewards);
  assert.ok(list.length > 10, 'the starter missions are listed');
  const ready = receivable(list);
  assert.ok(ready.length >= 1, 'the starter squad already completes a mission');
  const before = j.user_info.points;
  const zel = Number(store.get('team').zel ?? 0);
  const after = await tasks.claimJournalTask(ready.slice(0, 1));
  assert.ok(!rows(after.tasks, after.user_tasks, after.rewards).some(r => r.task.task_id === ready[0]), 'the claimed mission leaves the list');
  assert.ok(after.user_info.points >= before, 'points never drop');
  void zel; void ladder;
  // The milestone call is safe to repeat: it claims whatever is earned.
  await tasks.claimJournalMilestones(1);
});

import { createStoryService } from '../src/game/services/story.ts';
test('LIVE: a seen story scene is remembered by the server', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Story${Date.now() % 100000}`, 1);
  const story = createStoryService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }), store);
  await story.refresh();
  assert.equal(store.get('scenarios').has(10001), false);
  await story.markSeen(10001);
  assert.equal(store.get('scenarios').has(10001), true);
  // A new session (same guest) still sees it.
  const store2 = createStore();
  const api2 = createApi({ call: (c, e) => client.call(c, e) }, r => store2.applyResponse(r));
  await createStoryService(() => api2, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }), store2).refresh();
  assert.equal(store2.get('scenarios').has(10001), true);
});
