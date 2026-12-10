# World map progression and dungeon keys

## Inputs and result

`buildWorld(tables, progress)` takes named, decoded land, area, dungeon, mission and dungeon-key master arrays. Pass the store's clearMissions map and the player's dungeonKeys array. Key masters come from the init response's dungeonKeys, and holdings from GetUserInfo's dungeonKeyInfo. For a server-backed map, also pass `progress.permits = { permitPlace, permitPlaceSP, permitPlaceML }` from a **complete current snapshot**. The three arrays are independent replacement channels. Assemble their current contents before calling. An empty snapshot withdraws everything. Omitting the snapshot selects the local story projection. The existing store does not retain these channels or key holdings.

The result is `{ lands }`, with named master fields on each node and ordered areas, dungeons and missions on their respective parents. Area categories retain parent_area_id for the pager. All three container lists sort by display_order then ID. Missions sort by disp_order then ID. Building the hierarchy on the shipped web data yields 26 lands, 410 areas, 1,526 dungeons and 3,404 missions. Area 0 is the sentinel, six of 1,532 dungeons reference absent areas, and 29 of 3,433 missions reference absent dungeons. Joining on IDs avoids inventing destinations for these rows.

- **visible** means the map may show this tile. **unlocked** adds permission to enter it through the parent. A closed parade can show its key prompt.
- **cleared** means membership in clearMissions at the leaf, or full completion of a nonempty set of master children. This includes currently hidden children. A temporary permit withdrawal cannot erase a saved clear. Empty containers do not earn a clear mark.
- **isNew** means an unlocked, uncleared mission is available here. It propagates to accessible ancestors. The inputs have no viewed-tile history.
- `nextLocation(world)` returns `{ land, area, dungeon }` for the first destination in display order with an unlocked uncleared mission, or undefined. This is a deterministic continue target. Neither a last-visited location nor a quest acceptance record is available.
- `dungeonKeyState(dungeon, { keys, dungeonKeys })` returns keyId (undefined for ordinary dungeons), needsKey (has a key master), owned and count. A live parade remains accessible after spending the last key.

## Master-table evidence

Distributions measured with Python 3 isolated mode on the rows in work/mst-dec. File names below follow work/mst-name-map.json. Values are from this checkout.

| Table and column | Distribution or example | Interpretation |
| --- | --- | --- |
| F_LAND_MST (1M65tIPz), land_id, name, display_order, gate_id | 26 unique IDs and names. Mistral = 1, order 0, gate 1. Vortex = 99, order 99. Two lands share order 19. | Identity, presentation order and gate membership. The upstream mst/area.kdl explicitly says LandMst is unported. scripts/gen_field_maps.py supplies the local LandMst map for loadTable. |
| Land need_mission_id (HSRhkf70) | 23 distinct strings. Four zeroes. Cordelica = 234, Palmyna = 365, Lizeria = 666,20067. | Prerequisite data shared with areas and dungeons. Server story land permits derive from permitted areas and the explicit land-4 gate. Applying every land row's list as another prerequisite would change server behavior. |
| Land 7Lx3qcDU, jfN15EdJ, b5VveUd8, N4XVE1uA | First has values 0 ×18, 1 ×1, 2 ×6, 3 ×1. Second has 19 values including 99 ×8. Third is always 0. Last includes map4-open.txt. | Possible class/index fields and a scenario asset. No server unlock predicate on these columns was found. |
| F_AREA_MST (vj6fEsg7), area_type, parent_area_id | Types 0 ×27, 1 ×340, 2 ×6, 3 ×3, 10 ×35. Parent null ×284, 0 ×28, 100002 ×47. | Types 1/3 use special permits, 10 uses ML. parent_area_id is a navigation category. ServerCache's Vortex collector keeps parents of servable children. |
| Area need_mission_id, display_order, unk3, unk4 | 373 of 411 needs are 0. Order includes 20211111 on 12 rows. unk3 always empty. unk4 empty ×409, null ×1, Japanese text ×1. | Mission needs gate story areas. Date-shaped sort values provide no proven event window. |
| F_DUNGEON_MST (B57MJYoF), dungeon_type, room_asset | Type counts 0 ×609, 1 ×98, 2 ×1, 3 ×2, 4 ×26, 5 ×709, 6 ×1, 7 ×57, 8 ×1, 9 ×1, 100 ×17, 1000 ×10. room_asset includes sp_quest_banner_frontier.png ×710. | Types distinguish modes. Mission.cpp uses type 100 for daily missions and PermitPlace.cpp uses 6 for training. ServerCache derives Vortex weekday masks from banners plus server config. |
| Dungeon need_mission_id, unk2, unk3, unk4, scenario_info | Needs are 0 ×1,241 and otherwise include 12, 23, 365 and compound lists. unk2/unk3 empty on all 1,532. unk4 has 212 distinct values, led by 1 ×1,064 and 99 ×140. Scenario includes map1-dungeon1.txt,0. | No evidence for a dungeon key ID or event expiry in these unknown fields. |
| F_MISSION_MST (4gA3WCQX), id, dungeon_id, disp_order, need_mission_id | Dungeon 10 contains missions 10,11,12. Dungeon 20 requires mission 12. | The server sorts its per-dungeon ID vector numerically to pick the entry mission. Display order is separate. loadTable leaves comma-separated needs as strings. The view model also accepts decoded numeric arrays. |
| DungeonKeyMst.id, dungeon_id, limit_sec, usage_pattern | deploy/mst/dungeon_key_mst.json maps Metal 1→100600, Jewel 2→100650 and Imp 3→102720. All windows are 1,800 seconds. Metal has 1/3/5-key tiers. | Match master dungeon_id to the node, then master id to UserDungeonKeyInfo.dungeon_key_id. possession gives the count. usage_pattern selects a cost and mission subset. |

To repeat a frequency count from the repository root, substitute the appropriate decoded file and column from the generated schema.

```sh
python3 -I - <<'PY'
import collections, json
with open('work/mst-dec/B57MJYoF.json') as table:
    rows = json.load(table)['rows']
for column in rows[0]:
    counts = collections.Counter(row.get(column) for row in rows)
    print(column, len(counts), counts.most_common(5))
PY
```

## Server decisions and limits

Server references below are relative to work/server-src/bf-private-server/server/gimuserver.

1. **Story map.** gme/common/PermitPlace.cpp, storyLandUnlocked, storyMissionUnlocked and buildPermitPlace (lines 174–219 and 448–549), uses positive story IDs below 100000. Ignore zero needs, require every other listed clear. Land 4 requires both 666 and 20067. A permitted story area grants its land. The map traverses land and area before dungeon, and checks the dungeon needs. The lowest mission ID skips its own needs when the dungeon opens. Other missions require all their needs. drogon/ServerCache.cpp lines 602–611 builds that sorted index. The server also filters missions through MissionArchiver::archived. The current deploy/archive/mission.json contains every story mission ID in the decoded table, but a different deployment can serve a different set.
2. **Mistral compatibility.** The existing quest/dungeon.ts visibleDungeons list skips dungeons without missions and stops after the first incomplete dungeon. Apply this display rule only to land 1, area 100, alongside permit and prerequisite checks. Dungeons 1 and 10 both have zero needs in the master. On a new save this exposes dungeon 1 alone. Clearing both missions 1 and 2 reveals dungeon 10.
3. **Events and parades.** PermitPlace.cpp buildPermitPlace combines curated mode collectors, server weekday/config, archive availability, any-of prerequisites for gated Vortex missions, Research Lab progress, key windows and forge schedules/unlocks. No single dungeon_type or numerical date field reproduces that computation. Fresh permit snapshots replace the local inference at every level, including Sandbox gates. SP's generated special_area_id carries the area ID and its area_id carries the land ID (see generated API codecs). Bare permit rows default to enterable. Without permits the tree retains special rows but cannot advertise them as available.
4. **Dungeon keys.** gme/handlers/DungeonKey.cpp (dungeonKeyState and use handler, lines 172–254 and 453–535) computes receipts, checks possession, spends the chosen tier and persists active_until/active_tier. PermitPlace.cpp lines 658–715 emits an enterable dungeon row even when a parade is closed. A positive time_limit enables entry. A closed parade shows the confirmation path, including when the user owns zero keys. The permit list selects the available missions. UserDungeonKeyInfo.active_type alone cannot identify the tier or expiry. This model takes a snapshot and does not advance its countdown. Callers need fresh state when it expires.
5. **Battle start.** gme/handlers/Mission.cpp, MissionStart beginning at line 1715, rechecks story prerequisites before spending energy. It checks same-game-day daily clears (08:00 UTC reset), forge rules and squad eligibility. These are battle admission checks. Map flags describe navigation as of the input snapshot. Team, server clock, sandbox flag, active rules and persisted daily run state are outside the requested progress inputs.

Exact live event availability from only master rows, holdings and lifetime clears is underdetermined. The original client's seen/new bookkeeping and the meanings of the unidentified columns above also remain unresolved.

## Screens (webapp/src/screens/worldmap/, quest/dungeon.ts)
- **World map** (`LandScene` @0x185ee18, `layout_landScene.csv`, music `bf005_worldmap.mp3`): `land/landimg001.jpg` + `landimg002.jpg` (640x960 at 2x) side by side, scrolled horizontally; each reachable land is a marker at its `F_LAND_MST` position (columns not exposed by the typed LandMst: `SnNtTh51` = x, `M6C1aXfR` = y, in 2x px of the 1280x960 map; `scripts/gen_lands.py` writes `webapp/public/lands.json`). The original also draws list cards (`list_frame1.png`, `frameNodeF`), land open animations (`map4-open.txt`) and vortex/gate buttons: not ported.
- **Land screen** (`DungeonSelectScene2`, `layout_dungeon_select.csv`): the visible areas of the land, paged with the left/right arrows; each shows its `area_xxxx_iph5.jpg` map and its dungeons. Dungeons that need a key show the key count and refuse entry with a message (the key-use flow, `DungeonKeyConfirmScene`, is not built).
- Not done: permit snapshot (event/vortex/limited dungeons), key confirm/use, land open animations, new-icons by viewed state.

## Vortex, dungeon keys and server permits (#34)

- **Permit snapshot in the store**: `permits` (`permitPlace`, `permitPlaceSP`, `permitPlaceML`, `loaded`, `at`) replaces each channel independently from GetUserInfo, DungeonKeyUse and UpdatePermitPlaceInfo. `worldNow` follows it once it holds a normal-channel row (before that: the story projection); this is what shows the Vortex, event and weekday dungeons. Vortex parades are special areas, so they arrive in the SP channel; a running parade row carries `time_limit` (seconds left at `at`), and the dungeon list shows `Open Nm` (or `Key xN` while closed).
- **Keys** (`screens/vortex`, `services/vortex.ts`, `layout_randall_key.csv`): `UserDungeonKeyInfo` (`dungeonKeys` slice) + `DungeonKeyMst` from Initialize. The Dungeon Keys screen (World Map -> Keys, or tapping a key dungeon that is closed) shows each key with its count, a Receive button (once per day, `receipt_possible_flg`) and the tiers from `usage_pattern` ("count:cost:name:dungeonIds:type/...": spend 1 / 3 / 5 keys). Spending opens the tier's parade for `limit_sec` (1800).
- **The Vortex gate**: land 99 (and the other lands >= 99 that `lands.json` leaves out) has no world-map pin; like the original (`layout_landScene.csv gate_vortex`, art `mission_select/gate_vortex*.png`) it is a button on the map screen.
- **Live test** (`tests/vortex.wire.test.ts`, part of `test:wire`): the day's Metal key can be claimed once (adds keys), spending one opens the parade (its row gains `time_limit` 1800 in the SP permit channel) and the key count drops.
- Not done: Imp key "Garden of Imps" art details, the Vortex Arena (#39), sorting the Vortex land's areas by weekday label.
