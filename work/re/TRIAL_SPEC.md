# Trials / Research Lab (#35)

Server notes: `server/docs/features/RESEARCH_LAB.md`, `TRIAL_003.md`. The lab is its two dungeons: Trial Zone (`DungeonMst.dungeon_type` 2, dungeon 2000000 "Trial Test") and Strategy Zone (type 8, dungeon 2100000); both sit in land 99 (the Vortex), so they are reached through the Vortex gate and the existing dungeon / mission screens. Trials unlock in order (per-player permits), pay only on the first clear and cost 50 energy (a fresh level-1 account has 15, so it cannot start one; the live test uses the seeded level-60 account).

## Three-squad battles
- Squads (`screens/trial`, `services/trial.ts`): `TrialDeckGet` / `TrialDeckEdit` (deck_num 0-2 = the three Trial Zone squads, 10 = Ep3, 99 = Strategy Zone; member_type 0 leader / 1 member / 2 reserve; the edit replaces the touched group). The server declares these shapes in C++ only, so they are written in `scripts/net_extra/trial_deck.kdl` (which `scripts/gen_api.py` now also reads) with the handler as evidence. A player with no stored squads gets the active squad as squad 1. The edit's reply may be an empty ack, so `save` follows it with a Get.
- Screen: tapping a Trial Zone mission opens the trial party screen (own layout, three rows of five slots; a unit can sit in one squad only; the first unit of a squad is its leader); Start saves the squads and replaces the screen with the battle.
- Engine (`battle/engine.ts`): `Battle.reserves` holds the waiting squads. When the active squad is wiped (player phase or enemy phase) the next one is spliced into `party` (the array keeps its identity), `acted` is cleared and a `squad` event is emitted; the enemies keep their HP, buffs and wave. The battle is lost only when no squad is left. The battle scene rebuilds the field actors and unit panels on that event and shows "Squad n/m". Keys of reserve squads are prefixed (`s1p0`...). Test: `tests/squads.test.ts`.
- Live: `tests/trial.wire.test.ts` (squads round-trip) and `tests/items.wire.test.ts` (the seeded account saves three squads, starts Trial No. 001 and abandons it).

## Follow-up

[Ep3 Battle Hall and Research Lab replays](TRIAL_EP3_SPEC.md) documents the service, deck rules and server changes. The Energy cost above applies to first attempts at a clear.

## Not done
Strategy Zone (type 8: five units plus reserves, helper friend, `layout_new_trial_party_*`), shared item bar rules and "no Gem revive" (this client has no revive-with-Gems), the original Research Lab hub (`layout_trial_top.csv`) and the guild research screens (`layout_guild_research_*`, a guild feature, #41), the original party-setup art.
