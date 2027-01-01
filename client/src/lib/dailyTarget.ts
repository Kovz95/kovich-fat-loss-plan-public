// ===================================================================
// Daily Target engine — Complete Protocol v3.5, §3 (how intake is derived),
// §3.1 (Phase deficits), §4 (Day-type cycling — the operating table),
// §5 (Computation rules: component-model TDEE + AT + empirical rule).
//
// This module is the single source of truth for "how much should I eat
// today / tomorrow". It is intentionally self-contained: every constant
// below is transcribed directly from Complete Protocol v3.5 so the page
// cannot silently drift from the PDF.
//
// Core identity (§3):  EAT = TDEE(current weight, current AT) − phase_deficit
//   • TDEE is EMPIRICAL once ≥4 weeks of paired intake+trend data exist
//     (§5: observed_TDEE = mean intake + trend×kcal_per_lb/7 replaces the model).
//   • Until then, TDEE falls back to the modelled component grid
//     (weight × modelled AT), bilinearly interpolated.
// ===================================================================

export const PROTOCOL_VERSION = "v3.5";
export const WINDOW_DAYS = 14;            // trailing rolling window (user choice)
export const EMPIRICAL_MIN_DAYS = 28;     // v3.5 §5: 4 weeks of paired intake+trend data before observed_TDEE replaces the model (works mid-deficit; no maintenance phase required)

// ------------------------------------------------------------------
// Modelled maintenance-TDEE grid — at 12k steps, 5 sessions/wk.
// rows = bodyweight (lb), cols = adaptive-thermogenesis suppression %.
//
// NOTE (v3.5): the protocol PDF no longer PRINTS this as a §3.1 table — v3.5
// derives TDEE from the §5 component model (Mifflin BMR + NEAT + walk + lift,
// AT-adjusted). This grid is retained ONLY as a fast internal approximation of
// that same component model for the day-0 fallback, before 4 weeks of the
// user's own paired data exist. Values match the component model at the
// program's step/session assumptions; empirical observed_TDEE supersedes it.
// ------------------------------------------------------------------
export const AT_COLS = [0, 3, 6, 9, 12] as const;      // AT %
export const WT_ROWS = [165, 170, 175, 180, 185, 190, 195, 200, 205] as const; // lb
// TDEE[wtRowIndex][atColIndex]
export const TDEE_TABLE: number[][] = [
  /*165*/ [2785, 2720, 2655, 2590, 2525],
  /*170*/ [2835, 2770, 2705, 2640, 2575],
  /*175*/ [2885, 2820, 2750, 2685, 2620],
  /*180*/ [2935, 2865, 2800, 2735, 2665],
  /*185*/ [2985, 2915, 2850, 2780, 2710],
  /*190*/ [3035, 2965, 2895, 2825, 2760],
  /*195*/ [3085, 3015, 2945, 2875, 2805],
  /*200*/ [3135, 3060, 2990, 2920, 2850],
  /*205*/ [3180, 3110, 3040, 2970, 2895],
];

/** Bilinear interpolation into the modelled-TDEE grid. Clamps to table bounds. */
export function tableTdee(weightLb: number, atPct: number): number {
  const w = clamp(weightLb, WT_ROWS[0], WT_ROWS[WT_ROWS.length - 1]);
  const a = clamp(atPct, AT_COLS[0], AT_COLS[AT_COLS.length - 1]);
  const [r0, r1, rt] = bracket(WT_ROWS as unknown as number[], w);
  const [c0, c1, ct] = bracket(AT_COLS as unknown as number[], a);
  const top = lerp(TDEE_TABLE[r0][c0], TDEE_TABLE[r0][c1], ct);
  const bot = lerp(TDEE_TABLE[r1][c0], TDEE_TABLE[r1][c1], ct);
  return Math.round(lerp(top, bot, rt));
}

// ------------------------------------------------------------------
// Per-phase constants (§3.1 deficit, §4 day-cycling operating table, modelled §5 AT).
// Transcribed from Complete Protocol v3.5 §4 operating table (spec v2.1). v3.5
// recalibrated every phase's weekly-average and day-type intake up ~30–55 kcal
// (all in carbohydrate) vs v3.3; protein/fat and day counts unchanged. §4 is now
// the authoritative operating table — these values ARE the number to eat.
// deficit is SIGNED: +ve = deficit (cut), −ve = surplus (build), 0 = maintenance.
// train/refeed/rest carry the phase's day-type-cycled kcal + macros and the
// per-week COUNT (n) of that day type.
// ------------------------------------------------------------------
export type DayMacro = { kcal: number; p: number; f: number; c: number; n: number };
export type PhaseConst = {
  id: string; name: string; type: "maintenance" | "cut" | "deep_cut" | "build";
  weekStart: number; weekEnd: number;
  tdee: number; deficit: number; atPct: number; avgFfm: number; endBfPct: number;
  wkAvg: number; train: DayMacro; refeed: DayMacro | null; rest: DayMacro | null;
};
export const PHASE_CONSTS: PhaseConst[] = [
  { id: "1", name: "M0 discovery", type: "maintenance", weekStart: 1, weekEnd: 4, tdee: 3040, deficit: 0, atPct: 6.0, avgFfm: 155.8, endBfPct: 24.0, wkAvg: 3040, train: { kcal: 3040, p: 170, f: 80, c: 410, n: 7 }, refeed: null, rest: null },
  { id: "2", name: "Cut A", type: "cut", weekStart: 5, weekEnd: 15, tdee: 2895, deficit: 650, atPct: 6.0, avgFfm: 154.8, endBfPct: 19.0, wkAvg: 2245, train: { kcal: 2375, p: 195, f: 80, c: 220, n: 5 }, refeed: null, rest: { kcal: 1915, p: 195, f: 80, c: 105, n: 2 } },
  { id: "3", name: "Gate 1", type: "maintenance", weekStart: 16, weekEnd: 17, tdee: 2855, deficit: 0, atPct: 7.5, avgFfm: 153.7, endBfPct: 19.0, wkAvg: 2855, train: { kcal: 2855, p: 165, f: 75, c: 380, n: 7 }, refeed: null, rest: null },
  { id: "4", name: "Cut B", type: "cut", weekStart: 18, weekEnd: 26, tdee: 2720, deficit: 575, atPct: 8.5, avgFfm: 152.8, endBfPct: 15.0, wkAvg: 2145, train: { kcal: 2260, p: 195, f: 75, c: 200, n: 5 }, refeed: null, rest: { kcal: 1855, p: 195, f: 75, c: 100, n: 2 } },
  { id: "5", name: "Gate 2", type: "maintenance", weekStart: 27, weekEnd: 29, tdee: 2725, deficit: 0, atPct: 8.8, avgFfm: 151.9, endBfPct: 15.0, wkAvg: 2725, train: { kcal: 2725, p: 165, f: 70, c: 360, n: 7 }, refeed: null, rest: null },
  { id: "6", name: "Cut C", type: "cut", weekStart: 30, weekEnd: 35, tdee: 2655, deficit: 500, atPct: 8.1, avgFfm: 151.3, endBfPct: 12.5, wkAvg: 2155, train: { kcal: 2225, p: 190, f: 70, c: 210, n: 4 }, refeed: { kcal: 2545, p: 190, f: 70, c: 290, n: 1 }, rest: { kcal: 1815, p: 190, f: 70, c: 105, n: 2 } },
  { id: "7", name: "Diet break", type: "maintenance", weekStart: 36, weekEnd: 37, tdee: 2675, deficit: 0, atPct: 8.3, avgFfm: 150.7, endBfPct: 12.5, wkAvg: 2675, train: { kcal: 2675, p: 165, f: 70, c: 345, n: 7 }, refeed: null, rest: null },
  { id: "8", name: "Cut D -> 10%", type: "deep_cut", weekStart: 38, weekEnd: 44, tdee: 2590, deficit: 425, atPct: 8.7, avgFfm: 150.1, endBfPct: 10.0, wkAvg: 2165, train: { kcal: 2245, p: 210, f: 70, c: 195, n: 4 }, refeed: { kcal: 2565, p: 210, f: 70, c: 275, n: 1 }, rest: { kcal: 1805, p: 210, f: 70, c: 85, n: 2 } },
  { id: "9", name: "Reverse diet", type: "maintenance", weekStart: 45, weekEnd: 48, tdee: 2640, deficit: 0, atPct: 7.6, avgFfm: 150.5, endBfPct: 9.9, wkAvg: 2640, train: { kcal: 2640, p: 165, f: 65, c: 350, n: 7 }, refeed: null, rest: null },
  { id: "10", name: "Build 1", type: "build", weekStart: 49, weekEnd: 74, tdee: 2900, deficit: -200, atPct: 0, avgFfm: 154.1, endBfPct: 12.9, wkAvg: 3100, train: { kcal: 3250, p: 170, f: 70, c: 485, n: 5 }, refeed: null, rest: { kcal: 2725, p: 170, f: 70, c: 355, n: 2 } },
  { id: "11", name: "Mini-cut 1", type: "cut", weekStart: 75, weekEnd: 82, tdee: 2800, deficit: 435, atPct: 2.2, avgFfm: 156.1, endBfPct: 10.0, wkAvg: 2365, train: { kcal: 2445, p: 220, f: 70, c: 235, n: 4 }, refeed: { kcal: 2765, p: 220, f: 75, c: 300, n: 1 }, rest: { kcal: 2005, p: 220, f: 70, c: 125, n: 2 } },
  { id: "12", name: "Gate C1", type: "maintenance", weekStart: 83, weekEnd: 84, tdee: 2800, deficit: 0, atPct: 2.9, avgFfm: 155.5, endBfPct: 10.0, wkAvg: 2800, train: { kcal: 2800, p: 170, f: 70, c: 370, n: 7 }, refeed: null, rest: null },
  { id: "13", name: "Build 2", type: "build", weekStart: 85, weekEnd: 108, tdee: 2940, deficit: -200, atPct: 0, avgFfm: 157.7, endBfPct: 13.0, wkAvg: 3140, train: { kcal: 3290, p: 170, f: 70, c: 495, n: 5 }, refeed: null, rest: { kcal: 2765, p: 170, f: 70, c: 365, n: 2 } },
  { id: "14", name: "Mini-cut 2", type: "cut", weekStart: 109, weekEnd: 116, tdee: 2835, deficit: 435, atPct: 2.2, avgFfm: 159.2, endBfPct: 10.0, wkAvg: 2400, train: { kcal: 2480, p: 225, f: 70, c: 240, n: 4 }, refeed: { kcal: 2800, p: 225, f: 80, c: 295, n: 1 }, rest: { kcal: 2040, p: 225, f: 70, c: 130, n: 2 } },
  { id: "15", name: "Gate C2", type: "maintenance", weekStart: 117, weekEnd: 118, tdee: 2835, deficit: 0, atPct: 2.9, avgFfm: 158.6, endBfPct: 10.0, wkAvg: 2835, train: { kcal: 2835, p: 175, f: 70, c: 375, n: 7 }, refeed: null, rest: null },
  { id: "16", name: "Build 3", type: "build", weekStart: 119, weekEnd: 144, tdee: 2965, deficit: -170, atPct: 0, avgFfm: 160.4, endBfPct: 12.9, wkAvg: 3135, train: { kcal: 3285, p: 175, f: 70, c: 490, n: 5 }, refeed: null, rest: { kcal: 2760, p: 175, f: 70, c: 360, n: 2 } },
  { id: "17", name: "Mini-cut 3", type: "cut", weekStart: 145, weekEnd: 152, tdee: 2860, deficit: 435, atPct: 2.2, avgFfm: 161.6, endBfPct: 10.0, wkAvg: 2425, train: { kcal: 2505, p: 225, f: 75, c: 230, n: 4 }, refeed: { kcal: 2825, p: 225, f: 80, c: 300, n: 1 }, rest: { kcal: 2065, p: 225, f: 75, c: 120, n: 2 } },
  { id: "18", name: "Gate C3", type: "maintenance", weekStart: 153, weekEnd: 154, tdee: 2860, deficit: 0, atPct: 2.9, avgFfm: 161.0, endBfPct: 10.0, wkAvg: 2860, train: { kcal: 2860, p: 175, f: 70, c: 380, n: 7 }, refeed: null, rest: null },
];

/** Auto-detect the plan phase for a given program week (§ phase schedule). */
export function phaseForWeek(week: number): PhaseConst {
  const p = PHASE_CONSTS.find(p => week >= p.weekStart && week <= p.weekEnd);
  if (p) return p;
  // Before wk1 → first phase; past the end → last phase.
  return week < PHASE_CONSTS[0].weekStart ? PHASE_CONSTS[0] : PHASE_CONSTS[PHASE_CONSTS.length - 1];
}

// ------------------------------------------------------------------
// §4 Day-type cycling. v11.5: fixed 5 training + 2 rest days/wk.
// Training days = Mon,Tue,Thu,Fri,Sat ; rest = Wed,Sun. When a phase
// carries a refeed day, it converts ONE training day → refeed (the PDF
// places the refeed on the heaviest training day; we use Saturday).
// getDayType returns which day-type a given calendar date is.
// ------------------------------------------------------------------
export type DayType = "train" | "refeed" | "rest";
const REST_DOW = new Set([0, 3]); // Sun=0, Wed=3
/** True on the plan's fixed rest days (Wed, Sun), whatever the phase. */
export function isCalendarRestDay(date: Date): boolean {
  return REST_DOW.has(date.getDay());
}
export function getDayType(date: Date, phase: PhaseConst): DayType {
  const dow = date.getDay();
  if (isCalendarRestDay(date)) return "rest";
  // Saturday (6) becomes the refeed day when the phase has a refeed.
  if (dow === 6 && phase.refeed) return "refeed";
  return "train";
}

// ------------------------------------------------------------------
// §5 Empirical TDEE.  v3.5: observed_TDEE = mean intake + (trend × kcal_per_lb / 7),
// with trend in lb/week and kcal_per_lb ≈ 3500. Algebraically identical to
//   observed_TDEE = avg_daily_intake + (lbLost × 3500 / days)
// used below (lbLost = weightStart − weightEnd, positive when losing). Per v3.5
// this holds DURING a deficit and does not require a maintenance phase.
// Uses rolling-average endpoints to damp daily water noise.
// ------------------------------------------------------------------
export function empiricalTdee(avgIntake: number, lbLost: number, days: number): number {
  return Math.round(avgIntake + (lbLost * 3500) / days);
}

// ------------------------------------------------------------------
// Day-type-cycled targets, re-centred on the LIVE weekly-average target.
// The PDF's per-day kcal (train/refeed/rest) are scaled by the ratio
// (liveWeeklyTarget / planWeeklyAvg) so the day-to-day SHAPE is preserved
// but the whole week re-centres on the empirically-driven number.
// Protein is held at the phase floor (§ protein arithmetic); carbs flex.
// Fat is the plan's figure, raised where YOUR weight or intake needs more (§5:
// 0.40 g/lb, and 25% of intake in a deficit).
// Rest days are floored at BMR (§5 note); what that adds comes off the other days,
// so the week still averages the target.
// ------------------------------------------------------------------
export type CycledDay = { type: DayType; kcal: number; p: number; f: number; c: number; n: number };
export function cycledDays(phase: PhaseConst, liveWeeklyTarget: number, bmrFloor: number, weightLb = 0): CycledDay[] {
  const ratio = phase.wkAvg > 0 ? liveWeeklyTarget / phase.wkAvg : 1;
  const out: CycledDay[] = [];
  const inDeficit = phase.type === "cut" || phase.type === "deep_cut";
  const up5 = (x: number) => Math.ceil(Math.round(x * 10) / 50) * 5;
  const restPlan = phase.rest ? Math.round((phase.rest.kcal * ratio) / 5) * 5 : 0;
  const restKcal = Math.max(restPlan, Math.round(bmrFloor / 5) * 5);
  const otherDays = phase.train.n + (phase.refeed?.n ?? 0);
  const giveBack = phase.rest ? ((restKcal - restPlan) * phase.rest.n) / otherDays : 0;
  const scale = (m: DayMacro, type: DayType): CycledDay => {
    const kcal = type === "rest" ? restKcal : Math.round((m.kcal * ratio - giveBack) / 5) * 5;
    const f = Math.max(m.f, up5(0.4 * weightLb), inDeficit && weightLb > 0 ? up5((0.25 * kcal) / 9) : 0);
    // Re-derive carbs so P/F stay fixed and kcal ties out: C = (kcal − 4P − 9F)/4
    const c = Math.max(0, Math.round((kcal - 4 * m.p - 9 * f) / 4));
    return { type, kcal, p: m.p, f, c, n: m.n };
  };
  out.push(scale(phase.train, "train"));
  if (phase.refeed) out.push(scale(phase.refeed, "refeed"));
  if (phase.rest) out.push(scale(phase.rest, "rest"));
  return out;
}

/** Mifflin–St Jeor BMR (§5). height fixed 187.96 cm, age configurable. */
export function bmr(weightLb: number, age: number): number {
  const kg = weightLb / 2.20462;
  return Math.round(10 * kg + 6.25 * 187.96 - 5 * age + 5);
}

// ==================================================================
// EMPIRICAL PLAN (full-phase table + dynamic guardrail).
// Once ≥4 weeks of paired intake+trend data exist, each phase's intake
// is rebuilt off your OWN observed TDEE (rolling window) minus the phase
// deficit — instead of the modelled TDEE. A guardrail then checks your
// ACTUAL measured loss/gain rate against the phase's published band
// (v1-realistic forecast) and, if you're outside it, re-centres intake on
// the phase's TARGET pace so the plan holds. Nothing here fabricates a
// number: every value traces to observed TDEE, the published deficit, or
// the published rate band.
// ==================================================================
const KCAL_PER_LB = 3500;

/** Published v1-realistic rate band + target pace per phase (lb/wk, magnitude).
 *  For cuts the numbers are loss; for builds they are gain; maintenance = 0. */
export type RateBand = { lo: number; hi: number; target: number };
export const PHASE_BANDS: Record<string, RateBand> = {
  "1":  { lo: 0.00, hi: 0.00, target: 0.00 }, // M0 discovery
  "2":  { lo: 0.89, hi: 1.82, target: 1.35 }, // Cut A
  "3":  { lo: 0.00, hi: 0.00, target: 0.00 }, // Gate 1
  "4":  { lo: 0.73, hi: 1.68, target: 1.21 }, // Cut B
  "5":  { lo: 0.00, hi: 0.00, target: 0.00 }, // Gate 2
  "6":  { lo: 0.58, hi: 1.53, target: 1.05 }, // Cut C
  "7":  { lo: 0.00, hi: 0.00, target: 0.00 }, // Diet break
  "8":  { lo: 0.42, hi: 1.38, target: 0.90 }, // Cut D -> 10%
  "9":  { lo: 0.00, hi: 0.00, target: 0.50 }, // Reverse diet (gentle regain OK)
  "10": { lo: 0.00, hi: 0.97, target: 0.46 }, // Build 1
  "11": { lo: 0.44, hi: 1.39, target: 0.91 }, // Mini-cut 1
  "12": { lo: 0.00, hi: 0.00, target: 0.00 }, // Gate C1
  "13": { lo: 0.00, hi: 0.96, target: 0.45 }, // Build 2
  "14": { lo: 0.44, hi: 1.39, target: 0.91 }, // Mini-cut 2
  "15": { lo: 0.00, hi: 0.00, target: 0.00 }, // Gate C2
  "16": { lo: 0.00, hi: 0.88, target: 0.38 }, // Build 3
  "17": { lo: 0.44, hi: 1.39, target: 0.91 }, // Mini-cut 3
  "18": { lo: 0.00, hi: 0.00, target: 0.00 }, // Gate C3
};

export type PhaseKind = "cut" | "deep_cut" | "build" | "maintenance";
export type GuardrailStatus =
  | "on_track"      // actual rate inside band — intake holds
  | "too_fast"      // losing/gaining faster than band — intake nudged to slow it
  | "too_slow"      // losing/gaining slower than band — intake nudged to speed it
  | "no_data"       // not enough paired data yet — modelled fallback, no actual rate
  | "maintenance";  // 0-rate phase — no guardrail

export type EmpiricalRow = {
  id: string; name: string; kind: PhaseKind;
  weekStart: number; weekEnd: number;
  modelledTdee: number;              // §5 modelled TDEE (fallback)
  observedTdee: number | null;       // rolling-window observed TDEE, or null
  usesObserved: boolean;             // true once enough paired data
  tdeeUsed: number;                  // observed if available else modelled
  deficit: number;                   // signed published phase deficit
  baseIntake: number;                // tdeeUsed − deficit (before guardrail)
  band: RateBand;                    // published rate band (magnitude, lb/wk)
  targetRate: number;                // signed target pace (− loss, + gain)
  actualRate: number | null;         // signed measured rate over window, or null
  status: GuardrailStatus;
  adjustedIntake: number;            // final intake after guardrail
  adjustedDeficit: number;           // signed deficit implied by adjustedIntake
  delta: number;                     // adjustedIntake − baseIntake (kcal)
};

/** kcal deficit (signed) that produces a given signed pace (lb/wk). */
function deficitForPace(signedPace: number): number {
  // loss (negative pace) => positive deficit; gain (positive pace) => negative deficit
  return Math.round((-signedPace * KCAL_PER_LB) / 7);
}

/** Build one empirical table row for a phase.
 *  observedTdee: rolling-window observed TDEE for this phase (null if not enough data).
 *  actualRate:   signed measured rate for this phase (lb/wk; − = losing), null if none.
 *  Rounds intake to nearest 5 kcal, matching Daily Target. */
export function empiricalPhaseRow(
  phase: PhaseConst,
  observedTdee: number | null,
  actualRate: number | null,
): EmpiricalRow {
  const band = PHASE_BANDS[phase.id] ?? { lo: 0, hi: 0, target: 0 };
  const kind = phase.type as PhaseKind;
  const isMaint = band.hi === 0 && phase.type === "maintenance";
  // Signed target pace: cuts lose (−), builds gain (+), maintenance 0.
  const targetRate = isMaint ? 0 : (phase.type === "build" ? band.target : -band.target);

  const usesObserved = observedTdee != null;
  const tdeeUsed = usesObserved ? (observedTdee as number) : phase.tdee;
  const round5 = (x: number) => Math.round(x / 5) * 5;
  const baseIntake = round5(tdeeUsed - phase.deficit);

  let status: GuardrailStatus;
  let adjustedIntake = baseIntake;

  if (isMaint) {
    status = "maintenance";
  } else if (actualRate == null) {
    status = "no_data";
  } else {
    // Progress in the INTENDED direction (losing in a cut, gaining in a build).
    // Moving the wrong way is negative, so it lands in "too_slow" rather than
    // being mistaken for on-track by its magnitude alone.
    const mag = actualRate * Math.sign(targetRate);
    if (mag > band.hi) {
      // Too fast (losing or gaining beyond band) → re-centre on target pace.
      status = "too_fast";
      adjustedIntake = round5(tdeeUsed - deficitForPace(targetRate));
    } else if (mag < band.lo) {
      // Too slow → re-centre on target pace.
      status = "too_slow";
      adjustedIntake = round5(tdeeUsed - deficitForPace(targetRate));
    } else {
      status = "on_track";
    }
  }

  const adjustedDeficit = Math.round(tdeeUsed - adjustedIntake);
  return {
    id: phase.id, name: phase.name, kind,
    weekStart: phase.weekStart, weekEnd: phase.weekEnd,
    modelledTdee: phase.tdee, observedTdee, usesObserved, tdeeUsed,
    deficit: phase.deficit, baseIntake, band, targetRate, actualRate,
    status, adjustedIntake, adjustedDeficit, delta: adjustedIntake - baseIntake,
  };
}

// ---------------------- small numeric helpers ----------------------
function clamp(x: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, x)); }
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
/** find bracketing indices [i0,i1] and fractional t for value v in sorted arr. */
function bracket(arr: number[], v: number): [number, number, number] {
  if (v <= arr[0]) return [0, 0, 0];
  if (v >= arr[arr.length - 1]) { const n = arr.length - 1; return [n, n, 0]; }
  let i = 0;
  while (i < arr.length - 1 && arr[i + 1] < v) i++;
  const t = (v - arr[i]) / (arr[i + 1] - arr[i]);
  return [i, i + 1, t];
}
