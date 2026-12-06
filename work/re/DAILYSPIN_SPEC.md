# Daily Spin / daily login wheel (issue #23)

Client scene `DailyLoginScene` (`layout_daily_login.csv`); art from the APK assets: `Daily-Login-Slot-Machine_BASE/WHEEL/TOP.png`, `Daily-Free-Spin_A/B.png`. Port: `webapp/src/screens/dailyspin/`.

- **Table**: `F_SG_DAILYLOGIN_REWARDS_MST` (`work/mst-dec/ni16xAsw.json`) = 192 rows, 32 groups x 6 spaces, reward id = (group-1)*6 + space + 1. The server pays from `deploy/archive/daily_login.json` (same data, `gme/common/DailySpin.cpp`, loaded at startup).
- **Wheel**: space 0 is drawn at the pointer (top), the rest clockwise at 60 degree steps (`setupSpinWheelRewards` @0xE52740). Landing on space s = rotate the wheel by -(turns*360 + s*60).
- **Flow**: Home opens the wheel once per session while `user_current_count < 1` (`isDailyLoginAvailable`); the Spin button sends `DailyLoginRequest`; the reply's `daily_login_rewards.id` is the won reward id, `team_info` carries Zel/Karma/gems; items/units ride in the usual sections.
- **10x prizes (user request)**: `scripts/gen_daily_spin.py --factor 10` rewrites BOTH the server's `daily_login.json` and `webapp/public/daily_login.json` from `work/daily_login.original.json` (the untouched copy), clamping to the server's caps (gem 9999, ticket 99, zel/karma 99,999,999). The server must be restarted to reload the table. Re-run with `--factor 1` to restore the original amounts.
- **Not done**: the original's spin sound/animation extras, the treasure chest, the guaranteed-gem notice variant (`main_window_gem_notice`), the rarity indicator.
