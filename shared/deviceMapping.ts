// Pure mapping + merge rules for device data. No I/O, so it's unit-tested
// in script/test-progress.ts.

export type Source = "whoop" | "oura" | "apple" | "withings";
export type DeviceField =
  | "morningWeight" | "kcal" | "proteinG" | "carbG" | "fatG" | "steps"
  | "whoopRecovery" | "whoopStrain" | "ouraSleepScore" | "sleepHours" | "rhr" | "hrv";
export type DayValues = Partial<Record<DeviceField, number>>;

export const FIELD_COLUMNS: Record<DeviceField, string> = {
  morningWeight: "morning_weight", kcal: "kcal", proteinG: "protein_g", carbG: "carb_g", fatG: "fat_g",
  steps: "steps", whoopRecovery: "whoop_recovery", whoopStrain: "whoop_strain",
  ouraSleepScore: "oura_sleep_score", sleepHours: "sleep_hours", rhr: "rhr", hrv: "hrv",
};

/** Which source wins for each field when several have a value (first = preferred). */
export const FIELD_PRIORITY: Record<DeviceField, Source[]> = {
  // Weight, calories and macros are typed in the Daily Log (no device source).
  morningWeight: [],
  sleepHours: ["oura", "whoop"],
  rhr: ["whoop", "oura"],
  hrv: ["whoop", "oura"],
  whoopRecovery: ["whoop"],
  whoopStrain: ["whoop"],
  ouraSleepScore: ["oura"],
  steps: ["oura"],
  kcal: [],
  proteinG: [],
  carbG: [],
  fatG: [],
};

/** Which devices CAN supply each field (data from these is stored). */
export const SOURCE_CAPABLE: Record<DeviceField, Source[]> = {
  ...FIELD_PRIORITY,
  steps: ["oura", "whoop"],
  morningWeight: ["withings", "whoop", "oura"],
};

/** Your choice of device for the two switchable fields (Connections page). */
export type SourcePrefs = { steps: "oura" | "whoop"; weight: "manual" | "withings" | "whoop" | "oura" };
export const DEFAULT_PREFS: SourcePrefs = { steps: "oura", weight: "manual" };

export function priorityFor(field: DeviceField, prefs: SourcePrefs = DEFAULT_PREFS): Source[] {
  if (field === "steps") return [prefs.steps];
  if (field === "morningWeight") return prefs.weight === "manual" ? [] : [prefs.weight];
  return FIELD_PRIORITY[field];
}

/** Profile weight (kg) from WHOOP body measurement / Oura personal info, as lb. */
export function profileWeightLb(kg: unknown): number | null {
  const v = num(kg);
  if (v == null || v < 30 || v > 300) return null;
  return v * KG_TO_LB;
}

/**
 * Withings scale readings (Measure – Getmeas). Weight is measure type 1 in kg
 * (value × 10^unit); category 1 = real measurements (2 = goals, skipped). The
 * FIRST weigh-in of each local day is that day's morning weight.
 */
export function mapWithings(groups: any[], tz: string): Record<string, DayValues> {
  const first = new Map<string, { t: number; lb: number }>();
  for (const g of groups ?? []) {
    if (!g || g.category === 2 || typeof g.date !== "number") continue;
    const m = (g.measures ?? []).find((x: any) => x?.type === 1 && typeof x.value === "number");
    if (!m) continue;
    const lb = m.value * Math.pow(10, m.unit ?? 0) * KG_TO_LB;
    if (!(lb >= 66 && lb <= 660)) continue;
    const date = localDateFor(new Date(g.date * 1000).toISOString(), null, tz);
    const cur = first.get(date);
    if (!cur || g.date < cur.t) first.set(date, { t: g.date, lb });
  }
  const out: Record<string, DayValues> = {};
  first.forEach((v, d) => { out[d] = { morningWeight: v.lb }; });
  return out;
}

export function roundField(field: DeviceField, v: number): number {
  if (field === "morningWeight" || field === "whoopStrain") return Math.round(v * 10) / 10;
  if (field === "sleepHours") return Math.round(v * 100) / 100;
  return Math.round(v);
}

export function pickValue(bySource: Partial<Record<Source, DayValues>>, field: DeviceField, prefs: SourcePrefs = DEFAULT_PREFS): { source: Source; value: number } | null {
  for (const s of priorityFor(field, prefs)) {
    const v = bySource[s]?.[field];
    if (typeof v === "number" && Number.isFinite(v)) return { source: s, value: v };
  }
  return null;
}

/**
 * Fill a log field only if it's empty, or it still holds exactly what a device
 * wrote last time (i.e. you haven't edited it). Anything you typed wins.
 */
export function shouldFill(current: number | null | undefined, lastAuto: number | null, incoming: number): boolean {
  if (current == null) return true;
  if (current === incoming) return false;
  return lastAuto != null && Math.abs(current - lastAuto) < 1e-9;
}

/** Local calendar date for a timestamp: use the record's own UTC offset if given, else the app timezone. */
export function localDateFor(iso: string, offset: string | null | undefined, tz: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = offset ? /^([+-])(\d{2}):?(\d{2})$/.exec(offset) : null;
  if (m) {
    const mins = (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
    return new Date(t + mins * 60_000).toISOString().slice(0, 10);
  }
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}

const num = (x: unknown): number | null => {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x === "string") { const n = parseFloat(x.replace(",", ".")); return Number.isFinite(n) ? n : null; }
  return null;
};
const set = (out: Record<string, DayValues>, date: string, field: DeviceField, v: number | null) => {
  if (!date || v == null) return;
  (out[date] ??= {})[field] = v;
};

// ------------------------------------------------------------------ WHOOP (API v2)

export function mapWhoop(data: { sleeps: any[]; recoveries: any[]; cycles: any[] }, tz: string): Record<string, DayValues> {
  const out: Record<string, DayValues> = {};
  const sleepDate = new Map<string, string>();
  const bestSleep = new Map<string, number>();
  for (const s of data.sleeps) {
    if (s?.nap || s?.score_state !== "SCORED" || !s?.end) continue;
    const date = localDateFor(s.end, s.timezone_offset, tz); // the morning you woke up
    sleepDate.set(String(s.id), date);
    const st = s.score?.stage_summary;
    if (!st) continue;
    const ms = (st.total_light_sleep_time_milli ?? 0) + (st.total_slow_wave_sleep_time_milli ?? 0) + (st.total_rem_sleep_time_milli ?? 0);
    const hours = ms / 3_600_000;
    if (hours > (bestSleep.get(date) ?? 0)) { bestSleep.set(date, hours); set(out, date, "sleepHours", hours); }
  }
  for (const r of data.recoveries) {
    if (r?.score_state !== "SCORED" || !r.score) continue;
    const date = sleepDate.get(String(r.sleep_id)) ?? (r.created_at ? localDateFor(r.created_at, null, tz) : "");
    set(out, date, "whoopRecovery", num(r.score.recovery_score));
    set(out, date, "rhr", num(r.score.resting_heart_rate));
    set(out, date, "hrv", num(r.score.hrv_rmssd_milli));
  }
  for (const c of data.cycles) {
    // Steps (API since Sept 2026): null when the strap wasn't worn; the current
    // cycle's count grows through the day. A cycle runs wake-up to wake-up.
    const steps = num(c?.step_count ?? c?.score?.step_count);
    if (c?.start && steps != null) set(out, localDateFor(c.start, c.timezone_offset, tz), "steps", steps);
    if (!c?.start || !c.score || c.score.strain == null) continue;
    set(out, localDateFor(c.start, c.timezone_offset, tz), "whoopStrain", num(c.score.strain));
  }
  return out;
}

// ------------------------------------------------------------------ Oura (API v2)

export function mapOura(data: { dailySleep: any[]; sleep: any[]; activity: any[] }): Record<string, DayValues> {
  const out: Record<string, DayValues> = {};
  for (const d of data.dailySleep) set(out, d?.day, "ouraSleepScore", num(d?.score));
  // Several sleep periods per day: prefer the main "long_sleep", else the longest.
  const byDay = new Map<string, any>();
  for (const s of data.sleep) {
    if (!s?.day || s.type === "deleted") continue;
    const cur = byDay.get(s.day);
    const better = !cur
      || (s.type === "long_sleep" && cur.type !== "long_sleep")
      || (s.type === cur.type && (s.total_sleep_duration ?? 0) > (cur.total_sleep_duration ?? 0));
    if (better) byDay.set(s.day, s);
  }
  for (const [day, s] of Array.from(byDay.entries())) {
    if (s.total_sleep_duration != null) set(out, day, "sleepHours", s.total_sleep_duration / 3600);
    set(out, day, "hrv", num(s.average_hrv));
    set(out, day, "rhr", num(s.lowest_heart_rate));
  }
  for (const a of data.activity) set(out, a?.day, "steps", num(a?.steps));
  return out;
}

/**
 * A synced weight more than 10% away from your most recent logged weight is
 * almost certainly a units mix-up (kg sent as lb, or the reverse) or someone
 * else on the scale. Returns a reason to reject it, or null if it looks fine.
 */
export const WEIGHT_JUMP_LIMIT = 0.10;
export function weightRejectReason(lb: number, recentLb: number | null | undefined): string | null {
  if (recentLb == null || !(recentLb > 0)) return null;
  const change = (lb - recentLb) / recentLb;
  if (Math.abs(change) <= WEIGHT_JUMP_LIMIT) return null;
  const ratio = lb / recentLb;
  const units = Math.abs(ratio - 2.2046) < 0.15 || Math.abs(ratio - 1 / 2.2046) < 0.05 ? " — looks like kg and lb were mixed up" : "";
  return `Ignored weight ${lb.toFixed(1)} lb: ${(change * 100).toFixed(0)}% from your recent ${recentLb.toFixed(1)} lb${units}`;
}

// ------------------------------------------------------------------ Apple Health (Shortcut payload)

const KG_TO_LB = 2.20462262185;

/**
 * Accepts one entry or { entries: [...] }. Each entry may have:
 *   date (YYYY-MM-DD, default today), weightKg | weightLb | weight + weightUnit ("kg"|"lb"|"st"),
 *   steps, kcal, protein, carbs, fat, sleepHours, restingHeartRate.
 * Numbers may arrive as strings ("92.4", "92,4 kg") — Shortcuts often sends text.
 */
export function mapAppleEntries(body: any, todayIso: string): Record<string, DayValues> {
  const entries: any[] = Array.isArray(body?.entries) ? body.entries : Array.isArray(body) ? body : [body ?? {}];
  const out: Record<string, DayValues> = {};
  const oldest = (() => { const [y, m, d] = todayIso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d - 31)).toISOString().slice(0, 10); })();
  for (const e of entries) {
    const date = typeof e?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : todayIso;
    if (date > todayIso || date < oldest) continue;
    let lb: number | null = null;
    const unit = String(e?.weightUnit ?? "").toLowerCase();
    if (num(e?.weightLb) != null) lb = num(e.weightLb);
    else if (num(e?.weightKg) != null) lb = num(e.weightKg)! * KG_TO_LB;
    else if (num(e?.weight) != null) {
      const w = num(e.weight)!;
      lb = unit.startsWith("kg") ? w * KG_TO_LB : unit.startsWith("st") ? w * 14 : w;
    }
    if (lb != null && (lb < 66 || lb > 660)) lb = null; // reject obvious unit mistakes
    set(out, date, "morningWeight", lb);
    set(out, date, "steps", num(e?.steps));
    set(out, date, "kcal", num(e?.kcal));
    set(out, date, "proteinG", num(e?.protein));
    set(out, date, "carbG", num(e?.carbs));
    set(out, date, "fatG", num(e?.fat));
    set(out, date, "sleepHours", num(e?.sleepHours));
    set(out, date, "rhr", num(e?.restingHeartRate));
  }
  return out;
}
