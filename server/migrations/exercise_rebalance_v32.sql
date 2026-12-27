-- Build-phase volume rebalance (standard plan), on top of the v3.1 resync.
-- Applied by .github/workflows/apply-migration.yml, which backs up data.db,
-- runs every statement in one transaction, requires each UPDATE to change
-- exactly one row, checks the EXPECT lines, and rolls back on any mismatch.
-- Only prescribed set counts change; exercise ids and all logged sets stay.
--
-- Why (script/check-training.ts, build/maintenance phases):
--   hamstrings 22 sets (> MAV 18) — leg curls on three days on top of RDLs;
--   lats 11.5 (< MEV 14), calves 9 (< 12), abs 7 (< 8).
-- After: hamstrings 19, lats 13.5, calves 12, abs 8; total stays 140.
-- Cuts and the deep cut still hold every muscle at/above maintenance volume.

UPDATE exercises SET prescribed_sets=2 WHERE name='Lying leg curl' AND day_template='Tue' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=2 WHERE name='Lying leg curl (Thu)' AND day_template='Thu' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=2 WHERE name='Lying leg curl' AND day_template='Fri' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=3 WHERE name='Seated dumbbell lateral raise' AND day_template='Sat' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=2 WHERE name='Cable lateral raise' AND day_template='Sat' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=2 WHERE name='Dumbbell concentration curl' AND day_template='Sat' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=4 WHERE name='Lat pulldown (wide)' AND day_template='Tue' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=4 WHERE name='Lat pulldown (close, neutral grip)' AND day_template='Thu' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=4 WHERE name='Seated calf raise (machine)' AND day_template='Mon' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=4 WHERE name='Standing calf raise (machine)' AND day_template='Thu' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=4 WHERE name='Standing calf raise (dumbbell)' AND day_template='Sat' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET prescribed_sets=3 WHERE name='Pallof press (cable)' AND day_template='Tue' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';

-- EXPECT 140: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND COALESCE(plan_variant,'standard')='standard';
