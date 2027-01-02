import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Daily Log — one row per day, keyed by date (YYYY-MM-DD)
export const dailyLogs = sqliteTable("daily_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull().unique(), // YYYY-MM-DD
  week: integer("week"), // 1..52
  phase: text("phase"), // Cut 1 / Br1 / Cut 2 / Br2 / Cut 3 / Br3 / Cut 4
  morningWeight: real("morning_weight"),
  kcal: integer("kcal"),
  proteinG: integer("protein_g"),
  carbG: integer("carb_g"),
  fatG: integer("fat_g"),
  steps: integer("steps"),
  whoopRecovery: integer("whoop_recovery"),
  whoopStrain: real("whoop_strain"),
  ouraSleepScore: integer("oura_sleep_score"),
  sleepHours: real("sleep_hours"),
  rhr: integer("rhr"),
  hrv: integer("hrv"),
  energy: integer("energy"), // 1-10 subjective
  hunger: integer("hunger"), // 1-10
  mood: integer("mood"), // 1-10
  libido: integer("libido"), // 1-10
  caffeineMg: integer("caffeine_mg"),
  rest: integer("rest", { mode: "boolean" }),
  notes: text("notes"),
});

export const insertDailyLogSchema = createInsertSchema(dailyLogs).omit({ id: true });
export type InsertDailyLog = z.infer<typeof insertDailyLogSchema>;
export type DailyLog = typeof dailyLogs.$inferSelect;

// Daily Target — one saved snapshot per date of the §3 empirical-intake computation.
// This is the durable "rolling number" record for the Daily Target page: what the
// plan said to eat on a given day, why (which TDEE basis), and the inputs behind it.
// Keyed by date so it is idempotent (recomputing a day overwrites its snapshot).
export const dailyTargets = sqliteTable("daily_targets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull().unique(),        // YYYY-MM-DD the target applies to
  phaseId: text("phase_id"),                     // auto-detected plan phase id (e.g. "cut-a")
  phaseName: text("phase_name"),
  phaseType: text("phase_type"),                 // cut / deep_cut / build / maintenance
  dayType: text("day_type"),                     // train / refeed / rest
  tdeeBasis: text("tdee_basis"),                 // "empirical" | "table" — which §3 path was used
  tdeeUsed: integer("tdee_used"),                // the TDEE that drove the number (kcal)
  tableTdee: integer("table_tdee"),              // §3.1 lookup TDEE (weight × modelled AT)
  empiricalTdee: integer("empirical_tdee"),      // avg_intake + weight-trend deficit, or null if not ready
  empiricalReady: integer("empirical_ready", { mode: "boolean" }), // true once >=28d paired data
  windowDays: integer("window_days"),            // rolling window length used (14)
  phaseDeficit: integer("phase_deficit"),        // §3.2 signed: +deficit / -surplus / 0
  targetKcal: integer("target_kcal"),            // weekly-average target = TDEE - deficit
  dayTargetKcal: integer("day_target_kcal"),     // day-type-cycled target for this specific day
  proteinG: integer("protein_g"),
  fatG: integer("fat_g"),
  carbG: integer("carb_g"),
  weightUsed: real("weight_used"),               // rolling-avg morning weight that fed the lookup
  atPct: real("at_pct"),                         // modelled adaptive-thermogenesis % used for table lookup
  computedAt: text("computed_at"),               // ISO timestamp the snapshot was written
});

export const insertDailyTargetSchema = createInsertSchema(dailyTargets).omit({ id: true });
export type InsertDailyTarget = z.infer<typeof insertDailyTargetSchema>;
export type DailyTarget = typeof dailyTargets.$inferSelect;

// Weekly Review — coach-style summary, one row per completed week
export const weeklyReviews = sqliteTable("weekly_reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  week: integer("week").notNull().unique(),
  phase: text("phase"),
  avgWeight: real("avg_weight"),
  prevAvgWeight: real("prev_avg_weight"),
  actualPace: real("actual_pace"), // lb/wk (positive = loss)
  targetPace: real("target_pace"),
  paceFlag: text("pace_flag"), // green / yellow / red
  avgKcal: integer("avg_kcal"),
  avgProtein: integer("avg_protein"),
  avgSteps: integer("avg_steps"),
  avgRecovery: integer("avg_recovery"),
  avgSleep: real("avg_sleep"),
  avgEnergy: real("avg_energy"),
  avgHunger: real("avg_hunger"),
  adjustment: text("adjustment"), // e.g. "+100 kcal/d (§3 pull-back)"
  notes: text("notes"),
});

export const insertWeeklyReviewSchema = createInsertSchema(weeklyReviews).omit({ id: true });
export type InsertWeeklyReview = z.infer<typeof insertWeeklyReviewSchema>;
export type WeeklyReview = typeof weeklyReviews.$inferSelect;

// Strength Log — per session, per lift (compound lifts only)
export const strengthLogs = sqliteTable("strength_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  week: integer("week"),
  phase: text("phase"),
  lift: text("lift").notNull(), // Squat / Bench / Deadlift / OHP / Row
  topSetWeight: real("top_set_weight"),
  topSetReps: integer("top_set_reps"),
  rpe: real("rpe"),
  e1rm: real("e1rm"), // Epley: weight * (1 + reps/30)
  notes: text("notes"),
});

export const insertStrengthLogSchema = createInsertSchema(strengthLogs).omit({ id: true, e1rm: true });
export type InsertStrengthLog = z.infer<typeof insertStrengthLogSchema>;
export type StrengthLog = typeof strengthLogs.$inferSelect;

// Phase Transition / DEXA log
export const phaseTransitions = sqliteTable("phase_transitions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  week: integer("week").notNull(),
  milestone: text("milestone").notNull(), // "Baseline" / "End Cut 1" / "Wk 24 DEXA" etc.
  weightLb: real("weight_lb"),
  bodyFatPct: real("body_fat_pct"),
  ffmLb: real("ffm_lb"),
  fatMassLb: real("fat_mass_lb"),
  bmdTscore: real("bmd_tscore"),
  visceralFat: real("visceral_fat"),
  ffmRetentionPct: real("ffm_retention_pct"),
  notes: text("notes"),
});

export const insertPhaseTransitionSchema = createInsertSchema(phaseTransitions).omit({ id: true });
export type InsertPhaseTransition = z.infer<typeof insertPhaseTransitionSchema>;
export type PhaseTransition = typeof phaseTransitions.$inferSelect;

// ===================================================================
// Workout Tracker — comprehensive set-by-set logging w/ progression
// ===================================================================

// Exercise catalog — seeded from v9.7 program, user can add custom.
export const exercises = sqliteTable("exercises", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // NOTE: name is intentionally NOT unique — same lift may appear on multiple days
  // (e.g. Back squat on both Lower A and Lower B) and as both active and archived rows.
  name: text("name").notNull(),                  // e.g. "Bench press"
  category: text("category"),                     // "main" | "accessory" | "isolation"
  muscleGroup: text("muscle_group"),              // "chest" | "back" | "legs" | "shoulders" | "arms" | "core" | "calves"
  equipment: text("equipment"),                   // "barbell" | "dumbbell" | "cable" | "machine" | "bodyweight"
  dayTemplate: text("day_template"),              // "Upper A" | "Lower A" | "Upper B" | "Lower B" | "Saturday" | null
  prescribedSets: integer("prescribed_sets"),     // e.g. 3
  prescribedRepsLow: integer("prescribed_reps_low"),   // e.g. 5 (or 8 for 8-10 range)
  prescribedRepsHigh: integer("prescribed_reps_high"), // e.g. 5 or 10
  prescribedRpeLow: real("prescribed_rpe_low"),   // e.g. 7
  prescribedRpeHigh: real("prescribed_rpe_high"), // e.g. 8
  progressionLb: real("progression_lb"),          // +5, +10, +2.5 — load to add when target hit
  startingLoadLb: real("starting_load_lb"),       // suggested starting load if no history
  restSeconds: integer("rest_seconds"),           // this exercise's own rest; used only while restCustom is on
  // True once a rest time was set by hand on this exercise. While false, the
  // exercise follows the tracker's two rest timers (shared/restTimers.ts).
  restCustom: integer("rest_custom", { mode: "boolean" }).default(false),
  isMainLift: integer("is_main_lift", { mode: "boolean" }).default(false),
  notes: text("notes"),
  custom: integer("custom", { mode: "boolean" }).default(false),
  archived: integer("archived", { mode: "boolean" }).default(false),
  sortOrder: integer("sort_order").default(0),
  preferredUnit: text("preferred_unit"),          // "lb" | "kg" | null — overrides global unit if set
  // Which plan variant this exercise belongs to: "standard" | "recovery".
  //
  // The two variants are mutually exclusive in use — you run either the normal
  // program or the lumbar-disc recovery program, never both in the same week.
  // That matters because the set allocator derives its weekly target from the
  // sum of all non-archived baseline sets (see shared/setAllocation.ts). If both
  // variants were visible at once the target would double and every prescribed
  // set count, MEV/MAV gauge, and volume readout would be wrong.
  //
  // So storage.getExercises() filters to the ACTIVE variant only (settings
  // .activePlanVariant). Inactive-variant rows stay in the table untouched —
  // they are NOT archived, so they keep their ids and every set_logs FK
  // referencing them remains intact and queryable regardless of which variant
  // is live.
  planVariant: text("plan_variant").default("standard"),
});
export const insertExerciseSchema = createInsertSchema(exercises).omit({ id: true });
export type InsertExercise = z.infer<typeof insertExerciseSchema>;
export type Exercise = typeof exercises.$inferSelect;

// Workout session — one row per training day
export const workoutSessions = sqliteTable("workout_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),                 // YYYY-MM-DD
  dayTemplate: text("day_template"),            // "Upper A" / "Lower A" etc.
  week: integer("week"),
  phase: text("phase"),                         // "B1" / "B2" / "B3" / "M1" / "M2" / "Reverse"
  bodyweightLb: real("bodyweight_lb"),
  durationMin: integer("duration_min"),
  preworkoutCaffeineMg: integer("preworkout_caffeine_mg"),
  energy: integer("energy"),                    // 1-10
  notes: text("notes"),
  completed: integer("completed", { mode: "boolean" }).default(false),
  exerciseIdsJson: text("exercise_ids_json"),    // JSON array of exercise ids — if set, overrides day-template filter
  // JSON map of { [exerciseId]: { sets: [{ setNumber, weightLb, reps, rpe }], snapshotDate } }
  // When a session is created from a template, this carries the template's prescription snapshot
  // so the UI can pre-fill weight/reps/RPE for each set before the user logs anything.
  prescriptionsJson: text("prescriptions_json"),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP"),
});
export const insertWorkoutSessionSchema = createInsertSchema(workoutSessions).omit({ id: true, createdAt: true });
export type InsertWorkoutSession = z.infer<typeof insertWorkoutSessionSchema>;
export type WorkoutSession = typeof workoutSessions.$inferSelect;

// Set log — every set of every exercise in every session
export const setLogs = sqliteTable("set_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  exerciseId: integer("exercise_id").notNull(),
  setNumber: integer("set_number").notNull(),   // 1, 2, 3 ...
  weightLb: real("weight_lb"),                  // canonical: always stored in LB
  reps: integer("reps"),
  rpe: real("rpe"),
  isWarmup: integer("is_warmup", { mode: "boolean" }).default(false),
  isWorking: integer("is_working", { mode: "boolean" }).default(true),
  failed: integer("failed", { mode: "boolean" }).default(false),
  notes: text("notes"),
  // Cardio entries only (exercise muscle_group = 'cardio'). The minutes are
  // also written to reps, rounded, with weight 0, so older code that counts a
  // logged set keeps working.
  durationMin: real("duration_min"),
  speed: real("speed"),                          // as shown on the machine
  speedUnit: text("speed_unit"),                 // "mph" | "kmh"; null on entries logged before the choice existed
  incline: real("incline"),                      // percent
});
export const insertSetLogSchema = createInsertSchema(setLogs).omit({ id: true });
export type InsertSetLog = z.infer<typeof insertSetLogSchema>;
export type SetLog = typeof setLogs.$inferSelect;

// One date that has a weight training session with at least one logged set.
// The Daily Log calendar uses it to decide whether a training day is complete.
export type WorkoutDay = {
  date: string;       // YYYY-MM-DD
  sets: number;       // logged sets that day, warm-ups not counted
  labels: string[];   // the sessions' day names ("Day 3", "Mon"); empty for a blank session
};

// Settings — singleton row
export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  programStartDate: text("program_start_date").notNull(), // YYYY-MM-DD
  baselineWeight: real("baseline_weight").notNull(),
  baselineBfPct: real("baseline_bf_pct").notNull(),
  baselineFfm: real("baseline_ffm").notNull(),
  targetWeight: real("target_weight").notNull(),
  targetBfPct: real("target_bf_pct").notNull(),
  weightUnit: text("weight_unit").default("lb"),  // "lb" | "kg" — display preference
  // Which exercise plan variant is currently live: "standard" | "recovery".
  // Server-side so the choice syncs across every device.
  activePlanVariant: text("active_plan_variant").default("standard"),
  // Training phase picked by hand, and the first day it stops applying (shared/activePhase.ts).
  phaseOverrideId: integer("phase_override_id"),
  phaseOverrideUntil: text("phase_override_until"),
  // The tracker's two rest timers, in seconds (0 = off). Every exercise uses
  // one of them unless it has its own rest set by hand (exercises.restCustom).
  restMainSeconds: integer("rest_main_seconds").default(120),
  restAccessorySeconds: integer("rest_accessory_seconds").default(75),
  // The speed unit last picked on a cardio line ("mph" | "kmh"), offered first next time.
  cardioSpeedUnit: text("cardio_speed_unit"),
});

export const insertSettingsSchema = createInsertSchema(settings).omit({ id: true });
export type InsertSettings = z.infer<typeof insertSettingsSchema>;
export type Settings = typeof settings.$inferSelect;

// Workout templates — saved exercise lists that can be cloned into a new session
export const workoutTemplates = sqliteTable("workout_templates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),                     // "Upper A — Bench day"
  dayTemplate: text("day_template"),                // "Upper A" / custom
  description: text("description"),
  exerciseIdsJson: text("exercise_ids_json").notNull(), // JSON array of exercise IDs in order
  // JSON map of { [exerciseId]: { sets: [{ setNumber, weightLb, reps, rpe }], snapshotDate } }
  // Snapshot of the per-exercise prescriptions (sets/reps/RPE/weight) at save time, sourced from
  // the saved session's logged sets or, if absent, the most recent prior session containing that exercise.
  prescriptionsJson: text("prescriptions_json"),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP"),
});
export const insertWorkoutTemplateSchema = createInsertSchema(workoutTemplates).omit({ id: true, createdAt: true });
export type InsertWorkoutTemplate = z.infer<typeof insertWorkoutTemplateSchema>;
export type WorkoutTemplate = typeof workoutTemplates.$inferSelect;

// ===================================================================
// Training periodization — Accumulation / Deload / Intensification
// blocks layered over the cut diet phases. Affects prescribed set
// counts (via setMultiplier) and the volume page's target zones.
// ===================================================================
export const trainingPhases = sqliteTable("training_phases", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),                       // "Accumulation 1" / "Deload 1" / etc.
  type: text("type").notNull(),                       // "accumulation" | "deload" | "intensification"
  startDate: text("start_date").notNull(),            // YYYY-MM-DD
  endDate: text("end_date").notNull(),                // YYYY-MM-DD inclusive
  setMultiplier: real("set_multiplier").notNull(),    // 1.0 / 0.5 / 0.75
  rpeTarget: text("rpe_target"),                      // "7-8" / "5-6" / "8-9"
  repFocus: text("rep_focus"),                        // "8-12" / "easy" / "5-8"
  isActive: integer("is_active", { mode: "boolean" }).default(false),
  notes: text("notes"),
  sortOrder: integer("sort_order").default(0),
});
export const insertTrainingPhaseSchema = createInsertSchema(trainingPhases).omit({ id: true });
export type InsertTrainingPhase = z.infer<typeof insertTrainingPhaseSchema>;
export type TrainingPhase = typeof trainingPhases.$inferSelect;

// ===================================================================
// Exercise Library — DB-backed catalog of 600+ lifts the user can
// browse, filter, and import into the active program. Distinct from
// `exercises` (the user's program). User can add/edit/archive entries.
// ===================================================================
export const exerciseLibrary = sqliteTable("exercise_library", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),          // library names ARE unique
  muscleGroup: text("muscle_group").notNull(),    // chest, back, biceps, ... cardio
  equipment: text("equipment").notNull(),         // barbell, dumbbell, cable, machine, ...
  category: text("category"),                     // compound | isolation | accessory | cardio | plyometric | mobility
  mechanic: text("mechanic"),                     // push | pull | hinge | squat | lunge | carry | rotation | isolation | cardio
  custom: integer("custom", { mode: "boolean" }).default(false),     // user-added entries
  archived: integer("archived", { mode: "boolean" }).default(false),
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP"),
  updatedAt: text("updated_at"),
});
export const insertExerciseLibrarySchema = createInsertSchema(exerciseLibrary).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertExerciseLibrary = z.infer<typeof insertExerciseLibrarySchema>;
export type ExerciseLibrary = typeof exerciseLibrary.$inferSelect;
