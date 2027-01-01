/**
 * Training program checker. Simulates both programs — standard (v3.1 migration)
 * and recovery (recovery_program_v32.json), each with later set-count
 * migrations applied — through the same allocator and volume model the app uses
 * (/api/exercises, /api/volume), for every diet phase type, and checks it makes
 * sense: weekly totals hit target, every muscle stays at/above maintenance volume
 * (MV) and, in builds, inside its growth zone, main lifts are protected in cuts,
 * no exercise vanishes, tracked lifts and day descriptions match real exercises.
 *
 * Run: npx tsx script/check-training.ts           (report)
 *      npx tsx script/check-training.ts --strict  (exit 1 on FAIL; used by npm test)
 */
import { allocateSets } from "../shared/setAllocation";
import { computeVolume, type PhaseType } from "../shared/volumeMap";
import { TRACKED_LIFTS_BY_VARIANT, DAY_FOCUS, DAY_KEYS, COACH_DAY_KEYS, countsTowardVolume } from "../shared/planVariant";
import { PHASES, weeklySetTargetsFor } from "../client/src/lib/planData";

const strict = process.argv.includes("--strict");
const issues: { level: "FAIL" | "WARN" | "INFO"; msg: string }[] = [];
const fail = (msg: string) => issues.push({ level: "FAIL", msg });
const warn = (msg: string) => issues.push({ level: "WARN", msg });
const info = (msg: string) => issues.push({ level: "INFO", msg });

// ------------------------------------------------------------ per-variant checks
import { loadProgram, loadCoachProgram, loadCoachAdditions, COACH_OWNER_SWAPS, type Variant } from "./lib/program";
const EXPECTED_BASELINE: Record<Variant, number> = { standard: 140, recovery: 145 };
// Recovery exists to remove loaded lumbar flexion, axial compression and loaded
// rotation. Same list as script/test-plan-variant.ts; "Spanish squat" is allowed.
const BANNED = /back squat|front squat|goblet squat|bent-over|\brdl\b|romanian|overhead press|leg press|deadlift|bulgarian|good morning|hinge/i;
const report: string[] = [];

for (const variant of ["standard", "recovery"] as Variant[]) {
  const program = loadProgram(variant);
  const baseline = program.reduce((a, e) => a + e.sets, 0);
  const fail = (msg: string) => issues.push({ level: "FAIL", msg: `[${variant}] ${msg}` });
  const warn = (msg: string) => issues.push({ level: "WARN", msg: `[${variant}] ${msg}` });
  report.push(`${variant.toUpperCase()}: ${program.length} exercises, ${baseline} sets/wk, ${program.filter(e => e.main).length} main lifts`);
  if (variant === "recovery") for (const e of program) if (BANNED.test(e.name)) fail(`${e.name} (${e.day}) is a movement the recovery program removes`);

  // ------------------------------------------------------------ structure
  if (baseline !== EXPECTED_BASELINE[variant]) fail(`Program has ${baseline} weekly sets; expected ${EXPECTED_BASELINE[variant]}`);
  const days = [...new Set(program.map(e => e.day))];
  for (const d of DAY_KEYS) if (!days.includes(d)) fail(`No exercises on ${d}`);
  for (const d of days) if (!(DAY_KEYS as readonly string[]).includes(d)) fail(`Exercises on unexpected day "${d}"`);
  for (const e of program) {
    if (!(e.repsLo > 0 && e.repsHi >= e.repsLo)) fail(`${e.name} (${e.day}): rep range ${e.repsLo}-${e.repsHi}`);
    if (e.sets < 1 || e.sets > 6) warn(`${e.name} (${e.day}): ${e.sets} sets`);
  }
  const dupDay = new Map<string, number>();
  for (const e of program) { const k = `${e.day}|${e.name.toLowerCase()}`; dupDay.set(k, (dupDay.get(k) ?? 0) + 1); }
  for (const [k, n] of dupDay) if (n > 1) fail(`${k.replace("|", ": ")} appears ${n}× on the same day`);

  // tracked lifts must exist (strength-index halt rule reads them)
  const names = new Set(program.map(e => e.name.toLowerCase()));
  for (const l of TRACKED_LIFTS_BY_VARIANT[variant]) if (!names.has(l)) fail(`Tracked lift "${l}" is not in the program`);
  for (const l of TRACKED_LIFTS_BY_VARIANT[variant]) {
    const rows = program.filter(e => e.name.toLowerCase() === l);
    if (rows.length && !rows.some(r => r.main)) warn(`Tracked lift "${l}" isn't flagged as a main lift (so it isn't protected in cuts)`);
  }
  // day descriptions name lifts that are actually on that day
  const ALIASES: Record<string, RegExp> = {
    Bench: /bench press/i, Squat: /squat/i, "Squat #2": /squat/i, "Bent-over row": /bent-over row/i, OHP: /overhead press/i,
    "DB incline": /dumbbell incline press/i, RDL: /romanian deadlift/i, "hip thrust": /hip thrust/i,
  };
  for (const d of DAY_KEYS) {
    const focus = DAY_FOCUS[variant][d];
    const dayEx = program.filter(e => e.day === d);
    const anchors = (/—\s*(.+?),/.exec(focus)?.[1] ?? "").split("+").map(s => s.trim()).filter(a => a && !/no big compounds/i.test(a));
    for (const a of anchors) {
      // standard uses named aliases; recovery anchors must have every word in one exercise name
      const words = a.toLowerCase().split(/\s+/);
      const found = variant === "standard"
        ? (ALIASES[a] ? dayEx.some(e => ALIASES[a].test(e.name)) : true)
        : dayEx.some(e => words.every(w => e.name.toLowerCase().includes(w)));
      if (!found) fail(`${d} is described as "${focus}" but has no ${a}`);
    }
    if (/no big compounds/i.test(focus) && dayEx.some(e => e.main)) fail(`${d} says "no big compounds" but has main lift(s): ${dayEx.filter(e => e.main).map(e => e.name).join(", ")}`);
  }

  // ------------------------------------------------------------ simulate every phase type
  const T = weeklySetTargetsFor(EXPECTED_BASELINE[variant]);
  const KINDS: { label: string; mult: number; type: PhaseType; target: number; phases: string[] }[] = [
    { label: "Build", mult: 1, type: "accumulation", target: T.build, phases: PHASES.filter(p => p.type === "build").map(p => p.name) },
    { label: "Maintenance / gates", mult: 1, type: "maintenance", target: T.build, phases: PHASES.filter(p => p.type === "maintenance" && p.id !== "reverse").map(p => p.name) },
    { label: "Reverse", mult: 1, type: "reverse", target: T.build, phases: ["Reverse diet"] },
    { label: "Cut", mult: T.cut / T.build, type: "intensification", target: T.cut, phases: PHASES.filter(p => p.type === "cut").map(p => p.name) },
    { label: "Deep cut", mult: T.deepCut / T.build, type: "intensification", target: T.deepCut, phases: PHASES.filter(p => p.type === "deep_cut").map(p => p.name) },
  ];
  for (const k of KINDS) {
    const inputs = program.map(e => ({ id: e.id, name: e.name, muscleGroup: e.muscle, dayTemplate: e.day, prescribedSets: e.sets, isMainLift: e.main }));
    const alloc = allocateSets(inputs, { setMultiplier: k.mult, phaseType: k.type });
    const total = alloc.sets.reduce((a, n) => a + n, 0);
    if (total !== k.target) fail(`${k.label}: allocator gives ${total} sets, target ${k.target}`);
    program.forEach((e, i) => { if (alloc.sets[i] < 1) fail(`${k.label}: ${e.name} (${e.day}) drops to ${alloc.sets[i]} sets`); });
    // main lifts protected: lose a smaller share than accessories
    const share = (main: boolean) => {
      const idx = program.map((e, i) => (e.main === main ? i : -1)).filter(i => i >= 0);
      const base = idx.reduce((a, i) => a + program[i].sets, 0), now = idx.reduce((a, i) => a + alloc.sets[i], 0);
      return base ? now / base : 1;
    };
    if (k.mult < 1 && share(true) <= share(false)) fail(`${k.label}: main lifts keep ${(share(true) * 100).toFixed(0)}% of sets vs accessories ${(share(false) * 100).toFixed(0)}% — compounds should be protected`);
    const vol = computeVolume(program.map((e, i) => ({ name: e.name, muscleGroup: e.muscle, dayTemplate: e.day, prescribedSets: alloc.sets[i] })), { setMultiplier: 1, phaseType: k.type });
    const below = vol.filter(v => v.status === "below_mv");
    const belowMev = vol.filter(v => v.status === "below_mev");
    const above = vol.filter(v => v.status === "above_mav");
    for (const v of below) fail(`${k.label}: ${v.label} gets ${v.total} sets — below maintenance volume (MV ${v.mv})`);
    // Recovery deliberately has no loaded lower-back work.
    if (k.mult === 1) for (const v of belowMev) if (!(variant === "recovery" && v.muscle === "lower_back")) warn(`${k.label}: ${v.label} gets ${v.total} sets — under its growth minimum (MEV ${v.mev})`);
    for (const v of above) (k.mult === 1 ? warn : fail)(`${k.label}: ${v.label} gets ${v.total} sets — above its recoverable max (MAV ${v.mav})`);
    const perDay: Record<string, number> = {};
    program.forEach((e, i) => { perDay[e.day] = (perDay[e.day] ?? 0) + alloc.sets[i]; });
    const spread = Math.max(...Object.values(perDay)) - Math.min(...Object.values(perDay));
    if (spread > 6) warn(`${k.label}: day lengths uneven (${Object.entries(perDay).map(([d, n]) => `${d} ${n}`).join(", ")})`);
    if (alloc.unresolvedBelowMv?.length) fail(`${k.label}: allocator couldn't lift ${alloc.unresolvedBelowMv.join(", ")} to MV`);
    report.push(`  ${k.label} (${k.phases.join(", ")}): ${total} sets · ${Object.entries(perDay).map(([d, n]) => `${d} ${n}`).join(" ")} · mains keep ${(share(true) * 100).toFixed(0)}%, accessories ${(share(false) * 100).toFixed(0)}%`);
    report.push("     " + vol.filter(v => v.total > 0 || v.mv > 0).map(v => `${v.label} ${Number.isInteger(v.total) ? v.total : v.total.toFixed(1)}${v.status === "in_zone" ? "" : v.status === "below_mev" ? "↓" : v.status === "above_mav" ? "↑" : v.status === "below_mv" ? "✗" : ""}`).join(" · "));
  }

  report.push("");
}

// ------------------------------------------------------------ coach plan (2027)
// The coach plan is entered as written and is never phase-scaled, so the checks
// above (allocator targets, MV floors, main-lift protection) do not apply. What
// is checked instead is the transcription: the numbers below are the SETS and
// CARDIO columns of the coach's sheet, entered a second time, independently of
// coach_program_2027_v35.sql. Volume is reported for information only -- the
// programme is the coach's call, not this script's.
// The recovery version keeps every slot's sets, so the same SHEET applies to it.
// It must additionally contain none of the movements the recovery rules remove.
const COACH_BANNED = /squat(?<!spanish squat)|bent-over|\brdl\b|romanian|deadlift|rack pull|leg press|bulgarian|lunge|good morning|hinge|sit-up|knee raise|leg raise|standing|^shrug|^front raise|^side lateral raise/i;
for (const cv of ["coach", "coach_recovery"] as const) {
  const fail = (msg: string) => issues.push({ level: "FAIL", msg: `[${cv}] ${msg}` });
  const SHEET: Record<string, { sets: number[]; cardioMin: number }> = {
    "Day 1": { sets: [4, 4, 4, 4, 4, 3, 4, 4, 3], cardioMin: 30 },
    "Day 2": { sets: [3, 5, 4, 3, 4, 3, 4, 4, 4, 4, 3, 4], cardioMin: 30 },
    "Day 3": { sets: [5, 4, 4, 3, 4, 4, 3, 5], cardioMin: 20 },
    "Day 4": { sets: [3, 4, 4, 3, 3, 3, 4, 4, 3], cardioMin: 25 },
    "Day 5": { sets: [4, 3, 3, 3, 4, 4, 3, 3, 4, 3, 3], cardioMin: 30 },
    "Day 6": { sets: [4, 4, 4, 3, 3, 4, 2, 4, 4], cardioMin: 15 },
  };
  const coach = loadCoachProgram(cv);
  if (cv === "coach_recovery") {
    // A swap the plan's owner made on purpose is reported, not failed: the
    // rules describe the app's own swaps, and the plan is theirs to change.
    const chosen = new Set<string>(COACH_OWNER_SWAPS.filter(s => s.variant === cv && s.ownerChoice).map(s => `${s.day}|${s.to}`));
    for (const e of coach) {
      if (!COACH_BANNED.test(e.name)) continue;
      if (chosen.has(`${e.day}|${e.name}`)) issues.push({ level: "INFO", msg: `[${cv}] ${e.name} (${e.day}) is a movement the recovery rules remove; kept because the plan's owner chose it` });
      else fail(`${e.name} (${e.day}) is a movement the recovery rules remove`);
    }
    // Every row whose name differs from the coach plan's must say what it replaces or how it changed.
    const written = loadCoachProgram("coach");
    coach.forEach((e, i) => {
      const w = written[i];
      if (!w || w.day !== e.day || w.sets !== e.sets) fail(`${e.name} (${e.day}) does not line up with the coach plan slot (${w?.name}, ${w?.sets} sets)`);
      else if (w.name !== e.name && !/Replaces |Recovery: /.test(e.notes)) fail(`${e.name} (${e.day}) replaces "${w.name}" but its notes do not say so`);
    });
  }
  const lifts = coach.filter(e => countsTowardVolume({ muscleGroup: e.muscle }));
  const days = [...new Set(coach.map(e => e.day))];
  for (const d of COACH_DAY_KEYS) if (!days.includes(d)) fail(`No exercises on ${d}`);
  for (const d of days) if (!(COACH_DAY_KEYS as readonly string[]).includes(d)) fail(`Exercises on unexpected day "${d}"`);
  for (const d of COACH_DAY_KEYS) {
    const dayLifts = lifts.filter(e => e.day === d).map(e => e.sets);
    if (dayLifts.join(",") !== SHEET[d].sets.join(",")) fail(`${d} sets are ${dayLifts.join("-")}; the sheet says ${SHEET[d].sets.join("-")}`);
    const cardio = coach.filter(e => e.day === d && e.cardio);
    if (cardio.length !== 1) fail(`${d} has ${cardio.length} cardio rows; expected 1`);
    else {
      if (cardio[0].repsLo !== SHEET[d].cardioMin || cardio[0].repsHi !== SHEET[d].cardioMin) fail(`${d} cardio is ${cardio[0].repsLo} min; the sheet says ${SHEET[d].cardioMin}`);
      if (coach.filter(e => e.day === d).at(-1) !== cardio[0]) fail(`${d} cardio is not the last line of the day`);
    }
    if (!(DAY_FOCUS[cv][d] ?? "").includes(`cardio ${SHEET[d].cardioMin} min`)) fail(`${d} description does not carry the sheet's ${SHEET[d].cardioMin} min of cardio`);
  }
  for (const e of lifts) {
    if (!e.repsNull && !(e.repsLo > 0 && e.repsHi >= e.repsLo)) fail(`${e.name} (${e.day}): rep range ${e.repsLo}-${e.repsHi}`);
    if (e.repsNull && !/failure/i.test(e.notes)) fail(`${e.name} (${e.day}): no rep target and notes do not say "to failure"`);
    // Every number in the coach's quoted rep scheme must sit inside the stored range.
    const scheme = /Coach reps: ([\d-]+)/.exec(e.notes)?.[1].split("-").map(Number).filter(n => n > 0);
    if (scheme?.length && (Math.min(...scheme) !== e.repsLo || Math.max(...scheme) !== e.repsHi)) fail(`${e.name} (${e.day}): stored ${e.repsLo}-${e.repsHi} but notes quote ${scheme.join("-")}`);
  }
  const dup = new Map<string, number>();
  for (const e of coach) { const k = `${e.day}|${e.name.toLowerCase()}`; dup.set(k, (dup.get(k) ?? 0) + 1); }
  for (const [k, n] of dup) if (n > 1) fail(`${k.replace("|", ": ")} appears ${n}× on the same day`);
  const names = new Set(coach.map(e => e.name.toLowerCase()));
  for (const l of TRACKED_LIFTS_BY_VARIANT[cv]) {
    if (!names.has(l)) fail(`Tracked lift "${l}" is not in the program`);
    else if (!coach.some(e => e.name.toLowerCase() === l && e.main)) fail(`Tracked lift "${l}" isn't flagged as a main lift`);
  }
  const mainDays = coach.filter(e => e.main).map(e => e.day).sort().join(",");
  if (mainDays !== [...COACH_DAY_KEYS].join(",")) fail(`Expected one main lift per day; got ${mainDays}`);
  // The user's own additions on top of the sheet: neck flexion, extension and
  // lateral flexion, 1 set of 12-20 each, on every day, between the day's last
  // lift and its cardio line. Checked separately so the sheet check above stays
  // a check of the sheet.
  const added = loadCoachAdditions(cv);
  const NECK = ["Neck harness flexion", "Neck harness extension", "Neck harness lateral flexion"];
  if (added.length !== 18) fail(`${added.length} added rows; expected 18 (3 neck exercises on 6 days)`);
  for (const d of COACH_DAY_KEYS) {
    const day = added.filter(e => e.day === d);
    if (day.map(e => e.name).join("|") !== NECK.join("|")) fail(`${d} added rows are ${day.map(e => e.name).join(", ") || "none"}; expected ${NECK.join(", ")}`);
    const lastLift = Math.max(...lifts.filter(e => e.day === d).map(e => e.sort));
    const cardioSort = coach.find(e => e.day === d && e.cardio)?.sort ?? 0;
    for (const e of day) {
      if (e.sets !== 1 || e.repsLo !== 12 || e.repsHi !== 20 || e.muscle !== "neck") fail(`${e.name} (${d}): expected 1 set of 12-20, neck`);
      if (!(e.sort > lastLift && e.sort < cardioSort)) fail(`${e.name} (${d}) does not sit between the last lift and cardio`);
      if (!/not on the coach sheet/i.test(e.notes)) fail(`${e.name} (${d}) does not say it is not on the coach sheet`);
    }
  }
  const sheetTotal = lifts.reduce((a, e) => a + e.sets, 0);
  const addedTotal = added.reduce((a, e) => a + e.sets, 0);
  const all = [...lifts, ...added];
  const perDay = COACH_DAY_KEYS.map(d => `${d} ${all.filter(e => e.day === d).reduce((a, e) => a + e.sets, 0)}`).join(" · ");
  report.push(`${cv.toUpperCase().replace("_", " ")}: ${lifts.length} exercises + ${coach.length - lifts.length} cardio lines from the sheet (${sheetTotal} sets), plus ${addedTotal} neck sets the user added = ${sheetTotal + addedTotal} sets over six days, never phase-scaled`);
  report.push(`  ${perDay}`);
  const vol = computeVolume(all.map(e => ({ name: e.name, muscleGroup: e.muscle, dayTemplate: e.day, prescribedSets: e.sets })), { setMultiplier: 1, phaseType: null });
  report.push("     " + vol.filter(v => v.total > 0 || v.mv > 0).map(v => `${v.label} ${Number.isInteger(v.total) ? v.total : v.total.toFixed(1)}${v.status === "in_zone" ? "" : v.status === "below_mev" ? "↓" : v.status === "above_mav" ? "↑" : v.status === "below_mv" ? "✗" : ""}`).join(" · "));
  report.push("     (reported for information; the coach plan is not checked against volume landmarks)");
  report.push("");
}

// ------------------------------------------------------------ output
for (const r of report) console.log(r);
console.log("   (↓ under growth minimum MEV · ↑ above max recoverable MAV · ✗ under maintenance MV)");
for (const lvl of ["FAIL", "WARN", "INFO"] as const) {
  const list = issues.filter(i => i.level === lvl);
  if (lvl !== "INFO" || list.length) console.log(`\n${lvl}: ${list.length}`);
  for (const i of list) console.log(`  ${i.msg}`);
}
if (strict && issues.some(i => i.level === "FAIL")) process.exit(1);
