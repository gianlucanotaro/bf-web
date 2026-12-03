Implemented step 1. The unit, fixture, and wire suites now have explicit npm scripts. All 32 original test names appear exactly once across the three suites, and all assertions were preserved. The changes are confined to tests, package scripts, and baseline artifacts. Existing dependencies and build scripts were preserved.

### Verification

| Command | Prepared workspace | With generated files absent |
|---|---:|---|
| `npm run typecheck` | Passed | Three `TS2307` errors for the existing imports of `keys.generated` in `src/net/client.ts` |
| `npm run test:unit` | 25 passed | 25 passed |
| `npm run test:fixtures` | 4 passed | 4 clean skips with missing-file messages, using an absent `BF_CONTENT` path |
| `npm run test:wire` | 3 passed against `http://127.0.0.1:9960` | |

The original `keys.generated.ts` and `public/data` entries were restored, with their inode, mode, and modification time verified. Step 2 will remove the typecheck dependency on generated transport metadata and replace the temporary in-memory module used by the device-storage test with metadata injection.

### Visual baseline

Captured [title](/Users/rsdf/code/bffffff/work/shots/phase0/step1/title.png), [create](/Users/rsdf/code/bffffff/work/shots/phase0/step1/create.png), [home](/Users/rsdf/code/bffffff/work/shots/phase0/step1/home.png), [units](/Users/rsdf/code/bffffff/work/shots/phase0/step1/units.png), [dungeon list](/Users/rsdf/code/bffffff/work/shots/phase0/step1/dungeon-list.png), [mission list](/Users/rsdf/code/bffffff/work/shots/phase0/step1/mission-list.png), [battle](/Users/rsdf/code/bffffff/work/shots/phase0/step1/battle.png), and [result](/Users/rsdf/code/bffffff/work/shots/phase0/step1/result.png). The installed Chrome aborted at startup, so `scripts/shot.mjs` used the cached Chromium headless shell. The exact click sequence and launch settings are in the [baseline notes](/Users/rsdf/code/bffffff/work/shots/phase0/step1/README.md).

### Test inventory before → after

Each group lists the original file and the destination suite. Test names are identical before and after.

**Unit · `net.test.ts` → `net.test.ts`**

- AES-128 FIPS-197 block encryption and decryption
- AES-ECB PKCS#7 round trips empty, aligned, and unaligned payloads
- device ID persists in injected storage across client instances

**Unit · `battle.test.ts` → `battle.test.ts`**

- element wheel: weak x1.5, resisted x0.5 (calcAttack/getElementRevise)
- hit parsing splits damage
- damage formula bounds: (ATK - DEF/3) x elem x rand(0.9,1.0) + ATK/rand(25..32)
- BB proc 1 params: ATK% adds to the ATK multiplier, damage% scales the result
- leader skill passives 1 and 2 (LeaderSkillMst)
- one unit at a time: act() acts once, enemy phase only after endPlayerPhase()
- BC orbs fill gauges (35% per check), burst spends the cost
- sparks: two units hitting the same target on the same frame get x1.5
- a full auto battle is won, a wiped party loses
- #1 empty waves are skipped at start and on wave transitions
- #2 a missing monster row is a BattleSetupError naming the group and monster
- #3 malformed numbers never reach the damage formula
- #3 buildParty drops a malformed burst instead of using NaN
- #4 a battle that starts decided emits an end event
- #6 each stat buff keeps its own duration
- #7 mixed leader passives keep their own element filters
- #8 enemy action counts: zero is valid, absent max defaults to min, bad ranges are rejected
- #9 exact burst cost and explicit zero drop checks
- #10 zel/karma slices use the original drop count
- #11 invalid frame and position strings fall back instead of NaN

**Unit · `cgg.test.ts` → `cgg.test.ts`**

- parseCgsManifest
- parseCgg handles trailing commas and CRLF

**Fixture · `cgg.test.ts` → `cgg.fixture.test.ts`**

- sample units parse with consistent frame references
- every unit cgg/cgs in the archive parses

**Fixture · `data.test.ts` → `data.fixture.test.ts`**

- unit table decodes with readable names
- mission and skill tables decode

**Wire · `net.test.ts` → `net.wire.test.ts`**

- live DLS decrypts SREE and reports a game host
- live guest login, account persistence, and Initialize session validation

**Wire · `battle.test.ts` → `battle.wire.test.ts`**

- LIVE: new player clears quest 1 with the engine and gets rewards