# Issue #19 unit detail (Claude)
- New: `webapp/src/screens/unitdetail/{assets,viewModel,scene}.ts`, `webapp/tests/unitdetail.test.ts` (added to `test:unit`).
- Wiring: `routes.ts` (`unitDetail`, `openUnitDetail` push), `main.ts`, tap in `screens/units/scene.ts` and `screens/summon/result.ts`.
- Spec: `work/re/UNIT_DETAIL_SPEC.md` (evidence + deviations).
- Gate: typecheck, test:unit (97 pass), build OK. Did not run with keys.generated.ts moved aside (coordinator).
- Shots: `work/shots/phase1/unitdetail/01..05` (home, units, detail, detail tap, back to list). Starter has no SBB/ES so 04 equals 03.
- Open: evolution row and name row placement are ours; type names hard-coded; summon-result tap not screenshot-tested.
