Implemented step 11. Dungeon and Mission now use separate stack-router scenes with the existing Mistral layout and runtime-loaded art and CSVs. Home → Dungeon → Mission pushes onto the stack, and Back pops one screen while preserving scroll and selection. Both lists subscribe to `clearMissions`. No runtime dependencies were added.

Verified the phone-sized flow through legacy Battle and Result. AUTO won Basics of Battle, and Result OK returned to Mission with the **CLEAR** marker. A separate browser check confirmed that a store update preserved scroll and that clearing the dungeon unlocked the next row. [Screenshots](/Users/rsdf/code/bffffff/work/shots/phase0/step11) · [Review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step11.md)

Typecheck, 60 unit tests, 4 fixture tests, 6 wire tests against `127.0.0.1:9960`, and the production build passed. Typecheck and unit tests also passed with `keys.generated.ts` moved aside. The original file was restored and verified.

Battle and Result scene ports remain in step 12. Asset preloading and caching remain in step 13.