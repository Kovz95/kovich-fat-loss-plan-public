// Per-exercise muscle attribution table.
// `prime`  — sets count fully against this muscle (direct work)
// `sec[]`  — each secondary muscle gets 0.5x credit (indirect work)
//
// Matching is by case-insensitive substring of the *exercise name*.
// When a name doesn't match any pattern, we fall back to its muscleGroup
// field (which is coarse: "arms", "legs", etc) for direct sets only.

export type MuscleId =
  | "chest" | "upper_back" | "lats" | "front_delts" | "side_delts" | "rear_delts"
  | "biceps" | "triceps" | "forearms" | "quads" | "hamstrings" | "glutes"
  | "calves" | "lower_back" | "traps" | "core" | "abs" | "neck";

export const MUSCLE_LABEL: Record<string, string> = {
  chest: "Chest", upper_back: "Upper back", lats: "Lats",
  front_delts: "Front delts", side_delts: "Side delts", rear_delts: "Rear delts",
  biceps: "Biceps", triceps: "Triceps", forearms: "Forearms",
  quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes",
  calves: "Calves", lower_back: "Lower back", traps: "Traps",
  core: "Core", abs: "Abs", neck: "Neck",
};

// RP/Israetel-style landmarks for intermediate lifters.
// [MV, MEV, MAV] — direct sets per week.
export const LANDMARKS: Record<string, [number, number, number]> = {
  chest:       [8, 12, 20],
  upper_back:  [10, 14, 25],
  lats:        [10, 14, 25],
  front_delts: [0, 6, 16],
  side_delts:  [8, 12, 26],
  rear_delts:  [6, 10, 20],
  biceps:      [8, 12, 20],
  triceps:     [6, 10, 18],
  forearms:    [4, 6, 15],
  quads:       [8, 12, 20],
  hamstrings:  [6, 10, 18],
  glutes:      [4, 8, 16],
  calves:      [8, 12, 18],
  lower_back:  [0, 4, 12],
  traps:       [0, 4, 16],
  // Direct ab work landmarks for trained intermediate lifters (RP guidance).
  // Was [0,0,25] (effectively "no minimum") — raised so the UI flags actual gaps.
  core:        [0, 8, 20],
  abs:         [0, 8, 20],
  neck:        [4, 8, 16],
};

// Display order (top to bottom).
// NOTE: `core` is intentionally NOT in the display order — all ab/core work
// routes to the `abs` bucket. `core` only exists as a legacy MuscleId for
// the type system; if any exercise still routes to it, it'll appear as an
// extra row at the end (and that's an attribution bug to fix, not a feature).
export const MUSCLE_ORDER: string[] = [
  "chest", "upper_back", "lats",
  "front_delts", "side_delts", "rear_delts",
  "biceps", "triceps", "forearms",
  "quads", "hamstrings", "glutes",
  "calves", "lower_back", "traps",
  "abs", "neck",
];

type Attribution = { prime: string; sec: string[] };

// Patterns matched against the lowercase exercise name in order.
// First match wins. Be specific first, generic last. Disambiguators that override
// later generic matches (e.g. "hamstring curl" must not be biceps) MUST come first.
const PATTERNS: Array<[RegExp, Attribution]> = [
  // ===== DISAMBIGUATORS (must run before generic patterns) =====
  // Neck work must beat the generic /curl/ (biceps) and /back\s*extension/ (lower back) rules.
  [/neck\s*curl|neck\s*extension|neck\s*flex|neck\s*side|neck\s*harness/i,
    { prime: "neck", sec: [] }],
  // Glute kickback / cable kickback / cable glute kickback are glutes, NOT triceps.
  // This runs BEFORE the generic /kickback/ rule below.
  [/glute\s*kickback|cable\s*kickback|cable\s*glute|hip\s*abduction|hip\s*extension/i,
    { prime: "glutes", sec: [] }],
  // REVERSE Nordic is a QUAD exercise (knee extension under load at long muscle
  // length) and must beat the `nordic curl` hamstring rule immediately below —
  // otherwise "Reverse Nordic curl" silently attributes to hamstrings. Sissy and
  // Spanish squats are likewise knee-dominant quad work with an upright torso,
  // and are listed here because they carry no `squat` pattern the leg rules match.
  [/reverse\s*nordic|sissy\s*squat|spanish\s*squat|wall\s*sit/i,
    { prime: "quads", sec: [] }],
  // Hamstring/leg curls are hamstrings, NOT biceps (the generic /curl/ rule below
  // uses a negative LOOKAHEAD which can't see "hamstring" appearing BEFORE "curl").
  [/(hamstring|leg|lying\s*leg|seated\s*leg|nordic)\s*curl/i,
    { prime: "hamstrings", sec: [] }],
  // Wrist / reverse curl are forearms.
  [/(wrist|reverse)\s*curl/i, { prime: "forearms", sec: [] }],
  // Rear-delt / reverse fly is shoulders, NOT chest — must beat /cable\s*flye/.
  [/rear[-\s]?delt|reverse\s*pec\s*deck|reverse\s*fl(y|ye)|rear\s*fl(y|ye)/i,
    { prime: "rear_delts", sec: ["upper_back"] }],
  // "Incline DB curl" / "incline curl" / "incline bicep curl" are biceps, NOT chest —
  // must beat the generic /incline.*press/ rule below.
  [/incline\s*(db|dumbbell|bb|barbell|ez|cable)?\s*(bicep[s]?\s*)?curl/i,
    { prime: "biceps", sec: [] }],
  // Close-grip bench is triceps-dominant.
  [/close[-\s]?grip\s*(bench|press)/i,
    { prime: "triceps", sec: ["chest", "front_delts"] }],

  // ===== CHEST =====
  // Pressing patterns require an explicit "press" / "bench" / "push-up" token —
  // "incline DB" alone is too generic (it could be a row or curl).
  [/bench\s*press|incline\s*(db|dumbbell|bb|barbell|smith)?\s*press|decline\s*press|smith\s*press|chest\s*press|machine\s*press|dumbbell\s*press|db\s*press|barbell\s*press|push[-\s]?up/i,
    { prime: "chest", sec: ["triceps", "front_delts"] }],
  [/pec\s*deck|chest\s*fl(y|ye)|cable\s*fl(y|ye)|db\s*fl(y|ye)|dumbbell\s*fl(y|ye)/i,
    { prime: "chest", sec: [] }],

  // ===== BACK =====
  [/pendlay|barbell\s*row|t[-\s]?bar\s*row|seal\s*row|bent[-\s]?over\s*row|chest[-\s]?supported\s*row|chest[-\s]?supported\s*db\s*row|machine\s*row|cable\s*row|seated\s*row|one[-\s]?arm\s*row|single[-\s]?arm\s*row|db\s*row|dumbbell\s*row|meadows\s*row/i,
    { prime: "upper_back", sec: ["lats", "biceps", "rear_delts"] }],
  [/lat\s*pulldown|pull[-\s]?down|chin[-\s]?up|chinup|pull[-\s]?up|pullup/i,
    { prime: "lats", sec: ["biceps", "upper_back"] }],
  [/straight[-\s]?arm\s*pulldown|stiff[-\s]?arm\s*pulldown|pullover/i,
    { prime: "lats", sec: ["upper_back"] }],
  [/conventional\s*deadlift|deadlift(?!.*romanian|.*stiff|.*single)/i,
    { prime: "hamstrings", sec: ["glutes", "lower_back", "upper_back", "traps"] }],
  [/rack\s*pull/i, { prime: "upper_back", sec: ["traps", "lower_back", "lats"] }],

  // ===== SHOULDERS =====
  [/overhead\s*press|ohp|military\s*press|standing\s*press|seated\s*press|shoulder\s*press|smith\s*shoulder/i,
    { prime: "front_delts", sec: ["side_delts", "triceps", "upper_back"] }],
  [/lateral\s*raise|side\s*raise|cable\s*lateral|db\s*lateral/i,
    { prime: "side_delts", sec: [] }],
  [/rear[-\s]?delt\s*fl(y|ye)|reverse\s*pec\s*deck|reverse\s*fl(y|ye)|rear\s*delt\s*raise/i,
    { prime: "rear_delts", sec: ["upper_back"] }],
  [/face\s*pull/i, { prime: "rear_delts", sec: ["upper_back"] }],
  [/front\s*raise/i, { prime: "front_delts", sec: [] }],
  // Trap-3 raise / prone Y on an INCLINE BENCH is a trap-prime movement:
  // the arms travel through scapular retraction + depression against
  // gravity, and the lower/mid traps are the prime movers. This differs
  // from a standing cable Y-raise (front-delt dominant) so we route by
  // the presence of "incline bench" or "trap-3" tokens. Must be listed
  // BEFORE the generic /y[-\s]?raise/ pattern so it wins the match.
  [/trap[-\s]?3\s*raise|trap\s*three\s*raise|(prone|incline\s*bench)\s*[^,]*?(y[-\s]?raise|trap\s*raise)|(y[-\s]?raise|trap\s*raise)[^,]*?(incline\s*bench|prone)/i,
    { prime: "traps", sec: ["rear_delts"] }],
  // Y-raise (DB or cable, standing/cable variant) — front delt prime with
  // lower trap carryover. Skip upper_back secondary because rowing/pulldown
  // work already saturates upper back; secondary credit here was tipping
  // the budget over MAV on rebalanced programs. Place BEFORE generic
  // patterns and AFTER lateral/rear-delt patterns to avoid mismatches.
  [/y[-\s]?raise|prone\s*trap\s*raise/i,
    { prime: "front_delts", sec: ["traps"] }],
  [/upright\s*row/i, { prime: "side_delts", sec: ["traps", "biceps"] }],
  [/shrug/i, { prime: "traps", sec: ["forearms"] }],

  // ===== ARMS =====
  [/hammer\s*curl/i, { prime: "biceps", sec: ["forearms"] }],
  [/preacher\s*curl|spider\s*curl|concentration\s*curl|incline\s*curl|incline\s*db\s*curl|cable\s*curl|barbell\s*curl|ez[-\s]?bar\s*curl|bicep\s*curl|biceps\s*curl|db\s*curl|dumbbell\s*curl|curl(?!.*leg|.*hamstring|.*wrist|.*reverse)/i,
    { prime: "biceps", sec: [] }],
  [/reverse\s*curl|wrist\s*curl|reverse\s*wrist/i, { prime: "forearms", sec: [] }],
  [/skull\s*crusher|skullcrusher|lying\s*tri|french\s*press/i,
    { prime: "triceps", sec: [] }],
  [/overhead\s*(cable\s*)?tri|overhead\s*tricep|tricep\s*extension|triceps\s*extension|tri[-\s]?ext|overhead\s*ext/i,
    { prime: "triceps", sec: [] }],
  // NOTE: `cable kickback` (no "tricep" prefix) is GLUTES, handled by the
  // glute disambiguator above. Tricep kickbacks must say "tricep".
  [/pushdown|push[-\s]?down|tricep\s*kick|kickback\s*\(.*tricep|dip(?!.*hip)/i,
    { prime: "triceps", sec: [] }],
  [/close[-\s]?grip\s*bench|close[-\s]?grip\s*press/i,
    { prime: "triceps", sec: ["chest", "front_delts"] }],

  // ===== LEGS =====
  [/back\s*squat|high[-\s]?bar\s*squat|low[-\s]?bar\s*squat|barbell\s*squat(?!.*front|.*split|.*hack)/i,
    { prime: "quads", sec: ["glutes", "hamstrings", "lower_back"] }],
  [/front\s*squat/i, { prime: "quads", sec: ["glutes", "upper_back"] }],
  [/hack\s*squat|pendulum\s*squat|v[-\s]?squat/i,
    { prime: "quads", sec: ["glutes"] }],
  [/leg\s*press/i, { prime: "quads", sec: ["glutes", "hamstrings"] }],
  [/leg\s*extension|knee\s*extension/i, { prime: "quads", sec: [] }],
  [/split\s*squat|bulgarian|lunge|step[-\s]?up/i,
    { prime: "quads", sec: ["glutes", "hamstrings"] }],
  [/romanian\s*deadlift|rdl|stiff[-\s]?leg\s*deadlift|single[-\s]?leg\s*rdl|b[-\s]?stance\s*rdl/i,
    { prime: "hamstrings", sec: ["glutes", "lower_back"] }],
  [/(leg|hamstring|seated\s*leg|lying\s*leg|nordic)\s*curl|hamstring\s*curl/i,
    { prime: "hamstrings", sec: [] }],
  [/good\s*morning/i, { prime: "hamstrings", sec: ["glutes", "lower_back"] }],
  [/hip\s*thrust|glute\s*bridge|hip\s*bridge/i,
    { prime: "glutes", sec: ["hamstrings"] }],
  [/glute\s*kickback|cable\s*glute|hip\s*abduction|abduction|hip\s*extension/i,
    { prime: "glutes", sec: [] }],
  [/calf\s*raise|calf\s*press|tibialis|donkey\s*calf|seated\s*calf|standing\s*calf/i,
    { prime: "calves", sec: [] }],

  // ===== CORE =====
  // Core/abs exercises all route to the `abs` bucket so the volume page shows
  // a single, accurate weekly count. Planks/Pallof/dead-bug used to prime
  // `core` while crunches/leg raises primed `abs`, which split the count
  // across two rows and made the MEV/MAV gauge meaningless.
  [/plank|hollow\s*hold|deadbug|dead\s*bug|bird\s*dog|birddog|pallof|ab\s*wheel|ab[-\s]?roll|rollout|crunch|sit[-\s]?up|leg\s*raise|knee\s*raise|toes[-\s]?to[-\s]?bar|cable\s*crunch|hanging\s*leg/i,
    { prime: "abs", sec: [] }],
  [/twist|woodchopper|wood\s*chop|side\s*bend|oblique/i,
    { prime: "core", sec: [] }],
  [/back\s*extension|hyperextension|45[-\s]?degree\s*back|reverse\s*hyper/i,
    { prime: "lower_back", sec: ["glutes", "hamstrings"] }],

  // ===== NECK =====
  [/neck\s*curl|neck\s*extension|neck\s*flex|neck\s*harness/i,
    { prime: "neck", sec: [] }],
];

// Fallback by exercises.muscleGroup field (coarse).
const COARSE_TO_PRIME: Record<string, string> = {
  chest: "chest",
  back: "upper_back",
  lats: "lats",
  shoulders: "side_delts",
  arms: "biceps", // ambiguous; usually picked up by name pattern first
  biceps: "biceps",
  triceps: "triceps",
  forearms: "forearms",
  quads: "quads",
  legs: "quads",
  hamstrings: "hamstrings",
  glutes: "glutes",
  calves: "calves",
  core: "abs",
  abs: "abs",
  neck: "neck",
  traps: "traps",
};

export function attribute(name: string, muscleGroup?: string | null): Attribution {
  const n = (name || "").toLowerCase().trim();
  for (const [re, attr] of PATTERNS) {
    if (re.test(n)) return attr;
  }
  const mg = (muscleGroup || "").toLowerCase().trim();
  const prime = COARSE_TO_PRIME[mg] || "abs";
  return { prime, sec: [] };
}

export type ExerciseInput = {
  name: string;
  muscleGroup?: string | null;
  dayTemplate?: string | null;
  prescribedSets?: number | null;
  archived?: boolean | null;
};

export type MuscleVolume = {
  muscle: string;
  label: string;
  direct: number;
  indirect: number;
  total: number;
  mv: number;
  mev: number;
  mav: number;
  status: "below_mv" | "below_mev" | "in_zone" | "above_mav" | "no_landmark";
  contributors: Array<{
    name: string;
    day: string | null;
    sets: number;
    role: "primary" | "secondary";
    credit: number;
  }>;
};

// Phase-aware overrides. Each phase can adjust:
//  - setMultiplier: scaled when set counts are passed through computeVolume
//  - landmark zones: each muscle's [MV, MEV, MAV] for that phase
//
// Defaults (no phase): use baseline LANDMARKS as-is.
// accumulation: full growth zone (baseline)
// maintenance: slight pull-back at diet maintenance gates. ~85% of MAV ceiling,
//   landing in upper-MEV territory — maintain muscle without chasing peak volume.
// deload (legacy): aggressive recovery week. Floor at 0, MEV as ceiling.
// intensification: narrow band MEV → ~mid-MAV (heavy load, trim volume).
// reverse: calories climbing back — push volume above baseline MAV to drive growth.
export type PhaseType =
  | "accumulation"
  | "maintenance"
  | "deload"
  | "intensification"
  | "reverse";

export function landmarksForPhase(
  muscle: string,
  phaseType?: PhaseType | null,
): [number, number, number] {
  const base = LANDMARKS[muscle];
  if (!base) return [0, 0, 0];
  const [mv, mev, mav] = base;
  if (!phaseType || phaseType === "accumulation") return [mv, mev, mav];
  if (phaseType === "deload") {
    // Recovery zone: ~50% of MEV as floor, MEV as ceiling.
    return [0, Math.round(mev * 0.5), mev];
  }
  if (phaseType === "maintenance") {
    // "maintenance" here is the DIET context (gates, diet breaks: maintenance
    // calories), NOT a reduced-volume training block. Those phases deliberately
    // run the full build prescription at setMultiplier 1.0 -- restoring
    // performance on adequate fuel is the whole point of a gate.
    //
    // This branch used to trim the ceiling to mev + (mav-mev)*0.5, which was
    // wrong two ways. It flagged 6 muscle groups as above_mav in every gate
    // while the phase was prescribing exactly the volume the program intends,
    // and 0.5 is BELOW the cut ceiling of 0.6 -- i.e. it claimed less volume
    // was tolerable at maintenance calories than in a deficit. MAV tracks
    // recovery capacity, which rises with energy availability, so the
    // maintenance ceiling can never sit below the deficit ceiling.
    //
    // Adequate calories support the baseline band, so use it unchanged.
    // "deload" is the phase type that actually means reduced-volume recovery,
    // and it has its own branch above.
    return [mv, mev, mav];
  }
  if (phaseType === "reverse") {
    // Reverse: extra fuel → push above baseline MAV. Ceiling 115% of MAV.
    return [mv, mev, Math.round(mav * 1.15)];
  }
  // Intensification: tighter band, MV floor unchanged, ceiling ~mid-MAV.
  //
  // NOTE: this previously computed the floor as round(mev * 0.8), which RAISED
  // the maintenance floor above the accumulation floor for every muscle (chest
  // 8 -> 10, calves 8 -> 10, abs 0 -> 6, traps 0 -> 3) at the same time as the
  // set multiplier was cutting volume 27-45%. That made the floor unreachable
  // by construction and produced permanent false "below MV" flags.
  //
  // Maintenance volume is a property of the muscle, not of the diet phase, so
  // the floor stays at the baseline MV. What a cut narrows is the CEILING.
  return [mv, mev, Math.round(mev + (mav - mev) * 0.6)];
}

export function computeVolume(
  exercises: ExerciseInput[],
  opts?: { setMultiplier?: number; phaseType?: PhaseType | null },
): MuscleVolume[] {
  const mult = opts?.setMultiplier ?? 1.0;
  const phaseType = opts?.phaseType ?? null;
  const direct: Record<string, number> = {};
  const indirect: Record<string, number> = {};
  const contributors: Record<string, MuscleVolume["contributors"]> = {};

  const push = (m: string, c: MuscleVolume["contributors"][number]) => {
    (contributors[m] = contributors[m] || []).push(c);
  };

  for (const ex of exercises) {
    if (ex.archived) continue;
    const rawSets = Math.max(0, Number(ex.prescribedSets) || 0);
    if (rawSets <= 0) continue;
    // Effective set count after applying the phase multiplier. Round half-up
    // so 3 × 0.5 → 2 (a meaningful deload set count, not 1.5).
    const sets = Math.max(0, Math.round(rawSets * mult));
    if (sets <= 0) continue;
    const { prime, sec } = attribute(ex.name, ex.muscleGroup);
    direct[prime] = (direct[prime] || 0) + sets;
    push(prime, { name: ex.name, day: ex.dayTemplate || null, sets, role: "primary", credit: sets });
    for (const s of sec) {
      const c = 0.5 * sets;
      indirect[s] = (indirect[s] || 0) + c;
      push(s, { name: ex.name, day: ex.dayTemplate || null, sets, role: "secondary", credit: c });
    }
  }

  const allMuscles = new Set<string>([
    ...MUSCLE_ORDER,
    ...Object.keys(direct),
    ...Object.keys(indirect),
  ]);

  const ordered = [
    ...MUSCLE_ORDER.filter((m) => allMuscles.has(m)),
    ...Array.from(allMuscles).filter((m) => !MUSCLE_ORDER.includes(m)),
  ];

  return ordered.map((m): MuscleVolume => {
    const d = direct[m] || 0;
    const i = indirect[m] || 0;
    const lmBase = LANDMARKS[m];
    const lm = lmBase ? landmarksForPhase(m, phaseType) : null;
    let status: MuscleVolume["status"] = "no_landmark";
    if (lm) {
      const [mv, mev, mav] = lm;
      // Status is based on TOTAL sets (direct + indirect) per user preference.
      // RP-standard direct-only counting was confusing for muscles that get
      // heavy carryover (e.g. glutes from RDL/squats) — totals reflect what
      // the tissue actually sees per week.
      const t = d + i;
      if (t < mv) status = "below_mv";
      else if (t < mev) status = "below_mev";
      else if (t <= mav) status = "in_zone";
      else status = "above_mav";
    }
    return {
      muscle: m,
      label: MUSCLE_LABEL[m] || m,
      direct: d,
      indirect: i,
      total: d + i,
      mv: lm ? lm[0] : 0,
      mev: lm ? lm[1] : 0,
      mav: lm ? lm[2] : 0,
      status,
      contributors: (contributors[m] || []).sort((a, b) => b.credit - a.credit),
    };
  });
}
