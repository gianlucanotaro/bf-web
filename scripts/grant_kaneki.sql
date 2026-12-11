-- Five maxed Omni Ken Kaneki (850768, rarity 8) for EVERY account: the ones that exist now (topped up to five, so re-running is harmless)
-- and, through a trigger, every account created later. For testing Frontier Gate / Hunter. Local testing only.
-- Maxed from the unit master (F_UNIT_MST 850768): level 150, base stats = max_*, imp bonus = param_max (1500:600:600:600),
-- BB / SBB level 10, Omni+ level 3, exp = the level-150 row of exp pattern 20.
BEGIN IMMEDIATE;
DROP TRIGGER IF EXISTS grant_kaneki;

WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5)
INSERT INTO user_units
  (user_id, unit_id, unit_lvl,
   base_hp, add_hp, ext_hp, limit_over_hp, base_atk, add_atk, ext_atk, limit_over_atk,
   base_def, add_def, ext_def, limit_over_def, base_rec, add_rec, ext_rec, limit_over_rec,
   exp, total_exp, skill_id, skill_lv, extra_skill_id, extra_skill_lv, leader_skill_id,
   element, unit_type_id, "new", eqip_item_frame_id2, add_extra_passive_skill_id, omni_level)
SELECT u.id, 850768, 150,
   9912, 1500, 0, 0, 3712, 600, 0, 0,
   3512, 600, 0, 0, 3212, 600, 0, 0,
   92787, 92787, 850768, 10, 1850768, 10, 850768,
   'light', 1, 0, -1, 0, 3
FROM user_info u, n
WHERE n.i > (SELECT COUNT(*) FROM user_units k WHERE k.user_id = u.id AND k.unit_id = 850768);

-- The unit dictionary lists the species (and the lower form) as owned.
INSERT OR IGNORE INTO user_unit_dictionary (user_id, unit_id) SELECT id, 850768 FROM user_info;
INSERT OR IGNORE INTO user_unit_dictionary (user_id, unit_id) SELECT id, 850767 FROM user_info;

-- Accounts created from now on get the same five.
CREATE TRIGGER grant_kaneki
AFTER INSERT ON user_info
BEGIN
  INSERT INTO user_units
    (user_id, unit_id, unit_lvl,
     base_hp, add_hp, ext_hp, limit_over_hp, base_atk, add_atk, ext_atk, limit_over_atk,
     base_def, add_def, ext_def, limit_over_def, base_rec, add_rec, ext_rec, limit_over_rec,
     exp, total_exp, skill_id, skill_lv, extra_skill_id, extra_skill_lv, leader_skill_id,
     element, unit_type_id, "new", eqip_item_frame_id2, add_extra_passive_skill_id, omni_level)
  SELECT NEW.id, 850768, 150,
     9912, 1500, 0, 0, 3712, 600, 0, 0,
     3512, 600, 0, 0, 3212, 600, 0, 0,
     92787, 92787, 850768, 10, 1850768, 10, 850768,
     'light', 1, 0, -1, 0, 3
  FROM (SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5);
  INSERT OR IGNORE INTO user_unit_dictionary (user_id, unit_id) VALUES (NEW.id, 850768);
  INSERT OR IGNORE INTO user_unit_dictionary (user_id, unit_id) VALUES (NEW.id, 850767);
END;
COMMIT;
