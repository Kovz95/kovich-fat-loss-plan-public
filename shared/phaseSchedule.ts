// The 18-phase week schedule, shared by client and server so restarting the
// plan re-dates diet phases and training phases from the same table.
// Must match PHASES in client/src/lib/planData.ts (checked by npm test).

export type ScheduledPhase = { name: string; weekStart: number; weekEnd: number; /** Eaten at a calorie deficit. */ deficit?: true };

export const PHASE_SCHEDULE: ScheduledPhase[] = [
  { name: "M0 discovery", weekStart: 1, weekEnd: 4 },
  { name: "Cut A", weekStart: 5, weekEnd: 15, deficit: true },
  { name: "Gate 1", weekStart: 16, weekEnd: 17 },
  { name: "Cut B", weekStart: 18, weekEnd: 26, deficit: true },
  { name: "Gate 2", weekStart: 27, weekEnd: 29 },
  { name: "Cut C", weekStart: 30, weekEnd: 35, deficit: true },
  { name: "Diet break", weekStart: 36, weekEnd: 37 },
  { name: "Cut D -> 10%", weekStart: 38, weekEnd: 44, deficit: true },
  { name: "Reverse diet", weekStart: 45, weekEnd: 48 },
  { name: "Build 1", weekStart: 49, weekEnd: 74 },
  { name: "Mini-cut 1", weekStart: 75, weekEnd: 82, deficit: true },
  { name: "Gate C1", weekStart: 83, weekEnd: 84 },
  { name: "Build 2", weekStart: 85, weekEnd: 108 },
  { name: "Mini-cut 2", weekStart: 109, weekEnd: 116, deficit: true },
  { name: "Gate C2", weekStart: 117, weekEnd: 118 },
  { name: "Build 3", weekStart: 119, weekEnd: 144 },
  { name: "Mini-cut 3", weekStart: 145, weekEnd: 152, deficit: true },
  { name: "Gate C3", weekStart: 153, weekEnd: 154 },
];

/** Add whole days to a "YYYY-MM-DD" date (calendar maths, timezone-free). */
export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** First day of program week `week` (week 1 = programStart). */
export function weekStartDate(programStart: string, week: number): string {
  return addDaysISO(programStart, (week - 1) * 7);
}

/** Last day of program week `week`. */
export function weekEndDate(programStart: string, week: number): string {
  return addDaysISO(programStart, week * 7 - 1);
}

/** The program start date that makes `phase` begin on `phaseStartDate`. */
export function programStartForPhase(phaseStartDate: string, phaseWeekStart: number): string {
  return addDaysISO(phaseStartDate, -(phaseWeekStart - 1) * 7);
}

/** Date range of a named phase for a given program start, or null if unknown. */
export function phaseDates(programStart: string, name: string): { start: string; end: string } | null {
  const p = PHASE_SCHEDULE.find(x => x.name === name);
  return p ? { start: weekStartDate(programStart, p.weekStart), end: weekEndDate(programStart, p.weekEnd) } : null;
}

// --------------------------------------------------------------- week numbers
// A record's week always follows from its date. Reviews carry only a week and
// DEXA scans carry a typed one, so those two are translated when the start moves.

const dayNumber = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };

/** Program week and diet phase of a date. Before the start, week is 0 or less and phase is null. */
export function weekAndPhase(date: string, programStart: string): { week: number; phase: string | null } {
  const week = Math.floor((dayNumber(date) - dayNumber(programStart)) / 7) + 1;
  return { week, phase: PHASE_SCHEDULE.find(p => week >= p.weekStart && week <= p.weekEnd)?.name ?? null };
}

/** A saved review's week under a new start date: the week its middle day now falls in. */
export function moveReviewWeek(week: number, oldStart: string, newStart: string): number {
  return weekAndPhase(addDaysISO(weekStartDate(oldStart, week), 3), newStart).week;
}

/** A DEXA scan's week under a new start date. Keeps a scan done a week either side of its milestone on that milestone. */
export function moveScanWeek(week: number, date: string, oldStart: string, newStart: string): number {
  const by = (start: string) => Math.max(0, weekAndPhase(date, start).week);
  const offset = week - by(oldStart);
  return Math.max(0, by(newStart) + (Math.abs(offset) <= 1 ? offset : 0));
}
