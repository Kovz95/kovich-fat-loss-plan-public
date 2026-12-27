-- Recovery-program volume rebalance, on top of recovery_program_v32.json.
-- Applied by .github/workflows/apply-migration.yml (backup, one transaction,
-- each UPDATE must hit exactly one row, EXPECT checks, rollback on failure).
-- Only prescribed set counts change; exercise ids and logged sets stay.
--
-- Why (script/check-training.ts, recovery build phases):
--   lats 11.5 (< MEV 14), calves 9 (< 12), Friday 32 sets with two leg curls.
-- After: lats 13.5, calves 10, Friday 30; total stays 145.

UPDATE exercises SET prescribed_sets=4 WHERE name='Lat pulldown (wide)' AND day_template='Tue' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';
UPDATE exercises SET prescribed_sets=4 WHERE name='Lat pulldown (close, neutral grip)' AND day_template='Thu' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';
UPDATE exercises SET prescribed_sets=2 WHERE name='Lying leg curl' AND day_template='Fri' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';
UPDATE exercises SET prescribed_sets=3 WHERE name='Seated dumbbell lateral raise' AND day_template='Sat' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';
UPDATE exercises SET prescribed_sets=4 WHERE name='Seated calf raise (machine)' AND day_template='Sat' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';
UPDATE exercises SET prescribed_sets=4 WHERE name='Cable glute kickback' AND day_template='Fri' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';

-- EXPECT 145: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND COALESCE(plan_variant,'standard')='recovery';
-- EXPECT 140: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND COALESCE(plan_variant,'standard')='standard';
