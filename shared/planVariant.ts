// ===================================================================
// Plan variants.
//
// The program exists in four mutually-exclusive variants:
//
//   "standard" — the normal 5-day program.
//   "recovery" — a temporary lumbar-disc variant that removes every loaded
//                hip hinge, axially-loaded squat/press, and loaded end-range
//                lumbar flexion movement, replacing each with a substitute
//                that trains the same muscle without those three mechanisms.
//   "coach"    — the coach's 2027 six-day split (Day 1 .. Day 6, then a rest
//                day), entered exactly as written. Its days are numbered, not
//                tied to weekdays, and its set counts are NOT scaled by the
//                training phase — see setsAsWritten() below.
//   "coach_recovery" — the coach plan with the same lumbar-recovery rules
//                applied: same days, slots, sets and rep schemes, with only the
//                excluded movements swapped. The swaps are the app's, not the
//                coach's (server/migrations/coach_recovery_program_2027_v36.sql).
//
// Only one variant is live at a time (settings.activePlanVariant), because the
// set allocator derives its weekly target from the sum of all visible baseline
// sets — showing both at once would double every target and invalidate the
// MEV/MAV gauges. See shared/schema.ts (planVariant) and shared/setAllocation.ts.
//
// IMPORTANT — why dayTemplate is NOT suffixed:
// Recovery exercises use the SAME canonical dayTemplate keys ("Mon", "Tue",
// "Thu", "Fri", "Sat") as the standard program. Every grouping, charting,
// day-ordering, and session-creation path in the client keys off those exact
// strings. Introducing "Mon (Recovery)" as a stored value would silently break
// all of them (a day with no matching key just renders empty). Instead the
// "(Recovery)" suffix is applied at DISPLAY time via dayLabel() below, so the
// user sees the distinct template names while the data model stays uniform.
// ===================================================================

export type PlanVariant = "standard" | "recovery" | "coach" | "coach_recovery";

export const PLAN_VARIANTS: PlanVariant[] = ["standard", "recovery", "coach", "coach_recovery"];

/** The coach's six-day plan, in either its written or its lumbar-recovery form. */
export function isCoachPlan(variant: unknown): boolean {
  const v = normalizeVariant(variant);
  return v === "coach" || v === "coach_recovery";
}

/** A lumbar-recovery variant (of the standard program or of the coach plan). */
export function isRecoveryPlan(variant: unknown): boolean {
  const v = normalizeVariant(variant);
  return v === "recovery" || v === "coach_recovery";
}

/** Canonical weekday training-day keys, in week order. Shared by standard and recovery. */
export const DAY_KEYS = ["Mon", "Tue", "Thu", "Fri", "Sat"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

/** The coach plan's training days: a numbered rotation, not weekdays. */
export const COACH_DAY_KEYS = ["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6"] as const;
export type CoachDayKey = (typeof COACH_DAY_KEYS)[number];

/** Every stored dayTemplate value across all variants (for editors and pickers). */
export const ALL_DAY_KEYS: readonly string[] = [...DAY_KEYS, ...COACH_DAY_KEYS];

/** The stored dayTemplate keys a variant trains on, in order. */
export function dayKeysFor(variant: unknown): readonly string[] {
  return isCoachPlan(variant) ? COACH_DAY_KEYS : DAY_KEYS;
}

/**
 * True when a variant's prescribed sets are shown exactly as stored, in every
 * training phase. Standard and recovery are scaled by the active phase's set
 * multiplier (shared/setAllocation.ts); the coach plan is not — the coach wrote
 * the set counts and the app must not trim them.
 */
export function setsAsWritten(variant: unknown): boolean {
  return isCoachPlan(variant);
}

/**
 * Exercises that count toward weekly set totals and muscle volume. The coach
 * plan carries one "Cardio" row per day so it can be ticked off in a session,
 * and those rows are minutes, not sets.
 */
export function countsTowardVolume(e: { muscleGroup?: string | null }): boolean {
  return (e.muscleGroup || "").toLowerCase() !== "cardio";
}

export const VARIANT_META: Record<PlanVariant, {
  label: string;
  short: string;
  daySuffix: string;
  description: string;
}> = {
  standard: {
    label: "Standard program",
    short: "Standard",
    daySuffix: "",
    description:
      "The normal 5-day program: squat, RDL, bent-over row, standing overhead press, leg press.",
  },
  recovery: {
    label: "Lumbar recovery program",
    short: "Recovery",
    daySuffix: " (Recovery)",
    description:
      "Temporary variant for a lumbar disc bulge. Removes loaded hip hinges, axially-loaded " +
      "squats and presses, and loaded end-range lumbar flexion, substituting spine-neutral " +
      "movements for the same muscles. 145 baseline sets/week vs 140 standard \u2014 the extra 5 " +
      "isolation sets replace indirect volume the removed compounds used to supply.",
  },
  coach: {
    label: "Coach plan (2027)",
    short: "Coach",
    daySuffix: "",
    description:
      "Your coach's 2027 six-day split, Day 1 to Day 6 then a rest day, with sets and reps " +
      "exactly as written. Set counts are not trimmed by the training phase.",
  },
  coach_recovery: {
    label: "Coach plan (2027), lumbar recovery",
    short: "Coach Rec.",
    daySuffix: " (Recovery)",
    description:
      "Your coach's six-day split with the lumbar-recovery rules applied: same days, sets and " +
      "rep schemes, with loaded hinges, bar-loaded squats and lunges, leg press and loaded " +
      "lumbar flexion swapped for spine-neutral movements. The swaps are the app's, not your coach's.",
  },
};

// ===================================================================
// Per-variant day focus text.
//
// These strings name the actual anchor lifts of each day, so they MUST be
// variant-scoped. The standard strings name squat / bent-over row / OHP / RDL,
// none of which exist in the recovery variant — rendering them while recovery
// is active would describe the day as containing lifts that are deliberately
// contraindicated. The exercise lists themselves are read live from the DB, so
// only this descriptive text needed variant awareness.
// ===================================================================
export const DAY_FOCUS: Record<PlanVariant, Record<string, string>> = {
  standard: {
    Mon: "Full body \u2014 Bench + Squat, upper push emphasis",
    Tue: "Full body \u2014 Bent-over row + OHP, upper pull emphasis",
    Thu: "Full body \u2014 Squat #2 + DB incline, push emphasis",
    Fri: "Full body \u2014 RDL + hip thrust, pull/hinge emphasis",
    Sat: "Pump / isolation \u2014 no big compounds",
  },
  recovery: {
    Mon: "Full body \u2014 Bench + leg extension, upper push emphasis (no axial load)",
    Tue: "Full body \u2014 Chest-supported row + seated press, upper pull emphasis",
    Thu: "Full body \u2014 Single-leg extension + Spanish squat, push emphasis",
    Fri: "Full body \u2014 Leg curl + hip thrust, posterior chain without hinging",
    Sat: "Pump / isolation \u2014 no big compounds, McGill Big 3 finish",
  },
  // The coach's sheet numbers the days without naming them, so these are plain
  // descriptions of what is on each day. Cardio minutes are the coach's.
  coach: {
    "Day 1": "Back + biceps \u2014 cardio 30 min",
    "Day 2": "Chest, shoulders + triceps \u2014 cardio 30 min",
    "Day 3": "Legs, quad focus \u2014 cardio 20 min",
    "Day 4": "Back + biceps \u2014 cardio 25 min",
    "Day 5": "Shoulders, chest + triceps \u2014 cardio 30 min",
    "Day 6": "Legs, hamstring + glute focus \u2014 cardio 15 min",
  },
  // Same days as the coach plan. The text names muscle groups only, never a
  // lift, so it cannot describe a movement the recovery rules remove.
  coach_recovery: {
    "Day 1": "Back + biceps, chest-supported rows \u2014 cardio 30 min",
    "Day 2": "Chest, shoulders + triceps \u2014 cardio 30 min",
    "Day 3": "Legs, quad focus, no bar on the back \u2014 cardio 20 min",
    "Day 4": "Back + biceps, chest-supported rows \u2014 cardio 25 min",
    "Day 5": "Shoulders, chest + triceps \u2014 cardio 30 min",
    "Day 6": "Legs, hamstring + glute focus, no bar on the back \u2014 cardio 15 min",
  },
};

export function dayFocus(day: string, variant: unknown): string {
  const table = DAY_FOCUS[normalizeVariant(variant)];
  return table[day] ?? "";
}

// ===================================================================
// Strength-index lifts, per variant.
//
// The halt criterion (index < 0.95 for 3 consecutive weeks in a deficit) is
// computed from these lifts, so the list has to consist of movements actually
// present in the active variant. Four of the six standard lifts (back squat,
// bent-over row, standing OHP, Romanian deadlift) are absent from the recovery
// variant; tracking them there would leave the index reading off stale or empty
// data at exactly the moment it is supposed to be deciding whether to stop a cut.
//
// CAVEAT: the index is normalised to phase start, and these are different
// movements with different loading, so a recovery-variant index is NOT
// comparable to a standard-variant one. Switching variants re-baselines it.
// ===================================================================
export const TRACKED_LIFTS_BY_VARIANT: Record<PlanVariant, string[]> = {
  // NOTE: "back squat" and "lat pulldown (close)" were the values carried in the
  // old planData.TRACKED_LIFTS and neither matched a real row — the catalog holds
  // "Back squat (high bar)" and "Lat pulldown (close, neutral grip)". Corrected
  // here to the exact catalog names so any name-matched lookup resolves.
  standard: [
    "barbell bench press",
    "back squat (high bar)",
    "barbell bent-over row",
    "standing overhead press",
    "lat pulldown (close, neutral grip)",
    "romanian deadlift",
  ],
  recovery: [
    "barbell bench press",
    "leg extension (heavy)",
    "chest-supported machine row",
    "seated dumbbell shoulder press",
    "lat pulldown (close, neutral grip)",
    "seated leg curl",
  ],
  // One anchor compound per coach day. The coach's sheet does not single any
  // lift out, so these are simply the heaviest stable-loading movement of each
  // day, flagged is_main_lift in coach_program_2027_v35.sql.
  coach: [
    "close-grip seated row",
    "flat bench dumbbell press",
    "smith machine or barbell squat",
    "barbell bent-over row",
    "hammer strength shoulder press",
    "smith machine hip thrust",
  ],
  // Three of the coach anchors survive the recovery rules. The squat and the
  // bent-over row do not, so their days anchor on what replaced them.
  coach_recovery: [
    "close-grip seated row",
    "flat bench dumbbell press",
    "leg extension",
    "chest-supported machine row",
    "hammer strength shoulder press",
    "smith machine hip thrust",
  ],
};

export function trackedLifts(variant: unknown): string[] {
  return TRACKED_LIFTS_BY_VARIANT[normalizeVariant(variant)];
}

export function normalizeVariant(v: unknown): PlanVariant {
  return v === "recovery" || v === "coach" || v === "coach_recovery" ? v : "standard";
}

/**
 * Display label for a training day under a given variant.
 * dayLabel("Mon", "recovery") === "Mon (Recovery)"
 */
export function dayLabel(day: string, variant: unknown): string {
  return `${day}${VARIANT_META[normalizeVariant(variant)].daySuffix}`;
}

export function variantLabel(variant: unknown): string {
  return VARIANT_META[normalizeVariant(variant)].label;
}

// The canonical build baseline used when authoring phase notes. Do not change
// this without also rewriting every seed row in server/storage.ts -- the note
// rewriter below trusts that raw notes are calibrated to this number.
export const STANDARD_BUILD_BASELINE = 140;

/**
 * Rewrite a phase note's absolute-set numbers so they match the ACTIVE plan's
 * baseline, without mutating the DB row.
 *
 * The seed rows are authored against the 140-set standard build baseline:
 *   "Cut A (Wk 5-15). 102 weekly sets = 0.7286 x the 140-set build baseline."
 *
 * Under recovery the baseline is 145 and the allocator emits 106 sets for that
 * phase, so we want the banner to read:
 *   "Cut A (Wk 5-15). 106 weekly sets = 0.7286 x the 145-set build baseline."
 *
 * Rewriting at read time (rather than duplicating history-bearing phase rows or
 * generating the note wholesale in the client) keeps a single source of truth
 * and leaves PATCH /api/training-phases behavior unchanged -- edits still write
 * literal strings against the standard baseline.
 *
 * The match is deliberately narrow ("<sets> weekly sets = <mult> x the
 * 140-set build baseline") so hand-authored notes that don't follow the pattern
 * pass through untouched.
 */
export function rewritePhaseNote(
  note: string | null | undefined,
  setMultiplier: number,
  activeBaseline: number,
  asWritten = false,
): string | null {
  if (!note) return note ?? null;
  if (!Number.isFinite(activeBaseline) || activeBaseline <= 0) return note;
  // Coach plan: sets are not scaled by phase, so the "N weekly sets = M x the
  // 140-set build baseline" fragment would be false whichever numbers it held.
  if (asWritten) {
    return note.replace(
      /(\d+)\s+weekly\s+sets\s+=\s+([0-9.]+)\s+x\s+the\s+(\d+)-set\s+build\s+baseline/i,
      `${activeBaseline} weekly sets, as the coach wrote them (not scaled by phase)`,
    );
  }
  if (activeBaseline === STANDARD_BUILD_BASELINE) return note;

  // "<int> weekly sets = <float> x the <int>-set build baseline"
  // Capture groups: 1 = old absolute sets, 2 = multiplier text, 3 = old baseline.
  const re = /(\d+)\s+weekly\s+sets\s+=\s+([0-9.]+)\s+x\s+the\s+(\d+)-set\s+build\s+baseline/i;
  const m = note.match(re);
  if (!m) return note;

  const oldBaseline = Number(m[3]);
  if (oldBaseline !== STANDARD_BUILD_BASELINE) return note; // unrecognized authoring; leave it alone
  const newSets = Math.round(activeBaseline * setMultiplier);
  return note.replace(
    re,
    `${newSets} weekly sets = ${m[2]} x the ${activeBaseline}-set build baseline`,
  );
}
