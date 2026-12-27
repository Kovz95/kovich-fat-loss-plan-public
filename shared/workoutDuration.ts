// ============================================================
// Workout time estimate — how long a day's session should take, and how much
// is left once sets start being logged.
//
// One pure function, used by the tracker's day picker (before a session) and
// the session header (during one), so the two can never disagree.
//
// It is an ESTIMATE built from what the program already stores:
//
//   time under the bar  = sets x seconds per set
//       seconds per set = reps x 3 s + 10 s to get into position (25..75 s),
//                         doubled for one-side-at-a-time lifts. "Reps = seconds"
//                         and "Reps = rounds" rows (planks, complexes) are read
//                         as time / rounds, not reps.
//   rest between sets   = the exercise's own rest time when it has one,
//                         otherwise 2 min for a day's main lift, 90 s for other
//                         compounds and 75 s for everything else (the coach
//                         plan stores no rest).
//                         Superset partners share one rest per round.
//   changing stations   = 90 s per exercise (45 s inside a superset), plus
//                         3 min of warm-up sets on a main lift.
//   cardio              = the minutes written on the cardio line.
//
// Nothing here is prescribed by anyone — it is arithmetic on the plan, so it is
// shown as "about", rounded to 5 minutes.
// ============================================================

export interface DurationExercise {
  id?: number;
  name: string;
  category?: string | null;
  muscleGroup?: string | null;
  prescribedSets?: number | null;
  prescribedRepsLow?: number | null;
  prescribedRepsHigh?: number | null;
  restSeconds?: number | null;
  isMainLift?: boolean | null;
  notes?: string | null;
}

export interface DurationEstimate {
  /** Whole session: lifting + cardio, in minutes (unrounded). */
  totalMin: number;
  liftingMin: number;
  cardioMin: number;
  /** What is still to do, given the sets already logged (unrounded minutes). */
  remainingMin: number;
  /** Prescribed lifting sets in the session (cardio excluded). */
  sets: number;
}

export const DEFAULT_REST_MAIN_S = 120;
export const DEFAULT_REST_COMPOUND_S = 90;
export const DEFAULT_REST_OTHER_S = 75;
const CHANGEOVER_S = 90;
const CHANGEOVER_SUPERSET_S = 45;
const MAIN_LIFT_WARMUP_S = 180;

const isCardio = (e: DurationExercise) => (e.muscleGroup || "").toLowerCase() === "cardio";
const isSuperset = (e: DurationExercise) => /superset with/i.test(e.notes || "");

/** Seconds of work in one set. */
export function workSecondsPerSet(e: DurationExercise): number {
  const lo = e.prescribedRepsLow, hi = e.prescribedRepsHigh;
  // No rep numbers = a "to failure" lift. Treat it as a hard set of about 10.
  const reps = lo == null && hi == null ? 10 : ((lo ?? hi ?? 10) + (hi ?? lo ?? 10)) / 2;
  const text = `${e.name} ${e.notes || ""}`;
  const oneSideAtATime = /each (leg|arm|side)|per (side|leg|arm)|single-arm|single-leg/i.test(text);
  let s: number;
  if (/reps\s*=\s*seconds/i.test(text)) s = reps;                 // holds: the "reps" are seconds
  else if (/reps\s*=\s*rounds/i.test(text)) s = reps * 15;        // complexes: about 15 s a round
  else s = Math.min(75, Math.max(25, reps * 3 + 10));
  return oneSideAtATime ? s * 2 : s;
}

/** Seconds of rest after one set of this exercise. */
export function restSecondsFor(e: DurationExercise): number {
  const own = e.restSeconds != null && e.restSeconds > 0 ? e.restSeconds : null;
  const cat = (e.category || "").toLowerCase();
  const base = own ?? (e.isMainLift || cat === "main" ? DEFAULT_REST_MAIN_S : cat === "compound" ? DEFAULT_REST_COMPOUND_S : DEFAULT_REST_OTHER_S);
  // The two halves of a superset are done back to back, so each carries half a rest.
  return isSuperset(e) ? base / 2 : base;
}

/** Seconds for `sets` sets of one exercise; `fresh` = none of it has been started. */
function exerciseSeconds(e: DurationExercise, sets: number, fresh: boolean): number {
  if (sets <= 0) return 0;
  if (isCardio(e)) return sets * (e.prescribedRepsLow ?? e.prescribedRepsHigh ?? 0) * 60;
  const work = workSecondsPerSet(e);
  const rest = restSecondsFor(e);
  // Rest falls between sets; the gap after the last set is the walk to the next station.
  const changeover = isSuperset(e) ? CHANGEOVER_SUPERSET_S : CHANGEOVER_S;
  const warmup = fresh && e.isMainLift ? MAIN_LIFT_WARMUP_S : 0;
  // Part-way through an exercise there is a rest before the next set, too.
  const rests = fresh ? sets - 1 : sets;
  return sets * work + rests * rest + changeover + warmup;
}

/**
 * Estimate a session. `logged` maps exercise id -> working sets already logged
 * in the open session; omit it for a session that has not started.
 */
export function estimateWorkout(exercises: DurationExercise[], logged: Record<number, number> = {}): DurationEstimate {
  let lifting = 0, cardio = 0, remaining = 0, sets = 0;
  for (const e of exercises) {
    const prescribed = Math.max(0, e.prescribedSets ?? 0);
    if (prescribed === 0) continue;
    const full = exerciseSeconds(e, prescribed, true);
    if (isCardio(e)) cardio += full; else { lifting += full; sets += prescribed; }
    const done = Math.max(0, (e.id != null ? logged[e.id] : 0) ?? 0);
    const left = Math.max(0, prescribed - done);
    remaining += exerciseSeconds(e, left, done === 0);
  }
  return { totalMin: (lifting + cardio) / 60, liftingMin: lifting / 60, cardioMin: cardio / 60, remainingMin: remaining / 60, sets };
}

/** "1h 35m" / "50 min", rounded to the nearest 5 minutes (never below 5 unless zero). */
export function formatAbout(minutes: number): string {
  if (!(minutes > 0)) return "0 min";
  const m = Math.max(5, Math.round(minutes / 5) * 5);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r === 0 ? `${h}h` : `${h}h ${r.toString().padStart(2, "0")}m`;
}
