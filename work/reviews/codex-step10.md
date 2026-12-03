Implemented step 10. Title and Create now use registered stack-router scenes with runtime asset manifests. The existing art and layout were preserved, and no runtime dependencies were added. The legacy factories were removed after both account paths passed.

Login and account creation use scene-scoped pending state and inline retry. A rapid second tap produced one CreateUser call. After an injected failure following the CreateUser acknowledgment, retry fetched the account again and reached Home. Successful login and creation both reset the router to Home.

All checks passed: typecheck, 60 unit tests, 4 fixture tests, 6 wire tests against `127.0.0.1:9960`, and the production build. Typecheck and unit tests also passed with `keys.generated.ts` moved aside. The original file was restored and verified.

Inspected the PNGs for both account paths. Fresh login reached Home as Tester, and Home stayed byte-identical after browser Back and Escape. Reloading the same profile went from Title directly to Home without mounting Create. [Screenshots](/Users/rsdf/code/bffffff/work/shots/phase0/step10) · [Review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step10.md)

Asset preloading and caching remain scheduled for step 13.