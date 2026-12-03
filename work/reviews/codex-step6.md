Implemented step 6. The quest service now sends typed MissionStart and MissionEnd requests through the store, preserves mission serial, drop data, and deck selection, and passes typed rewards to Result. The battle engine rules are unchanged. No runtime dependencies were added.

**Wire evidence.** After a fresh guest cleared quest 1, the MissionEnd delta matched a separate GetUserInfo snapshot for unit count, zel, karma, EXP, level, inventory, and the clear marker. That comparison passed before the post-battle refresh was removed. Quest 10 charged energy from 15 to 12 on start. Repeated abandon calls shared one reconciliation and sent zero MissionEnd requests. Repeated loss completion sent one MissionEnd and left the quest uncleared.

**Verification.** Typecheck, 38 unit tests, 4 fixture tests, 6 wire tests, and the production build passed. Typecheck and unit tests also passed with the generated key module moved aside, and the original file was restored and verified.

Inspected the browser captures through AUTO, Result, and the CLEAR mark on Basics of Battle. [Battle](/Users/rsdf/code/bffffff/work/shots/phase0/step6/battle.png) · [Result](/Users/rsdf/code/bffffff/work/shots/phase0/step6/result.png) · [Quest CLEAR](/Users/rsdf/code/bffffff/work/shots/phase0/step6/quest-clear.png) · [Review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step6.md)

**Deferred.** No step 6 work remains. Stack navigation and the Battle and Result scene migration stay in their scheduled later steps.