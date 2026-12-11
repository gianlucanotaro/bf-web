# Classic Arena

Classic Arena is asynchronous PvP. A server supplies a saved defense squad and the attacker’s client plays both sides on AI. The server settles the reported outcome, owns Arena Battle Points (ABP), and pays rewards. Issue #39 covers this mode. Challenge Arena, Vortex Arena and Colosseum have separate battle protocols.

Sources are the [Arena packet schema](../server-src/bf-private-server/server/packet-generator/assets/net/arena.kdl), the [Arena handler](../server-src/bf-private-server/server/gimuserver/gme/handlers/Arena.cpp), [server rules](../server-src/bf-private-server/server/gimuserver/gme/common/Arena.cpp), and the [server RE notes](../server-src/bf-private-server/server/docs/features/ARENA_SPEC.md). The notes’ stage 1 describes proposed handlers. The implementation details below follow the current handlers. Native symbol addresses refer to v2.19.6 arm64 [libgame.so](../extracted/lib/arm64-v8a/libgame.so), inspected via `/tmp/libgame.dis`. No original production Arena server response is available in that evidence.

## Request flow

| Request and group | Native scene and purpose | Local server reply |
| --- | --- | --- |
| ArenaInfo `oim9TU1D` | Home routes to ArenaInfoConnectScene (1800) when the Arena hub is enabled. The hub (1801) links to Classic Arena via feature gate 5. | Syncs orb regeneration and returns standing `8jBJ7uKR`, team/HUD `fEi17cnx` and the Colosseum hub sections listed below. |
| ArenaStart `zu6ifpy0` | ArenaTopConnectScene (400) after the Rank 0 tutorial. The ordinary lobby (401) refreshes via GetUserInfo. | Ensures the standing exists and returns `8jBJ7uKR`. New accounts already start at Rank 1, Rookie, with 0 ABP. |
| ArenaMatching `82ztj6Iy` | Fight opens the offer (402) after deck cost, capacity and orb checks. Search Again sends another Matching. | Returns one `fQ3XImM2` offer and records its opponent ID. This stage is free. |
| ArenaBattleStart `7f1rg92L` | Accept the current offer via scene 408 and then enter battle 404. | Validates the offer, retires any previous open battle, spends one orb and snapshots both sides. Returns `9NX83YVe`, `fEi17cnx` and `89ausgc4`. |
| ArenaBattleRestart `NPyXDgV9` | Scene 408 in restart mode. Its normal entry point in v2.19.6 remains uncertain. | Replays the latest open battle snapshots, including the attacking party in `5K5wsBoL`, with the same ID and no extra orb charge. Restarts a fight from its opening state. With no open battle the server refuses. |
| ArenaBattleEnd `oQNtKU51` | Scene 405 submits the completed fight; 406 displays the result and 407 walks the rank rewards. Scene 409 is an optional friend-request prompt. | Settles the owned battle once and returns `yTEvm85f`, `okd0y3Ir`, `8jBJ7uKR`, `PQ56vbkI`, `fEi17cnx` and optionally `h23iRjGN`. A retry returns the cached settlement and current badges. |
| ArenaRetire `eyg8sA32` | Boot recovery after an interrupted Arena fight flagged by SaveData. | Settles an open battle as a loss. Unknown or settled IDs can be acknowledged without a mutation. The response is `8jBJ7uKR` or an empty acknowledgement. |
| ArenaFriendList `xkd9H50w` | Rankings scene 410 opens Total and Friends tabs from one response. The native client constructs the self row from standing and local team/leader info. | Full list `BYaF62TE`. The current server sends type 0 for global top 50 and type 1 for up to 100 friends. Both use the player’s sandbox pool, exclude the caller from Total, and order by descending ABP then user ID. Positions are one-based within each list. The native meaning of the two numeric types is unverified by the server notes. |
| ShopUse `xe8tiSf4`, action type 4 | If the balance is too low to fight, the lobby offers a full orb refill or invokes the gem shop. | The handler uses the server price and wallet. A successful refill returns the full orb balance in `fEi17cnx` and clears the regeneration clock. |

The server looks for real players with decks in the same pool within `max(1000, floor(ABP / 4))` ABP, excludes self and gives the last offer lower priority. If none qualify, it uses an NPC fallback scaled to the attacker’s level. The defense deck is read again at accept time. Its preview can therefore differ from the actual battle if the defender edits their party. The server selects the saved `arena_deck_num`, with the active normal deck as a fallback if empty. An offer is consumed on a successful start. If the response is lost after start, Restart is the recovery request for the already-open battle.

## Battle simulation, timeout and points

- **Client simulation.** `ArenaBattleScene::initBattle` at `0x145615c` seeds the battle RNG locally. The client builds the rival via `RivalParty::entry` at `0x10d28dc` from the NPC-format snapshots and builds its own side from the saved local deck on first entry. On Restart, the attacker side uses the stored snapshot too. The client runs combat, gauges, passive skills, targeting and actions for both parties. The server does not issue individual turn commands.
- **AI.** `PlayerUnit::checkCmdInput` at `0x115b9e0` hands Arena units to `BattleUnit::autoCmdInput` at `0x10fd7d0`. Both sides run AI by `UnitMst.ai_id` (`i74vGUFa`), looked up by `setAiTargetList` at `0x10fd940`. Evaluate the matching AI’s rows in priority order, using the conditions, chosen target pool, search term and action chance. The target offer’s leader thumbnail does not determine the squad AI. A `skill:0` self condition requires BB or SBB readiness. A passing `skill` action picks SBB if ready, otherwise BB, and the burst determines its own targets. A missing AI row falls back to a normal attack. The original recovered patterns include random attacks, low-HP or high-ATK targeting, buffs, and healing at different ally HP thresholds. Gauge readiness alone does not guarantee a cast. The server sends historical rows 100–160 and uses row set 100 as a stand-in for requested IDs missing from its archive. `AIMstResponse::readParam` at `0x13caae8` replaces the active AI list when a new list arrives, so mission AI is independent of the Arena rows. [AI archive builder](../server-src/bf-private-server/server/scripts/gen_arena_unit_ai.py)
- **Turn and time limit.** The two sides take turns. The Classic Arena end path uses party survival, surrender, or a battle timer. No fixed numbered-turn cutoff was found on that path. `ArenaBattleManager::initializeChild` at `0x1056f8c` sets its internal counter to `60 × DefineMst.arena_battle_time_limit`, or 3600 when the define is zero. `updateChild` at `0x105b688` displays the counter divided by 60, then subtracts the director’s update delta and truncates back to an integer. With the shipped define 99 this is a nominal 99-second display at 60 updates per second. It is an update-driven timer. `isTimeUp` at `0x105c100` tests for a counter below 1. `changeTurn` at `0x105b90c` records the last surviving-unit counts. The server does not enforce a turn count or simulate the timer.
- **Outcome.** Defeating the opposing party wins, losing the attacking party or giving up loses. Classic timeout judgment at `0x105bb58` compares the number of units with positive HP, then the sum of their raw remaining HP, then the parties’ `getTotalDamage()` counters. The attacker wins an exact tie. This is a binary result, sent as `"1"` or `"0"`.
- **ABP and rewards.** The original rank formula is unavailable. The client displays server-supplied before and after points and ranks. The private server awards a win `clamp(100 + trunc((defenderABP - attackerABP) / 50), 50, 300)` ABP and `100 × max(afterRank, 1)` Karma. Losses add zero ABP and Karma. It takes the greatest unlocked rank threshold, with no rank demotion, and pays the first crossing of each rank. Gems enter the wallet and item rewards enter the Present Box. The local server sets event bonus points and the post-battle friend prompt to zero, echoes submitted campaign settings and returns rule ID 0. On player defense it counts entries, wins and streaks without changing the defender’s ABP. A win advances daily task `AV`; battle-log fields can also advance daily Challenges. The server accepts the client’s result and clamps selected archive counters. It applies settlement and reward changes transactionally.

## Orb and Brave Coin shortage

`ArenaTopScene::touchBegan` at `0x147b2fc` reads `getFightPoint`, `getBraveCoin` and `getFightPointHealCnt`. With one or more orbs it proceeds to Matching regardless of the gem balance. With zero orbs, compare `UserTeamInfo.brave_coin` (the gem wallet used by this client) with `DefineMst.fight_point_heal_count`. A sufficient balance offers a full refill with confirmation. A short balance offers the gem purchase scene. `confirmAnswerYes` at `0x147bc80` branches to ShopUse type 4 or ShopBuyCoinScene.

An orb is charged only at accepted BattleStart. The local server rejects an empty balance with “You have no Arena Orbs left.” It restores orbs over time using `recover_time_fight` (3600 seconds in the documented defaults) and reports seconds to the next orb in `fight_rest_timer`, zero at full capacity. The original timer-field semantics have not been confirmed independently. Refresh ArenaInfo when the timer expires. The current server supports a zero-price full refill and checks capacity and funds before applying it.

## Wire fields

Hex-like labels below are case-sensitive wire keys. Request fields generated by the native Arena code are strings, including decimal counters and 0/1 flags. The API codec normalizes KDL numeric response fields to numbers. The nested NPC snapshots remain JSON strings, and battle IDs are integers in Start/Restart but strings in End.

### Request groups

| Group | Fields |
| --- | --- |
| `IKqx1Cn9` | Shared login row, see below. Present on all calls. |
| `6FrKacq7` | Native shared signal-key row, `Kn51uR4Y` contains the session’s signal key. |
| `KeC10fuL` | Native shared MST version manifest. Rows are `moWQ30GH` table name, `d2RFtP8T` cached version, `H6k1LIxC` file count and `5kbnkTp0` record count. The shared KDL also declares `e3QNsuZ8` description. |
| `60subGk3` | Native operation header used by BattleStart, BattleRestart, BattleEnd and Retire. `EfbZ7mh9` is the literal string `"1"`. The local handlers ignore it. |
| `fq2C03jh` | Matching and BattleStart deck row. `Z0Y4RoD7` selected Arena deck index (0–9); `ciDqCjAF` campaign bonus type; `59b1eE6N` campaign parameter. The server reads the stored deck selection and saves the campaign fields at BattleStart. |
| `9NX83YVe` | BattleStart’s accepted-offer row. `h7eY3sAK` opponent ID from the last offer; `Z7PXoxc2` random rule toggle (0/1, ignored locally). |
| `rj5fgJh0` | Native BattleStart drop-display options. `t5R47iwj` drop display configuration, ignored locally. |
| `yTEvm85f` | BattleEnd telemetry row (below). Retire supplies just the battle ID in this group. |
| `32ibWjFG` | ShopUse action row. `60IsqxDt` action 4; `03UGMHxF` quoted gem cost (server recalculates); `5gXxT7LZ` extension count (0); `rA9jDCP5` stamp ID (0 for refill). Generic ShopUse KDL also lists `edy7fq3L` owned unit target and `9i2xhMaJ` summoner sex, used by other actions. |

`LoginInfoReq` keys are `iN7buP2h` Gumi account ID, `iN7buP1i` Gumi session token, `h7eY3sAK` game player ID, `B5JQyV8j` handle, `90LWtVUN` contact ID, `nrg19RGe` device/model change count, `iN7buP0j` device name, `DFY3k6qp` OS, `j2lk52Be` build platform, `Ma5GnU0H` device ID, `h7LYasNK` language, `hceYTcAK` country, `9yVsu21R` scene-intro list, `N4XVE1uA` scenario marker, `9sQM2XcN` tutorial chapter and `sv6BEI8X` tutorial completed. The shared schema labels `fKSzGDFb`, `7oV00FeR`, `aXf114Oz`, `236dItKo` as pointer name, first-description MST request, notice MST list request and minfo. Their detailed meanings and `37d2Hi5p` are unresolved. The typed Arena service supplies the identity and BfClient attaches credentials.

### BattleEnd request telemetry

The field order and getter names come from `ArenaBattleEndRequest::createBody` at `0x139e898`. The typed API includes the fields the server persists or evaluates for daily Challenges. [Daily Challenges reader](../server-src/bf-private-server/server/gimuserver/gme/common/DailyChallenges.cpp)

| Key | Meaning |
| --- | --- |
| `xL0p2MkY`, `3pAQY5KW` | Server battle ID and outcome (1 win, 0 loss). |
| `hoG2ieT5`, `6PLsn8xo` | BC and HC pickups. |
| `5NRJQ1LU`, `XP06YWdT` | Highest turn damage and highest turn spark count. |
| `U8uZLA34`, `rZQJF5G9` | Spark count and BattleLog skill-use count. |
| `mFID53JZ`, `sQ2aMk8B` | Defeated unit count and comma-separated defeated unit master IDs. |
| `G8EebW0o`, `x3ZgJS9W`, `s92RgSwp` | All-knockdown, timeout and perfect-win flags. The server checks perfect on a win. |
| `XRoD9Hg7`, `GRCVD1i8`, `Uy15wSJd`, `EfwspXXo` | All burst knockdowns and separate BB, SBB, UBB KOs. The last is identified by the server challenge audit. |
| `w6IiLvN8`, `xFH5i4o8` | Multi-kill count and max multi-kill count. |
| `hI68VzHu`, `F32xJzsH`, `Wnc6A31E` | Total damage, healing and overkill attacks. |
| `Ljg1nUro`, `tZtlrUHI`, `IWh5sCSm`, `yY8snrWG`, `hnWoR2fE` | ArenaBattleLog max-HP count, max skill gauge count, weak-element kills, skill uses and extra skill uses. |
| `gpDCY81t` | Comma pair of last-turn player and rival survivor counts. |
| `WDYR11jJ`, `chy3HnIm`, `rIT7NvJ2`, `V2Tb2CCj` | Player HP, rival HP, player BB gauge, rival BB gauge remainder summaries. |

### Arena response rows

| Group | Fields |
| --- | --- |
| `8jBJ7uKR` standing | `h7eY3sAK` player ID; `JmFn3g9t` current rank ID; `U4pMNjy0` ABP; `69vnphig` attacks entered; `8CEu9Kcm` attack wins; `20iEWRCV` defense entries; `0rAkzg7L` defense wins; `8uJ1XGwx` highest rank ID; `2rqxaZ6K` overall position (1 + number of higher scores locally); `xL0p2MkY` battle ID slot, empty in the current server standings. |
| `fQ3XImM2` offer | `h7eY3sAK` opponent ID; `B5JQyV8j` name; `D9wXQI2V` team level; `JmFn3g9t` rank ID; `pn16CNah` leader unit master ID; `69vnphig`, `8CEu9Kcm`, `20iEWRCV`, `0rAkzg7L` opponent attack/defense entries and wins as in standing; `U4pMNjy0` ABP; `98WfKiyA` friend ID (unused, empty locally); `2pAyFjmZ` alternate leader appearance index (0 default). |
| `9NX83YVe` battle opponent | `h7eY3sAK` opponent ID; `xL0p2MkY` battle ID; `INT1K9Pf` team JSON; `nZc1Ip3N` party JSON; `U42YcFNu` unit JSON; `bM7RLu5K` friend message; `IvuccUuD` extra rule ID (0 locally). |
| `5K5wsBoL` attacker restart snapshot | `nZc1Ip3N` own party JSON; `U42YcFNu` own unit JSON. Same formats as the opponent. |
| `89ausgc4` AI list | `4eEVw5hL` AI ID; `yu18xScw` priority; `q7Nit8JW` encoded conditions; `4xctV8gF` target pool; `VBj9u0ot` target search term; `Hhgi79M1` action command; `ug9xV4Fz` probability percent; `L8PCsu0K` server schema label, unused by the native reader. |
| `yTEvm85f` result | `xL0p2MkY` settled ID; `3pAQY5KW` outcome; `s07yWuZR` / `C1w4H62i` before/after rank IDs; `jPoM1UV8` / `TJ9cQ8AY` before/after ABP; `HTVh8a65` earned Karma; `Sx5H0Ikn` friend prompt flag; `tvWWL9wI` event bonus ABP; `ciDqCjAF` / `59b1eE6N` echoed campaign settings; `69vnphig` resulting attack entry count. |
| `okd0y3Ir` rewards | One row per rank crossed, ascending, and empty without a rank change. `1ef7JNSC` awarded gems; `4T0Q2Bh5` comma-separated `itemId:quantity`; `ZBwx5ct3` first-time flag. No separate claim call for these rank-up rewards. |
| `BYaF62TE` ranking | `h7eY3sAK` player ID; `B5JQyV8j` name; `2Fh3J7ng` team level (different from the offer); `pn16CNah` leader master ID; `4A6LzBxr` leader level; `JmFn3g9t` rank ID; `U4pMNjy0` ABP; `69vnphig`, `8CEu9Kcm`, `20iEWRCV`, `0rAkzg7L` attack/defense entries and wins; `NH65Wj0f` tab type; `2pAyFjmZ` leader appearance; `2rqxaZ6K` position. Native reader also handles `jkldTrhL` Episode 3 flag, `9i2xhMaJ` summoner sex, `iNy0ZU5M` element, `btZizNep` hair and `RVVgyuor` arm. |
| `PQ56vbkI` archive | Keys below. |
| `fEi17cnx` team/HUD | Shared team keys below. |
| `h23iRjGN` badges | Object with `dUujjBBK` encoded achievement-badge counts. On a replay the server refreshes this object. |

The native standing, offer, enemy, result and archive readers assign shared objects from a row. Their nonempty envelopes carry one row. Ranks are bootstrap data under `6kWq78zx`. `ArenaRankMst` keys are `JmFn3g9t` ID, `rGm09bav` name, `w0aTd94Y` / `1U3eBCyY` inclusive ABP bounds, `IkmC8gG2` reward type (1 gems, 2 items), `empaR60j` reward `target:count`, and `N4XVE1uA` scenario ID. The Arena-related defines are `tzCfGX83` max rank, `sy9G24Su` refill price, `0BPn68DG` orb recovery interval, `YR4HI56k` battle timer setting, `yFRYDj67` required clear mission (0 means none), and `6W4PdoJY` tutorial NPC configuration.

### Snapshot contents

- **Team object:** `P_USER_ID` opponent ID, `P_FRIEND_MESSAGE` profile message, `P_LV` team level and `P_GUILD_ID` guild ID.
- **Party array:** `P_USER_UNIT_ID` joins to the unit array; `P_MEMBER_TYPE` is 0 for leader; `P_DISPORDER` is the display slot.
- **Unit array:** `P_USER_UNIT_ID` owned instance, `P_UNIT_ID` unit master, `P_UNIT_TYPE_ID` growth type, `P_LV` level. For each of HP, ATK, DEF and HEL (REC), `P_*` is base, `P_ADD_*` is imp enhancement and `P_EXT_*` is extra stat (locally includes limit-over bonuses). `P_SKILL_ID` / `P_SKILL_LV` are BB, `P_EXTRA_SKILL_ID` / `P_EXTRA_SKILL_LV` are SBB. `P_EXTRA_PASSIVE_SKILL_ID` / `P_EXTRA_PASSIVE_SKILL_ID2` are extra passives. `P_EQP_ITEM_ID` / `P_EQP_ITEM_ID2` are spheres, `P_IMG_TYPE` is alternate appearance, `P_FE_INFO` is Omni enhancement picks and `P_OMNI_LV` is Omni level. Snapshot values are strings. The native client looks up leader skill and AI using the unit master. A unit whose master is absent cannot be instantiated.

### Archive, team and hub shared rows

**Archive `PQ56vbkI`.** `h7eY3sAK` owner; `mFID53JZ` lifetime defeated units; `7sXWfE8j` current attack win streak; `KuZ6k5Vp` / `72sMkn1N` best attack/defense streaks; `0p8BtREA` / `R7eJ1Tfv` best turn damage and sparks; `8bAdgn37` / `I5Uin24C` total BC/HC. Element defeat totals in fire/water/earth/thunder/light/dark order are `nRms5i9J`, `Cvp53GKJ`, `Df6g3CNv`, `Ff6g3CNv`, `3EmVG6Ts`, `3uUIPEj5`. Rarity 1 through 8 defeat totals are `uXrLT17C`, `8dzSxWA2`, `8TL5Zmuw`, `0XocvSM2`, `Ivk81jQh`, `7Su2qZFv`, `mCDR82iQ`, `u9d8ye9H`. `Gj4zJIB3`, `Z0X7BVdF`, `J7u8prxX`, `Ut8sN0oM` count all-knockdown wins, timeout wins, perfect wins and BB knockdowns. `T57M1AvV`, `hI68VzHu`, `F32xJzsH`, `Wnc6A31E`, `kHbYZ9w1`, `4vx39EIB` are lifetime ABP earned, damage, healing, overkills, sparks and skill uses. The current Arena handler populates the owner and the first group through BC/HC totals. See [user KDL](../server-src/bf-private-server/server/packet-generator/assets/net/user.kdl) for the shared trophy schema.

**Team `fEi17cnx`.** Arena uses `YS2JG9no` orbs, `9m5FWR8q` maximum orbs, `jp9s8IyY` next-orb timer, `gKNfIZiA` Arena deck, `Z0Y4RoD7` active normal deck, `QYP4kId9` deck cost cap, `03UGMHxF` gem wallet and `HTVh8a65` Karma wallet. Capacity and other HUD keys are `h7eY3sAK` user ID, `D9wXQI2V` level, `d96tuT2E` XP, `YnM14RIP` max energy, `0P9X1YHs` energy, `f0IY4nj8` time to full energy, `ouXxIY63` unit capacity, `Px1X7fcd` added unit capacity, `5pjoGBC4` item capacity, `iI7Wj6pM` added item capacity, `TwqMChon` reinforcement deck, `3u41PhR2` friend capacity, `2rR5s6wn` added friend capacity, `J3stQ7jd` friend points, `Najhr8m6` Zel, `bM7RLu5K` friend message, `s2WnRw9N` wanted gift, `EfinBo65` presents, `qVBx7g2c` friend approvals, `1RQT92uE` gifts received, `lKuj3Ier` Colosseum tickets, `9r3aLmaB` summon tickets, `bya9a67k` lifetime Brave Points, `22rqpZTo` current Brave Points, `KAZmxkgy` Rainbow Coins, `s3uU4Lgb` slot game flag, `3a8b9D8i` completed task count, `7qncTHUJ` inbox message count, `Qo9doUsp` mystery-box count, `d37CaiX1` / `92uj7oXB` paid/free gems, and `gEX30r1b` equipment capacity. The KDL leaves `V0yJS7vZ`, `32HCWt51`, `kW5QuUz7`, `3w6YDS4z`, `JmFn3g9t`, `AKP8t3xK`, `Nou5bCmm`, `38d7D18b` and `D38bda8B` as unknown or unused in this row.

**Colosseum hub sections on ArenaInfo.** These ride alongside Arena standing and the team HUD. [Colosseum KDL](../server-src/bf-private-server/server/packet-generator/assets/net/colosseum.kdl)

| Group | Fields |
| --- | --- |
| `HgYvs3am` class rows | `3mMAn6L5` class, `2rqxaZ6K` position, `Enmv8X74` / `UvOujGQX` attack/defense parties, `U42YcFNu` units placeholder, `XRaf10Pu` / `5MjZwxqH` attack/defense formation IDs, `dgtpPK70` / `kPvAtLWr` attack/defense support IDs, `69vnphig` / `8CEu9Kcm` attack entries/wins, `7sXWfE8j` attack streak, `20iEWRCV` / `0rAkzg7L` defense entries/wins, `1kisc6IF` open battle ID, `z1rMbo8n` season class points, `PL0mqDhK` / `Txb2idHz` double-win count/streak. |
| `FfBebG0R` user | `h7eY3sAK` user, `qnccUrMN` spendable points, `z1rMbo8n` total points, `69vnphig` / `8CEu9Kcm` attack entries/wins, `20iEWRCV` / `0rAkzg7L` defense entries/wins, `2rqxaZ6K` unused position, `JQ23rIvk` season notice, `ZW19nYrU` season, `mQhKzRxu` / `VgU78CYj` reward stage/category. |
| `Q5jXpri7` durations | `ZW19nYrU` season ID and `yEi6I3nF` title. |
| `dSC5DzuN` past standings | `ZW19nYrU` season, `3mMAn6L5` class, `2rqxaZ6K` final position and `qnccUrMN` final CBP. |

## Web UI contract

- `createArenaService(getApi, getIdentity, store)` exports `info`, `start`, `matching`, `battleStart`, `battleRestart`, `battleEnd`, `retire`, `ranking`, `friends`, and `refillOrbs`. Use `battleStart({ enemyUserId })` with the current offer and `battleEnd({ battleId, won, stats })` with the battle engine’s result. Use `start` for the tutorial path and `info` for an ordinary lobby refresh. Await the match and battle operations before transitioning to the next action.
- `store.get('arena')` holds `standing` and `archive`. The shared `team` slice supplies the current balances and saved deck slot. `battleStart` and `battleRestart` return typed wire fields with the unit and party JSON strings and the AI rows. The first Start uses the local saved attacking deck. Parse the nested NPC snapshots before handing them to the simulation.
- `arenaRankLabel`, `arenaRewardLines`, `arenaEntryState`, and `orderArenaRanking` are pure view-model helpers. Source rank names and the refill price from Initialize. Display server ABP/position and use `after_point - before_point` for the base result change. The ranking service methods return the corresponding tab rows; the self row can come from `standing`.
