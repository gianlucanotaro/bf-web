Added [GitHub Actions CI](/Users/rsdf/code/bffffff/.github/workflows/webapp.yml) for pushes and pull requests. It runs `npm ci`, typecheck, and unit tests from `webapp/` on Node 22 without game data, keys, a game server, or project secrets.

Removed the unused legacy router entry points and Home footer wrapper after checking for callers. Retained `Session.refresh()` because the wire suite exercises expired-session handling through it.

- Clean temporary copy passed typecheck and all 76 unit tests.
- Prepared workspace passed typecheck, 76 unit tests, 11 fixture tests, 6 wire tests, and build.
- Captured and inspected seven [screenshots](/Users/rsdf/code/bffffff/work/shots/phase0/step17) using Chromium headless shell in single-process mode.

Verification ran locally. The command results and browser path are in the [step 17 review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step17.md).