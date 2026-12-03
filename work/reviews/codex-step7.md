Implemented step 7. The router keeps scene factories and scroll positions on the stack. It mounts each scene into a private root behind a loading veil and commits only after mount and transition succeed. Failed navigation leaves the previous scene intact and retries the attempted operation. Superseded navigation aborts and disposes its root, cleanup callbacks, and asset leases. Browser Back and Escape share the same guard, and browser history is rearmed after a veto.

Legacy `go(screen)` now uses `replace`. No screens were ported and no runtime dependencies were added. The browser uses an immediate transition.

**Tests.** Nine router tests cover push and pop with selection and scroll restoration, root Back, async veto, replace and reset, failure and retry, rapid navigation, stale-root disposal, late lease release, transition failure, and browser Back and Escape.

**Verification.** Typecheck, 47 unit tests, 4 fixture tests, 6 wire tests against `127.0.0.1:9960`, and the production build passed. Typecheck and all 47 unit tests also passed with the generated key module moved aside. The original contents and file attributes were verified after restoration.

Inspected the browser captures through Home, Units, Quest, Battle, and Result. The Units Back button returned to a byte-identical Home capture. [Browser captures](/Users/rsdf/code/bffffff/work/shots/phase0/step7) · [Review notes and click sequences](/Users/rsdf/code/bffffff/work/reviews/codex-step7.md)