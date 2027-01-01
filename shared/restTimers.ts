// ============================================================
// The workout tracker's two rest timers.
//
// The tracker has one rest time for main / compound lifts and one for
// accessory work, set at the top of the page and saved in settings so every
// device and every later session uses them. Each exercise follows the timer
// for its kind unless a rest time was set by hand on that exercise
// (exercises.restCustom), in which case its own restSeconds wins.
//
// Cardio lines have no rest timer.
// ============================================================
import { DEFAULT_REST_MAIN_S, DEFAULT_REST_OTHER_S } from "./workoutDuration";

export const DEFAULT_REST_ACCESSORY_S = DEFAULT_REST_OTHER_S;
export { DEFAULT_REST_MAIN_S };
export const REST_TIMER_MAX_S = 900;

/** Choices offered in the two pickers, in seconds. 0 = off. */
export const REST_TIMER_CHOICES = [0, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360] as const;

export type RestKind = "main" | "accessory" | "cardio";

export interface RestExercise {
  category?: string | null;
  muscleGroup?: string | null;
  isMainLift?: boolean | null;
  restSeconds?: number | null;
  restCustom?: boolean | null;
}
export interface RestSettings {
  restMainSeconds?: number | null;
  restAccessorySeconds?: number | null;
}

/** Same test as countsTowardVolume in shared/planVariant.ts: cardio is a muscle group. */
export const isCardioExercise = (e: { muscleGroup?: string | null }) =>
  (e.muscleGroup || "").toLowerCase() === "cardio";

/**
 * Which timer an exercise follows. "Main" is the day's main lift plus every
 * other compound movement; isolation and accessory work is "accessory".
 */
export function restKind(e: RestExercise): RestKind {
  if (isCardioExercise(e)) return "cardio";
  const cat = (e.category || "").toLowerCase();
  return e.isMainLift || cat === "main" || cat === "compound" ? "main" : "accessory";
}

const clean = (v: number | null | undefined, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(REST_TIMER_MAX_S, Math.round(v)) : fallback;

export function restTimerSeconds(kind: RestKind, s: RestSettings | null | undefined): number {
  if (kind === "cardio") return 0;
  return kind === "main"
    ? clean(s?.restMainSeconds, DEFAULT_REST_MAIN_S)
    : clean(s?.restAccessorySeconds, DEFAULT_REST_ACCESSORY_S);
}

/** True when this exercise uses its own hand-set rest instead of a timer. */
export function hasCustomRest(e: RestExercise): boolean {
  return !!e.restCustom && e.restSeconds != null && e.restSeconds >= 0;
}

/** Seconds of rest to count down after a working set. 0 = no timer. */
export function effectiveRestSeconds(e: RestExercise, s: RestSettings | null | undefined): number {
  if (hasCustomRest(e)) return Math.min(REST_TIMER_MAX_S, Math.round(e.restSeconds as number));
  return restTimerSeconds(restKind(e), s);
}

/** 90 -> "1:30", 0 -> "Off". */
export function formatRestClock(sec: number): string {
  if (!sec || sec <= 0) return "Off";
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** Why a typed timer value is refused, or null. */
export function restTimerProblem(v: unknown): string | null {
  if (typeof v !== "number" || !Number.isInteger(v)) return "Rest time must be a whole number of seconds.";
  if (v < 0 || v > REST_TIMER_MAX_S) return `Rest time must be between 0 and ${REST_TIMER_MAX_S / 60} minutes.`;
  return null;
}
