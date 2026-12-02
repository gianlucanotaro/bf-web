# Local server test log

## 2026-12-02 — first local boot (Mac, Docker, arm64 Debug build)
Build: `docker/build.sh` (first try with PARALLEL=6 was OOM-killed at 172/326; PARALLEL=2 succeeded, 157/157). Binary `gimuserverw` 953 MB (Debug).
Run: `DETACH=1 ASSETS=work/assets docker/run.sh` → listens on 127.0.0.1:9960.

Boot: all `deploy/mst` tables loaded (no missing-table abort); `unit_stat_basis` seeded with 2622 units. Only warnings: SummonerJournal — 28/45 missions have no progress source, 18 rewards are stand-ins (upstream data gaps, not ours).

| Test | Result |
|---|---|
| `tools/smoke_test.py` static content | PASS |
| `tools/smoke_test.py` MST download | PASS |
| `tools/smoke_test.py` by-name fallback | PASS |
| `tools/smoke_test.py` guest login / Initialize | FAIL — test is stale: it logs in without a device id, which the server now refuses by design (`AccountController.cpp:269`) |
| `tools/test_accounts.py` (11 checks: per-device accounts, token rotation, encrypted Initialize with valid/stale/wrong/missing token) | **11/11 PASS** |
| `tools/test_fair_summon.py` | ERROR — expects a `user_info` row the bare login flow does not create; not investigated further |
| `tools/test_transfer.py` | ERROR — reads the SQLite file from the host; same missing-row issue; not investigated further |

Next: install `build/bf-<ip>_9960.apk` (`scripts/build_client.sh <ip>:9960 --http`) on a phone on the same network, with the server started with `BIND=0.0.0.0` and `public_host` set to that address.
