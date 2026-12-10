# Frontier Hunter scoring (client side)

- Formula, rates and note string: `webapp/src/frontier/score.ts` (decoded from libgame.so arm64, `ChallengeBattleResult::getTotalScore` @0x1032130,
  `ChallengeBattleResultList::getTotalScore` @0x1036cf0, `getNote` @0x1034ec4; rates from `score_rate[0..16]`, caps from `score_limit`,
  tiers from `bonus_param`; `score_rate[17]` is the server's Esteem -> Frontier Service conversion).
- Counters: `webapp/src/frontier/tally.ts` counts them from battle events with PLAIN rules (one battle per wave): spark = a spark hit; weak = an
  elemental-advantage hit; damage = player damage dealt; overkill = a kill whose damage taken exceeded the enemy's starting HP; BB kill = a kill
  during a Brave Burst; multi-kill = a player phase with 2+ kills; one/three-turn win = the wave cleared in <=1 / <=3 turns; crystals = drops.
  The original counts these in `PlayerParty::sparkLog`, `DamageData::update` and `BattleParty::exitTurn` (exact rules NOT decoded), so scores are
  comparable between runs of this client but not identical to the original's.
- Wire: MissionStart carries `cvg8hzp9 {event}` + `JzS3uxsZ`; MissionEnd carries `ZYSWU9V1 {score, progress, set_id, note}` + `cvg8hzp9`
  (typed in `scripts/net_extra/frontier_hunter.kdl`, merged with the new `extend` block of `scripts/gen_api.py`). The reply has the result
  (`21BqKn8b`), point rewards (`ZSC3t4Fv`) and per-quest bests (`cv9rC2KN`). The server docs are `server/docs/features/FRONTIER_HUNTER.md`.
- Not built: the reward claim (`ChallengeRankReward`, finished-week rewards), the full result scene (a dialog shows score/grade/service/rewards).
