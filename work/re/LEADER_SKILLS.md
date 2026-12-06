# Leader skills in battle (#29, leader part)

Source of the rules: the leader-skill table (`F_LEADER_SKILL_MST`: `process_id` "id1@id2@..." and `process_param` "p,p,..@p,.."), the English descriptions in the client's `sgtext_leaderSkillDescription` bundle, and BFMT's public passive mapping (`src/buffs/parsers/passive-effect-mapping.ts`) for the parameter layouts. Port: `webapp/src/battle/passives.ts` (decoders) + `applyLeaderSkill` in `engine.ts`.

A leader skill is a list of passives. 79 distinct passive ids are used by 2,129 units. Implemented (20): 1, 2 (stat boosts, existing), 4 (ailment resist), 5 and 62 (element mitigation), 9 (gradual BB fill), 19 (BC / HC drop rates), 20 (inflict ailments on attack), 24 (heal when attacked), 25 (BB fill when attacked), 29 (ignore DEF chance), 31 (spark damage), 32 (BC efficacy), 33 (heal over time), 34 (critical damage), 41 (stats with N+ unique elements), 47 (BB fill on spark), 48 (BB cost reduction), 50 (elemental weakness damage), 64 (BB / SBB / UBB ATK). They become permanent effects (`turns = Infinity`) using the proc registry's effect keys, so the engine treats them like the buffs the same effects give.

Coverage of the 2,129 units with a leader skill: 1,207 fully supported, 823 partly (some passives missing), 99 none. Most-needed missing ids (units): 46 HP-scaled stats (95), 53 resist bundle (69), 78 damage-taken conditional (67), 70 (56), 14 chance mitigation (53), 37 hit-count boost (50), 10 HC efficacy (45), 69 (45), 43 chance damage-to-one (45), 96 first-turn buffs (43), 8 (43), 100 (42).

Not done in #29: extra skills (`F_EXTRA_PASSIVE_SKILL_MST`, 933 distinct on 934 units; condition blocks like "2#1,30000%0,0%0,0@..." need their own decoder) and spheres in battle (blocked on equipping spheres, #33).
