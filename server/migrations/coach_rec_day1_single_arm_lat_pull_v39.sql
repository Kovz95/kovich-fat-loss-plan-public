-- Coach Rec., Day 1: swap "Tall-kneeling lat pull" for a single-arm kneeling
-- lat pull with a D-handle, at the plan owner's request (1 Jan 2027).
-- Applied by .github/workflows/apply-migration.yml (backs up data.db, one
-- transaction, each UPDATE must hit exactly one row, EXPECT checks, rollback
-- on failure).
--
-- Day 1 only. Day 4's "Tall-kneeling lat pull (rope)" is a different exercise
-- and is not touched. The new row copies the old row's sets, reps, rest and
-- position, so set totals are unchanged. The old row is ARCHIVED, not deleted,
-- so its logged sets stay. Its superset partner's note is updated to name the
-- new exercise.

INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
  SELECT 'Single-arm kneeling lat pull (D-handle)', category, 'lats', 'cable', day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, NULL, rest_seconds, 0,
         'Coach reps: 10-10-8-8, each arm. Superset with wide-grip lat pulldowns. Replaces the tall-kneeling lat pull at your request, 1 Jan 2027. One arm at a time on a high cable with a D-handle, kneeling with the torso upright: pull the elbow down to the hip, no leaning or twisting.',
         0, 0, sort_order, preferred_unit, plan_variant
  FROM exercises
  WHERE name='Tall-kneeling lat pull' AND day_template='Day 1' AND plan_variant='coach_recovery' AND archived=0;

UPDATE exercises SET archived=1 WHERE name='Tall-kneeling lat pull' AND day_template='Day 1' AND plan_variant='coach_recovery' AND archived=0;
UPDATE exercises SET notes='Coach reps: 12-12-10-10. Superset with single-arm kneeling lat pulls.' WHERE name='Wide-grip lat pulldown' AND day_template='Day 1' AND plan_variant='coach_recovery' AND archived=0;

-- EXPECT 0: SELECT COUNT(*) FROM exercises WHERE name='Tall-kneeling lat pull' AND archived=0;
-- EXPECT 1: SELECT COUNT(*) FROM exercises WHERE name='Tall-kneeling lat pull (rope)' AND plan_variant='coach_recovery' AND day_template='Day 4' AND archived=0;
-- EXPECT 1: SELECT COUNT(*) FROM exercises WHERE name='Single-arm kneeling lat pull (D-handle)' AND plan_variant='coach_recovery' AND day_template='Day 1' AND archived=0 AND prescribed_sets=4 AND prescribed_reps_low=8 AND prescribed_reps_high=10 AND sort_order=3140;
-- EXPECT 235: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE archived=0 AND plan_variant='coach_recovery';
-- EXPECT 82: SELECT COUNT(*) FROM exercises WHERE archived=0 AND plan_variant='coach_recovery';
