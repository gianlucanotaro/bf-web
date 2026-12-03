Implemented step 9. Home and Units now use stack-router scenes, shared widgets, and asset manifests. They retain the existing art and layout, loaded at runtime. Legacy `header()` and `footer()` adapters still work, and no runtime dependencies were added.

The header balances and unit count update in place through scene-scoped store subscriptions. Footer root navigation resets the stack, Units Back pops to Home, and returning to Units restores its scroll position.

**Verification passed:** typecheck, 60 unit tests, 4 fixture tests, 6 wire tests against `127.0.0.1:9960`, and the production build. Typecheck and all 60 unit tests also passed with the generated key file moved aside. The original file was restored and verified.

In Chromium, an injected store update redrew the balance and count without remounting or shifting the list. Back from Summon restored the scroll offset. The phone captures matched the step 8 Home and step 7 Units baselines on visual inspection. [Home](/Users/rsdf/code/bffffff/work/shots/phase0/step9/home.png) · [Units](/Users/rsdf/code/bffffff/work/shots/phase0/step9/units.png) · [Home after Back](/Users/rsdf/code/bffffff/work/shots/phase0/step9/home-back.png) · [Review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step9.md)

**Deferred:** asset preloading and caching remain in step 13. The remaining legacy screens stay on their scheduled ports.