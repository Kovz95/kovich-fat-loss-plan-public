-- Coach plan (2027), lumbar recovery version: plan variant 'coach_recovery'.
-- The coach's six-day split (coach_program_2027_v35.sql) with the app's Recovery
-- rules applied -- the same rules as the 'recovery' variant of the standard
-- program: no loaded hip hinge, no axially-loaded squat or standing press, no
-- deep leg press, no loaded end-range lumbar flexion.
-- Applied by .github/workflows/apply-migration.yml (backup, one transaction,
-- EXPECT checks, rollback on failure). INSERT only, safe to re-run.
--
-- THE SWAPS ARE THE APP'S, NOT THE COACH'S. The coach wrote one plan. This file
-- keeps its days, slots, set counts, rep schemes and superset pairings, and
-- changes only the movement where the Recovery rules exclude it. Every changed
-- row says in notes what it replaces. Rows that are kept but need a set-up
-- change carry a "Recovery:" note. The treating clinician's restrictions
-- override all of it.
--
-- Swapped (13): bent-over row into stiff-leg deadlift, barbell bent-over row,
-- deadlift or rack pull, Smith or barbell squat, leg press, Bulgarian split
-- squat, Smith stiff-leg deadlift, Smith reverse lunge, hack squat, hanging knee
-- raise, decline sit-up, front raise (standing), shrug (standing). Substitutes
-- are movements the existing 'recovery' variant already uses wherever one fits.
-- Same 211 sets, same sets on every day, as the coach plan.

-- ==================== DAY 1 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Pull-up', 'compound', 'lats', 'bodyweight', 'Day 1', 4, NULL, NULL, NULL, NULL, 0, 0, NULL, 0, 'All sets to failure. Recovery: strict reps, no kip or swing, step down instead of dropping. End the set when form goes.', 0, 0, 3100, NULL, 'coach_recovery'),
  ('Single-arm dumbbell row', 'compound', 'back', 'dumbbell', 'Day 1', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Recovery: hand and knee on the bench, back flat, no twisting.', 0, 0, 3110, NULL, 'coach_recovery'),
  ('Close-grip seated row', 'main', 'back', 'cable', 'Day 1', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10-10. Recovery: torso upright and still, no reaching forward or rocking back.', 0, 0, 3120, NULL, 'coach_recovery'),
  ('Wide-grip lat pulldown', 'compound', 'lats', 'cable', 'Day 1', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Superset with tall-kneeling lat pulls.', 0, 0, 3130, NULL, 'coach_recovery'),
  ('Tall-kneeling lat pull', 'accessory', 'lats', 'cable', 'Day 1', 4, 8, 10, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 10-10-8-8. Superset with wide-grip lat pulldowns. Recovery: the standing lat pull done tall-kneeling, torso upright, no forward lean.', 0, 0, 3140, NULL, 'coach_recovery'),
  ('Chest-supported dumbbell row (cluster)', 'compound', 'back', 'dumbbell', 'Day 1', 3, 4, 4, NULL, NULL, 5, NULL, NULL, 0, 'Reps = rounds. Replaces the bent-over row into stiff-leg deadlift (loaded hinge). 3 sets of 4 rounds, each round 3 rows then 1 row held 3-5 s at the top. Chest on an incline bench.', 0, 0, 3150, NULL, 'coach_recovery'),
  ('EZ-bar curl', 'isolation', 'biceps', 'ez_bar', 'Day 1', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 3160, NULL, 'coach_recovery'),
  ('Alternating dumbbell curl', 'isolation', 'biceps', 'dumbbell', 'Day 1', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 3170, NULL, 'coach_recovery'),
  ('Preacher curl', 'isolation', 'biceps', NULL, 'Day 1', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10 (the sheet lists 3 sets but 4 rep targets).', 0, 0, 3180, NULL, 'coach_recovery'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 1', 1, 30, 30, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 30 min, fasted or post-workout. Log 0 as the weight. Recovery: brisk or incline walking. No rowing machine.', 0, 0, 3190, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND day_template='Day 1');

-- ==================== DAY 2 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Push-up (warm-up)', 'accessory', 'chest', 'bodyweight', 'Day 2', 3, 10, 12, NULL, NULL, 0, 0, NULL, 0, 'Warm-up before the incline Smith press. Sheet: push ups / incline Smith machine press, 3+5 sets, 12-12-10-10-8 each. Entered as 3 sets of 12-12-10.', 0, 0, 3200, NULL, 'coach_recovery'),
  ('Incline Smith machine press', 'compound', 'chest', 'smith', 'Day 2', 5, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10-8.', 0, 0, 3210, NULL, 'coach_recovery'),
  ('Flat bench dumbbell press', 'main', 'chest', 'dumbbell', 'Day 2', 4, 8, 10, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 10-10-10-8. Recovery: have the dumbbells handed to you or kick them up from the knees, never off the floor with a rounded back.', 0, 0, 3220, NULL, 'coach_recovery'),
  ('Dumbbell pullover', 'accessory', 'lats', 'dumbbell', 'Day 2', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10. Recovery: lie lengthwise on the bench, ribs down, lower only while the back stays on the bench.', 0, 0, 3230, NULL, 'coach_recovery'),
  ('Cable flye (2 high, 2 low)', 'isolation', 'chest', 'cable', 'Day 2', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach: 2 sets high, 2 sets low. Sheet reps: 12-12-12-12-10-10 (6 rep targets for 4 sets).', 0, 0, 3240, NULL, 'coach_recovery'),
  ('Dips', 'compound', 'triceps', 'bodyweight', 'Day 2', 3, 10, 12, NULL, NULL, 0, 0, NULL, 0, 'Coach reps: 12-12-10. Recovery: body vertical, no swing.', 0, 0, 3250, NULL, 'coach_recovery'),
  ('Seated dumbbell lateral raise', 'isolation', 'shoulders', 'dumbbell', 'Day 2', 4, 12, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with front raises: 12 lateral raises then 10 front raises. Recovery: the side lateral raise done seated, no body swing.', 0, 0, 3260, NULL, 'coach_recovery'),
  ('Seated dumbbell front raise', 'isolation', 'shoulders', 'dumbbell', 'Day 2', 4, 10, 10, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with side lateral raises: 12 lateral raises then 10 front raises. Replaces the standing front raise (leaning back to lift it). Seated with back support.', 0, 0, 3270, NULL, 'coach_recovery'),
  ('Skull crusher', 'isolation', 'triceps', 'ez_bar', 'Day 2', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 3280, NULL, 'coach_recovery'),
  ('V-bar triceps extension', 'isolation', 'triceps', 'cable', 'Day 2', 4, 10, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 3290, NULL, 'coach_recovery'),
  ('Cable triceps kickback', 'isolation', 'triceps', 'cable', 'Day 2', 3, 10, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-12-10. Recovery: free hand on the frame or chest on an incline bench, no unsupported forward lean.', 0, 0, 3300, NULL, 'coach_recovery'),
  ('Dead bug', 'accessory', 'abs', 'bodyweight', 'Day 2', 4, 8, 12, NULL, NULL, 0, 0, NULL, 0, 'Replaces hanging knee raises (loaded lumbar flexion). 8-12 slow reps per side, low back held to the floor. End the set when the low back lifts, not at failure.', 0, 0, 3310, NULL, 'coach_recovery'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 2', 1, 30, 30, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 30 min, fasted or post-workout. Log 0 as the weight. Recovery: brisk or incline walking. No rowing machine.', 0, 0, 3320, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND day_template='Day 2');

-- ==================== DAY 3 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Leg extension', 'main', 'quads', 'machine', 'Day 3', 5, 10, 15, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 15-12-12-10-10.', 0, 0, 3300, NULL, 'coach_recovery'),
  ('Spanish squat', 'compound', 'quads', NULL, 'Day 3', 4, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-8. Replaces the Smith or barbell squat (bar load through the spine). Band behind the knees, torso upright, controlled reps.', 0, 0, 3310, NULL, 'coach_recovery'),
  ('Reverse Nordic', 'accessory', 'quads', 'bodyweight', 'Day 3', 4, 12, 15, NULL, NULL, 0, 0, NULL, 0, 'Coach reps: 15-15-12-12. Replaces the leg press (low back rounds at the bottom). Hips extended, glutes tight. Shorten the range or hold a support if 15 is out of reach.', 0, 0, 3320, NULL, 'coach_recovery'),
  ('Leg extension (single-leg)', 'isolation', 'quads', 'machine', 'Day 3', 3, 12, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-12 each leg. Replaces the Bulgarian split squat.', 0, 0, 3330, NULL, 'coach_recovery'),
  ('Seated leg curl', 'isolation', 'hamstrings', 'machine', 'Day 3', 4, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-8. Superset with hip abductions.', 0, 0, 3340, NULL, 'coach_recovery'),
  ('Hip abduction', 'isolation', 'glutes', 'machine', 'Day 3', 4, 12, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-12-12. Superset with seated leg curls.', 0, 0, 3350, NULL, 'coach_recovery'),
  ('Lying leg curl', 'isolation', 'hamstrings', 'machine', 'Day 3', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10. Replaces the Smith stiff-leg deadlift (loaded hinge). Hips pressed into the pad.', 0, 0, 3360, NULL, 'coach_recovery'),
  ('Seated calf raise', 'isolation', 'calves', 'machine', 'Day 3', 5, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-15-12-12-10.', 0, 0, 3370, NULL, 'coach_recovery'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 3', 1, 20, 20, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 20 min, fasted or post-workout. Log 0 as the weight. Recovery: brisk or incline walking. No rowing machine.', 0, 0, 3380, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND day_template='Day 3');

-- ==================== DAY 4 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Chin-up', 'compound', 'lats', 'bodyweight', 'Day 4', 3, NULL, NULL, NULL, NULL, 0, 0, NULL, 0, 'All sets to failure. Recovery: strict reps, no kip or swing, step down instead of dropping. End the set when form goes.', 0, 0, 3400, NULL, 'coach_recovery'),
  ('Shoulder-width lat pulldown', 'compound', 'lats', 'cable', 'Day 4', 4, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 3410, NULL, 'coach_recovery'),
  ('Tall-kneeling lat pull (rope)', 'accessory', 'lats', 'cable', 'Day 4', 4, 10, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15-12-12-10. Recovery: the standing lat pull done tall-kneeling, torso upright, no forward lean.', 0, 0, 3420, NULL, 'coach_recovery'),
  ('Chest-supported machine row', 'main', 'back', 'machine', 'Day 4', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10. Replaces the barbell bent-over row (loaded hinge).', 0, 0, 3430, NULL, 'coach_recovery'),
  ('Seal row (dumbbell)', 'compound', 'back', 'dumbbell', 'Day 4', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10. Replaces the deadlift or rack pull (loaded hinge). Lie face down on a high bench, row from a dead hang.', 0, 0, 3440, NULL, 'coach_recovery'),
  ('Close-grip lat pulldown', 'accessory', 'lats', 'cable', 'Day 4', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10.', 0, 0, 3450, NULL, 'coach_recovery'),
  ('Concentration dumbbell curl', 'isolation', 'biceps', 'dumbbell', 'Day 4', 4, 10, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-12-12-10.', 0, 0, 3460, NULL, 'coach_recovery'),
  ('EZ-bar curl', 'isolation', 'biceps', 'ez_bar', 'Day 4', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 3470, NULL, 'coach_recovery'),
  ('Dumbbell hammer curl', 'isolation', 'biceps', 'dumbbell', 'Day 4', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10 (the sheet lists 3 sets but 4 rep targets).', 0, 0, 3480, NULL, 'coach_recovery'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 4', 1, 25, 25, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 25 min, fasted or post-workout. Log 0 as the weight. Recovery: brisk or incline walking. No rowing machine.', 0, 0, 3490, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND day_template='Day 4');

-- ==================== DAY 5 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Hammer Strength shoulder press', 'main', 'shoulders', 'machine', 'Day 5', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 1, 'Coach reps: 12-12-10-10. Recovery: back flat on the pad throughout.', 0, 0, 3500, NULL, 'coach_recovery'),
  ('Seated dumbbell lateral raise', 'isolation', 'shoulders', 'dumbbell', 'Day 5', 3, 12, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with upright rows: 12 lateral raises then 10 upright rows. Recovery: the side lateral raise done seated, no body swing.', 0, 0, 3510, NULL, 'coach_recovery'),
  ('Upright row', 'accessory', 'shoulders', NULL, 'Day 5', 3, 10, 10, NULL, NULL, 2.5, NULL, NULL, 0, 'Superset with side lateral raises: 12 lateral raises then 10 upright rows. Recovery: light and strict, no hip drive, elbows no higher than the shoulders.', 0, 0, 3520, NULL, 'coach_recovery'),
  ('Cable crossover', 'isolation', 'chest', 'cable', 'Day 5', 3, 12, 15, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 15-15-12.', 0, 0, 3530, NULL, 'coach_recovery'),
  ('Incline bench dumbbell press', 'compound', 'chest', 'dumbbell', 'Day 5', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Recovery: have the dumbbells handed to you or kick them up from the knees.', 0, 0, 3540, NULL, 'coach_recovery'),
  ('Decline machine or bench press', 'compound', 'chest', 'machine', 'Day 5', 4, 8, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-10-10-8. Recovery: use the machine.', 0, 0, 3550, NULL, 'coach_recovery'),
  ('Decline cable flye', 'isolation', 'chest', 'cable', 'Day 5', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10. Superset with chest-supported shrugs.', 0, 0, 3560, NULL, 'coach_recovery'),
  ('Chest-supported dumbbell shrug', 'isolation', 'traps', 'dumbbell', 'Day 5', 3, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10. Superset with decline cable flyes. Replaces the standing shrug (heavy load held through the spine). Chest on an incline bench.', 0, 0, 3570, NULL, 'coach_recovery'),
  ('Machine rear delt flye', 'isolation', 'rear delts', 'machine', 'Day 5', 4, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 3580, NULL, 'coach_recovery'),
  ('Single-arm rope triceps extension', 'isolation', 'triceps', 'cable', 'Day 5', 3, 10, 10, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 10-10-10.', 0, 0, 3590, NULL, 'coach_recovery'),
  ('Behind-the-neck dumbbell extension', 'isolation', 'triceps', 'dumbbell', 'Day 5', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-12-10. Recovery: seated against an upright back pad, never standing.', 0, 0, 3600, NULL, 'coach_recovery'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 5', 1, 30, 30, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 30 min, fasted or post-workout. Log 0 as the weight. Recovery: brisk or incline walking. No rowing machine.', 0, 0, 3610, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND day_template='Day 5');

-- ==================== DAY 6 ====================
INSERT INTO exercises (name, category, muscle_group, equipment, day_template, prescribed_sets, prescribed_reps_low, prescribed_reps_high, prescribed_rpe_low, prescribed_rpe_high, progression_lb, starting_load_lb, rest_seconds, is_main_lift, notes, custom, archived, sort_order, preferred_unit, plan_variant)
SELECT * FROM (VALUES
  ('Seated hamstring curl', 'isolation', 'hamstrings', 'machine', 'Day 6', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Superset with hip abductions.', 0, 0, 3600, NULL, 'coach_recovery'),
  ('Hip abduction', 'isolation', 'glutes', 'machine', 'Day 6', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10. Superset with seated hamstring curls.', 0, 0, 3610, NULL, 'coach_recovery'),
  ('Smith machine hip thrust', 'main', 'glutes', 'smith', 'Day 6', 4, 10, 12, NULL, NULL, 10, NULL, NULL, 1, 'Coach reps: 12-12-12-10. Recovery: finish with ribs down and glutes tight, no arch in the low back at the top.', 0, 0, 3620, NULL, 'coach_recovery'),
  ('Cable glute kickback', 'accessory', 'glutes', 'cable', 'Day 6', 3, 10, 12, NULL, NULL, 2.5, NULL, NULL, 0, 'Coach reps: 12-10-10 each leg. Replaces the Smith reverse lunge (bar load through the spine). Hold the frame, trunk still.', 0, 0, 3630, NULL, 'coach_recovery'),
  ('Lying hamstring curl', 'isolation', 'hamstrings', 'machine', 'Day 6', 3, 10, 10, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 10-10-10. Recovery: hips pressed into the pad.', 0, 0, 3640, NULL, 'coach_recovery'),
  ('Leg extension', 'isolation', 'quads', 'machine', 'Day 6', 4, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-12-10-10.', 0, 0, 3650, NULL, 'coach_recovery'),
  ('Spanish squat', 'compound', 'quads', NULL, 'Day 6', 2, 10, 12, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 12-10. Replaces the deep hack squat (shoulder-pad load, low back rounds at depth). Band behind the knees, torso upright.', 0, 0, 3660, NULL, 'coach_recovery'),
  ('Seated calf raise', 'isolation', 'calves', 'machine', 'Day 6', 4, 15, 15, NULL, NULL, 5, NULL, NULL, 0, 'Coach reps: 15 each set. Superset with side planks.', 0, 0, 3670, NULL, 'coach_recovery'),
  ('Side plank', 'accessory', 'abs', 'bodyweight', 'Day 6', 4, 20, 45, NULL, NULL, 0, 0, NULL, 0, 'Replaces decline sit-ups (loaded lumbar flexion). Reps = seconds per side. Superset with seated calf raises. End the hold when the hips sag, not at failure.', 0, 0, 3680, NULL, 'coach_recovery'),
  ('Cardio', 'cardio', 'cardio', NULL, 'Day 6', 1, 15, 15, NULL, NULL, 0, 0, NULL, 0, 'Reps = minutes: 15 min, fasted or post-workout. Log 0 as the weight. Recovery: brisk or incline walking. No rowing machine.', 0, 0, 3690, NULL, 'coach_recovery')
) WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE plan_variant='coach_recovery' AND day_template='Day 6');

-- EXPECT 64: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0;
-- EXPECT 6: SELECT COUNT(DISTINCT day_template) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0;
-- EXPECT 211: SELECT COALESCE(SUM(prescribed_sets),0) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND muscle_group<>'cardio';
-- EXPECT 6: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND muscle_group='cardio';
-- EXPECT 6: SELECT COUNT(*) FROM exercises WHERE plan_variant='coach_recovery' AND archived=0 AND is_main_lift=1;
