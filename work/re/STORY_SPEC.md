# Story scenes (#38)

## Data
- Scripts: `content/event/*.txt` (1,547 files, 588,608 commands). Master: `F_SCENARIO_MST` (id, title, category, description, `script_file`, bgm, order; 1,348 rows) and `F_SCENARIO_CATEGORY_MST` (the Memoirs tree, `parent_id` 0 = root; 119 rows). Dungeons carry `scenario_info` ("file.txt,flag"), areas ("file.txt") and missions ("0,file.txt" = an end scene).
- Server: `GetScenarioPlayingInfo` returns the viewed ids, `RaidUpScenarioInfo` (node `scenario_info` = the bare id) stores one. Store slice `scenarios` (a set of ids); `game/services/story.ts`.

## Script language (`story/script.ts`, parser verified over every shipped file)
Commands are `*,type=T,...,#` (a few lose the comma, a few files have an empty `*,type=` line):
- `STOP` barrier: wait for the animations started so far. `PLAYWAIT param=s` wait. `MSGDRAW msg=...` draw a message, `MSGWAIT` wait for a tap.
- `PARAM id=N param=...`: 1 define image `alias:file`; 2 show `alias:x:y:z:fade` (x, y = top-left in stage px, 2x art halved; a face overlay is placed above its body, e.g. body y=147 / face y=5 with a 142 px high face); 3 hide `alias:flag:time`; 5 move `alias:x:y:time`; 6 preload path; 7 / 8 fade out to / in from a colour `time:r&g&b`; 33 / 51 BGM; 34 SE; 36 shake `time:ax:ay:count`; 39 speaker name; 42 / 43 / 46 / 47 SAM / particle effects (not played). Ids 15, 16, 23, 26, 30, 35, 37, 38, 40, 41, 44, 45 are style / state flags that are accepted and ignored. The ids are inferred from usage: the interpreter is `AdventureSystem` in libgame (`advParam` hands every id to the owning scene), not decoded.
- Message markup: `<wait=N>` (frames at 60 fps), `<speed=N>`, `<size=N>`, `<br>`, `<color=rrggbb>`, `<anchor=center>`, `<rep_handlename>` (the summoner's name); unknown tags are literal text.

## Player (`story/player.ts`, `screens/story`)
Full-screen layer: backgrounds and characters fade, a character shown where another one stands replaces it (scripts rely on this), a typewriter message window with a speaker plate, tap to finish a line / advance, a Skip button, the screen fades to black at the end. `mount` returns at once and playback runs on its own (the router shows a loader until `mount` resolves).

## Where scenes play
- **Memoirs** (`screens/memoirs`): reached from a Memoirs button on the Menu; browse the tree, tap a scene, it is reported the first time. Rules: `memoirs/viewModel.ts`.
- **Dungeon entry** (`quest/dungeon.ts`): the first time a dungeon with a `scenario_info` is entered, its story plays and then replaces itself with the mission list.

## Not done
Effects (SAM backgrounds `id 42`, particles `46/47`), area-open scenes (`map6-open.txt`) and mission end scenes (`0,...end.txt`) are not triggered by gameplay yet (they are in Memoirs), the choice / branch commands (none in the shipped scripts), exact character alignment (the `z` flag of id 2), the original message window art.
