Implemented the protocol, store policies, and single-flight services for #20–#23. Screens and UI were outside this change.

- **#20 Squad edit.** `edit()` submits DeckEdit and refreshes GetUserInfo. A fresh guest’s round trip confirmed the active deck change and removal of member slots.
- **#21 Units.** Typed fusion, evolution, sale, and favorites. Live tests confirmed that fusing Burny raised Vargas’s EXP and removed Burny, selling Sparky increased Zel, and the favorite toggle persisted. Fresh Vargas lacked the required level and material. A successful evolution replay verified the reply schema and snapshots. First-time material consumption remains untested.
- **#22 Friends and helpers.** Typed search, apply, incoming requests, accept, refuse, and delete. Two fresh guests exercised the flow, and MissionStart returned the selected friend’s helper ID.
- **#23 Gifts and login rewards.** Verified present listing, individual claims, claim-all, friend inbox claims, daily spin, and the same-day login campaign check. Friend gift sending and calendar rollover remain untested.

**Verification passed** with 101 unit, 11 fixture, and 12 wire tests against `127.0.0.1:9960`. Typecheck and unit tests also passed with the key file moved aside. The original file was restored, and the production build and browser smoke test passed.

[Detailed review](/Users/rsdf/code/bffffff/work/reviews/codex-phase1-services.md) · [Browser captures](/Users/rsdf/code/bffffff/work/shots/phase1/services)