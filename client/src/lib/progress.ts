// Shared progress maths used by Dashboard, Daily Log, Weekly Review, Phase
// Tracker and Empirical Plan, so every page reads the same week number, the
// same pace verdict and the same empirical intake target.
//
// Conventions:
//   - Dates are "YYYY-MM-DD" strings in the user's LOCAL calendar.
//   - Rates are SIGNED lb/wk: negative = losing, positive = gaining
//     (same convention as PHASES[].paceLbWk).

import type { DailyLog } from "@shared/schema";
import { BASELINE } from "@/lib/planData";
import {
  PHASE_CONSTS, PHASE_BANDS, EMPIRICAL_MIN_DAYS,
  empiricalTdee, empiricalPhaseRow, cycledDays, bmr, getDayType,
  type EmpiricalRow, type PhaseConst, type RateBand, type DayType,
} from "@/lib/dailyTarget";

// ---------------------------------------------------------------- dates

/** Today's date in the user's local timezone (not UTC). */
export function localTodayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parse "YYYY-MM-DD" as local midnight (avoids UTC drift). */
export function parseLocalISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysISO(s: string, days: number): string {
  const d = parseLocalISO(s);
  d.setDate(d.getDate() + days);
  return localTodayISO(d);
}

function daysBetween(aISO: string, bISO: string): number {
  // Round, not floor, so a DST shift (23h/25h day) never moves the count.
  return Math.round((parseLocalISO(aISO).getTime() - parseLocalISO(bISO).getTime()) / 86_400_000);
}

/** Program week for a date. Week 1 = the 7 days starting on programStart; 0 or less = before start. */
export function programWeek(dateISO: string, programStartISO: string): number {
  return Math.floor(daysBetween(dateISO, programStartISO) / 7) + 1;
}

// ---------------------------------------------------------------- trend weight

export type TrendPoint = { date: string; weight: number | null; trend: number };

/**
 * Exponentially smoothed trend weight (the "Hacker's Diet" method): each day's
 * trend moves 10% of the way toward that day's scale reading, so single-day
 * water swings barely move it. Days without a weigh-in carry the trend forward.
 */
export function trendWeights(logs: DailyLog[], alpha = 0.1): TrendPoint[] {
  const weighed = logs
    .filter(l => l.morningWeight != null)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (weighed.length === 0) return [];
  const byDate = new Map(weighed.map(l => [l.date, l.morningWeight as number]));
  const out: TrendPoint[] = [];
  let trend = weighed[0].morningWeight as number;
  const last = weighed[weighed.length - 1].date;
  for (let d = weighed[0].date; d <= last; d = addDaysISO(d, 1)) {
    const w = byDate.get(d) ?? null;
    if (w != null) trend = trend + alpha * (w - trend);
    out.push({ date: d, weight: w, trend: +trend.toFixed(2) });
  }
  return out;
}

/** Latest trend weight, or null with no weigh-ins. */
export function latestTrend(logs: DailyLog[]): number | null {
  const t = trendWeights(logs);
  return t.length ? t[t.length - 1].trend : null;
}

/** Signed trend rate (lb/wk) over the last `days` days of the trend line. */
export function trendRate(logs: DailyLog[], days = 14): number | null {
  const t = trendWeights(logs);
  if (t.length < 8) return null;
  const end = t[t.length - 1];
  const start = t[Math.max(0, t.length - 1 - days)];
  const span = daysBetween(end.date, start.date);
  if (span <= 0) return null;
  return +(((end.trend - start.trend) / span) * 7).toFixed(2);
}

// ---------------------------------------------------------------- pace verdict

export type PaceFlag = "green" | "yellow" | "red";

export function phaseConstForWeek(week: number): PhaseConst | undefined {
  return PHASE_CONSTS.find(p => week >= p.weekStart && week <= p.weekEnd);
}

/** The phase's published band with a SIGNED target (− for cuts, + for builds/reverse). */
export function signedBand(p: PhaseConst): RateBand & { signedTarget: number } {
  const band = PHASE_BANDS[p.id] ?? { lo: 0, hi: 0, target: 0 };
  const losing = p.type === "cut" || p.type === "deep_cut";
  return { ...band, signedTarget: losing ? -band.target : band.target };
}

export type PaceVerdict = {
  flag: PaceFlag;
  /** "too_fast" / "too_slow" / "wrong_way" / "on_target" / "drift" (maintenance) */
  kind: "on_target" | "too_fast" | "too_slow" | "wrong_way" | "drift";
  message: string;
  /** Suggested kcal/day change (protocol: pace gap × 500). Positive = eat more. */
  kcalDelta: number | null;
};

/**
 * Judge a signed weekly rate against the phase's published band.
 * Inside the band → green. Outside but within 0.25 lb/wk → yellow. Further out,
 * or moving the wrong direction, → red. Maintenance phases (band 0–0) allow
 * ±0.5 lb/wk of water noise before flagging.
 */
export function evaluatePace(p: PhaseConst, exact: number): PaceVerdict {
  // Judge the figure people see: a rate shown as 1.53 must not fail a band shown as 0.58–1.53.
  const actual = Math.round(exact * 100) / 100;
  const band = signedBand(p);
  const fmt = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(2)} lb/wk`;

  // Maintenance (incl. reverse diet, whose band is 0–0 but target +0.5).
  if (band.hi === 0) {
    const drift = actual - band.signedTarget;
    const mag = Math.abs(drift);
    const flag: PaceFlag = mag <= 0.5 ? "green" : mag <= 1.0 ? "yellow" : "red";
    return {
      flag,
      kind: flag === "green" ? "on_target" : "drift",
      message: flag === "green"
        ? `Holding steady (${fmt(actual)}) — maintenance on target.`
        : `Drifting ${fmt(actual)} in a maintenance phase (target ${fmt(band.signedTarget)}). Check intake against your observed TDEE.`,
      kcalDelta: flag === "green" ? null : Math.round((-drift * 500) / 5) * 5,
    };
  }

  const dir = Math.sign(band.signedTarget); // −1 cut, +1 build
  const progress = actual * dir;           // magnitude in the intended direction
  const gap = band.target - progress;      // >0 = slower than target, <0 = faster
  // Protocol "Pace off target": delta kcal/day = pace gap × 500.
  // Cut too fast (gap < 0, dir −1) → positive (eat more); build too fast → negative.
  const kcalDelta = Math.round((gap * dir * 500) / 5) * 5;

  if (progress < 0) {
    return {
      flag: "red", kind: "wrong_way", kcalDelta,
      message: `Moving the wrong way (${fmt(actual)}) — the phase targets ${fmt(band.signedTarget)}.`,
    };
  }
  if (progress > band.hi) {
    const flag: PaceFlag = progress - band.hi <= 0.25 ? "yellow" : "red";
    return {
      flag, kind: "too_fast", kcalDelta,
      message: `${dir < 0 ? "Losing" : "Gaining"} faster than the ${band.lo.toFixed(2)}–${band.hi.toFixed(2)} lb/wk band (${fmt(actual)}).${dir < 0 ? " Losing too fast risks lean mass." : " A fast gain usually means the surplus has drifted up."}`,
    };
  }
  if (progress < band.lo) {
    const flag: PaceFlag = band.lo - progress <= 0.25 ? "yellow" : "red";
    return {
      flag, kind: "too_slow", kcalDelta,
      message: `${dir < 0 ? "Losing" : "Gaining"} slower than the ${band.lo.toFixed(2)}–${band.hi.toFixed(2)} lb/wk band (${fmt(actual)}).`,
    };
  }
  return {
    flag: "green", kind: "on_target", kcalDelta: null,
    message: `Inside the ${band.lo.toFixed(2)}–${band.hi.toFixed(2)} lb/wk band (${fmt(actual)}).`,
  };
}

// ---------------------------------------------------------------- empirical plan

/** Calendar range of a phase (inclusive). */
export function phaseDateRange(programStart: string, weekStart: number, weekEnd: number) {
  return {
    start: addDaysISO(programStart, (weekStart - 1) * 7),
    end: addDaysISO(programStart, weekEnd * 7 - 1),
  };
}

function meanOf(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

/** Days of paired data inside a phase needed before its pace guardrail judges the rate. */
export const GUARDRAIL_MIN_DAYS = 14;
/** How far back to look for the most recent EMPIRICAL_MIN_DAYS paired days (tolerates missed days). */
export const OBSERVED_LOOKBACK_DAYS = 42;

type Paired = { date: string; w: number; kcal: number };

function pairedLogs(logs: DailyLog[], start: string, end: string): Paired[] {
  return logs
    .filter(l => l.date >= start && l.date <= end && l.morningWeight != null && l.kcal != null)
    .map(l => ({ date: l.date, w: l.morningWeight as number, kcal: l.kcal as number }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Energy balance over a run of paired days: observed TDEE + signed rate (lb/wk). */
function balance(paired: Paired[]): { observedTdee: number; actualRate: number } | null {
  if (paired.length < 2) return null;
  const first = paired[0].date;
  const last = paired[paired.length - 1].date;
  // Average each end over a week to damp water noise. The change between those two
  // averages took the days between their MIDDLES, not the whole run: dividing by the
  // whole run understated the rate by a quarter over 28 days and by half over 14.
  const head = paired.filter(p => p.date <= addDaysISO(first, 6));
  const tail = paired.filter(p => p.date >= addDaysISO(last, -6));
  const wStart = meanOf(head.map(p => p.w)), wEnd = meanOf(tail.map(p => p.w));
  const middle = (ps: Paired[]) => meanOf(ps.map(p => daysBetween(p.date, first)));
  const spanDays = middle(tail) - middle(head);
  if (!(spanDays > 0)) return null;
  const kc = meanOf(paired.map(p => p.kcal));
  if (![wStart, wEnd, kc].every(Number.isFinite)) return null;
  const lbChange = wStart - wEnd; // positive = losing
  return {
    observedTdee: empiricalTdee(kc, lbChange, spanDays),
    actualRate: +(-(lbChange / spanDays) * 7).toFixed(2),
  };
}

/**
 * Observed TDEE and actual rate for a phase, as of `asOf`.
 *
 * - Observed TDEE: your most recent EMPIRICAL_MIN_DAYS (28) paired weight +
 *   intake days up to `asOf`, looking back at most OBSERVED_LOOKBACK_DAYS,
 *   REGARDLESS of phase boundaries. Energy balance holds whatever the phase,
 *   and this is what lets the 2–3 week gates re-baseline off the prior four
 *   weeks, as the protocol says they should.
 * - Actual rate (for the guardrail): only days INSIDE the phase, once there are
 *   GUARDRAIL_MIN_DAYS of them — a cut's pace must not be judged on gate data.
 */
export function phaseObserved(logs: DailyLog[], phaseStart: string, asOf: string) {
  const recent = pairedLogs(logs, addDaysISO(asOf, -(OBSERVED_LOOKBACK_DAYS - 1)), asOf)
    .slice(-EMPIRICAL_MIN_DAYS);
  const pairedDays = recent.length;
  const observedTdee = pairedDays >= EMPIRICAL_MIN_DAYS ? balance(recent)?.observedTdee ?? null : null;

  const inPhase = pairedLogs(logs, phaseStart, asOf);
  const actualRate = inPhase.length >= GUARDRAIL_MIN_DAYS ? balance(inPhase)?.actualRate ?? null : null;

  return { observedTdee, actualRate, pairedDays, phaseDays: inPhase.length };
}

export type EmpiricalPlanRow = EmpiricalRow & { pairedDays: number; phaseDays: number; isCurrent: boolean; isPast: boolean };

export function empiricalRows(logs: DailyLog[], programStart: string, today = localTodayISO()): EmpiricalPlanRow[] {
  return PHASE_CONSTS.map(phase => {
    const { start, end } = phaseDateRange(programStart, phase.weekStart, phase.weekEnd);
    const asOf = end < today ? end : today;
    const hasStarted = start <= today;
    const isCurrent = start <= today && end >= today;
    const isPast = end < today;
    const obs = hasStarted
      ? phaseObserved(logs, start, asOf)
      : { observedTdee: null, actualRate: null, pairedDays: 0, phaseDays: 0 };
    return {
      ...empiricalPhaseRow(phase, obs.observedTdee, obs.actualRate),
      pairedDays: obs.pairedDays, phaseDays: obs.phaseDays, isCurrent, isPast,
    };
  });
}

export type DayTarget = {
  phase: PhaseConst;
  dayType: DayType;
  kcal: number; protein: number; carb: number; fat: number;
  /** Weekly-average intake the day targets are centred on. */
  weeklyTarget: number;
  /** True once the phase runs on your observed TDEE rather than the model. */
  usesObserved: boolean;
  status: EmpiricalRow["status"];
};

/**
 * Today's (or any date's) intake target. Uses the Empirical Plan's
 * guardrail-adjusted weekly intake once enough data exists, otherwise the
 * modelled plan, then splits it across train / refeed / rest days.
 */
export function dayTarget(
  logs: DailyLog[], programStart: string, dateISO: string,
  /** rest: true → rest day; false → training day (refeed if the calendar says so); omitted → calendar decides. */
  opts: { rest?: boolean } = {},
): DayTarget | undefined {
  const week = programWeek(dateISO, programStart);
  const phase = phaseConstForWeek(Math.max(1, week));
  if (!phase) return undefined;
  const rows = empiricalRows(logs, programStart, dateISO);
  const row = rows.find(r => r.id === phase.id);
  const weeklyTarget = row ? row.adjustedIntake : phase.wkAvg;
  const latestWeight = latestTrend(logs) ?? BASELINE.weightLb;
  const days = cycledDays(phase, weeklyTarget, bmr(latestWeight, BASELINE.age), latestWeight);
  const calendar = getDayType(parseLocalISO(dateISO), phase);
  let dayType: DayType = opts.rest === true ? "rest"
    : opts.rest === false ? (calendar === "refeed" ? "refeed" : "train")
    : calendar;
  let d = days.find(x => x.type === dayType);
  if (!d) { d = days.find(x => x.type === "train") ?? days[0]; dayType = d.type; }
  return {
    phase, dayType, kcal: d.kcal, protein: d.p, carb: d.c, fat: d.f, weeklyTarget,
    usesObserved: !!row?.usesObserved, status: row?.status ?? "no_data",
  };
}
