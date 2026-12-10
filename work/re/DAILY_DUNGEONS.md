# Vortex weekday dungeons

One additional dungeon opens in land 99 each day, from midnight to midnight **Japan time** (15:00 UTC on the preceding date to 15:00 UTC on the named date). These seven areas belong under **Seasons Past** on the server. The battles, rewards, energy costs and tier prerequisites all come from existing game data.

| Day in Japan | Dungeon | Area / dungeon ID | Mission IDs in tier order | What the archive offers |
| --- | --- | --- | --- | --- |
| Monday | Moonlight Parade | 800021 / 800021 | 8312999, 8313999, 8314999 | Seven-wave capture runs, starting at 8 energy |
| Tuesday | Treasure Keeper | 25530002 / 25530004 | 25530007 | Bat Mimic and Mimic evolution materials |
| Wednesday | Omni Arcanum | 800120 / 800120 | 8301151, 8301152, 8301153 | Elemental crystals in the early tiers, imps in the last |
| Thursday | Prosperity Brawl | 801030 / 801030 | 8310301–8310304 | Tier rewards rise from 4,000 to 10,000 Zel and 2,000 to 5,000 Karma |
| Friday | Mythological Entities [Daily] | 800170 / 800170 | 8301700 | 100,000 EXP and a chance to capture a Unicorn |
| Saturday | Summer Paradise | 800128 / 800128 | 8301281 | 50,000 Zel, 50,000 Karma and a chance to capture Elgif |
| Sunday | Treasure Paradise | 800180 / 800180 | 83018000 | 100,000 EXP, 700,000 Zel and 350,000 Karma |

Friday and Sunday retain the game's separate type-100 rule of one **win per mission per game day**. That clock resets at 08:00 UTC (17:00 Japan time), so a player can win on each side of that reset within the same weekday opening. Losing or retiring leaves the clear available. [MissionStart daily check](../server-src/bf-private-server/server/gimuserver/gme/handlers/Mission.cpp)

## What the server serves today

The base Vortex rotation reads the weekday in the dungeon's `sp_quest_banner_<weekday>…` asset name and uses the server's local date. The image uses `Asia/Tokyo`. The default `vortex_always_open_dungeons` makes four banner dungeons permanent, and the deploy config has `vortex_weekend_opens_all` set to false. The unmodified weekly permit snapshots showed the following daily farms. [ServerCache](../server-src/bf-private-server/server/gimuserver/drogon/ServerCache.cpp) · [PermitPlace](../server-src/bf-private-server/server/gimuserver/gme/common/PermitPlace.cpp)

| Existing availability | Dungeon IDs and names |
| --- | --- |
| Every day, by config default | 100000 Gathering of Souls, 100050 Souls Training Ground, 100100 Faerie Paradise, 100300 Garden of God |
| Every day, also in the client feature `daily_dungeon_list` | 100310 Ruins of Light and Dark, 100320 The Mecha Gods Awaken |
| Wednesday only | 100200 Cave of Greed |
| Thursday only | 100500 Golden Slumberland |
| Friday only | 100400 Remains of Eternity |

The unmodified land-99 master has **1,271 dungeon IDs**. An ordinary fresh guest received 262 distinct dungeon IDs from that land across the seven weekdays tested. Of the 1,009 absent IDs, 997 have nonempty archived battles for every master mission, five have battles for some missions (9103600, 9103610, 9103620, 9103630, 9103640), and seven have no master missions (110012–110017 and 25600004). This measures what this guest could see during the test week. Progress, dungeon keys and other event rotations affect individual players' permits.

All 17 type-100 master dungeons have archived battles and were absent across those seven baseline snapshots. Besides Friday's and Sunday's selections, these are Gourmet Daily Clear (800145), The Sadistic Torturer Daily (800146), Spooky Paradise (800158), Samurai Champloo X BF (800160), Dawn Paradise (800166), Trigun: Routine Bounty (800179), Brave Summer 2019 [Daily] (801007), Moonlight Harvest Daily (8001261 and 8001262), Royal Rumble (8001421), The Blood of Orochi (8001422), Ascension of Orochi (8001423), Daily Delve [Daily] (20000203), Defend the Gates (20000904) and Gortius Daily (90010023).

<details>
<summary>All 997 fully archived dungeon IDs absent from the baseline guest's weekly permits (inclusive ranges)</summary>

100661, 101400, 101410, 102600, 102620, 102630, 102640, 102660, 102670, 102680, 102690, 102700, 103800,
104800, 104900, 105000, 105100, 105200, 105300, 105400, 105500, 105600, 110018, 110020–110028,
150000–150015, 800021, 800110–800113, 800115–800116, 800119–800122, 800124–800125, 800128–800130,
800132–800134, 800136–800137, 800143–800146, 800150, 800153, 800158, 800160–800162, 800166, 800170,
800172–800180, 800998, 801007, 801030, 801999, 840000, 880001–880012, 900000, 900010, 1000000–1000001,
1000010, 1000020, 1000030, 1000040, 1000050, 1000060, 1000070, 1000080, 1000090, 1000100, 1000110,
1000120, 1000130, 1000140, 1000150, 1000160, 1000170, 1000180, 1000190, 1000200, 1000210, 1000220,
1000230, 1000240, 1000250, 1000260, 1000270, 1000280, 1000290, 1000300, 1000310–1000325, 1004700,
1004800, 1004900, 1005000, 1005100, 1005200, 1005300, 1005400, 1005500, 1005600, 1005700, 1005800,
1005900, 1006000, 1006100, 1006200, 1006300, 1006400, 1006500, 1006600, 1006700, 1006800, 1006900,
1007000, 1007100, 1007200, 1007300, 1007400, 1007500, 1007600, 1007700, 1007800, 1007900, 1008000,
1008100, 1008200, 1008300, 1008400, 1008500, 1008600, 1008700, 1008800, 1008900, 1009000, 1009100,
1009200, 1009300, 1009400, 1009500, 1009600, 3000000, 6000000, 8001261–8001262, 8001393, 8001421–8001423,
8001591, 8050001, 9103650, 20000203, 20000904, 20001003, 20001201, 25520004, 25530004, 25550004,
25570004, 25580004, 25590004, 25620001–25620013, 80012802–80012830, 80013301–80013330, 80013403–80013420,
80013701–80013714, 80014001–80014021, 90010023, 90010027, 99990000–99990028, 99990100–99990128,
99990200–99990228, 99990300–99990329, 99990400–99990429, 99990500–99990529, 99996000–99996029,
99997000–99997029, 99998000–99998029, 99999000–99999029, 100000000–100000029, 100001000–100001029,
100002000–100002020, 100003000–100003020, 100004009–100004020, 100005000–100005020, 100006000–100006020,
100007000–100007020, 100008000–100008020, 100009000–100009020, 100010000–100010020, 100011000–100011020,
100012000–100012020, 100013000–100013020, 100014000–100014020, 100015000–100015020.

</details>

## Apply

Run from the repo root. The default command validates the master IDs, area and dungeon relationships, mission prerequisites, battle stages and enemy unit IDs, then prints the proposed changes. On this deploy the dry run proposes creating two JSON files.

```sh
python3 scripts/add_daily_dungeons.py
python3 scripts/add_daily_dungeons.py --write
```

The default destination is `work/server-src/bf-private-server/server/deploy/balance`. For the web Compose deployment, run against the **active host-side balance mount** with a matching copy of the deploy masters and archive. This merges the active overlays and backs them up at their destination. For example, from the repo root on the host with that mount:

```sh
python3 scripts/add_daily_dungeons.py --balance /opt/bf/balance
python3 scripts/add_daily_dungeons.py --balance /opt/bf/balance --write
```

Use `--deploy /path/to/deploy` if the matching data is elsewhere. Keep the printed backup path. A second write reports `Already applied.` Allow the game service to load the new area table at its next planned start. Check `/bf/gme/forgeStatus.php` for an applied `area_mst.json` and seven additional schedules with no errors. [Compose mount](../../deploy/web/compose.yaml) · [Forge overlay format](../server-src/bf-private-server/server/docs/features/BALANCE_OVERLAYS.md)

The script changes the parent of seven existing land-99 leaf areas to 100004 in `server/mst/area_mst.json`. The Vortex collector can then reach their existing dungeons. Seven area schedules in `server/rules.json` filter the areas, dungeons and missions across the normal, SP and ML permit channels and enforce the same window on direct mission starts. The web map already has the master IDs and reads those channels. No web client change or server rebuild is required. [Forge schedule evaluation](../server-src/bf-private-server/server/gimuserver/forge/Rules.cpp) · [Web world map](../../webapp/src/screens/worldmap/viewModel.ts)

## Undo

In the printed `daily-dungeons-backup-…` directory, each changed path has either its previous file or a `.json.absent` marker. For each of `server/rules.json` and `server/mst/area_mst.json`, copy its saved file back to the same path under the active balance root. If the backup has an absent marker, remove that generated file. A path with neither entry was untouched by that write. Load the restored area table at the next planned server start.

If other balance edits have landed since, merge the rollback. Remove the seven `daily-vortex-<dungeon ID>` schedule entries and restore the seven area replacements from the backup, removing any replacement that this patch introduced. Preserve later edits to unrelated rows.

## Verification

The local `bf-server:prod` image ran with copied config and JSON data, a fresh container-only database each time, and port `127.0.0.1:19960`. A test clock advanced the isolated process through December 7–13, 2026. For each weekday at noon in Tokyo, a fresh `GetUserInfo` snapshot gained exactly the scheduled area, dungeon and entry mission relative to that day's unmodified baseline. Every prior area, dungeon and mission permit remained present. The web map marked that entry mission unlocked on its assigned day and hid the other six.

On Monday, `MissionStart(8312999)` returned seven waves with the archived enemies. On Tuesday the identical request returned “Moonlight Parade opens on Monday (Japan time).” A separate rollover check queried the map at 23:59:30 and 00:00:05 Japan time across both Sunday–Monday and Monday–Tuesday. Treasure Paradise gave way to Moonlight Parade and then Treasure Keeper. Forge reported seven replaced area rows and seven valid schedules. All temporary containers were removed. The real deploy received only a dry run.
