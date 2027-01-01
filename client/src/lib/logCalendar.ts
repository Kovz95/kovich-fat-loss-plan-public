// Month-calendar maths for the Daily Log page.
//
// Dates are "YYYY-MM-DD" strings in the user's LOCAL calendar, the same
// convention as lib/progress.ts. Nothing here reads the clock: callers pass
// today's date in, so the functions are pure and testable.

import type { DailyLog } from "@shared/schema";
import { addDaysISO, parseLocalISO } from "@/lib/progress";
import { isCalendarRestDay } from "@/lib/dailyTarget";

/**
 * "logged"  — the day is complete: a morning weight, calories, and a weight
 *             training session (or the day is a rest day, which needs none).
 * "partial" — something was logged that day but one of those is missing.
 *             Device sync creates rows by itself (steps, recovery, sleep), so
 *             "a row exists" cannot mean "you logged the day".
 * "none"    — nothing for that date: no row and no weight session.
 */
export type LogStatus = "logged" | "partial" | "none";

type LogLike = Pick<DailyLog, "date" | "morningWeight" | "kcal"> & { rest?: boolean | null };

/**
 * The two numbers every plan calculation uses (trend weight, empirical TDEE,
 * pace): weight and calories. Training is not part of this one, so the Weekly
 * Review can keep counting the days that feed its averages. The calendar uses
 * dayStatus below.
 */
export function logStatus(log: LogLike | undefined | null): LogStatus {
  if (!log) return "none";
  return log.morningWeight != null && log.kcal != null ? "logged" : "partial";
}

/**
 * Is this date a rest day? The Rest day switch saved with the entry decides.
 * A day with no saved choice (no entry yet, or a row only devices wrote)
 * falls back to the plan's fixed rest days, the same default the entry form
 * pre-sets.
 */
export function isRestDay(log: LogLike | undefined | null, dateISO: string): boolean {
  if (log && typeof log.rest === "boolean") return log.rest;
  return isCalendarRestDay(parseLocalISO(dateISO));
}

export type MissingPart = "weight" | "calories" | "workout";

/** What a date still needs before it counts as complete, in display order. */
export function missingParts(
  log: LogLike | undefined | null, dateISO: string, trained: boolean,
): MissingPart[] {
  const out: MissingPart[] = [];
  if (log?.morningWeight == null) out.push("weight");
  if (log?.kcal == null) out.push("calories");
  if (!trained && !isRestDay(log, dateISO)) out.push("workout");
  return out;
}

/**
 * Calendar status for one date. `trained` is whether a weight training
 * session with at least one logged set exists for that date.
 */
export function dayStatus(
  log: LogLike | undefined | null, dateISO: string, trained: boolean,
): LogStatus {
  if (!log && !trained) return "none";
  return missingParts(log, dateISO, trained).length === 0 ? "logged" : "partial";
}

/**
 * date -> status for every date that has a row or a weight session. Dates
 * with neither are absent.
 */
export function statusByDate(
  logs: LogLike[], trainedDates: ReadonlySet<string> = new Set(),
): Map<string, LogStatus> {
  const m = new Map<string, LogStatus>();
  for (const l of logs) m.set(l.date, dayStatus(l, l.date, trainedDates.has(l.date)));
  // A session on a day with no daily-log row still shows as started.
  trainedDates.forEach(d => { if (!m.has(d)) m.set(d, "partial"); });
  return m;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM" for a date string. */
export function monthKeyOf(dateISO: string): string {
  return dateISO.slice(0, 7);
}

/** Shift a "YYYY-MM" key by whole months (negative = earlier). */
export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

/** "December 2026" */
export function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** Column headers, Monday first (the training week runs Mon to Sat, Sunday rest). */
export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/**
 * The month as rows of 7 cells, Monday first. Cells outside the month are null,
 * so a row never shows a neighbouring month's day.
 */
export function monthGrid(monthKey: string): (string | null)[][] {
  const first = `${monthKey}-01`;
  const lead = (parseLocalISO(first).getDay() + 6) % 7; // Mon = 0 .. Sun = 6
  const total = daysInMonth(monthKey);
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= total; d++) cells.push(`${monthKey}-${pad(d)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/**
 * Consecutive complete days ending today. If today is not logged yet the
 * streak is counted up to yesterday, so it does not read 0 every morning
 * before the day's entry goes in.
 */
export function currentStreak(status: Map<string, LogStatus>, todayISO: string): number {
  let d = status.get(todayISO) === "logged" ? todayISO : addDaysISO(todayISO, -1);
  let n = 0;
  while (status.get(d) === "logged") {
    n++;
    d = addDaysISO(d, -1);
  }
  return n;
}

export type MonthSummary = {
  /** Complete days in the month (weight, calories, and a weight session or rest day). */
  logged: number;
  /** Days in the month with something logged but not complete. */
  partial: number;
  /**
   * Days in the month that could have been logged by now: from the first day
   * with any entry (or the 1st, whichever is later) through today (or the last
   * day of the month, whichever is earlier). 0 for a month in the future or
   * one that ended before the first entry.
   */
  elapsed: number;
};

export function monthSummary(
  status: Map<string, LogStatus>,
  monthKey: string,
  todayISO: string,
): MonthSummary {
  const first = `${monthKey}-01`;
  const last = `${monthKey}-${pad(daysInMonth(monthKey))}`;
  // ISO dates sort as strings, so the smallest key is the earliest entry.
  const earliest = Array.from(status.keys()).reduce<string | null>(
    (min, d) => (min === null || d < min ? d : min),
    null,
  );
  const from = earliest !== null && earliest > first ? earliest : first;
  const to = todayISO < last ? todayISO : last;

  let logged = 0;
  let partial = 0;
  for (let d = first; d <= last; d = addDaysISO(d, 1)) {
    const s = status.get(d);
    if (s === "logged") logged++;
    else if (s === "partial") partial++;
  }
  let elapsed = 0;
  if (earliest !== null) {
    for (let d = from; d <= to; d = addDaysISO(d, 1)) elapsed++;
  }
  return { logged, partial, elapsed };
}
