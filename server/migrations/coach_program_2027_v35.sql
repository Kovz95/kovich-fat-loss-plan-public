-- Coach plan (2027): the coach's six-day split, added as a third plan variant
-- ('coach') next to 'standard' and 'recovery'. Transcribed from the coach's sheet
-- Nick_Kovich-2027.pdf (Day 1 .. Day 6, then a rest day).
-- Applied by .github/workflows/apply-migration.yml (backup, one transaction,
-- EXPECT checks, rollback on failure).
--
-- INSERT only: no existing exercise, session or logged set is touched, and the
-- active plan is not switched. Safe to re-run -- each day is skipped if it is
-- already there.
--
-- How the sheet is stored:
--   * sets are the sheet's set counts, served as written (never phase-scaled --
--     see setsAsWritten() in shared/planVariant.ts)
--   * prescribed_reps_low/high are the lowest and highest number in the coach's
--     rep scheme, and the scheme itself is kept word for word in notes
--   * NULL reps = "all till failure"
--   * "A + B" lines on the sheet are supersets, stored as two rows that name
--     each other in notes
--   * no RPE or rest is stored because the sheet gives none
--   * one 'Cardio' row per day carries the minutes in the reps column, and it is
--     excluded from set totals and muscle volume (muscle_group = 'cardio')
--   * is_main_lift marks one anchor lift per day for the progression charts --
--     that choice is the app's, not the coach's
-- Three lines on the sheet do not add up and are stored as the SETS column says,
-- with the sheet's reps quoted in notes: Preacher curl and Dumbbell hammer curl
-- (3 sets, 4 rep targets) and Cable flye (4 sets, 6 rep targets).

-- ==================== DAY 1 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Pull-up', 'compound', 'lats', 'bodyweight', 'Day 1', 4, NULL, NULL, NULL, NULL, 0, 0, NULL, 0, 'All sets to failure.', 0, 0, 2100, NULL, 'coach'),
  ('Single-arm dumbbell row', 'compound', 'back', 'dumbbell', 'Day 1', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2110, NULL, 'coach'),
  ('Close-grip seated row', 'main', 'back', 'cable', 'Day 1', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10-10.', 0, 0, 2120, NULL, 'coach'),
  ('Wide-grip lat pulldown', 'compound', 'lats', 'cable', 'Day 1', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Superset with standing lat pulls.', 0, 0, 2130, NULL, 'coach'),
  ('Standing lat pull', 'accessory', 'lats', 'cable', 'Day 1', 4, 8, 10, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 10-10-8-8. Superset with wide-grip lat pulldowns.', 0, 0, 2140, NULL, 'coach'),
  ('Bent-over row into stiff-leg deadlift', 'compound', 'back', 'barbell', 'Day 1', 3, 4, 4, NULL, NULL, 5, NULL, NULL, 0, 'Reps = rounds. Coach: 3 sets of 4 rounds, each round 3 bent-over rows then 1 stiff-leg deadlift.', 0, 0, 2150, NULL, 'coach'),
  ('EZ-bar curl', 'isolation', 'biceps', 'ez_bar', 'Day 1', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2160, NULL, 'coach'),
  ('Alternating dumbbell curl', 'isolation', 'biceps', 'dumbbell', 'Day 1', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2170, NULL, 'coach'),
  ('Preacher curl', 'isolation', 'biceps', NULL, 'Day 1', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10 (the sheet lists 3 sets but 4 rep targets).', 0, 0, 2180, NULL, 'coach'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 1', 1, 30, 30, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 30 min, fasted or post-workout. Log 0 as the weight.', 0, 0, 2190, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND day_template='Day 1');

-- ==================== DAY 2 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Push-up (warm-up)', 'accessory', 'chest', 'bodyweight', 'Day 2', 3, 10, 12, NULL, NULL, 0, 0, NULL, 0, 'Warm-up before the incline Smith press. Sheet: push ups / incline Smith machine press, 3+5 sets, 12-12-10-10-8 each. Entered as 3 sets of 12-12-10.', 0, 0, 2200, NULL, 'coach'),
  ('Incline Smith machine press', 'compound', 'chest', 'smith', 'Day 2', 5, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10-8.', 0, 0, 2210, NULL, 'coach'),
  ('Flat bench dumbbell press', 'main', 'chest', 'dumbbell', 'Day 2', 4, 8, 10, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 10-10-10-8.', 0, 0, 2220, NULL, 'coach'),
  ('Dumbbell pullover', 'accessory', 'lats', 'dumbbell', 'Day 2', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 2230, NULL, 'coach'),
  ('Cable flye (2 high, 2 low)', 'isolation', 'chest', 'cable', 'Day 2', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach: 2 sets high, 2 sets low. Sheet reps: 12-12-12-12-10-10 (6 rep targets for 4 sets).', 0, 0, 2240, NULL, 'coach'),
  ('Dips', 'compound', 'triceps', 'bodyweight', 'Day 2', 3, 10, 12, NULL, NULL, 0, 0, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 2250, NULL, 'coach'),
  ('Side lateral raise', 'isolation', 'shoulders', 'dumbbell', 'Day 2', 4, 12, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with front raises: 12 lateral raises then 10 front raises.', 0, 0, 2260, NULL, 'coach'),
  ('Front raise', 'isolation', 'shoulders', 'dumbbell', 'Day 2', 4, 10, 10, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with side lateral raises: 12 lateral raises then 10 front raises.', 0, 0, 2270, NULL, 'coach'),
  ('Skull crusher', 'isolation', 'triceps', 'ez_bar', 'Day 2', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2280, NULL, 'coach'),
  ('V-bar triceps extension', 'isolation', 'triceps', 'cable', 'Day 2', 4, 10, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 2290, NULL, 'coach'),
  ('Cable triceps kickback', 'isolation', 'triceps', 'cable', 'Day 2', 3, 10, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-12-10.', 0, 0, 2300, NULL, 'coach'),
  ('Hanging knee raise', 'accessory', 'abs', 'bodyweight', 'Day 2', 4, NULL, NULL, NULL, NULL, 0, 0, NULL, 0, 'All sets to failure.', 0, 0, 2310, NULL, 'coach'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 2', 1, 30, 30, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 30 min, fasted or post-workout. Log 0 as the weight.', 0, 0, 2320, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND day_template='Day 2');

-- ==================== DAY 3 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Leg extension', 'isolation', 'quads', 'machine', 'Day 3', 5, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-12-12-10-10.', 0, 0, 2300, NULL, 'coach'),
  ('Smith machine or barbell squat', 'main', 'quads', 'smith', 'Day 3', 4, 8, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10-8.', 0, 0, 2310, NULL, 'coach'),
  ('Leg press', 'compound', 'quads', 'machine', 'Day 3', 4, 12, 15, NULL, NULL, 10, NULL, NULL, 0, 'Coach reps: 15-15-12-12.', 0, 0, 2320, NULL, 'coach'),
  ('Bulgarian split squat', 'accessory', 'quads', NULL, 'Day 3', 3, 12, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-12 each leg.', 0, 0, 2330, NULL, 'coach'),
  ('Seated leg curl', 'isolation', 'hamstrings', 'machine', 'Day 3', 4, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-8. Superset with hip abductions.', 0, 0, 2340, NULL, 'coach'),
  ('Hip abduction', 'isolation', 'glutes', 'machine', 'Day 3', 4, 12, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-12-12. Superset with seated leg curls.', 0, 0, 2350, NULL, 'coach'),
  ('Smith machine stiff-leg deadlift', 'compound', 'hamstrings', 'smith', 'Day 3', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 2360, NULL, 'coach'),
  ('Seated calf raise', 'isolation', 'calves', 'machine', 'Day 3', 5, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-15-12-12-10.', 0, 0, 2370, NULL, 'coach'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 3', 1, 20, 20, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 20 min, fasted or post-workout. Log 0 as the weight.', 0, 0, 2380, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND day_template='Day 3');

-- ==================== DAY 4 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Chin-up', 'compound', 'lats', 'bodyweight', 'Day 4', 3, NULL, NULL, NULL, NULL, 0, 0, NULL, 0, 'All sets to failure.', 0, 0, 2400, NULL, 'coach'),
  ('Shoulder-width lat pulldown', 'compound', 'lats', 'cable', 'Day 4', 4, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 2410, NULL, 'coach'),
  ('Standing lat pull (rope)', 'accessory', 'lats', 'cable', 'Day 4', 4, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 2420, NULL, 'coach'),
  ('Barbell bent-over row', 'main', 'back', 'barbell', 'Day 4', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10.', 0, 0, 2430, NULL, 'coach'),
  ('Deadlift or rack pull', 'compound', 'back', 'barbell', 'Day 4', 3, 10, 12, NULL, NULL, 10, NULL, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 2440, NULL, 'coach'),
  ('Close-grip lat pulldown', 'accessory', 'lats', 'cable', 'Day 4', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 2450, NULL, 'coach'),
  ('Concentration dumbbell curl', 'isolation', 'biceps', 'dumbbell', 'Day 4', 4, 10, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 2460, NULL, 'coach'),
  ('EZ-bar curl', 'isolation', 'biceps', 'ez_bar', 'Day 4', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2470, NULL, 'coach'),
  ('Dumbbell hammer curl', 'isolation', 'biceps', 'dumbbell', 'Day 4', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10 (the sheet lists 3 sets but 4 rep targets).', 0, 0, 2480, NULL, 'coach'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 4', 1, 25, 25, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 25 min, fasted or post-workout. Log 0 as the weight.', 0, 0, 2490, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND day_template='Day 4');

-- ==================== DAY 5 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Hammer Strength shoulder press', 'main', 'shoulders', 'machine', 'Day 5', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10-10.', 0, 0, 2500, NULL, 'coach'),
  ('Side lateral raise', 'isolation', 'shoulders', 'dumbbell', 'Day 5', 3, 12, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with upright rows: 12 lateral raises then 10 upright rows.', 0, 0, 2510, NULL, 'coach'),
  ('Upright row', 'accessory', 'shoulders', NULL, 'Day 5', 3, 10, 10, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with side lateral raises: 12 lateral raises then 10 upright rows.', 0, 0, 2520, NULL, 'coach'),
  ('Cable crossover', 'isolation', 'chest', 'cable', 'Day 5', 3, 12, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-15-12.', 0, 0, 2530, NULL, 'coach'),
  ('Incline bench dumbbell press', 'compound', 'chest', 'dumbbell', 'Day 5', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2540, NULL, 'coach'),
  ('Decline machine or bench press', 'compound', 'chest', 'machine', 'Day 5', 4, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-10-10-8.', 0, 0, 2550, NULL, 'coach'),
  ('Decline cable flye', 'isolation', 'chest', 'cable', 'Day 5', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10. Superset with shrugs.', 0, 0, 2560, NULL, 'coach'),
  ('Shrug', 'isolation', 'traps', NULL, 'Day 5', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10. Superset with decline cable flyes.', 0, 0, 2570, NULL, 'coach'),
  ('Machine rear delt flye', 'isolation', 'rear delts', 'machine', 'Day 5', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2580, NULL, 'coach'),
  ('Single-arm rope triceps extension', 'isolation', 'triceps', 'cable', 'Day 5', 3, 10, 10, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 10-10-10.', 0, 0, 2590, NULL, 'coach'),
  ('Behind-the-neck dumbbell extension', 'isolation', 'triceps', 'dumbbell', 'Day 5', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 2600, NULL, 'coach'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 5', 1, 30, 30, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 30 min, fasted or post-workout. Log 0 as the weight.', 0, 0, 2610, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND day_template='Day 5');

-- ==================== DAY 6 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Seated hamstring curl', 'isolation', 'hamstrings', 'machine', 'Day 6', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Superset with hip abductions.', 0, 0, 2600, NULL, 'coach'),
  ('Hip abduction', 'isolation', 'glutes', 'machine', 'Day 6', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Superset with seated hamstring curls.', 0, 0, 2610, NULL, 'coach'),
  ('Smith machine hip thrust', 'main', 'glutes', 'smith', 'Day 6', 4, 10, 12, NULL, NULL, 10, NULL, NULL, 1, 'Coach reps: 12-12-12-10.', 0, 0, 2620, NULL, 'coach'),
  ('Smith machine reverse lunge', 'accessory', 'quads', 'smith', 'Day 6', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-10-10 each leg.', 0, 0, 2630, NULL, 'coach'),
  ('Lying hamstring curl', 'isolation', 'hamstrings', 'machine', 'Day 6', 3, 10, 10, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 10-10-10.', 0, 0, 2640, NULL, 'coach'),
  ('Leg extension', 'isolation', 'quads', 'machine', 'Day 6', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 2650, NULL, 'coach'),
  ('Hack squat (Tom Platz style)', 'compound', 'quads', 'machine', 'Day 6', 2, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-10.', 0, 0, 2660, NULL, 'coach'),
  ('Seated calf raise', 'isolation', 'calves', 'machine', 'Day 6', 4, 15, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15 each set. Superset with decline sit-ups.', 0, 0, 2670, NULL, 'coach'),
  ('Decline sit-up', 'accessory', 'abs', 'bodyweight', 'Day 6', 4, NULL, NULL, NULL, NULL, 0, 0, NULL, 0, 'All sets to failure. Superset with seated calf raises.', 0, 0, 2680, NULL, 'coach'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 6', 1, 15, 15, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 15 min, fasted or post-workout. Log 0 as the weight.', 0, 0, 2690, NULL, 'coach')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach' AND day_template='Day 6');

-- EXPECT 64: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach' AND archived=0;
-- EXPECT 6: SELECT COUNT(DISTINCT day_template) FROM exercises WHERE plan_variant='coach' AND archived=0;
-- EXPECT 211: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE plan_variant='coach' AND archived=0 AND muscle_group<>'cardio';
-- EXPECT 6: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach' AND archived=0 AND muscle_group='cardio';
-- EXPECT 6: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach' AND archived=0 AND is_main_lift=1;
