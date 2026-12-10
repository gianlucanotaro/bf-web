# Achievements, Daily Tasks, Summoner's Journal, Merit shop (#37)

Server contract: `packet-generator/assets/net/achievement.kdl`, `summoner_journal.kdl`; handlers `Achievement*.cpp`, `DailyTask*.cpp`, `SummonerJournal.cpp`. Typed requests are registered in `scripts/api_manifest.json`.

## Menu (`screens/menu`)
Home's Menu button opens `layout_menu.csv` (tiles from `menu/menu_*_btn1/2`): Brave Pts & Rewards -> Daily Tasks, Record -> Achievements; the other tiles still open the "coming soon" page. The Summoner's Journal opens from a button on the Daily Tasks screen (the original shows it as a Home tile for new summoners).

## Daily Tasks (`screens/dailytask`, `services/tasks.ts`)
`DailyTaskUserInfo` returns three tasks (`times_completed / task_count`, `task_brave_pts`) and the prize list. `milestone_prize` rows are earned when the running TOTAL (`team.brave_points_total`) reaches `brave_points_cost` (claimed once); the others are bought with the SPENDABLE points (`team.current_brave_points`). `max_claim_count` 4294967295 = unlimited. `DailyTaskClaimReward` (`prize_id`) returns the new list; GetUserInfo brings the granted reward. The signal key is opaque (the server echoes it).

## Summoner's Journal (`screens/journal`)
`SummonerJournalInfo` -> tasks, rewards, milestone ladder, user tasks, points. A task shows Receive when its `claim_status` is 0 (the server's own convention: 0 = reward waiting), "In progress" when it is available but unfinished, locked otherwise; claimed tasks are absent from `user_tasks`. `SummonerJournalTaskRewards` (task ids) claims, `SummonerJournalMilestoneRewards` (no id on the wire) pays every ladder rung the points reached. All three answer with the same `SummonerJournalInfoResp`. The server retires the journal (`journal_flag` 0) once everything is claimed.

## Achievements (`screens/achievements`, `services/achievements.ts`)
- `GetAchievementInfo` mode 1 = subject list (+ `subjectMst`, user `subjects`), mode 2 = Merit shop (`tradeMst`, user `trades`). The Merit balance is `achievementInfo.id` (`user_info.achieve_point`).
- Subject state: `reward_received` 0 nothing, 1 claimable, 2 claimed; `state` 1 in progress / 2 condition met; `need_count` is the target, `progress` an int64 string. `AchievementRewardReceive` takes nodes `{category, cond_type, subject_id}`; Receive All sends one node whose `subject_id` is the comma list of the page (a live capture does the same).
- Category 3 holds the Dedicate (trade goods for Merit) buckets selected by `cond_type`: 4 Zel, 5 Karma, 6 Sphere rows (warehouse row ids), 8 Units. `AchievementDeliver` = node `{category 3, cond_type, subject_id of the bucket}` + goods `{amount, claimed_point, user_unit_ids, item_ids}`; the server recomputes the Merit (`claimed_point` is ignored) and enforces per-day caps (`defines.max_achieve_point_*_per_day`; Zel / Karma rates `zel_per_achieve_point`, `karma_per_achieve_point`).
- Merit shop: `AchievementTrade` nodes `{trade_id, count}`; `limit_count` minus the user's `count` is the stock; offers have `start_date`/`end_date`; `reward_info` is `type:target:quantity:...` (4 item, 5 material, 6 unit, 7 sphere).
- Rules and tests: `achievements/viewModel.ts`, `tests/achievements.test.ts`; live: `tests/achievements.wire.test.ts` (list, dedicate, receive) and `tests/items.wire.test.ts` (seeded Merit buys an offer: price charged, stock -1).

## Not done
Challenge Accept / timed achievements (`AchievementAccept`; this server tracks every counter unconditionally and sends state 1 / 2 only), the achievement detail page and filters, special (`spSubjects`) records, the Dedicate Merit estimate for units / spheres (the server computes it), the original per-category tab art.
