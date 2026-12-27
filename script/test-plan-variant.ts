/**
 * Plan-variant copy + volume guards.
 *
 * Run: npm test
 *
 * These are the assertions that were previously only run ad hoc from a scratch
 * file, which is how the "header says 102 cut / table says 106" contradiction
 * survived review. They are committed so the checks actually run.
 *
 * No test framework — plain assertions and a non-zero exit, so this works with
 * the existing tsx toolchain and adds no dependencies.
 */
import {
  DAY_KEYS,
  COACH_DAY_KEYS,
  dayKeysFor,
  setsAsWritten,
  normalizeVariant,
  dayFocus,
  dayLabel,
  trackedLifts,
  variantLabel,
  PLAN_VARIANTS,
  rewritePhaseNote,
  STANDARD_BUILD_BASELINE,
} from "../shared/planVariant";
import {
  WEEKLY_SET_TARGETS,
  SET_TARGET_MULTIPLIERS,
  weeklySetTargetsFor,
  rewriteDayStructure,
} from "../client/src/lib/planData";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

// ---------------------------------------------------------------------------
// 1. Contraindication guard.
//
// The recovery variant exists because loaded lumbar flexion, high axial
// compression, and rotation under load are out. If any user-facing copy in the
// recovery variant NAMES one of those lifts as something to do, the page is
// telling the user to do the thing the plan removed.
//
// "Spanish squat" is deliberately allowed: it is an isometric knee-extension
// hold against a band with no axial load and a neutral spine.
// ---------------------------------------------------------------------------
const BANNED = [
  "back squat",
  "squat #2",
  "bent-over",
  "rdl",
  "romanian",
  "overhead press",
  "leg press",
  "hinge",
  "deadlift",
  "bulgarian",
  "good morning",
];

console.log("\n[1] recovery copy contains no contraindicated lift");
const recoveryCopy = [
  ...DAY_KEYS.map((d) => dayFocus(d, "recovery")),
  ...DAY_KEYS.map((d) => dayLabel(d, "recovery")),
  ...trackedLifts("recovery"),
  variantLabel("recovery"),
]
  .join(" | ")
  .toLowerCase();

for (const term of BANNED) {
  check(`does not name "${term}"`, !recoveryCopy.includes(term));
}

// The coach plan's recovery version is held to the same copy rule.
const coachRecoveryCopy = [
  ...dayKeysFor("coach_recovery").map((d) => dayFocus(d, "coach_recovery")),
  ...dayKeysFor("coach_recovery").map((d) => dayLabel(d, "coach_recovery")),
  ...trackedLifts("coach_recovery"),
]
  .join(" | ")
  .toLowerCase();
for (const term of [...BANNED, "squat", "lunge", "sit-up", "knee raise"]) {
  check(`coach recovery copy does not name "${term}"`, !coachRecoveryCopy.includes(term));
}

const squatMentions = recoveryCopy.match(/[a-z-]+ squat/g) ?? [];
check(
  'only "spanish squat" may appear as a squat',
  squatMentions.every((m) => m === "spanish squat"),
  `found ${JSON.stringify(squatMentions)}`,
);

// ---------------------------------------------------------------------------
// 2. Both variants must supply complete copy for every day.
// A missing entry silently falls back to standard text, which reintroduces bug 1.
// ---------------------------------------------------------------------------
console.log("\n[2] every variant defines focus + label for every day");
for (const v of PLAN_VARIANTS) {
  for (const d of dayKeysFor(v)) {
    check(`${v}/${d} focus non-empty`, (dayFocus(d, v) ?? "").trim().length > 0);
    check(`${v}/${d} label non-empty`, (dayLabel(d, v) ?? "").trim().length > 0);
  }
  check(`${v} tracks 6 lifts`, trackedLifts(v).length === 6, `got ${trackedLifts(v).length}`);
}

// ---------------------------------------------------------------------------
// 3. Set targets must scale with the active plan's baseline.
//
// Phase totals are round(baseline * setMultiplier). Under the recovery variant
// the baseline is 145, so the header must read 145/106/80/54 -- NOT the standard
// 140/102/77/52. Regression test for the header/table contradiction.
// ---------------------------------------------------------------------------
console.log("\n[3] weekly set targets scale with baseline");
const std = weeklySetTargetsFor(140);
check("140 baseline reproduces the canonical standard targets",
  std.build === 140 && std.cut === 102 && std.deepCut === 77 && std.deload === 52,
  JSON.stringify(std));

const rec = weeklySetTargetsFor(145);
check("145 baseline scales to 145/106/80/54",
  rec.build === 145 && rec.cut === 106 && rec.deepCut === 80 && rec.deload === 54,
  JSON.stringify(rec));

check("recovery cut target differs from standard", rec.cut !== std.cut);

// The multiplier must match the setMultiplier on the real phase rows, or the
// header will disagree with the allocator-computed table.
check("cut multiplier matches the 0.7286 phase row",
  Math.abs(SET_TARGET_MULTIPLIERS.cut - 0.7286) < 0.0005,
  `${SET_TARGET_MULTIPLIERS.cut}`);
check("deepCut multiplier matches the 0.55 phase row",
  Math.abs(SET_TARGET_MULTIPLIERS.deepCut - 0.55) < 0.0005,
  `${SET_TARGET_MULTIPLIERS.deepCut}`);

// Independently reproduce the allocator's rounding rule for both baselines.
for (const [baseline, mult, expected] of [
  [140, 0.7286, 102],
  [145, 0.7286, 106],
  [140, 0.55, 77],
  [145, 0.55, 80],
] as const) {
  check(`round(${baseline} * ${mult}) === ${expected}`,
    Math.round(baseline * mult) === expected,
    `${Math.round(baseline * mult)}`);
}

// Fallback: an unloaded baseline must render the standard numbers, not zeros.
console.log("\n[4] unloaded baseline falls back to standard, never zero");
for (const bad of [undefined, null, 0, -5]) {
  const r = weeklySetTargetsFor(bad as number);
  check(`baseline ${String(bad)} falls back`,
    r.build === WEEKLY_SET_TARGETS.build && r.cut === WEEKLY_SET_TARGETS.cut,
    JSON.stringify(r));
}

// ---------------------------------------------------------------------------
// 5. Phase-note rewriting (server-side).
//
// DB rows are authored against the 140-set standard baseline. Under recovery
// (baseline 145) the note must be rewritten to match the allocator, not left
// stale, and the multiplier text must be preserved verbatim.
// ---------------------------------------------------------------------------
console.log("\n[5] rewritePhaseNote scales absolute sets to the active baseline");
check("baseline === standard leaves the note untouched",
  rewritePhaseNote("Cut A. 102 weekly sets = 0.7286 x the 140-set build baseline.", 0.7286, 140)
    === "Cut A. 102 weekly sets = 0.7286 x the 140-set build baseline.");

check("cut phase at recovery baseline 145 rewrites to 106 and 145",
  rewritePhaseNote("Cut A. 102 weekly sets = 0.7286 x the 140-set build baseline.", 0.7286, 145)
    === "Cut A. 106 weekly sets = 0.7286 x the 145-set build baseline.");

check("build phase at recovery baseline 145 rewrites to 145 and 145",
  rewritePhaseNote("Build 1. 140 weekly sets = 1.0000 x the 140-set build baseline.", 1.0, 145)
    === "Build 1. 145 weekly sets = 1.0000 x the 145-set build baseline.");

check("deep cut at recovery baseline rewrites to 80 and 145",
  rewritePhaseNote("Cut D. 77 weekly sets = 0.5500 x the 140-set build baseline.", 0.55, 145)
    === "Cut D. 80 weekly sets = 0.5500 x the 145-set build baseline.");

check("multiplier text is preserved verbatim (4-dp float, not truncated)",
  rewritePhaseNote("note. 102 weekly sets = 0.7286 x the 140-set build baseline.", 0.7286, 145)
    ?.includes("0.7286 x the 145-set build baseline") === true);

check("non-matching note passes through unchanged",
  rewritePhaseNote("Deficit 650 kcal/day. Protein 197 g/day.", 0.7286, 145)
    === "Deficit 650 kcal/day. Protein 197 g/day.");

check("note authored against a non-standard baseline is left alone (unknown authoring)",
  rewritePhaseNote("Weird. 100 weekly sets = 0.7 x the 143-set build baseline.", 0.7, 145)
    === "Weird. 100 weekly sets = 0.7 x the 143-set build baseline.");

check("null or empty note is returned as-is",
  rewritePhaseNote(null, 0.7286, 145) === null &&
  rewritePhaseNote("", 0.7286, 145) === "");

check("invalid baseline falls through unchanged",
  rewritePhaseNote("Cut. 102 weekly sets = 0.7286 x the 140-set build baseline.", 0.7286, 0)
    === "Cut. 102 weekly sets = 0.7286 x the 140-set build baseline.");

check("STANDARD_BUILD_BASELINE constant matches canonical target",
  STANDARD_BUILD_BASELINE === WEEKLY_SET_TARGETS.build);

// ---------------------------------------------------------------------------
// 6. dayStructure rewriting (client-side).
//
// The static PHASES entries carry strings like "5-day lifting split · 5× train
// / 2× rest · 102 weekly sets". Under recovery those need to become 106.
// Text outside the "N weekly sets" fragment must not be touched.
// ---------------------------------------------------------------------------
console.log("\n[6] rewriteDayStructure updates just the sets fragment");
check("cut phase, standard baseline: no change",
  rewriteDayStructure("5-day · 5× train / 2× rest · 102 weekly sets", "cut", 140)
    === "5-day · 5× train / 2× rest · 102 weekly sets");

check("cut phase, recovery baseline: 102 -> 106",
  rewriteDayStructure("5-day · 5× train / 2× rest · 102 weekly sets", "cut", 145)
    === "5-day · 5× train / 2× rest · 106 weekly sets");

check("build phase, recovery baseline: 140 -> 145",
  rewriteDayStructure("5× train / 2× rest · 140 weekly sets", "build", 145)
    === "5× train / 2× rest · 145 weekly sets");

check("maintenance phase uses the build target, not the cut target",
  rewriteDayStructure("flat 3040 kcal on all 7 days · 140 weekly sets", "maintenance", 145)
    === "flat 3040 kcal on all 7 days · 145 weekly sets");

check("deep cut, recovery baseline: 77 -> 80",
  rewriteDayStructure("4× train / 1× refeed / 2× rest · 77 weekly sets", "deep_cut", 145)
    === "4× train / 1× refeed / 2× rest · 80 weekly sets");

check("unknown phase type leaves the string untouched",
  rewriteDayStructure("custom · 100 weekly sets", "rest", 145)
    === "custom · 100 weekly sets");

check("invalid baseline leaves the string untouched",
  rewriteDayStructure("5× train · 102 weekly sets", "cut", 0)
    === "5× train · 102 weekly sets");

check("kcal/protein-adjacent numbers are not touched",
  rewriteDayStructure("5-day · train 2375 kcal ×5, rest 1915 ×2 · 102 weekly sets", "cut", 145)
    === "5-day · train 2375 kcal ×5, rest 1915 ×2 · 106 weekly sets");

// ---------------------------------------------------------------------------
// 7. Coach plan: numbered days, sets as written.
//
// The coach plan must never borrow the weekday keys (a session started on "Mon"
// would open with no exercises) and must never be phase-scaled.
// ---------------------------------------------------------------------------
console.log("\n[7] coach plan uses its own days and is never phase-scaled");
check("coach trains Day 1..Day 6", dayKeysFor("coach").join("|") === COACH_DAY_KEYS.join("|") && COACH_DAY_KEYS.length === 6);
check("standard and recovery keep the weekday keys",
  dayKeysFor("standard").join("|") === DAY_KEYS.join("|") && dayKeysFor("recovery").join("|") === DAY_KEYS.join("|"));
check("an unknown variant falls back to standard, not coach",
  normalizeVariant("nonsense") === "standard" && normalizeVariant(undefined) === "standard" && normalizeVariant("coach") === "coach");
check("only the coach plans are served as written",
  setsAsWritten("coach") && setsAsWritten("coach_recovery") && !setsAsWritten("standard") && !setsAsWritten("recovery") && !setsAsWritten(undefined));
check("coach recovery trains the same Day 1..Day 6",
  dayKeysFor("coach_recovery").join("|") === COACH_DAY_KEYS.join("|") && dayLabel("Day 3", "coach_recovery") === "Day 3 (Recovery)");
check("coach day labels carry no suffix", dayLabel("Day 3", "coach") === "Day 3");
check("as-written targets are flat across phase types",
  JSON.stringify(weeklySetTargetsFor(211, true)) === JSON.stringify({ build: 211, cut: 211, deepCut: 211, deload: 211 }));
check("as-written dayStructure shows the written total in a cut",
  rewriteDayStructure("5-day · 5× train / 2× rest · 102 weekly sets", "cut", 211, true)
    === "5-day · 5× train / 2× rest · 211 weekly sets");
check("as-written phase note drops the multiplier claim",
  rewritePhaseNote("Cut A. 102 weekly sets = 0.7286 x the 140-set build baseline.", 0.7286, 211, true)
    === "Cut A. 211 weekly sets, as the coach wrote them (not scaled by phase).");
check("as-written leaves a non-matching note alone",
  rewritePhaseNote("Deficit 650 kcal/day.", 0.7286, 211, true) === "Deficit 650 kcal/day.");

console.log(
  failures === 0
    ? "\nALL GUARDS PASS\n"
    : `\n${failures} GUARD FAILURE(S)\n`,
);
process.exit(failures === 0 ? 0 : 1);
