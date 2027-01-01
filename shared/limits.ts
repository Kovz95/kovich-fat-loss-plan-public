// What the app accepts for typed values, used by the forms and by the server so
// the two cannot disagree. Bounds are wide: they catch typos, not unusual days.
//
// Device sync does not go through these checks (it has its own in
// shared/deviceMapping.ts). Values saved before the limits existed are never
// changed; findOutOfRange() lists them for review.

type Limit = { label: string; min: number; max: number; unit?: string; whole?: boolean };
type Limits = Record<string, Limit>;
export type LimitKind = keyof typeof LIMITS;

const tenPoint = (label: string): Limit => ({ label, min: 1, max: 10, whole: true });
const bodyWeight = (label: string): Limit => ({ label, min: 80, max: 500, unit: "lb" });
const caffeine: Limit = { label: "Caffeine", min: 0, max: 2000, unit: "mg", whole: true };

export const LIMITS = {
  daily: {
    morningWeight: bodyWeight("Morning weight"),
    kcal: { label: "Calories", min: 0, max: 12000, unit: "kcal", whole: true },
    proteinG: { label: "Protein", min: 0, max: 800, unit: "g", whole: true },
    carbG: { label: "Carbs", min: 0, max: 2000, unit: "g", whole: true },
    fatG: { label: "Fat", min: 0, max: 800, unit: "g", whole: true },
    steps: { label: "Steps", min: 0, max: 100000, whole: true },
    whoopRecovery: { label: "Whoop recovery", min: 0, max: 100, unit: "%", whole: true },
    whoopStrain: { label: "Whoop strain", min: 0, max: 21 },
    ouraSleepScore: { label: "Oura sleep score", min: 0, max: 100, whole: true },
    sleepHours: { label: "Sleep", min: 0, max: 24, unit: "hours" },
    rhr: { label: "Resting HR", min: 25, max: 150, whole: true },
    hrv: { label: "HRV", min: 1, max: 400, unit: "ms", whole: true },
    energy: tenPoint("Energy"), hunger: tenPoint("Hunger"), mood: tenPoint("Mood"), libido: tenPoint("Libido"),
    caffeineMg: caffeine,
  },
  set: {
    weightLb: { label: "Weight", min: 0, max: 2000, unit: "lb" },
    reps: { label: "Reps", min: 0, max: 300, whole: true },
    rpe: { label: "RPE", min: 1, max: 10 },
    // Cardio entries.
    durationMin: { label: "Time", min: 0, max: 600, unit: "minutes" },
    speed: { label: "Speed", min: 0, max: 60 },
    incline: { label: "Incline", min: -10, max: 45, unit: "%" },
  },
  session: {
    bodyweightLb: bodyWeight("Bodyweight"),
    durationMin: { label: "Duration", min: 0, max: 600, unit: "minutes", whole: true },
    preworkoutCaffeineMg: caffeine,
    energy: tenPoint("Energy"),
  },
  dexa: {
    week: { label: "Week", min: 0, max: 260, whole: true },
    weightLb: bodyWeight("Weight"),
    bodyFatPct: { label: "Body fat", min: 2, max: 70, unit: "%" },
    ffmLb: { label: "FFM", min: 40, max: 400, unit: "lb" },
    fatMassLb: { label: "Fat mass", min: 1, max: 350, unit: "lb" },
    bmdTscore: { label: "BMD T-score", min: -6, max: 8 },
    visceralFat: { label: "Visceral fat", min: 0, max: 10000 },
  },
} satisfies Record<string, Limits>;

/** True only for a real calendar day written YYYY-MM-DD (rejects 2026-02-31). */
export function isRealDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** First problem with the values present on `row`, as a sentence for the user, or null. Blank is fine. */
export function rangeProblem(kind: LimitKind, row: Record<string, unknown>): string | null {
  for (const [key, l] of Object.entries(LIMITS[kind] as Limits)) {
    const v = row[key];
    if (v == null) continue;
    if (typeof v !== "number" || !Number.isFinite(v)) return `${l.label} must be a number.`;
    if (v < l.min || v > l.max) {
      const unit = l.unit === "%" ? "%" : l.unit ? ` ${l.unit}` : "";
      return `${l.label} must be between ${l.min.toLocaleString("en-US")} and ${l.max.toLocaleString("en-US")}${unit}.`;
    }
    if (l.whole && !Number.isInteger(v)) return `${l.label} must be a whole number.`;
  }
  return null;
}

/** Everything a daily log must satisfy. `latestDate` is the last day that may be logged. */
export function dailyLogProblem(log: Record<string, unknown>, latestDate: string): string | null {
  if (!isRealDate(log.date)) return "Pick a valid date.";
  if (log.date > latestDate) return "You can't log a day that hasn't happened yet.";
  const hasValue = Object.keys(LIMITS.daily).some(k => log[k] != null) || !!log.notes;
  if (!hasValue) return "Enter at least one value first.";
  return rangeProblem("daily", log);
}

/** A DEXA scan, full or partial (an edit sends only some fields). */
export function dexaProblem(scan: Record<string, unknown>, latestDate: string): string | null {
  if ("date" in scan) {
    if (!isRealDate(scan.date)) return "Pick a valid date.";
    if (scan.date > latestDate) return "The scan date is in the future.";
  }
  const { weightLb, ffmLb } = scan;
  if (typeof weightLb === "number" && typeof ffmLb === "number" && ffmLb > weightLb) return "FFM can't be more than body weight.";
  return rangeProblem("dexa", scan);
}

export type DataIssue = { kind: "daily" | "set" | "session" | "dexa"; date: string; label: string; problem: string };

/** Entries already saved that the limits would refuse today. Reports only; changes nothing. */
export function findOutOfRange(
  data: {
    dailyLogs: Record<string, unknown>[]; dexa: Record<string, unknown>[];
    sessions: Record<string, unknown>[];
    sets: { sessionDate: string; exerciseName: string; row: Record<string, unknown> }[];
  },
  latestDate: string,
): DataIssue[] {
  const out: DataIssue[] = [];
  const add = (kind: DataIssue["kind"], date: unknown, label: string, problem: string | null) => {
    if (problem) out.push({ kind, date: String(date), label, problem });
  };
  for (const l of data.dailyLogs) {
    const dateBad = !isRealDate(l.date) || l.date > latestDate;
    add("daily", l.date, "Daily log", dateBad ? "The date is in the future or not a real day." : rangeProblem("daily", l));
  }
  for (const s of data.sets) add("set", s.sessionDate, s.exerciseName, rangeProblem("set", s.row));
  for (const s of data.sessions) add("session", s.date, "Workout details", rangeProblem("session", s));
  for (const d of data.dexa) add("dexa", d.date, "DEXA scan", dexaProblem(d, latestDate));
  return out;
}
