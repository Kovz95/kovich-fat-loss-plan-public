-- Neck work on all six days of both coach plans ('coach' and 'coach_recovery'):
-- flexion (front), extension (back) and lateral flexion (side to side), 1 set of
-- 12-20 each, every day. 18 neck sets a week per plan.
-- Applied by .github/workflows/apply-migration.yml (backup, one transaction,
-- EXPECT checks, rollback on failure). INSERT only, safe to re-run.
--
-- ADDED BY THE USER, NOT ON THE COACH'S SHEET. Each row says so in notes. Names,
-- reps, RPE, rest and progression mirror the neck work on the standard plan.
-- Each day's three rows sort after the day's last lift and before its Cardio row.

-- ==================== coach ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 1', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2183, NULL, 'coach'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 1', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2185, NULL, 'coach'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 1', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 2187, NULL, 'coach'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 2', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2313, NULL, 'coach'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 2', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2315, NULL, 'coach'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 2', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 2317, NULL, 'coach'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 3', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2373, NULL, 'coach'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 3', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2375, NULL, 'coach'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 3', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 2377, NULL, 'coach'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 4', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2483, NULL, 'coach'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 4', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2485, NULL, 'coach'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 4', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 2487, NULL, 'coach'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 5', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2603, NULL, 'coach'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 5', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2605, NULL, 'coach'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 5', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 2607, NULL, 'coach'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 6', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2683, NULL, 'coach'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 6', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 2685, NULL, 'coach'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 6', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 2687, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND name LIKE 'Neck harness%');

-- EXPECT 18: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach' AND archived=0 AND muscle_group='neck';
-- EXPECT 18: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE plan_variant='coach' AND archived=0 AND muscle_group='neck';
-- EXPECT 6: SELECT COUNT(DISTINCT day_template) FROM exercises WHERE plan_variant='coach' AND archived=0 AND muscle_group='neck';
-- EXPECT 6: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach' AND archived=0 AND muscle_group='neck' AND name='Neck harness lateral flexion';

-- ==================== coach_recovery ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 1', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3183, NULL, 'coach_recovery'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 1', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3185, NULL, 'coach_recovery'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 1', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 3187, NULL, 'coach_recovery'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 2', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3313, NULL, 'coach_recovery'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 2', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3315, NULL, 'coach_recovery'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 2', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 3317, NULL, 'coach_recovery'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 3', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3373, NULL, 'coach_recovery'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 3', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3375, NULL, 'coach_recovery'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 3', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 3377, NULL, 'coach_recovery'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 4', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3483, NULL, 'coach_recovery'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 4', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3485, NULL, 'coach_recovery'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 4', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 3487, NULL, 'coach_recovery'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 5', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3603, NULL, 'coach_recovery'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 5', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3605, NULL, 'coach_recovery'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 5', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 3607, NULL, 'coach_recovery'),
  ('Neck harness flexion', 'accessory', 'neck', 'machine', 'Day 6', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Front. Lie face up on a bench, head off the edge, plate on the forehead with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3683, NULL, 'coach_recovery'),
  ('Neck harness extension', 'accessory', 'neck', 'machine', 'Day 6', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Back. Lie face down on a bench, head off the edge, plate on the back of the head with a towel. 1 set. Added by you, not on the coach sheet.', 0, 0, 3685, NULL, 'coach_recovery'),
  ('Neck harness lateral flexion', 'accessory', 'neck', 'machine', 'Day 6', 1, 12, 20, 7, 9, 2.5, NULL, 60, 0, 'Side to side. Lie on your side on a bench, towel between plate and head. 1 set each side. Added by you, not on the coach sheet.', 0, 0, 3687, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND name LIKE 'Neck harness%');

-- EXPECT 18: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND muscle_group='neck';
-- EXPECT 18: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND muscle_group='neck';
-- EXPECT 6: SELECT COUNT(DISTINCT day_template) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND muscle_group='neck';
-- EXPECT 6: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND muscle_group='neck' AND name='Neck harness lateral flexion';
