-- Monday: swap "Chest-supported T-bar row" for a chest-supported dumbbell row.
-- Applied by .github/workflows/apply-migration.yml (backs up data.db, one
-- transaction, each UPDATE must hit exactly one row, EXPECT checks, rollback
-- on failure).
--
-- Done in both plan variants (standard and recovery) so the swap holds if you
-- switch between them. The new row copies the old row's sets, reps, RPE, rest
-- and position. The T-bar row is ARCHIVED, not deleted, so its logged sets stay.
-- Named "(Mon)" so its progression stays separate from Saturday's
-- "Chest-supported dumbbell row".

INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
  SELECT 'Chest-supported dumbbell row (Mon)', category, 'back', 'dumbbell', 'Mon', prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, 5, NULL, rest_seconds, 0,
         'Lie face down on an incline bench (30-45 deg), chest on the pad. Row both dumbbells to the lower ribs, squeeze the shoulder blades, 1-sec pause. Log the weight of one dumbbell.',
         0, 0, sort_order, preferred_unit, COALESCE(plan_variant,'standard')
  FROM exercises
  WHERE name='Chest-supported T-bar row' AND day_template='Mon' AND archived=0;

UPDATE exercises SET archived=1 WHERE name='Chest-supported T-bar row' AND day_template='Mon' AND archived=0 AND COALESCE(plan_variant,'standard')='standard';
UPDATE exercises SET archived=1 WHERE name='Chest-supported T-bar row' AND day_template='Mon' AND archived=0 AND COALESCE(plan_variant,'standard')='recovery';

-- EXPECT 0: SELECT COUNT(*) FROM exercises WHERE name='Chest-supported T-bar row' AND archived=0;
-- EXPECT 2: SELECT COUNT(*) FROM exercises WHERE name='Chest-supported dumbbell row (Mon)' AND archived=0;
-- EXPECT 140: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND COALESCE(plan_variant,'standard')='standard';
-- EXPECT 145: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND COALESCE(plan_variant,'standard')='recovery';
