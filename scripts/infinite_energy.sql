BEGIN IMMEDIATE;
DROP TRIGGER IF EXISTS infinite_energy;
-- consume() writes a nonzero timer whenever a spend ends below the level cap.
-- With a zero timer, derive() restores the current level's master-table cap
-- on read. Stored overcap energy with no timer keeps its normal behavior.
CREATE TRIGGER infinite_energy
AFTER UPDATE OF energy, energy_full_ts ON user_info
WHEN NEW.energy_full_ts <> 0
BEGIN
    UPDATE user_info SET energy_full_ts = 0 WHERE id = NEW.id;
END;

-- Make the first spend after installation start full for existing players too.
UPDATE user_info SET energy_full_ts = 0 WHERE energy_full_ts <> 0;
COMMIT;
