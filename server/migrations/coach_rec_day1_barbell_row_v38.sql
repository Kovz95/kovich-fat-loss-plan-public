-- Coach Rec., Day 1: swap "Chest-supported dumbbell row (cluster)" for a
-- bent-over barbell row, at the plan owner's request (1 Jan 2027).
-- Applied by .github/workflows/apply-migration.yml (backs up data.db, one
-- transaction, each UPDATE must hit exactly one row, EXPECT checks, rollback
-- on failure).
--
-- Only the Coach Rec. plan has this exercise; the Coach plan keeps the coach's
-- own line in this slot ("Bent-over row into stiff-leg deadlift").
--
-- The new row copies the old row's sets, rounds, rest and position, so the
-- day's set count is unchanged: 3 sets of 4 rounds, each round 3 rows then
-- 1 row held at the top. The dumbbell row is ARCHIVED, not deleted, so its
-- logged sets stay.
--
-- A bent-over row is a loaded hinge, which the app's recovery rules remove
-- everywhere else in this plan. This one is the owner's choice and the note on
-- the exercise says so.

INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
  SELECT 'Bent-over barbell row (cluster)', category, 'back', 'barbell', day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, 5, NULL, rest_seconds, 0,
         'Reps = rounds. 3 sets of 4 rounds, each round 3 rows then 1 row held 3-5 s at the top. Replaces the chest-supported dumbbell row (cluster) at your request, 1 Jan 2027. A bent-over row is a loaded hinge, which the recovery rules remove elsewhere in this plan: your clinician''s restrictions come first.',
         0, 0, sort_order, preferred_unit, plan_variant
  FROM exercises
  WHERE name='Chest-supported dumbbell row (cluster)' AND day_template='Day 1' AND plan_variant='coach_recovery' AND archived=0;

UPDATE exercises SET archived=1 WHERE name='Chest-supported dumbbell row (cluster)' AND day_template='Day 1' AND plan_variant='coach_recovery' AND archived=0;

-- EXPECT 0: SELECT COUNT(*) FROM exercises WHERE name='Chest-supported dumbbell row (cluster)' AND archived=0;
-- EXPECT 1: SELECT COUNT(*) FROM exercises WHERE name='Bent-over barbell row (cluster)' AND plan_variant='coach_recovery' AND day_template='Day 1' AND archived=0 AND prescribed_sets=3 AND sort_order=3150;
-- EXPECT 235: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND plan_variant='coach_recovery';
-- EXPECT 82: SELECT COUNT(*) FROM exercises WHERE archived=0 AND plan_variant='coach_recovery';
