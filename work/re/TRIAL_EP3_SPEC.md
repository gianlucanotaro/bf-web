# Ep3 Battle Hall and Research Lab replays

## Battle Hall

The Battle Hall is dungeon `600000`, type 9, in land 999. `GameUtils::isEp3TrialMission` in arm64 `libgame.so` (0x119fde8) checks for dungeon type 9. The four rounds are missions `600000`, `600010`, `600020` and `600030`. The first needs mission `20705`, each following round needs the previous round, and Round 004 also needs `24074`. See the server's `deploy/mst/{dungeon,mission,mission_ep3}_mst.json`.

It fields one squad of up to five slots and may add a Summoner helper in battle slot 5. `PlayerParty::entryEp3Trial` (0x10c6d28) loads deck 10 from `UserTrialPartyDeckList` and constructs the Summoner when `UserPartyInfo::isSummoner` (0x129dc84) identifies the virtual user-unit ID `"-1"`. `SummonerPartyEditTopScene::initTrialDeck` (0x192be60) seeds a missing deck 10 by copying the active normal squad. The server's default seed is for Trial Zone squad 0, so the Battle Hall screen needs to supply that fallback when `loadEp3()` returns an empty list.

TrialDeckGet (`gY63Zvy7`) and TrialDeckEdit (`MbdL5D4K`) carry `PnjQ49wK` deck rows. A deck-10 edit replaces only that group. The first unit is the leader in the web deck serializer. Summoner `"-1"` is accepted only in group 10 by the server patch. The live checkout previously required all row IDs to resolve to an owned roster unit. Unit IDs are strings on the web client to preserve the full wire integer range.

`UserTrialPartyDeckList::getCostForEp3Trial` (0x12b0538) sums `BasePartyInfoList::getCost` for deck 10. The latter (0x1256340) sums owned units' `UnitMst` costs and skips guests and the Summoner. `SummonerPartyEditListScene::isCostOver` (0x1929b54) compares the edited total to `UserTeamInfo::getDeckCost`. All four rounds have a base entry cost of 50 Energy in both the mission master and the server archive. The ordinary Lab entry price in `TrialPartyTopScene::getUseActionPoint` (0x1aad694) rounds up the master cost times the active Energy bonus multiplier. Pass the effective Energy rate to the web display helper when a relevant bonus applies. The Battle Hall rows have no `NEED_FRIEND_P` entry in the Ep3 master.

## Mission wire

| Location | Field | Evidence and use |
| --- | --- | --- |
| MissionStart `9Q1Lq5FS` row | `jkldTrhL` | `MissionStartScene::initConnect` (0x18238a8) checks for the Battle Hall and Ep3 mode. `MissionStartRequest::createBody` (0x13aaf9c) emits the Ep3 flag. |
| Same row | `Z0Y4RoD7` | With the flag set the APK reads `UserSummonerInfo::getEp3CurrentDeckNo` (0x13aafbc). This number is distinct from stored trial deck 10. Server squad checks resolve deck 10 by mission dungeon type through `forge::trialDeckRange`. |
| MissionEnd battle result `rXvA1E5y` | `6Xd2b0Iy` | Summoner single-attack damage from `BattleLog` (0x13a8264). The web caller may supply this counter. |
| MissionEnd top level | `0xgIw1Ns` | The APK's Ep3 trial branch (0x13a82c4) skips the ordinary/fixed-party snapshot builder. The web request sends an empty list to satisfy the existing mission codec. |
| MissionEnd top level | `ZYSWU9V1` | Shared score group. After the Ep3 trial branch, the binary still checks `isPlayNormalChallengeMission` at 0x13a82d0 before adding it. A plain Battle Hall clear has no score group. The KDL audit comment overstates the Ep3 predicate and swaps note and score. |

`ZYSWU9V1` holds one row with total score `TPR79fyI`, note `7cev0fzQ`, clear-battle order `pG2n1A28` (clamped to zero when negative) and item-set ID `gUvjqu39`. The respective writes are at 0x13a845c, 0x13a850c, 0x13a8530 and 0x13a85cc. SP Challenge uses `57YByKEt`. The Frontier Hunter event group `cvg8hzp9` is a separate input. The Battle Hall service has no Frontier Hunter event to report. The ordinary battle log also includes `pJqG1B7b`, `pgY9m2ne` and defeat-element CSVs such as `0w47scoa`. The Battle Hall reward path currently ignores those counters and the optional shared score group.

`MissionEnd` uses `SummonerProgress.cpp::ep3QuestGain` to pay base Summoner EXP and elemental and arm EXP when the round is won. All four rows give 1,000 base Summoner EXP. The first-clear additions are 100,000, 300,000, 500,000 and 750,000 in round order. Element and arm rates are 2% and 8% on rounds 1–3, then 5% and 20% on round 4. The rates use base EXP. Borrowed helper credit uses Summoner Training Points in Chapter 3. Read the server's `MissionEndResp.ep3_reward` (`M4w9LT7t`) and `summoner_info` for settlement. Battle Hall repeats retain the 50 Energy entry and the base Ep3 progression.

## Free Research Lab replays

The free replay rule applies to cleared Trial Zone and Strategy Zone missions (dungeon types 2 and 8). Start uses the same MissionStart route and normal battle serial. The server checks that the account has a real prior clear of that exact mission. First attempts and reattempts after a loss before the first clear still spend the normal archive cost. Unrelated missions and the Battle Hall keep their standard costs.

A Lab replay awards no repeat quest payout, first-clear presents, battle drops, featured event tokens or helper Honor. It still consumes owned items used in combat. A new win can update clear history and normal clear counters. The original local APK Energy calculation inspected in the Lab screens uses the mission master and bonus rate, so the free replay rule needs explicit handling in the web view model and on the server.

The server source checkout is separate from the web repository. [trial-server.patch](../../scripts/trial-server.patch) carries the changes already applied to that checkout's `Mission.cpp` and `TrialDeck.cpp`. A server build from those sources is needed before enabling zero-Energy replay entry or saving a virtual Summoner slot against the local deployment.

## Web integration and verification

- `trial.loadEp3()`, `trial.saveEp3(ids)` and `trial.startEp3(quests, missionId, ids, summonerDeckNumber, helper?)` operate on one squad. Start persists the deck before opening a mission. The caller uses that squad to build the battle, resolves the virtual slot through Summoner state, and uses the existing permit/prerequisite data and `ep3TrialDeckState` for eligibility.
- `trialEntryState` combines base Energy, an optional active rate and `store.get('clearMissions')`. After saving the selected squads, `trial.startReplay(quests, missionId, dungeonType, cleared, helper?)` enters an eligible replay. Use the normal Lab battle setup and submit the real battle result to settle item use.
- Unit tests cover deck validation, costs, replay eligibility and Ep3 request encoding. The loopback test verifies that ordinary Ep3 rows and Trial Zone rows round-trip independently. The full Battle Hall and free replay wire cases are opt-in via disposable prequalified guests `BF_EP3_TRIAL_DEVICE` and `BF_TRIAL_REPLAY_DEVICE`, respectively, on a server built with the patch.
