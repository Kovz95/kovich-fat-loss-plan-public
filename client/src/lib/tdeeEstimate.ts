// TDEE + deficit estimation for the daily log.
//
// Two independent methods:
//  1. FORMULA  — Mifflin-St Jeor BMR × activity factor. Instant, single-day.
//                A model prediction; does NOT capture individual metabolic
//                adaptation, so it tends to read a bit high vs. true burn.
//  2. EMPIRICAL — back-calculated from reality over a rolling window:
//                TDEE = avg(kcal eaten) + (weight lost in lb × 3500 / days).
//                This is the gold standard — it measures what the body actually
//                did, including adaptation. Needs ~10+ consistent days to trust.
//
// A calorie is ~3500 kcal/lb of body-mass change (standard energy-balance figure).

import { BASELINE } from "./planData";
import { addDaysISO } from "@shared/phaseSchedule";

const KCAL_PER_LB = 3500;
const ACTIVITY_FACTOR = 1.55; // matches the plan's Mifflin × 1.55 TDEE basis

/** Mifflin-St Jeor BMR for a male, using plan baseline age/height. weightLb required. */
export function mifflinBmr(weightLb: number, age = BASELINE.age, heightIn = BASELINE.heightIn): number {
  const kg = weightLb / 2.2046;
  const cm = heightIn * 2.54;
  return 10 * kg + 6.25 * cm - 5 * age + 5;
}

/**
 * Same-day FORMULA TDEE estimate.
 * Base = BMR × 1.55 (the plan's activity factor at the 12k-step / 5-lift target).
 * The plan holds 12,000 steps/day flat across all 18 phases; block-to-block
 * TDEE changes come from bodyweight, not from a step taper. This estimator
 * anchors the ×1.55 basis to a 12k-step reference and nudges up/down for how
 * far actual steps land from there, plus a rest-day shave. On days where you
 * walk more (or less) than target, it correctly reads a higher (or lower)
 * burn without inventing a taper the plan doesn't have.
 */
export function formulaTdee(opts: {
  weightLb: number;
  steps?: number | null;
  rest?: boolean;
}): number | null {
  const { weightLb, steps, rest } = opts;
  if (!weightLb || weightLb <= 0) return null;
  const bmr = mifflinBmr(weightLb);
  let tdee = bmr * ACTIVITY_FACTOR;

  // Step adjustment: credit/debit ~0.04 kcal per step of deviation from the
  // plan target (≈40 kcal per 1k steps). Reference is 12,000 — the plan target
  // for every phase. Walking more adds burn, walking less removes it. There is
  // no expected taper across phases; bodyweight-driven TDEE changes are
  // captured by BMR, not by moving this anchor.
  if (steps != null && steps > 0) {
    const STEP_REFERENCE = 12000; // plan step target, flat across all 18 phases
    tdee += (steps - STEP_REFERENCE) * 0.04;
  }
  // Rest day: no lifting session — shave a small amount for missing training burn.
  if (rest) tdee -= 100;

  return Math.round(tdee);
}

export interface EmpiricalInput {
  date: string;          // YYYY-MM-DD
  kcal?: number | null;
  morningWeight?: number | null;
}

export interface EmpiricalResult {
  tdee: number;          // estimated real maintenance kcal
  daysUsed: number;      // # of days actually spanned
  avgKcal: number;
  weightChangeLb: number; // + = gained, − = lost, over the window
  startWeight: number;
  endWeight: number;
  reliable: boolean;     // true once enough days + complete data
}

/**
 * EMPIRICAL rolling TDEE from the last `windowDays` of logs ending on/at `asOfDate`.
 * Requires morning weights at both ends of the window and kcal on the days between.
 * TDEE = avgDailyKcal + (weightLost_lb × 3500 / daysSpanned).
 *   - If you LOST weight while eating avgKcal, your real burn was higher → add it back.
 *   - If you GAINED, burn was lower → subtracts.
 */
export function empiricalTdee(
  logs: EmpiricalInput[],
  asOfDate: string,
  windowDays = 14,
): EmpiricalResult | null {
  // Keep logs up to and including asOfDate, with a usable weight, sorted ascending.
  const withWeight = logs
    .filter(l => l.date <= asOfDate && l.morningWeight != null && l.morningWeight > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (withWeight.length < 2) return null;

  // Window start = the earliest weigh-in within windowDays before asOfDate.
  const end = withWeight[withWeight.length - 1];
  // Calendar maths, so the window stays the same length when the clocks change inside it.
  const cutoffStr = addDaysISO(asOfDate, -windowDays);
  const windowWeights = withWeight.filter(l => l.date >= cutoffStr);
  if (windowWeights.length < 2) return null;
  const start = windowWeights[0];

  const daysSpanned =
    (new Date(end.date).getTime() - new Date(start.date).getTime()) / 86400000;
  if (daysSpanned < 1) return null;

  // Average kcal over logged days in the window that have a kcal value.
  const kcalDays = logs.filter(
    l => l.date >= start.date && l.date <= end.date && l.kcal != null && l.kcal! > 0,
  );
  if (kcalDays.length === 0) return null;
  const avgKcal = kcalDays.reduce((s, l) => s + (l.kcal ?? 0), 0) / kcalDays.length;

  const weightChangeLb = end.morningWeight! - start.morningWeight!; // − = lost
  // Lost weight (negative change) → add energy back to intake to get true burn.
  const tdee = avgKcal - (weightChangeLb * KCAL_PER_LB) / daysSpanned;

  return {
    tdee: Math.round(tdee),
    daysUsed: Math.round(daysSpanned),
    avgKcal: Math.round(avgKcal),
    weightChangeLb: Math.round(weightChangeLb * 10) / 10,
    startWeight: start.morningWeight!,
    endWeight: end.morningWeight!,
    reliable: daysSpanned >= 10 && kcalDays.length >= 8,
  };
}
