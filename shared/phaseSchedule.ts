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
