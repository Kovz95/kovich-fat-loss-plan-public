/**
 * Plan consistency checker. Every page reads one of these tables; if they
 * disagree, two pages show different numbers for the same thing. This
 * cross-checks them all.
 *
 * Run: npx tsx script/check-plan.ts         (report, always exits 0)
 *      npx tsx script/check-plan.ts --strict (exit 1 on any FAIL; used by npm test)
 */
import fs from "node:fs";
import {
  PHASES, MACROS, DAY_TYPES, DEXA_MILESTONES, FUTURE_MILESTONES, CAFFEINE_PROTOCOL,
  BW_TRAJECTORY, BASELINE, TARGET, WEEKLY_SET_TARGETS, SET_TARGET_MULTIPLIERS,
  CURRENT_CUT_PHASES, LOOP_SUBPHASES, LOOP_ARCHITECTURE,
} from "../client/src/lib/planData";
import { PHASE_CONSTS, PHASE_BANDS } from "../client/src/lib/dailyTarget";
import { PROTOCOL_TABLES } from "../client/src/lib/protocolTables";
import { PHASE_SCHEDULE } from "../shared/phaseSchedule";
import { loadProgram } from "./lib/program";

const strict = process.argv.includes("--strict");
type Level = "FAIL" | "WARN";
const issues: { level: Level; area: string; msg: string }[] = [];
const fail = (area: string, msg: string) => issues.push({ level: "FAIL", area, msg });
const warn = (area: string, msg: string) => issues.push({ level: "WARN", area, msg });
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

// ------------------------------------------------------------ schedule
for (const [i, p] of PHASES.entries()) {
  const s = PHASE_SCHEDULE[i], c = PHASE_CONSTS[i];
  if (!s || s.name !== p.name || s.weekStart !== p.weekStart || s.weekEnd !== p.weekEnd) fail("schedule", `${p.name}: PHASES vs phaseSchedule weeks differ`);
  if (!c || c.name !== p.name || c.weekStart !== p.weekStart || c.weekEnd !== p.weekEnd) fail("schedule", `${p.name}: PHASES vs PHASE_CONSTS weeks differ`);
  if (c && c.type !== p.type) fail("schedule", `${p.name}: type ${p.type} vs PHASE_CONSTS ${c.type}`);
  if (i > 0 && p.weekStart !== PHASES[i - 1].weekEnd + 1) fail("schedule", `${p.name}: gap/overlap after ${PHASES[i - 1].name}`);
  const m = MACROS[i];
  if (!m || m.phase !== p.name) fail("schedule", `MACROS row ${i} is ${m?.phase}, expected ${p.name}`);
  else if (m.weekRange !== `Wk ${p.weekStart}-${p.weekEnd}`) fail("macros", `${p.name}: MACROS weekRange "${m.weekRange}"`);
  if (!CAFFEINE_PROTOCOL[i]?.phase.startsWith(`${p.name} (Wk ${p.weekStart}-${p.weekEnd})`)) fail("caffeine", `${p.name}: caffeine row "${CAFFEINE_PROTOCOL[i]?.phase}"`);
}
if (TARGET.horizonWeeks !== PHASES[PHASES.length - 1].weekEnd + 2) warn("schedule", `TARGET.horizonWeeks ${TARGET.horizonWeeks} vs last phase end ${PHASES[PHASES.length - 1].weekEnd}`);

// ------------------------------------------------------------ calories / tdee / pace
for (const [i, p] of PHASES.entries()) {
  const c = PHASE_CONSTS[i], m = MACROS[i];
  if (p.kcal !== c.wkAvg) fail("kcal", `${p.name}: PHASES kcal ${p.kcal} vs day-cycling weekly avg ${c.wkAvg}`);
  if (m && p.kcal !== m.kcal) fail("kcal", `${p.name}: PHASES kcal ${p.kcal} vs MACROS ${m.kcal}`);
  if (p.tdee !== c.tdee) fail("kcal", `${p.name}: TDEE ${p.tdee} vs PHASE_CONSTS ${c.tdee}`);
  if ((p.tdee - (p.kcal ?? p.tdee)) !== c.deficit) fail("kcal", `${p.name}: deficit ${p.tdee - (p.kcal ?? 0)} vs PHASE_CONSTS ${c.deficit}`);
  const pt = PROTOCOL_TABLES.deficits.find((d: any) => d.phase === p.name || d.phase.startsWith(p.name));
  // weekly average across the day-cycling n's
  const days = [c.train, c.refeed, c.rest].filter(Boolean) as { kcal: number; n: number }[];
  const n = days.reduce((a, d) => a + d.n, 0);
  const avg = days.reduce((a, d) => a + d.kcal * d.n, 0) / n;
  if (n !== 7) fail("day-mix", `${p.name}: day counts sum to ${n}, not 7`);
  if (!near(avg, c.wkAvg, 10)) fail("kcal", `${p.name}: day kcal × counts average ${avg.toFixed(0)} vs weekly target ${c.wkAvg}`);
  const band = PHASE_BANDS[c.id];
  const signed = p.type === "cut" || p.type === "deep_cut" ? -band.target : band.target;
  if (!near(signed, p.paceLbWk ?? 0, 0.011)) fail("pace", `${p.name}: pace ${p.paceLbWk} vs band target ${signed}`);
  if (p.notes && !p.notes.includes(`${p.kcal}`)) warn("notes", `${p.name}: phase note doesn't mention ${p.kcal} kcal`);
  void pt;
}

// ------------------------------------------------------------ protein / fat / carbs per day type
for (const [i, p] of PHASES.entries()) {
  const c = PHASE_CONSTS[i], m = MACROS[i];
  const rows = DAY_TYPES.filter(d => d.phase === p.name);
  if (rows.length === 0) { fail("meals", `${p.name}: no day-type rows`); continue; }
  const mix = rows.map(r => `${r.freq.replace(/\/wk$/, "")} ${r.type}`).join(" / ");
  const ds = p.dayStructure;
  for (const r of rows) {
    const cc = (c as any)[r.type] as { kcal: number; p: number; f: number; c: number; n: number } | null;
    if (!cc) { fail("day-mix", `${p.name}: day-type table has a ${r.type} day but the day-cycling table doesn't`); continue; }
    const freqN = parseInt(r.freq, 10);
    if (freqN !== cc.n) fail("day-mix", `${p.name} ${r.type}: day-type table ${r.freq} vs day-cycling ${cc.n}×`);
    if (r.kcal !== cc.kcal) fail("meals", `${p.name} ${r.type}: day-type table ${r.kcal} kcal vs day-cycling ${cc.kcal}`);
    if (r.protein !== cc.p) fail("meals", `${p.name} ${r.type}: day-type table protein ${r.protein} vs day-cycling ${cc.p}`);
    if (r.fat !== cc.f) fail("meals", `${p.name} ${r.type}: day-type table fat ${r.fat} vs day-cycling ${cc.f}`);
    if (r.carb !== cc.c) fail("meals", `${p.name} ${r.type}: day-type table carbs ${r.carb} vs day-cycling ${cc.c}`);
    if (r.kcal !== r.targetKcal || r.protein !== r.targetProtein || r.carb !== r.targetCarb || r.fat !== r.targetFat) warn("meals", `${p.name} ${r.type}: day-type row differs from its targets`);
    const arith = 4 * r.protein + 4 * r.carb + 9 * r.fat;
    if (!near(arith, r.kcal, 25)) fail("meals", `${p.name} ${r.type}: 4P+4C+9F = ${arith} but day says ${r.kcal} kcal`);
    // fat floor: ≥ max(25% kcal, 0.40 g/lb) on deficit days
    const wt = (i === 0 ? BASELINE.weightLb : PHASES[i - 1].endLb + p.endLb) / (i === 0 ? 1 : 2);
    const floor = Math.max(0.25 * r.kcal / 9, 0.40 * wt);
    if ((p.type === "cut" || p.type === "deep_cut") && r.fat + 1 < floor) warn("fat", `${p.name} ${r.type}: fat ${r.fat} g under floor ${floor.toFixed(0)} g`);
  }
  // protein: the phase's headline protein vs what the plates deliver
  const plateP = rows[0].protein;
  if (p.protein !== plateP) warn("protein", `${p.name}: headline protein ${p.protein} g vs day-type target ${plateP} g`);
  if (m && m.protein !== plateP) fail("protein", `${p.name}: MACROS protein ${m.protein} vs day-type table ${plateP}`);
  // MACROS weekly-average fat/carbs
  if (m) {
    const n = rows.reduce((a, r) => a + parseInt(r.freq, 10), 0);
    const f = rows.reduce((a, r) => a + r.fat * parseInt(r.freq, 10), 0) / n;
    const cb = rows.reduce((a, r) => a + r.carb * parseInt(r.freq, 10), 0) / n;
    if (!near(f, m.fat, 1.5)) fail("macros", `${p.name}: MACROS fat ${m.fat} vs day-type weekly avg ${f.toFixed(1)}`);
    if (!near(cb, m.carb, 3)) fail("macros", `${p.name}: MACROS carbs ${m.carb} vs day-type weekly avg ${cb.toFixed(1)}`);
    if (!near(m.fatPct, (m.fat * 9 / m.kcal) * 100, 1)) warn("macros", `${p.name}: fat% ${m.fatPct} vs computed ${(m.fat * 900 / m.kcal).toFixed(1)}`);
  }
  // dayStructure text vs the day mix
  const counts = Object.fromEntries(rows.map(r => [r.type, parseInt(r.freq, 10)]));
  if (rows.length === 1) {
    if (!/flat \d+ kcal on all 7 days/.test(ds) || !ds.includes(`${rows[0].kcal}`)) fail("day-mix", `${p.name}: day structure "${ds}" vs single ${rows[0].kcal} kcal day`);
  } else {
    for (const [t, n] of Object.entries(counts)) if (!ds.includes(`${n}× ${t}`)) fail("day-mix", `${p.name}: day structure "${ds}" missing "${n}× ${t}" (day types: ${mix})`);
  }
}

// ------------------------------------------------------------ weight / body comp chain
for (const [i, p] of PHASES.entries()) {
  const start = i === 0 ? BASELINE.weightLb : PHASES[i - 1].endLb;
  const wks = p.weekEnd - p.weekStart + 1;
  const implied = start + (p.paceLbWk ?? 0) * wks;
  if (!near(implied, p.endLb, 0.6)) warn("weight", `${p.name}: ${start} + ${p.paceLbWk}×${wks} wk = ${implied.toFixed(1)} vs end ${p.endLb}`);
  const traj = BW_TRAJECTORY[p.weekEnd - 1];
  if (traj != null && !near(traj, p.endLb, 0.15)) fail("weight", `${p.name}: trajectory at Wk ${p.weekEnd} = ${traj} vs phase end ${p.endLb}`);
  const ms = [...DEXA_MILESTONES, ...FUTURE_MILESTONES].find(d => d.week === p.weekEnd);
  if (!ms) warn("dexa", `${p.name}: no DEXA milestone at Wk ${p.weekEnd}`);
  else {
    if (!near(ms.weight, p.endLb, 0.05)) fail("dexa", `${p.name}: DEXA weight ${ms.weight} vs phase end ${p.endLb}`);
    if (!near(ms.bf, p.endBfPct, 0.05)) fail("dexa", `${p.name}: DEXA BF ${ms.bf} vs phase end ${p.endBfPct}`);
    if (!near(ms.ffm, p.endFfmLb, 0.05)) fail("dexa", `${p.name}: DEXA FFM ${ms.ffm} vs phase end ${p.endFfmLb}`);
  }
  const ffmCalc = p.endLb * (1 - p.endBfPct / 100);
  if (!near(ffmCalc, p.endFfmLb, 0.35)) warn("bodycomp", `${p.name}: ${p.endLb} lb × (1−${p.endBfPct}%) = ${ffmCalc.toFixed(1)} FFM vs ${p.endFfmLb}`);
  const loop = [...CURRENT_CUT_PHASES, ...LOOP_SUBPHASES].find((l: any) => l.phase === p.name) as any;
  if (!loop) warn("loops", `${p.name}: missing from Plan Overview timeline`);
  else {
    if (!near(loop.endW, p.endLb, 0.05) || !near(loop.endBf, p.endBfPct, 0.05) || !near(loop.ffm, p.endFfmLb, 0.05)) fail("loops", `${p.name}: timeline ${loop.endW} lb/${loop.endBf}%/${loop.ffm} vs phase ${p.endLb}/${p.endBfPct}/${p.endFfmLb}`);
    if (loop.kcal !== p.kcal) fail("loops", `${p.name}: timeline kcal ${loop.kcal} vs ${p.kcal}`);
    if (loop.weeks !== p.weekEnd - p.weekStart + 1) fail("loops", `${p.name}: timeline ${loop.weeks} wk vs ${p.weekEnd - p.weekStart + 1}`);
  }
  for (const L of LOOP_ARCHITECTURE) for (const part of L.parts) if (part.phase === p.name) {
    if (part.kcal !== p.kcal || part.protein !== p.protein || !near(part.endW, p.endLb, 0.05)) fail("loops", `${p.name}: loop roadmap ${part.kcal} kcal/${part.protein} g/${part.endW} lb vs phase ${p.kcal}/${p.protein}/${p.endLb}`);
  }
  // rest day ≥ BMR at the phase's end weight (Mifflin, 6'2", age from baseline) — the plan's rule
  const kg = p.endLb / 2.20462;
  const bmr = 10 * kg + 6.25 * 187.96 - 5 * BASELINE.age + 5;
  for (const r of DAY_TYPES.filter(d => d.phase === p.name && d.type === "rest")) if (r.kcal < bmr - 5) fail("bmr", `${p.name}: rest day ${r.kcal} kcal under BMR ${bmr.toFixed(0)}`);
}
const last = PHASES[PHASES.length - 1];
if (!near(TARGET.predictedEndWeight, last.endLb, 0.05) || !near(TARGET.predictedEndFfm, last.endFfmLb, 0.05)) fail("target", `TARGET end ${TARGET.predictedEndWeight}/${TARGET.predictedEndFfm} vs last phase ${last.endLb}/${last.endFfmLb}`);
const cutD = PHASES.find(p => p.id === "cut-d")!;
if (TARGET.cutBottomWeight !== cutD.endLb || TARGET.cutBottomWeek !== cutD.weekEnd || TARGET.cutBottomFfm !== cutD.endFfmLb) fail("target", `TARGET cut bottom ${TARGET.cutBottomWeight} @ Wk ${TARGET.cutBottomWeek} vs Cut D ${cutD.endLb} @ Wk ${cutD.weekEnd}`);
const rev = PHASES.find(p => p.id === "reverse")!;
if (TARGET.postReverseWeight !== rev.endLb || TARGET.postReverseBf !== rev.endBfPct) fail("target", `TARGET post-reverse ${TARGET.postReverseWeight}/${TARGET.postReverseBf} vs ${rev.endLb}/${rev.endBfPct}`);

// protocol tables (Full Tables page) — v1 realistic must equal PHASES
const v1 = (PROTOCOL_TABLES as any).versions.find((v: any) => v.id === "v1");
for (const p of PHASES) {
  const t = v1?.phases.find((x: any) => x.name === p.name);
  if (!t) { fail("tables", `${p.name}: missing from Full Tables v1`); continue; }
  if (t.startWeek !== p.weekStart || t.endWeek !== p.weekEnd) fail("tables", `${p.name}: Full Tables weeks ${t.startWeek}-${t.endWeek}`);
  if (!near(t.endLb, p.endLb, 0.05)) fail("tables", `${p.name}: Full Tables end ${t.endLb} vs ${p.endLb}`);
  if (t.tdee != null && t.tdee !== p.tdee) fail("tables", `${p.name}: Full Tables TDEE ${t.tdee} vs ${p.tdee}`);
  const d = (PROTOCOL_TABLES as any).deficits.find((x: any) => x.phase === p.name);
  if (d && d.deficit !== p.tdee - (p.kcal ?? p.tdee)) fail("tables", `${p.name}: Full Tables deficit ${d.deficit} vs ${p.tdee - (p.kcal ?? 0)}`);
}

// ------------------------------------------------------------ training volume
const setsInText = (s: string) => Number(/(\d+)\s+weekly\s+sets/.exec(s)?.[1]);
for (const p of PHASES) {
  const want = p.type === "cut" ? WEEKLY_SET_TARGETS.cut : p.type === "deep_cut" ? WEEKLY_SET_TARGETS.deepCut : WEEKLY_SET_TARGETS.build;
  if (setsInText(p.dayStructure) !== want) fail("volume", `${p.name}: "${setsInText(p.dayStructure)} weekly sets" vs target ${want} for a ${p.type} phase`);
}
// training phases in the DB migration: set multipliers must match the diet phase type
const sql = fs.readFileSync(new URL("../server/migrations/exercise_resync_v31.sql", import.meta.url), "utf8");
const tp = [...sql.matchAll(/INSERT INTO training_phases \([^)]*\) VALUES \((\d+), '([^']+)', '([^']+)', '([\d-]+)', '([\d-]+)', ([\d.]+)/g)]
  .map(m => ({ name: m[2], type: m[3], mult: Number(m[6]) }));
for (const p of PHASES) {
  const t = tp.find(x => x.name === p.name);
  if (!t) { fail("volume", `${p.name}: no training phase row`); continue; }
  const want = p.type === "cut" ? SET_TARGET_MULTIPLIERS.cut : p.type === "deep_cut" ? SET_TARGET_MULTIPLIERS.deepCut : 1;
  if (!near(t.mult, want, 0.0005)) fail("volume", `${p.name}: training set multiplier ${t.mult} vs ${want.toFixed(4)} (${p.type})`);
  const wantType = p.type === "build" ? "accumulation" : p.type === "maintenance" ? (p.id === "reverse" ? "reverse" : "maintenance") : "intensification";
  if (t.type !== wantType) warn("volume", `${p.name}: training phase type "${t.type}" (diet phase ${p.type})`);
}
// exercise list (standard variant, after all migrations) must add up to the 140-set build baseline
const live = loadProgram();
const total = live.reduce((a, e) => a + e.sets, 0);
const byDay: Record<string, number> = {};
for (const e of live) byDay[e.day] = (byDay[e.day] ?? 0) + e.sets;
if (total !== WEEKLY_SET_TARGETS.build) fail("volume", `exercise list adds up to ${total} weekly sets (standard), build target is ${WEEKLY_SET_TARGETS.build}`);

// ------------------------------------------------------------ report
const order: Level[] = ["FAIL", "WARN"];
const byArea = (lvl: Level) => issues.filter(i => i.level === lvl);
console.log(`Exercise list: ${live.length} exercises, ${total} sets/wk — ${Object.entries(byDay).map(([d, n]) => `${d} ${n}`).join(", ")}`);
for (const lvl of order) {
  const list = byArea(lvl);
  console.log(`\n${lvl}: ${list.length}`);
  for (const i of list) console.log(`  [${i.area}] ${i.msg}`);
}
if (strict && byArea("FAIL").length) process.exit(1);
