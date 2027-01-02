import {
  dailyLogs, dailyTargets, weeklyReviews, strengthLogs, phaseTransitions, settings,
  exercises, workoutSessions, setLogs, workoutTemplates, trainingPhases,
  exerciseLibrary,
} from '@shared/schema';
import type {
  DailyLog, InsertDailyLog,
  DailyTarget, InsertDailyTarget,
  WeeklyReview, InsertWeeklyReview,
  StrengthLog, InsertStrengthLog,
  PhaseTransition, InsertPhaseTransition,
  Settings, InsertSettings,
  Exercise, InsertExercise,
  WorkoutSession, InsertWorkoutSession,
  SetLog, InsertSetLog, WorkoutDay,
  WorkoutTemplate, InsertWorkoutTemplate,
  TrainingPhase, InsertTrainingPhase,
  ExerciseLibrary, InsertExerciseLibrary,
} from '@shared/schema';
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, desc, asc, and, or, isNull, sql } from "drizzle-orm";
import planSeed from "./planSeed.json";
import { EXERCISE_LIBRARY } from "./exerciseLibrary";
import { PHASE_SCHEDULE, weekStartDate, weekEndDate, weekAndPhase, moveReviewWeek, moveScanWeek, phaseDates } from "@shared/phaseSchedule";
import { isDeficitPhase, overrideUntil, resolvePhase, scheduledPhase } from "@shared/activePhase";
import { numberInUnit, relabelWeightLb, type SpeedUnit, type WeightUnit } from "@shared/units";
import { rangeProblem } from "@shared/limits";

/** Today's date where the user is (APP_TIMEZONE), not in UTC. */
const todayInAppZone = () => new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TIMEZONE || "Europe/London" }).format(new Date());

export const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

// Create tables if not exists (lightweight bootstrap — no migrations)
sqlite.exec(`
CREATE TABLE IF NOT EXISTS daily_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  week INTEGER, phase TEXT,
  morning_weight REAL, kcal INTEGER,
  protein_g INTEGER, carb_g INTEGER, fat_g INTEGER,
  steps INTEGER, whoop_recovery INTEGER, whoop_strain REAL,
  oura_sleep_score INTEGER, sleep_hours REAL, rhr INTEGER, hrv INTEGER,
  energy INTEGER, hunger INTEGER, mood INTEGER, libido INTEGER,
  caffeine_mg INTEGER, rest INTEGER, notes TEXT
);
CREATE TABLE IF NOT EXISTS daily_targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  phase_id TEXT, phase_name TEXT, phase_type TEXT, day_type TEXT,
  tdee_basis TEXT, tdee_used INTEGER, table_tdee INTEGER,
  empirical_tdee INTEGER, empirical_ready INTEGER, window_days INTEGER,
  phase_deficit INTEGER, target_kcal INTEGER, day_target_kcal INTEGER,
  protein_g INTEGER, fat_g INTEGER, carb_g INTEGER,
  weight_used REAL, at_pct REAL, computed_at TEXT
);
CREATE TABLE IF NOT EXISTS weekly_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week INTEGER NOT NULL UNIQUE,
  phase TEXT, avg_weight REAL, prev_avg_weight REAL,
  actual_pace REAL, target_pace REAL, pace_flag TEXT,
  avg_kcal INTEGER, avg_protein INTEGER, avg_steps INTEGER,
  avg_recovery INTEGER, avg_sleep REAL,
  avg_energy REAL, avg_hunger REAL,
  adjustment TEXT, notes TEXT
);
CREATE TABLE IF NOT EXISTS strength_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  week INTEGER, phase TEXT, lift TEXT NOT NULL,
  top_set_weight REAL, top_set_reps INTEGER, rpe REAL,
  e1rm REAL, notes TEXT
);
CREATE TABLE IF NOT EXISTS phase_transitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL, week INTEGER NOT NULL,
  milestone TEXT NOT NULL,
  weight_lb REAL, body_fat_pct REAL, ffm_lb REAL,
  fat_mass_lb REAL, bmd_tscore REAL, visceral_fat REAL,
  ffm_retention_pct REAL, notes TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_start_date TEXT NOT NULL,
  baseline_weight REAL NOT NULL,
  baseline_bf_pct REAL NOT NULL,
  baseline_ffm REAL NOT NULL,
  target_weight REAL NOT NULL,
  target_bf_pct REAL NOT NULL,
  weight_unit TEXT DEFAULT 'lb'
);
-- exercises.name was UNIQUE in earlier versions. Constraint is dropped via migration
-- below (rebuildExercisesWithoutUnique) to allow the same lift on multiple days.
CREATE TABLE IF NOT EXISTS exercises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT, muscle_group TEXT, equipment TEXT,
  day_template TEXT,
  prescribed_sets INTEGER, prescribed_reps_low INTEGER, prescribed_reps_high INTEGER,
  prescribed_rpe_low REAL, prescribed_rpe_high REAL,
  progression_lb REAL, starting_load_lb REAL, rest_seconds INTEGER,
  is_main_lift INTEGER DEFAULT 0,
  notes TEXT,
  custom INTEGER DEFAULT 0,
  archived INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  preferred_unit TEXT
);
CREATE TABLE IF NOT EXISTS workout_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  day_template TEXT,
  week INTEGER, phase TEXT,
  bodyweight_lb REAL, duration_min INTEGER,
  preworkout_caffeine_mg INTEGER, energy INTEGER,
  notes TEXT,
  completed INTEGER DEFAULT 0,
  exercise_ids_json TEXT,
  prescriptions_json TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS set_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  exercise_id INTEGER NOT NULL,
  set_number INTEGER NOT NULL,
  weight_lb REAL, reps INTEGER, rpe REAL,
  is_warmup INTEGER DEFAULT 0,
  is_working INTEGER DEFAULT 1,
  failed INTEGER DEFAULT 0,
  notes TEXT,
  FOREIGN KEY (session_id) REFERENCES workout_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (exercise_id) REFERENCES exercises(id)
);
CREATE INDEX IF NOT EXISTS idx_set_logs_session ON set_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_set_logs_exercise ON set_logs(exercise_id);
CREATE INDEX IF NOT EXISTS idx_workout_sessions_date ON workout_sessions(date);
CREATE TABLE IF NOT EXISTS workout_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  day_template TEXT,
  description TEXT,
  exercise_ids_json TEXT NOT NULL,
  prescriptions_json TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS training_phases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  set_multiplier REAL NOT NULL,
  rpe_target TEXT,
  rep_focus TEXT,
  is_active INTEGER DEFAULT 0,
  notes TEXT,
  sort_order INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_training_phases_active ON training_phases(is_active);
`);

// Migrate settings: add weight_unit column if missing (idempotent)
try {
  sqlite.exec(`ALTER TABLE settings ADD COLUMN weight_unit TEXT DEFAULT 'lb'`);
} catch (e) { /* column already exists */ }

// Migrate exercises: add preferred_unit column if missing (idempotent)
try {
  sqlite.exec(`ALTER TABLE exercises ADD COLUMN preferred_unit TEXT`);
} catch (e) { /* column already exists */ }

// Migrate workout_sessions: add exercise_ids_json column if missing (idempotent)
try {
  sqlite.exec(`ALTER TABLE workout_sessions ADD COLUMN exercise_ids_json TEXT`);
} catch (e) { /* column already exists */ }

// Migrate workout_sessions: add prescriptions_json column if missing (idempotent)
try {
  sqlite.exec(`ALTER TABLE workout_sessions ADD COLUMN prescriptions_json TEXT`);
} catch (e) { /* column already exists */ }

// Migrate workout_templates: add prescriptions_json column if missing (idempotent)
try {
  sqlite.exec(`ALTER TABLE workout_templates ADD COLUMN prescriptions_json TEXT`);
} catch (e) { /* column already exists */ }

// Migrate exercises: add plan_variant column if missing (idempotent).
// Existing rows default to 'standard' so the live program is unaffected.
try {
  sqlite.exec(`ALTER TABLE exercises ADD COLUMN plan_variant TEXT DEFAULT 'standard'`);
} catch (e) { /* column already exists */ }
try {
  sqlite.exec(`UPDATE exercises SET plan_variant = 'standard' WHERE plan_variant IS NULL`);
} catch (e) { /* table not ready */ }

// Migrate settings: a training phase picked by hand (idempotent).
for (const col of ["phase_override_id INTEGER", "phase_override_until TEXT"]) {
  try { sqlite.exec(`ALTER TABLE settings ADD COLUMN ${col}`); } catch (e) { /* column already exists */ }
}

// Migrate settings: add active_plan_variant column if missing (idempotent).
try {
  sqlite.exec(`ALTER TABLE settings ADD COLUMN active_plan_variant TEXT DEFAULT 'standard'`);
} catch (e) { /* column already exists */ }
try {
  sqlite.exec(`UPDATE settings SET active_plan_variant = 'standard' WHERE active_plan_variant IS NULL`);
} catch (e) { /* table not ready */ }

// ---------------------------------------------------------------------------
// Migration: drop UNIQUE constraint on exercises.name (idempotent).
// Rebuilds the table without the unique constraint if it's still present,
// preserving all rows and the FK from set_logs.exercise_id.
// ---------------------------------------------------------------------------
try {
  // SQLite stores UNIQUE constraints as auto-indexes. Detect by inspecting
  // the CREATE statement in sqlite_master.
  const row = sqlite
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='exercises'")
    .get() as { sql?: string } | undefined;
  if (row?.sql && /name\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(row.sql)) {
    console.log("Migrating exercises table: dropping UNIQUE on name\u2026");
    sqlite.exec("PRAGMA foreign_keys = OFF;");
    sqlite.exec("BEGIN;");
    try {
      sqlite.exec(`
        CREATE TABLE exercises_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          category TEXT, muscle_group TEXT, equipment TEXT,
          day_template TEXT,
          prescribed_sets INTEGER, prescribed_reps_low INTEGER, prescribed_reps_high INTEGER,
          prescribed_rpe_low REAL, prescribed_rpe_high REAL,
          progression_lb REAL, starting_load_lb REAL, rest_seconds INTEGER,
          is_main_lift INTEGER DEFAULT 0,
          notes TEXT,
          custom INTEGER DEFAULT 0,
          archived INTEGER DEFAULT 0,
          sort_order INTEGER DEFAULT 0,
          preferred_unit TEXT
        );
        INSERT INTO exercises_new SELECT * FROM exercises;
        DROP TABLE exercises;
        ALTER TABLE exercises_new RENAME TO exercises;
      `);
      sqlite.exec("COMMIT;");
      console.log("exercises table migrated (UNIQUE on name dropped).");
    } catch (e) {
      sqlite.exec("ROLLBACK;");
      throw e;
    } finally {
      sqlite.exec("PRAGMA foreign_keys = ON;");
    }
  }
} catch (e) {
  console.error("exercises UNIQUE-drop migration failed:", e);
}

// ---------------------------------------------------------------------------
// exercise_library table — DB-backed catalog of all known lifts.
// Replaces the read-only hardcoded EXERCISE_LIBRARY array as the source of
// truth at runtime. The hardcoded array remains the seed.
// ---------------------------------------------------------------------------
sqlite.exec(`
CREATE TABLE IF NOT EXISTS exercise_library (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  muscle_group TEXT NOT NULL,
  equipment TEXT NOT NULL,
  category TEXT,
  mechanic TEXT,
  custom INTEGER DEFAULT 0,
  archived INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_exercise_library_muscle ON exercise_library(muscle_group);
CREATE INDEX IF NOT EXISTS idx_exercise_library_archived ON exercise_library(archived);
`);

// ---------------------------------------------------------------------------
// Rest timers, cardio entries and closed-app alerts (all idempotent). These sit
// after the exercises rebuild above so a rebuilt table still gets the column.
// ---------------------------------------------------------------------------
for (const col of ["rest_main_seconds INTEGER DEFAULT 120", "rest_accessory_seconds INTEGER DEFAULT 75"]) {
  try { sqlite.exec(`ALTER TABLE settings ADD COLUMN ${col}`); } catch (e) { /* column already exists */ }
}
try { sqlite.exec(`ALTER TABLE settings ADD COLUMN cardio_speed_unit TEXT`); } catch (e) { /* column already exists */ }
for (const col of ["duration_min REAL", "speed REAL", "incline REAL", "speed_unit TEXT"]) {
  try { sqlite.exec(`ALTER TABLE set_logs ADD COLUMN ${col}`); } catch (e) { /* column already exists */ }
}
try {
  sqlite.exec(`ALTER TABLE exercises ADD COLUMN rest_custom INTEGER DEFAULT 0`);
  // First run only (the ALTER above throws on every later start). The coach
  // plans were seeded with no rest time, apart from the 60 s neck work, so a
  // rest stored on one of their exercises was typed in by hand: keep it as that
  // exercise's own rest. The other plans' seeded rests cannot be told apart
  // from hand-set ones and move to the two timers.
  sqlite.exec(`
    UPDATE exercises SET rest_custom = 1
    WHERE plan_variant IN ('coach', 'coach_recovery')
      AND rest_seconds IS NOT NULL
      AND NOT (muscle_group = 'neck' AND rest_seconds = 60)
  `);
} catch (e) { /* column already exists */ }
sqlite.exec(`
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

export const db = drizzle(sqlite);

// Parse a phase's `rpeTarget` string like "7-8" / "8-9" / "5-6" into [low, high].
// Returns null on unparseable input.
export function parseRpeRange(s: string): [number, number] | null {
  const m = s.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

// Seed settings if empty
const existing = db.select().from(settings).get();
if (!existing) {
  db.insert(settings).values({
    programStartDate: "2026-06-01",
    baselineWeight: 212.7,
    baselineBfPct: 23.7,
    baselineFfm: 162.3,
    targetWeight: 175.0,
    targetBfPct: 11.0,
  }).run();
}

// Seed the exercises of all four plans if the table is empty (new install only).
const existingExercise = db.select().from(exercises).get();
if (!existingExercise) {
  db.insert(exercises).values(planSeed.exercises as any).run();
  console.log(`Seeded ${planSeed.exercises.length} exercises across the four plans`);
}

// Seed exercise_library from the hardcoded EXERCISE_LIBRARY array if empty.
// Library names are unique — dedupe by name (some are cross-listed).
const existingLibRow = db.select().from(exerciseLibrary).get();
if (!existingLibRow) {
  const insertLib = sqlite.prepare(
    `INSERT OR IGNORE INTO exercise_library
     (name, muscle_group, equipment, category, mechanic, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const tx = sqlite.transaction(() => {
    let i = 0;
    for (const e of EXERCISE_LIBRARY) {
      insertLib.run(e.name, e.muscleGroup, e.equipment, e.category ?? null, e.mechanic ?? null, i++);
    }
  });
  tx();
  const count = (sqlite.prepare("SELECT COUNT(*) AS n FROM exercise_library").get() as { n: number }).n;
  console.log(`Seeded ${count} entries into exercise_library`);
}

// Seed baseline DEXA if empty
const existingDexa = db.select().from(phaseTransitions).get();
if (!existingDexa) {
  db.insert(phaseTransitions).values({
    date: "2026-05-26",
    week: 0,
    milestone: "Baseline DEXA",
    weightLb: 212.7,
    bodyFatPct: 23.7,
    ffmLb: 162.3,
    fatMassLb: 50.4,
    bmdTscore: 1.5,
    ffmRetentionPct: 100.0,
    notes: "Starting point — 30.9y, 6'2\"",
  }).run();
}

// Seed the 18 training phases if empty (new install only), dated from the program start.
const existingTrainingPhase = db.select().from(trainingPhases).get();
if (!existingTrainingPhase) {
  const programStart = db.select().from(settings).get()?.programStartDate || new Date().toISOString().slice(0, 10);
  db.insert(trainingPhases).values(planSeed.phases.map((p) => {
    const { start, end } = phaseDates(programStart, p.name)!;
    return { ...p, startDate: start, endDate: end };
  }) as any).run();
  console.log(`Seeded ${planSeed.phases.length} training phases starting ${programStart}`);
}

/** A browser's push address and keys, as the Push API hands them over. */
export type PushSub = { endpoint: string; p256dh: string; auth: string };

export interface IStorage {
  // Daily
  getDailyLogs(): DailyLog[];
  getDailyLogByDate(date: string): DailyLog | undefined;
  upsertDailyLog(log: InsertDailyLog): DailyLog;
  deleteDailyLog(date: string): boolean;
  getDailyTargets(): DailyTarget[];
  getDailyTargetByDate(date: string): DailyTarget | undefined;
  upsertDailyTarget(t: InsertDailyTarget): DailyTarget;
  deleteDailyTarget(date: string): boolean;
  // Weekly
  getWeeklyReviews(): WeeklyReview[];
  upsertWeeklyReview(review: InsertWeeklyReview): WeeklyReview;
  // Strength
  getStrengthLogs(): StrengthLog[];
  createStrengthLog(log: InsertStrengthLog): StrengthLog;
  // Phase
  getPhaseTransitions(): PhaseTransition[];
  createPhaseTransition(t: InsertPhaseTransition): PhaseTransition;
  updatePhaseTransition(id: number, t: Partial<InsertPhaseTransition>): PhaseTransition | undefined;
  deletePhaseTransition(id: number): boolean;
  // Settings
  getSettings(): Settings;
  updateSettings(s: InsertSettings): Settings;
  setWeightUnitForAll(unit: "lb" | "kg"): { settings: Settings; unpinned: number };
  setRestTimers(t: { restMainSeconds?: number; restAccessorySeconds?: number }): Settings;
  setCardioSpeedUnit(unit: SpeedUnit): Settings;
  // Closed-app alerts
  getPushSubscriptions(): PushSub[];
  savePushSubscription(s: PushSub): void;
  deletePushSubscription(endpoint: string): void;
  getKv(key: string): string | undefined;
  setKv(key: string, value: string): void;
  // Exercises
  getExercises(): Exercise[];
  getExercisesAllVariants(): Exercise[];
  getActivePlanVariant(): string;
  setActivePlanVariant(variant: string): string;
  getAllExercisesIncludingArchived(): Exercise[];
  getExerciseById(id: number): Exercise | undefined;
  createExercise(ex: InsertExercise): Exercise;
  updateExercise(id: number, ex: Partial<InsertExercise>): Exercise;
  deleteExercise(id: number): void;
  // Workout sessions
  getWorkoutSessions(): WorkoutSession[];
  getWorkoutSessionById(id: number): WorkoutSession | undefined;
  createWorkoutSession(s: InsertWorkoutSession): WorkoutSession;
  updateWorkoutSession(id: number, s: Partial<InsertWorkoutSession>): WorkoutSession;
  deleteWorkoutSession(id: number): void;
  // Sets
  getSetLogsBySession(sessionId: number): SetLog[];
  getAllSetLogs(): SetLog[];
  getWorkoutDays(): WorkoutDay[];
  relabelSessionExerciseUnit(sessionId: number, exerciseId: number, from: WeightUnit, to: WeightUnit): { sets: number; problem?: string };
  getLastWorkingSetsForExercise(exerciseId: number, limit: number): Array<SetLog & { sessionDate: string }>;
  createSetLog(s: InsertSetLog): SetLog;
  updateSetLog(id: number, s: Partial<InsertSetLog>): SetLog;
  deleteSetLog(id: number): void;
  // Suggestion
  suggestNextWeight(exerciseId: number, currentSessionId?: number): { suggestedWeightLb: number | null; rationale: string; action?: "add" | "hold" | "reduce" | "deload"; lastSessionSummary: any };
  // Progression analytics
  getExerciseProgression(exerciseId: number): Array<{
    date: string; sessionId: number; week: number | null; phase: string | null;
    topWeightLb: number; topReps: number; topRpe: number | null;
    e1rm: number; totalVolume: number; workingSetCount: number;
  }>;
  // Workout templates
  getWorkoutTemplates(): WorkoutTemplate[];
  getWorkoutTemplateById(id: number): WorkoutTemplate | undefined;
  createWorkoutTemplate(t: InsertWorkoutTemplate): WorkoutTemplate;
  updateWorkoutTemplate(id: number, t: Partial<InsertWorkoutTemplate>): WorkoutTemplate;
  deleteWorkoutTemplate(id: number): void;
  saveSessionAsTemplate(sessionId: number, name: string, description?: string): WorkoutTemplate;
  // Training phases (periodization)
  getTrainingPhases(): TrainingPhase[];
  getActiveTrainingPhase(): TrainingPhase | undefined;
  getTrainingPhaseById(id: number): TrainingPhase | undefined;
  createTrainingPhase(p: InsertTrainingPhase): TrainingPhase;
  updateTrainingPhase(id: number, p: Partial<InsertTrainingPhase>): TrainingPhase;
  deleteTrainingPhase(id: number): void;
  setActiveTrainingPhase(id: number): TrainingPhase;
  // Exercise library
  getAllExerciseLibrary(includeArchived?: boolean): ExerciseLibrary[];
  getExerciseLibraryById(id: number): ExerciseLibrary | undefined;
  createExerciseLibrary(p: InsertExerciseLibrary): ExerciseLibrary;
  updateExerciseLibrary(id: number, p: Partial<InsertExerciseLibrary>): ExerciseLibrary;
  deleteExerciseLibrary(id: number, hard?: boolean): void;
}

export class DatabaseStorage implements IStorage {
  getDailyLogs(): DailyLog[] {
    return db.select().from(dailyLogs).orderBy(asc(dailyLogs.date)).all();
  }
  getDailyLogByDate(date: string): DailyLog | undefined {
    return db.select().from(dailyLogs).where(eq(dailyLogs.date, date)).get();
  }
  /** Week and phase always come from the date, whatever the caller sent. */
  private stampWeek<T extends { date: string }>(row: T): T & { week: number; phase: string | null } {
    return { ...row, ...weekAndPhase(row.date, this.getSettings().programStartDate) };
  }
  upsertDailyLog(input: InsertDailyLog): DailyLog {
    const log = this.stampWeek(input);
    const existing = db.select().from(dailyLogs).where(eq(dailyLogs.date, log.date)).get();
    if (existing) {
      return db.update(dailyLogs).set(log).where(eq(dailyLogs.date, log.date)).returning().get();
    }
    return db.insert(dailyLogs).values(log).returning().get();
  }
  deleteDailyLog(date: string): boolean {
    return db.delete(dailyLogs).where(eq(dailyLogs.date, date)).run().changes > 0;
  }
  getDailyTargets(): DailyTarget[] {
    return db.select().from(dailyTargets).orderBy(asc(dailyTargets.date)).all();
  }
  getDailyTargetByDate(date: string): DailyTarget | undefined {
    return db.select().from(dailyTargets).where(eq(dailyTargets.date, date)).get();
  }
  upsertDailyTarget(t: InsertDailyTarget): DailyTarget {
    const existing = db.select().from(dailyTargets).where(eq(dailyTargets.date, t.date)).get();
    if (existing) {
      return db.update(dailyTargets).set(t).where(eq(dailyTargets.date, t.date)).returning().get();
    }
    return db.insert(dailyTargets).values(t).returning().get();
  }
  deleteDailyTarget(date: string): boolean {
    return db.delete(dailyTargets).where(eq(dailyTargets.date, date)).run().changes > 0;
  }
  getWeeklyReviews(): WeeklyReview[] {
    return db.select().from(weeklyReviews).orderBy(asc(weeklyReviews.week)).all();
  }
  deleteWeeklyReview(week: number): boolean {
    return db.delete(weeklyReviews).where(eq(weeklyReviews.week, week)).run().changes > 0;
  }
  upsertWeeklyReview(r: InsertWeeklyReview): WeeklyReview {
    const existing = db.select().from(weeklyReviews).where(eq(weeklyReviews.week, r.week)).get();
    if (existing) {
      return db.update(weeklyReviews).set(r).where(eq(weeklyReviews.week, r.week)).returning().get();
    }
    return db.insert(weeklyReviews).values(r).returning().get();
  }
  getStrengthLogs(): StrengthLog[] {
    return db.select().from(strengthLogs).orderBy(asc(strengthLogs.date)).all();
  }
  createStrengthLog(log: InsertStrengthLog): StrengthLog {
    const e1rm = (log.topSetWeight ?? 0) * (1 + (log.topSetReps ?? 0) / 30);
    return db.insert(strengthLogs).values({ ...log, e1rm }).returning().get();
  }
  getPhaseTransitions(): PhaseTransition[] {
    return db.select().from(phaseTransitions).orderBy(asc(phaseTransitions.week), asc(phaseTransitions.date)).all();
  }
  createPhaseTransition(t: InsertPhaseTransition): PhaseTransition {
    return db.insert(phaseTransitions).values(t).returning().get();
  }
  updatePhaseTransition(id: number, t: Partial<InsertPhaseTransition>): PhaseTransition | undefined {
    return db.update(phaseTransitions).set(t as any).where(eq(phaseTransitions.id, id)).returning().get();
  }
  deletePhaseTransition(id: number): boolean {
    return db.delete(phaseTransitions).where(eq(phaseTransitions.id, id)).run().changes > 0;
  }
  getSettings(): Settings {
    return db.select().from(settings).get()!;
  }
  updateSettings(s: InsertSettings): Settings {
    const existing = db.select().from(settings).get();
    if (existing) {
      return db.update(settings).set(s).where(eq(settings.id, existing.id)).returning().get();
    }
    return db.insert(settings).values(s).returning().get();
  }

  // The main LB/KG switch. Sets the display unit AND clears every per-exercise
  // unit pin (preferred_unit), across both plan variants and archived exercises,
  // so flipping the switch moves the whole tracker. Pins set afterwards on a
  // single exercise still win until the switch is flipped again. Display only:
  // stored weights stay in lb.
  setWeightUnitForAll(unit: "lb" | "kg"): { settings: Settings; unpinned: number } {
    return sqlite.transaction(() => {
      const existing = db.select().from(settings).get();
      if (!existing) throw new Error("settings row missing");
      const updated = db.update(settings).set({ weightUnit: unit }).where(eq(settings.id, existing.id)).returning().get();
      const r = sqlite.prepare("UPDATE exercises SET preferred_unit = NULL WHERE preferred_unit IS NOT NULL").run();
      return { settings: updated, unpinned: r.changes };
    })();
  }

  setRestTimers(t: { restMainSeconds?: number; restAccessorySeconds?: number }): Settings {
    const existing = db.select().from(settings).get();
    if (!existing) throw new Error("settings row missing");
    const patch: Partial<InsertSettings> = {};
    if (t.restMainSeconds != null) patch.restMainSeconds = t.restMainSeconds;
    if (t.restAccessorySeconds != null) patch.restAccessorySeconds = t.restAccessorySeconds;
    if (Object.keys(patch).length === 0) return existing;
    return db.update(settings).set(patch).where(eq(settings.id, existing.id)).returning().get();
  }

  setCardioSpeedUnit(unit: SpeedUnit): Settings {
    const existing = db.select().from(settings).get();
    if (!existing) throw new Error("settings row missing");
    return db.update(settings).set({ cardioSpeedUnit: unit }).where(eq(settings.id, existing.id)).returning().get();
  }

  // ========================= CLOSED-APP ALERTS =========================
  getPushSubscriptions(): PushSub[] {
    return sqlite.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions ORDER BY created_at").all() as PushSub[];
  }
  savePushSubscription(s: PushSub): void {
    sqlite.prepare(`
      INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth
    `).run(s.endpoint, s.p256dh, s.auth, new Date().toISOString());
  }
  deletePushSubscription(endpoint: string): void {
    sqlite.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint);
  }
  getKv(key: string): string | undefined {
    return (sqlite.prepare("SELECT value FROM app_kv WHERE key = ?").get(key) as { value: string } | undefined)?.value;
  }
  setKv(key: string, value: string): void {
    sqlite.prepare("INSERT INTO app_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }

  // ============================ EXERCISES ============================
  /**
   * Active, non-archived exercises for the CURRENTLY ACTIVE plan variant only.
   *
   * Variant filtering happens here rather than at the route layer so that every
   * consumer -- /api/exercises, /api/volume, the set allocator, session
   * creation -- sees one coherent program. Mixing variants would double the
   * allocator's weekly set target and invalidate every MEV/MAV readout.
   *
   * Rows from the inactive variant are left in place (not archived), so their
   * ids and any set_logs pointing at them survive variant switches.
   */
  getExercises(): Exercise[] {
    const variant = this.getActivePlanVariant();
    return db
      .select()
      .from(exercises)
      .where(
        and(
          eq(exercises.archived, false),
          // Treat a NULL plan_variant as 'standard' for rows that predate the
          // column, so a failed/partial migration can never hide the program.
          variant === "standard"
            ? or(eq(exercises.planVariant, "standard"), isNull(exercises.planVariant))
            : eq(exercises.planVariant, variant),
        ),
      )
      .orderBy(asc(exercises.sortOrder), asc(exercises.name))
      .all();
  }
  /** Non-archived exercises across ALL variants (for library/admin views). */
  getExercisesAllVariants(): Exercise[] {
    return db.select().from(exercises).where(eq(exercises.archived, false)).orderBy(asc(exercises.sortOrder), asc(exercises.name)).all();
  }
  getActivePlanVariant(): string {
    const s = db.select().from(settings).get();
    return (s as any)?.activePlanVariant || "standard";
  }
  setActivePlanVariant(variant: string): string {
    const existing = db.select().from(settings).get();
    if (existing) {
      db.update(settings)
        .set({ activePlanVariant: variant } as any)
        .where(eq(settings.id, existing.id))
        .run();
    }
    return this.getActivePlanVariant();
  }
  getAllExercisesIncludingArchived(): Exercise[] {
    return db.select().from(exercises).orderBy(asc(exercises.sortOrder), asc(exercises.name)).all();
  }
  getExerciseById(id: number): Exercise | undefined {
    return db.select().from(exercises).where(eq(exercises.id, id)).get();
  }
  createExercise(ex: InsertExercise): Exercise {
    // Honor caller-supplied `custom`; default to true only when not specified (user-created path).
    const custom = (ex as any).custom ?? true;
    return db.insert(exercises).values({ ...ex, custom }).returning().get();
  }
  updateExercise(id: number, ex: Partial<InsertExercise>): Exercise {
    return db.update(exercises).set(ex).where(eq(exercises.id, id)).returning().get();
  }
  deleteExercise(id: number): void {
    // Soft delete to preserve historical set_logs FK integrity
    db.update(exercises).set({ archived: true }).where(eq(exercises.id, id)).run();
  }

  // ============================ SESSIONS =============================
  getWorkoutSessions(): WorkoutSession[] {
    return db.select().from(workoutSessions).orderBy(desc(workoutSessions.date), desc(workoutSessions.id)).all();
  }
  getWorkoutSessionById(id: number): WorkoutSession | undefined {
    return db.select().from(workoutSessions).where(eq(workoutSessions.id, id)).get();
  }
  createWorkoutSession(s: InsertWorkoutSession): WorkoutSession {
    // Explicit ISO timestamp so the WorkoutTimer can parse a real start instant
    // (Drizzle was inserting the literal string "CURRENT_TIMESTAMP" otherwise).
    const now = new Date().toISOString().replace("T", " ").replace(/\.\d+Z$/, "");
    return db.insert(workoutSessions).values({ ...this.stampWeek(s), createdAt: now }).returning().get();
  }
  updateWorkoutSession(id: number, s: Partial<InsertWorkoutSession>): WorkoutSession {
    return db.update(workoutSessions).set(s.date ? this.stampWeek({ ...s, date: s.date }) : s).where(eq(workoutSessions.id, id)).returning().get();
  }
  deleteWorkoutSession(id: number): void {
    db.delete(setLogs).where(eq(setLogs.sessionId, id)).run();
    db.delete(workoutSessions).where(eq(workoutSessions.id, id)).run();
  }

  // ============================ SET LOGS =============================
  getSetLogsBySession(sessionId: number): SetLog[] {
    return db.select().from(setLogs).where(eq(setLogs.sessionId, sessionId)).orderBy(asc(setLogs.exerciseId), asc(setLogs.setNumber)).all();
  }
  getAllSetLogs(): SetLog[] {
    return db.select().from(setLogs).orderBy(asc(setLogs.sessionId), asc(setLogs.exerciseId), asc(setLogs.setNumber)).all();
  }
  // "I typed these in kg but the tracker was on lb": keep each set's number and
  // change its unit, for one exercise in one session, and show that exercise
  // in the new unit from now on. One transaction, so a refused weight (over
  // the limit once relabelled) changes nothing.
  relabelSessionExerciseUnit(sessionId: number, exerciseId: number, from: WeightUnit, to: WeightUnit): { sets: number; problem?: string } {
    return sqlite.transaction(() => {
      const rows = sqlite.prepare(
        "SELECT id, weight_lb FROM set_logs WHERE session_id = ? AND exercise_id = ? AND weight_lb IS NOT NULL",
      ).all(sessionId, exerciseId) as Array<{ id: number; weight_lb: number }>;
      const update = sqlite.prepare("UPDATE set_logs SET weight_lb = ? WHERE id = ?");
      for (const r of rows) {
        const next = relabelWeightLb(r.weight_lb, from, to);
        const problem = rangeProblem("set", { weightLb: next });
        if (problem) return { sets: 0, problem: `${numberInUnit(r.weight_lb, from)} ${to} is outside what the tracker accepts. ${problem}` };
      }
      for (const r of rows) update.run(relabelWeightLb(r.weight_lb, from, to), r.id);
      sqlite.prepare("UPDATE exercises SET preferred_unit = ? WHERE id = ?").run(to, exerciseId);
      return { sets: rows.length };
    })();
  }
  getWorkoutDays(): WorkoutDay[] {
    // A session only counts once a set has been logged in it: starting a
    // session and leaving it empty is not a workout. Warm-ups alone don't count,
    // and neither does a session with only its cardio line filled in.
    const rows = sqlite.prepare(`
      SELECT ws.date AS date, ws.day_template AS label, COUNT(sl.id) AS sets
      FROM workout_sessions ws
      JOIN set_logs sl ON sl.session_id = ws.id
      LEFT JOIN exercises ex ON ex.id = sl.exercise_id
      WHERE COALESCE(sl.is_warmup, 0) = 0 AND sl.reps IS NOT NULL
        AND LOWER(COALESCE(ex.muscle_group, '')) <> 'cardio'
      GROUP BY ws.id
      ORDER BY ws.date ASC, ws.id ASC
    `).all() as Array<{ date: string; label: string | null; sets: number }>;
    const byDate = new Map<string, WorkoutDay>();
    for (const r of rows) {
      const day = byDate.get(r.date) ?? { date: r.date, sets: 0, labels: [] };
      day.sets += r.sets;
      if (r.label && !day.labels.includes(r.label)) day.labels.push(r.label);
      byDate.set(r.date, day);
    }
    return Array.from(byDate.values());
  }
  getLastWorkingSetsForExercise(exerciseId: number, limit = 20, exceptSessionId?: number): Array<SetLog & { sessionDate: string }> {
    // Join with workout_sessions to get session date; only working sets, newest first.
    const rows = sqlite.prepare(`
      SELECT sl.*, ws.date as sessionDate
      FROM set_logs sl
      JOIN workout_sessions ws ON ws.id = sl.session_id
      WHERE sl.exercise_id = ? AND sl.is_working = 1 AND sl.is_warmup = 0
        AND sl.session_id <> ?
      ORDER BY ws.date DESC, ws.id DESC, sl.set_number ASC
      LIMIT ?
    `).all(exerciseId, exceptSessionId ?? -1, limit) as any[];
    return rows.map(r => ({
      id: r.id, sessionId: r.session_id, exerciseId: r.exercise_id, setNumber: r.set_number,
      weightLb: r.weight_lb, reps: r.reps, rpe: r.rpe,
      durationMin: r.duration_min ?? null, speed: r.speed ?? null, incline: r.incline ?? null, speedUnit: r.speed_unit ?? null,
      isWarmup: !!r.is_warmup, isWorking: !!r.is_working, failed: !!r.failed,
      notes: r.notes, sessionDate: r.sessionDate,
    }));
  }
  createSetLog(s: InsertSetLog): SetLog {
    return db.insert(setLogs).values(s).returning().get();
  }
  getSetLogById(id: number): SetLog | undefined {
    return db.select().from(setLogs).where(eq(setLogs.id, id)).get();
  }
  updateSetLog(id: number, s: Partial<InsertSetLog>): SetLog {
    return db.update(setLogs).set(s).where(eq(setLogs.id, id)).returning().get();
  }
  deleteSetLog(id: number): void {
    db.delete(setLogs).where(eq(setLogs.id, id)).run();
  }

  // ====================== PROGRESSION ANALYTICS ======================
  // Per-session rollup for an exercise: top working set, e1RM (Epley), total volume.
  getExerciseProgression(exerciseId: number) {
    const rows = sqlite.prepare(`
      SELECT
        ws.id as session_id, ws.date, ws.week, ws.phase,
        sl.weight_lb, sl.reps, sl.rpe, sl.failed
      FROM set_logs sl
      JOIN workout_sessions ws ON ws.id = sl.session_id
      WHERE sl.exercise_id = ? AND sl.is_working = 1 AND sl.is_warmup = 0
      ORDER BY ws.date ASC, sl.set_number ASC
    `).all(exerciseId) as any[];

    // Group by session
    const bySession = new Map<number, any>();
    for (const r of rows) {
      const sid = r.session_id;
      if (!bySession.has(sid)) {
        bySession.set(sid, {
          sessionId: sid, date: r.date, week: r.week, phase: r.phase,
          topWeightLb: 0, topReps: 0, topRpe: null as number | null,
          totalVolume: 0, workingSetCount: 0,
        });
      }
      const agg = bySession.get(sid);
      const w = r.weight_lb ?? 0;
      const reps = r.reps ?? 0;
      agg.totalVolume += w * reps;
      agg.workingSetCount += 1;
      // Top set = heaviest weight; tie-break on most reps
      if (w > agg.topWeightLb || (w === agg.topWeightLb && reps > agg.topReps)) {
        agg.topWeightLb = w;
        agg.topReps = reps;
        agg.topRpe = r.rpe;
      }
    }

    return Array.from(bySession.values()).map(s => ({
      ...s,
      e1rm: s.topReps > 0 ? +(s.topWeightLb * (1 + s.topReps / 30)).toFixed(1) : 0,
    }));
  }

  // ====================== PROGRESSION SUGGESTION =====================
  // Sophisticated, RPE- and 1RM-aware weight calculator.
  //
  // Inputs considered:
  //   - Prescribed rep range [repsLow, repsHigh] and (if set) RPE target [rpeLow, rpeHigh]
  //   - Last session: per-set weight / reps / RPE / failure flag
  //   - Previous session at same weight (for consecutive-miss detection)
  //   - Exercise.progressionLb (per-lift sensible jump)
  //   - Equipment (barbell / dumbbell / cable / machine) for valid increments
  //   - Active training phase (RPE target overrides exercise default; deload caps progression)
  //
  // Method:
  //   1) Compute an estimated 1RM (Epley) for each working set, RPE-adjusted to a
  //      "true 1RM" (extra reps in reserve = % below max).
  //   2) Use the top e1RM across the last session as the load anchor.
  //   3) Compute the target rep position inside the range, modulated by RPE feedback:
  //        - reps below low, OR RPE too high → reduce load to bring reps back into range
  //        - reps above high AND RPE in/under target → increase load
  //        - reps in range, RPE in target → small bump only if all sets hit reps_high
  //   4) Sized jumps:
  //        Magnitude scales with how far you are from target band AND RPE delta.
  //        Bounded by the exercise's progressionLb (max single-session jump) and a 12% deload
  //        cap on the downside (15% if RPE>>target).
  //   5) Quantize to the nearest valid increment for the equipment.
  //   6) Deload 10% (or 15% if heavy CNS lifts: squat/dead/bench/row/OHP) after 2 consecutive misses.
  suggestNextWeight(exerciseId: number, currentSessionId?: number) {
    const ex = this.getExerciseById(exerciseId);
    if (!ex) return { suggestedWeightLb: null, rationale: "Exercise not found", lastSessionSummary: null };

    // The workout in progress is left out, so the suggestion holds still while you log it.
    const lastSets = this.getLastWorkingSetsForExercise(exerciseId, 50, currentSessionId);
    if (lastSets.length === 0) {
      return {
        suggestedWeightLb: ex.startingLoadLb ?? null,
        rationale: ex.startingLoadLb
          ? `No prior history. Start at prescribed ${ex.startingLoadLb} lb.`
          : "No prior history. Pick a starting load you can complete with 2-3 reps in reserve.",
        lastSessionSummary: null,
      };
    }

    // One bucket per session, newest first (two sessions on one day stay separate).
    const bySession = new Map<number, typeof lastSets>();
    for (const s of lastSets) {
      if (!bySession.has(s.sessionId)) bySession.set(s.sessionId, []);
      bySession.get(s.sessionId)!.push(s);
    }
    const [lastSession, prevSession] = Array.from(bySession.values());
    const lastWeight = Math.max(...lastSession.map(s => s.weightLb ?? 0));
    const lastAtTopWeight = lastSession.filter(s => (s.weightLb ?? 0) === lastWeight);

    const repsLow = ex.prescribedRepsLow ?? 0;
    const repsHigh = ex.prescribedRepsHigh ?? repsLow;
    const repsTarget = Math.max(1, (repsLow + repsHigh) / 2);
    const progression = ex.progressionLb ?? 5;

    // Prefer the active training phase's RPE target over the exercise default.
    const activePhase = this.getActiveTrainingPhase();
    const phaseRpe = activePhase?.rpeTarget ? parseRpeRange(activePhase.rpeTarget) : null;
    const rpeLow = phaseRpe?.[0] ?? ex.prescribedRpeLow ?? 7;
    const rpeHigh = phaseRpe?.[1] ?? ex.prescribedRpeHigh ?? 8;
    const rpeTarget = (rpeLow + rpeHigh) / 2;

    // Estimated 1RM (Epley), RPE-adjusted. If a set was RPE 8, ~2 reps in reserve,
    // so the "true" e1RM is higher than Epley(reps, weight).
    // rpeAdjust(reps_done, rpe) = reps_done + (10 - rpe) reps-in-reserve
    const epley = (w: number, r: number) => (r <= 0 ? 0 : w * (1 + r / 30));
    const adjE1RM = (w: number, r: number, rpe: number | null | undefined) => {
      const rir = rpe == null ? 0 : Math.max(0, 10 - rpe);
      return epley(w, r + rir);
    };

    // Compute e1RM for each set in the last session and pick the strongest indicator.
    const setMetrics = lastAtTopWeight.map(s => ({
      weight: s.weightLb ?? 0,
      reps: s.reps ?? 0,
      rpe: s.rpe ?? null,
      failed: !!s.failed,
      e1rm: adjE1RM(s.weightLb ?? 0, s.reps ?? 0, s.rpe),
    }));
    const topE1RM = Math.max(...setMetrics.map(m => m.e1rm), 0);

    // Performance aggregates
    const repsAvg = setMetrics.reduce((a, m) => a + m.reps, 0) / Math.max(1, setMetrics.length);
    const repsMin = Math.min(...setMetrics.map(m => m.reps));
    const rpeValues = setMetrics.map(m => m.rpe).filter((v): v is number => v != null);
    const rpeAvg = rpeValues.length ? rpeValues.reduce((a, v) => a + v, 0) / rpeValues.length : null;
    const anyFail = setMetrics.some(m => m.failed);
    const allHitLow = setMetrics.every(m => m.reps >= repsLow && !m.failed);
    const allHitHigh = setMetrics.every(m => m.reps >= repsHigh && !m.failed);

    // Consecutive-miss detector across last 2 sessions at same load
    let consecMisses = 0;
    if (prevSession) {
      const prev = prevSession;
      const prevTop = Math.max(...prev.map(s => s.weightLb ?? 0));
      const prevAtTop = prev.filter(s => (s.weightLb ?? 0) === prevTop);
      const lastMissed = lastAtTopWeight.some(s => (s.reps ?? 0) < repsLow || s.failed);
      const prevMissed = prevAtTop.some(s => (s.reps ?? 0) < repsLow || s.failed);
      if (lastMissed && prevMissed && prevTop === lastWeight) consecMisses = 2;
    }

    // Equipment-aware increment quantizer.
    const eq = (ex.equipment || "").toLowerCase();
    let minIncrement: number;
    if (eq.includes("barbell")) minIncrement = 5;          // 2.5 lb plates each side
    else if (eq.includes("dumbbell")) minIncrement = 2.5;
    else if (eq.includes("machine") || eq.includes("cable")) minIncrement = 2.5;
    else minIncrement = 2.5;
    const quantize = (lb: number, dir: 1 | -1 | 0) => {
      if (dir === 0) return lb; // holding means the same weight, never a rounded-up one
      if (dir === 1) return Math.ceil(lb / minIncrement) * minIncrement;
      return Math.floor(lb / minIncrement) * minIncrement;
    };

    // Heavy CNS lifts get a larger deload after 2 misses.
    const nameLow = (ex.name || "").toLowerCase();
    const isHeavyCNS = /\b(squat|deadlift|bench|row|pendlay|ohp|overhead press|press)\b/.test(nameLow);

    // Format weights in rationale strings.
    const fmt = (lb: number) => {
      const r = Math.round(lb * 10) / 10;
      return r % 1 === 0 ? r.toFixed(0) : r.toFixed(1);
    };

    // Deload phase cap — never increase, force a slight pull-back if reps go high.
    const isDeloadPhase = activePhase?.type === "deload";
    const isMaintenancePhase = activePhase?.type === "maintenance";
    const deficitPhase = this.currentDeficitPhase();

    let suggested: number;
    let rationale: string;
    let action: "add" | "hold" | "reduce" | "deload" = "hold";

    // 1) Hard deload after 2 consecutive misses
    if (consecMisses >= 2) {
      const deloadPct = isHeavyCNS ? 0.85 : 0.90;
      suggested = quantize(lastWeight * deloadPct, -1);
      const dropPct = Math.round((1 - deloadPct) * 100);
      rationale = `${dropPct}% deload after 2 consecutive misses at ${fmt(lastWeight)} lb (${isHeavyCNS ? "heavy compound" : "accessory"}). Rebuild from ${fmt(suggested)} lb.`;
      action = "deload";
    }
    // 2) Forced reduction — RPE blew past target on top set even if reps in range
    else if (rpeAvg != null && rpeAvg > rpeHigh + 1.0 && !allHitHigh) {
      // 1 + RPE point above target = ~3% load reduction per point.
      const rpeOver = rpeAvg - rpeHigh;
      const reducePct = Math.min(0.10, 0.025 + 0.03 * rpeOver);
      suggested = quantize(lastWeight * (1 - reducePct), -1);
      rationale = `Avg RPE ${rpeAvg.toFixed(1)} ran ${rpeOver.toFixed(1)} above target ${rpeLow}-${rpeHigh}. Pull back ${Math.round(reducePct * 100)}% to ${fmt(suggested)} lb — keep the bar speed honest.`;
      action = "reduce";
    }
    // 3) Missed prescribed reps_low — size of cut scales with how far below
    else if (!allHitLow || anyFail) {
      const gap = repsLow - repsMin; // how many reps short on the worst set
      // Below low by 1 rep → hold; 2 reps → −2.5%; 3 → −5%; 4+ → −8%
      let reducePct = 0;
      if (gap >= 4) reducePct = 0.08;
      else if (gap === 3) reducePct = 0.05;
      else if (gap === 2) reducePct = 0.025;
      else reducePct = 0; // 1 rep short → hold
      // If user also blew through RPE on top of missing reps, escalate one tier.
      if (rpeAvg != null && rpeAvg >= 9.5) reducePct = Math.max(reducePct, 0.05);

      if (reducePct === 0) {
        suggested = quantize(lastWeight, 0);
        rationale = `Missed by 1 rep at ${fmt(lastWeight)} lb (low end ${repsLow}). Hold and retry — close enough that fatigue is the likely cause.`;
        action = "hold";
      } else {
        suggested = quantize(lastWeight * (1 - reducePct), -1);
        rationale = `Short ${gap} rep(s) at ${fmt(lastWeight)} lb (low end ${repsLow}, hit ${repsMin}). Reduce ${Math.round(reducePct * 100)}% to ${fmt(suggested)} lb to find a load you can clean up at the prescribed range.`;
        action = "reduce";
      }
    }
    // 4) In range — decide between hold and add
    else {
      // Compute a target-band position: 0 = at low, 1 = at high.
      const repsAvgClamped = Math.max(repsLow, Math.min(repsHigh, repsAvg));
      const bandPos = repsHigh > repsLow ? (repsAvgClamped - repsLow) / (repsHigh - repsLow) : 1;
      // Compute RPE headroom: positive = under target (room to grow), negative = at/over target.
      const rpeHeadroom = rpeAvg != null ? rpeTarget - rpeAvg : 0; // +1 = 1 RPE under target

      if (isDeloadPhase) {
        suggested = quantize(lastWeight, 0);
        rationale = `Deload week. Reps clean at ${fmt(lastWeight)} lb — hold here, do not chase progression.`;
        action = "hold";
      } else if (deficitPhase) {
        // The plan suspends progression at a deficit: keep the load, defend the muscle.
        suggested = quantize(lastWeight, 0);
        rationale = `${deficitPhase.replace("->", "→")} is a deficit phase, so progression is on hold. Keep ${fmt(lastWeight)} lb and match your reps.`;
        action = "hold";
      } else if (allHitHigh && (rpeAvg == null || rpeAvg <= rpeHigh)) {
        // Top-of-range cleared, RPE in/under target → +progression (modulated by RPE headroom)
        // If RPE was meaningfully under target (>=1.0 below), bump 1.5×. If at top, 1.0×.
        let mult = 1.0;
        if (rpeHeadroom >= 1.5) mult = 1.5;
        else if (rpeHeadroom >= 0.5) mult = 1.2;
        else if (rpeHeadroom < 0) mult = 0.5; // RPE over → half-jump
        // Maintenance phases cap jumps at 1.0× (don't push hard at maintenance kcal).
        if (isMaintenancePhase) mult = Math.min(mult, 1.0);
        const jump = quantize(progression * mult, 1);
        suggested = quantize(lastWeight + jump, 1);
        const rpeStr = rpeAvg != null ? `RPE ${rpeAvg.toFixed(1)}` : "RPE not logged";
        rationale = `All sets at ${fmt(lastWeight)} lb hit top of range (${repsHigh}+) at ${rpeStr}. Add +${fmt(jump)} lb → ${fmt(suggested)} lb.${mult > 1 ? ` Bigger jump because RPE was under target (${rpeLow}-${rpeHigh}).` : mult < 1 ? " Half-jump because RPE ran a bit hot." : ""}`;
        action = "add";
      } else if (bandPos >= 0.5 && (rpeAvg == null || rpeAvg <= rpeTarget) && repsLow !== repsHigh) {
        // Mid-to-upper band, RPE comfortable → try a half-jump rather than hold.
        const jump = quantize(progression * 0.5, 1);
        suggested = quantize(lastWeight + jump, 1);
        rationale = `In range (avg ${repsAvg.toFixed(1)} of ${repsLow}-${repsHigh})${rpeAvg != null ? `, RPE ${rpeAvg.toFixed(1)} ≤ target ${rpeTarget}` : ""}. Small bump +${fmt(jump)} lb → ${fmt(suggested)} lb to push toward top of range.`;
        action = "add";
      } else if (repsLow === repsHigh && allHitLow) {
        // Single-rep prescription (e.g. 5x5) — full progression.
        const jump = quantize(progression, 1);
        suggested = quantize(lastWeight + jump, 1);
        rationale = `Cleared all sets of ${repsLow} at ${fmt(lastWeight)} lb. Add +${fmt(jump)} lb → ${fmt(suggested)} lb.`;
        action = "add";
      } else {
        suggested = quantize(lastWeight, 0);
        const why = rpeAvg != null && rpeAvg > rpeHigh
          ? `RPE ${rpeAvg.toFixed(1)} above target ${rpeLow}-${rpeHigh}`
          : `low end of range (${repsLow}) not yet clean enough to bump`;
        rationale = `${fmt(lastWeight)} lb in range (avg ${repsAvg.toFixed(1)} of ${repsLow}-${repsHigh}) but ${why}. Hold and push reps before adding load.`;
        action = "hold";
      }
    }

    return {
      suggestedWeightLb: suggested,
      rationale,
      action,
      lastSessionSummary: {
        date: lastSession[0].sessionDate,
        topWeight: lastWeight,
        sets: setMetrics.map(m => ({
          weight: m.weight, reps: m.reps, rpe: m.rpe, failed: m.failed,
          e1rm: Math.round(m.e1rm * 10) / 10,
        })),
        repsAvg: Math.round(repsAvg * 10) / 10,
        repsMin,
        rpeAvg: rpeAvg != null ? Math.round(rpeAvg * 10) / 10 : null,
        topE1RM: Math.round(topE1RM * 10) / 10,
        consecMisses,
        prescribedRepRange: [repsLow, repsHigh],
        targetRpeRange: [rpeLow, rpeHigh],
        phaseType: activePhase?.type ?? null,
      },
    };
  }

  // ============================ TEMPLATES =============================
  getWorkoutTemplates(): WorkoutTemplate[] {
    return db.select().from(workoutTemplates).orderBy(desc(workoutTemplates.id)).all();
  }
  getWorkoutTemplateById(id: number): WorkoutTemplate | undefined {
    return db.select().from(workoutTemplates).where(eq(workoutTemplates.id, id)).get();
  }
  createWorkoutTemplate(t: InsertWorkoutTemplate): WorkoutTemplate {
    return db.insert(workoutTemplates).values(t).returning().get();
  }
  updateWorkoutTemplate(id: number, t: Partial<InsertWorkoutTemplate>): WorkoutTemplate {
    return db.update(workoutTemplates).set(t).where(eq(workoutTemplates.id, id)).returning().get();
  }
  deleteWorkoutTemplate(id: number): void {
    db.delete(workoutTemplates).where(eq(workoutTemplates.id, id)).run();
  }
  saveSessionAsTemplate(sessionId: number, name: string, description?: string): WorkoutTemplate {
    const session = this.getWorkoutSessionById(sessionId);
    if (!session) throw new Error("Session not found");

    // The template keeps every exercise the session shows, logged or not: its pinned
    // list, else its day's exercises from the plan it was done on, plus any extras logged.
    let orderedIds: number[] = [];

    if (session.exerciseIdsJson) {
      try {
        const parsed = JSON.parse(session.exerciseIdsJson);
        if (Array.isArray(parsed)) orderedIds = parsed.filter((x) => typeof x === "number");
      } catch { /* fall through */ }
    }

    const loggedIds = Array.from(new Set(this.getSetLogsBySession(sessionId).map((s) => s.exerciseId)));
    if (!session.exerciseIdsJson && session.dayTemplate) {
      const plan = (loggedIds.length ? this.getExerciseById(loggedIds[0])?.planVariant : null) ?? this.getActivePlanVariant();
      orderedIds = this.getExercisesAllVariants()
        .filter((e) => (e.planVariant ?? "standard") === plan && e.dayTemplate === session.dayTemplate)
        .map((e) => e.id);
    }
    orderedIds.push(...loggedIds.filter((id) => !orderedIds.includes(id)));

    // Build a prescription snapshot per exercise.
    // Priority for each exercise:
    //   1) sets logged in THIS session for that exercise
    //   2) most recent prior session (by date) containing that exercise, from set_logs
    // Stored shape: { [exerciseId]: { sets: [{ setNumber, weightLb, reps, rpe }], snapshotDate } }
    const sessionSets = this.getSetLogsBySession(sessionId);
    type RxSet = { setNumber: number; weightLb: number | null; reps: number | null; rpe: number | null };
    const prescriptions: Record<string, { sets: RxSet[]; snapshotDate: string | null }> = {};
    for (const exId of orderedIds) {
      // 1) this session's logged sets (working sets only, sorted by set number)
      const thisSessionSets = sessionSets
        .filter((s) => s.exerciseId === exId && !s.isWarmup)
        .sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0))
        .map((s) => ({ setNumber: s.setNumber, weightLb: s.weightLb ?? null, reps: s.reps ?? null, rpe: s.rpe ?? null }));
      if (thisSessionSets.length > 0) {
        prescriptions[String(exId)] = { sets: thisSessionSets, snapshotDate: session.date };
        continue;
      }
      // 2) most recent prior session containing this exercise
      const prior = this.getLastWorkingSetsForExercise(exId, 50);
      // getLastWorkingSetsForExercise is ordered by date DESC, set_number ASC.
      // Take all sets from the most recent session.
      const mostRecentDate = prior.length > 0 ? prior[0].sessionDate : null;
      if (mostRecentDate) {
        const fromPrior = prior
          .filter((s) => s.sessionId === prior[0].sessionId)
          .sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0))
          .map((s) => ({ setNumber: s.setNumber, weightLb: s.weightLb ?? null, reps: s.reps ?? null, rpe: s.rpe ?? null }));
        if (fromPrior.length > 0) {
          prescriptions[String(exId)] = { sets: fromPrior, snapshotDate: mostRecentDate };
        }
      }
    }

    return this.createWorkoutTemplate({
      name,
      dayTemplate: session.dayTemplate ?? null,
      description: description ?? null,
      exerciseIdsJson: JSON.stringify(orderedIds),
      prescriptionsJson: Object.keys(prescriptions).length > 0 ? JSON.stringify(prescriptions) : null,
    });
  }

  // ============================ RESTART PLAN =============================
  // Bulk-clear methods. Use raw sqlite for atomicity and to bypass FK CASCADE quirks.
  clearAllSessions(): number {
    // set_logs CASCADE on session delete, so wiping sessions also wipes their sets
    const res = sqlite.prepare("DELETE FROM workout_sessions").run();
    return res.changes;
  }
  clearAllDailyLogs(): number {
    return sqlite.prepare("DELETE FROM daily_logs").run().changes;
  }
  clearAllDailyTargets(): number {
    return sqlite.prepare("DELETE FROM daily_targets").run().changes;
  }
  clearAllWeeklyReviews(): number {
    return sqlite.prepare("DELETE FROM weekly_reviews").run().changes;
  }
  clearAllStrengthLogs(): number {
    return sqlite.prepare("DELETE FROM strength_logs").run().changes;
  }
  clearAllPhaseTransitions(): number {
    return sqlite.prepare("DELETE FROM phase_transitions").run().changes;
  }

  // Server-side phase/week recompute for rows we KEEP after a date shift.
  // PHASES table mirrors client/src/lib/planData.ts — kept in sync manually.
  // Bump every kept row's `week` and `phase` to reflect the new programStart.
  recomputeWeeksForAllKeptRows(newStartISO: string) {
    const upd = (table: "daily_logs" | "strength_logs" | "workout_sessions") => {
      const rows = sqlite.prepare(`SELECT id, date FROM ${table}`).all() as { id: number; date: string }[];
      const stmt = sqlite.prepare(`UPDATE ${table} SET week = ?, phase = ? WHERE id = ?`);
      for (const r of rows) {
        if (!r.date) continue;
        const { week, phase } = weekAndPhase(r.date, newStartISO);
        stmt.run(week, phase, r.id);
      }
    };
    upd("daily_logs");
    upd("strength_logs");
    upd("workout_sessions");
  }

  /** Reviews and DEXA scans that survive a start-date change keep describing the same days. */
  private moveReviewsAndScans(oldStart: string, newStart: string) {
    if (oldStart === newStart) return;
    sqlite.transaction(() => {
      const reviews = sqlite.prepare("SELECT id, week FROM weekly_reviews").all() as { id: number; week: number }[];
      // week is unique, so step out of the way before taking the new numbers.
      sqlite.prepare("UPDATE weekly_reviews SET week = week + 1000000").run();
      const setReview = sqlite.prepare("UPDATE weekly_reviews SET week = ?, phase = ? WHERE id = ?");
      for (const r of reviews) {
        const week = moveReviewWeek(r.week, oldStart, newStart);
        setReview.run(week, weekAndPhase(weekStartDate(newStart, week), newStart).phase, r.id);
      }
      const scans = sqlite.prepare("SELECT id, week, date FROM phase_transitions").all() as { id: number; week: number; date: string }[];
      const setScan = sqlite.prepare("UPDATE phase_transitions SET week = ? WHERE id = ?");
      for (const t of scans) setScan.run(moveScanWeek(t.week, t.date, oldStart, newStart), t.id);
    })();
  }

  restartPlan(args: {
    newStartDate: string; // YYYY-MM-DD
    wipe: {
      sessions?: boolean;
      dailyLogs?: boolean;
      weeklyReviews?: boolean;
      strengthLogs?: boolean;
      phaseTransitions?: boolean;
    };
  }): { settings: Settings; cleared: Record<string, number>; recomputed: boolean } {
    const cleared: Record<string, number> = {};
    const wipe = args.wipe ?? {};
    if (wipe.sessions) cleared.sessions = this.clearAllSessions();
    if (wipe.dailyLogs) {
      cleared.dailyLogs = this.clearAllDailyLogs();
      // Saved daily-target snapshots are derived from daily logs — wipe them together.
      cleared.dailyTargets = this.clearAllDailyTargets();
    }
    if (wipe.weeklyReviews) cleared.weeklyReviews = this.clearAllWeeklyReviews();
    if (wipe.strengthLogs) cleared.strengthLogs = this.clearAllStrengthLogs();
    if (wipe.phaseTransitions) cleared.phaseTransitions = this.clearAllPhaseTransitions();

    // Update settings.programStartDate (preserving other fields)
    const existing = this.getSettings();
    const updated = this.updateSettings({
      programStartDate: args.newStartDate,
      baselineWeight: existing.baselineWeight,
      baselineBfPct: existing.baselineBfPct,
      baselineFfm: existing.baselineFfm,
      targetWeight: existing.targetWeight,
      targetBfPct: existing.targetBfPct,
      weightUnit: existing.weightUnit ?? "lb",
    });

    // Recompute week/phase for any rows that survived the wipe
    this.moveReviewsAndScans(existing.programStartDate, args.newStartDate);
    this.recomputeWeeksForAllKeptRows(args.newStartDate);

    // Re-anchor training_phases to the new program start date so the
    // training periodization stays in sync with the diet calendar.
    this.reanchorTrainingPhases(args.newStartDate);

    return { settings: updated, cleared, recomputed: true };
  }

  // Re-anchor all training phases (B1/M1/B2/M2/B3/Reverse) to a new
  // programStartDate. Matches the seed logic in the bootstrap block above —
  // phases are anchored by sortOrder (1=B1, 2=M1, 3=B2, 4=M2, 5=B3, 6=Reverse)
  // and their (startDate,endDate) recomputed from the canonical week ranges.
  // The live phase follows from the new dates; any phase picked by hand is cleared.
  reanchorTrainingPhases(newStartDate: string): void {
    // Training phases are matched to the 18-phase schedule BY NAME (the live
    // table mirrors the diet phases 1:1). Matching by sortOrder against the
    // retired 6-phase ranges used to mis-date phases 1-6 and skip 7-18.
    // Legacy B1/M1/... rows (only in a never-migrated DB) keep the old map.
    const legacy: Record<number, [number, number]> = {
      1: [1, 10], 2: [11, 13], 3: [14, 23], 4: [24, 26], 5: [27, 34], 6: [35, 40],
    };
    const phases = this.getTrainingPhases();
    const updateStmt = sqlite.prepare(
      "UPDATE training_phases SET start_date = ?, end_date = ? WHERE id = ?",
    );
    for (const p of phases) {
      const sched = PHASE_SCHEDULE.find(x => x.name === p.name);
      const r: [number, number] | undefined = sched ? [sched.weekStart, sched.weekEnd] : legacy[p.sortOrder ?? 0];
      if (!r) continue;
      const s = weekStartDate(newStartDate, r[0]);
      const e = weekEndDate(newStartDate, r[1]);
      updateStmt.run(s, e, p.id);
    }
    // New dates, so a phase picked under the old ones no longer means anything.
    sqlite.prepare("UPDATE settings SET phase_override_id = NULL, phase_override_until = NULL").run();
  }

  // ===== Training phases =====
  getTrainingPhases(): TrainingPhase[] {
    return db.select().from(trainingPhases).orderBy(asc(trainingPhases.sortOrder), asc(trainingPhases.startDate)).all();
  }
  /** Today's phase and how it was chosen. The old is_active column is no longer read. */
  getPhaseStatus() {
    const set = db.select().from(settings).get();
    const override = set?.phaseOverrideId != null && set.phaseOverrideUntil
      ? { phaseId: set.phaseOverrideId, until: set.phaseOverrideUntil } : null;
    return resolvePhase(this.getTrainingPhases(), todayInAppZone(), override);
  }
  getActiveTrainingPhase(): TrainingPhase | undefined {
    return this.getPhaseStatus().active;
  }
  /** Name of the deficit phase in force, or null. Follows a hand-picked phase; else the diet schedule. */
  private currentDeficitPhase(): string | null {
    const name = this.getActiveTrainingPhase()?.name;
    if (name && PHASE_SCHEDULE.some(p => p.name === name)) return isDeficitPhase(name) ? name : null;
    const start = this.getSettings()?.programStartDate;
    const diet = start ? weekAndPhase(todayInAppZone(), start).phase : null;
    return isDeficitPhase(diet) ? diet : null;
  }
  getTrainingPhaseById(id: number): TrainingPhase | undefined {
    return db.select().from(trainingPhases).where(eq(trainingPhases.id, id)).get();
  }
  createTrainingPhase(p: InsertTrainingPhase): TrainingPhase {
    const inserted = db.insert(trainingPhases).values(p as any).returning().get();
    return inserted;
  }
  updateTrainingPhase(id: number, p: Partial<InsertTrainingPhase>): TrainingPhase {
    db.update(trainingPhases).set(p as any).where(eq(trainingPhases.id, id)).run();
    return this.getTrainingPhaseById(id)!;
  }
  deleteTrainingPhase(id: number): void {
    db.delete(trainingPhases).where(eq(trainingPhases.id, id)).run();
  }
  /** Switch by hand. Lasts until the next scheduled phase begins; picking the scheduled phase clears it. */
  setActiveTrainingPhase(id: number): TrainingPhase {
    const phases = this.getTrainingPhases();
    const today = todayInAppZone();
    const isScheduled = scheduledPhase(phases, today)?.id === id;
    sqlite.prepare("UPDATE settings SET phase_override_id = ?, phase_override_until = ?")
      .run(isScheduled ? null : id, isScheduled ? null : overrideUntil(phases, today));
    return this.getTrainingPhaseById(id)!;
  }

  // -------------------------------------------------------------------------
  // Exercise Library (DB-backed catalog)
  // -------------------------------------------------------------------------
  getAllExerciseLibrary(includeArchived = false): ExerciseLibrary[] {
    if (includeArchived) {
      return db.select().from(exerciseLibrary).orderBy(asc(exerciseLibrary.sortOrder), asc(exerciseLibrary.name)).all();
    }
    return db.select().from(exerciseLibrary)
      .where(eq(exerciseLibrary.archived, false))
      .orderBy(asc(exerciseLibrary.sortOrder), asc(exerciseLibrary.name)).all();
  }
  getExerciseLibraryById(id: number): ExerciseLibrary | undefined {
    return db.select().from(exerciseLibrary).where(eq(exerciseLibrary.id, id)).get();
  }
  createExerciseLibrary(p: InsertExerciseLibrary): ExerciseLibrary {
    const row = { ...p, custom: p.custom ?? true } as any;
    return db.insert(exerciseLibrary).values(row).returning().get();
  }
  updateExerciseLibrary(id: number, p: Partial<InsertExerciseLibrary>): ExerciseLibrary {
    const patch = { ...p, updatedAt: new Date().toISOString() } as any;
    db.update(exerciseLibrary).set(patch).where(eq(exerciseLibrary.id, id)).run();
    return this.getExerciseLibraryById(id)!;
  }
  // Soft delete (archive). Pass hard=true to permanently remove.
  deleteExerciseLibrary(id: number, hard = false): void {
    if (hard) {
      db.delete(exerciseLibrary).where(eq(exerciseLibrary.id, id)).run();
    } else {
      db.update(exerciseLibrary).set({ archived: true } as any).where(eq(exerciseLibrary.id, id)).run();
    }
  }
}

export const storage = new DatabaseStorage();

// Repair week and phase labels on rows saved without them (for example sessions
// started from a template before this was derived from the date). Labels only.
storage.recomputeWeeksForAllKeptRows(storage.getSettings().programStartDate);
