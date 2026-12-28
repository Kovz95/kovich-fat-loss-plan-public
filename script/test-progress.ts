/**
 * Guards for the shared progress maths (pace verdicts, trend weight, day
 * targets, live alerts). Run: npm test
 *
 * The weekly pace flag once compared rates with opposite signs, so every cut
 * week read green and every build week red. These checks pin the convention:
 * rates are SIGNED, negative = losing.
 */
import type { DailyLog } from "../shared/schema";
import { PHASE_CONSTS } from "../client/src/lib/dailyTarget";
import { evaluatePace, programWeek, trendWeights, trendRate, dayTarget, addDaysISO, empiricalRows } from "../client/src/lib/progress";
import { cycledDays } from "../client/src/lib/dailyTarget";
import { phaseObserved } from "../client/src/lib/progress";
import { empiricalTdee } from "../client/src/lib/tdeeEstimate";
import { evaluateAlerts } from "../client/src/lib/alerts";
import { caffeineCeilingMg, PHASES } from "../client/src/lib/planData";
import { PHASE_SCHEDULE, programStartForPhase, phaseDates, weekEndDate } from "../shared/phaseSchedule";
import { mapWhoop, mapOura, mapAppleEntries, shouldFill, pickValue, localDateFor, roundField, weightRejectReason, priorityFor, profileWeightLb, mapWithings } from "../shared/deviceMapping";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
const phase = (name: string) => PHASE_CONSTS.find(p => p.name === name)!;

console.log("Pace verdicts");
const cutA = phase("Cut A"); // band 0.89–1.82 lb/wk loss, target 1.35
{
  // 14-day window across both US clock changes, in this machine's timezone (npm test also runs it in New York).
  const logs = (from: string) => Array.from({ length: 30 }, (_, i) => ({ date: addDaysISO(from, i), kcal: 2000, morningWeight: 200 - i * 0.1 }));
  for (const [from, asOf] of [["2026-02-20", "2026-03-15"], ["2026-10-15", "2026-11-08"]])
    check(`calorie estimate looks back exactly 14 days across the clock change (${asOf})`, empiricalTdee(logs(from), asOf)?.daysUsed === 14);
}
check("cut on target is green", evaluatePace(cutA, -1.3).flag === "green");
{
  // The fast edge of the band, missed by less than the two decimals shown on screen.
  const edge = [...Array(400)].map((_, i) => -i / 100).filter((r) => evaluatePace(cutA, r).flag === "green").pop()!;
  check("a rate that displays as the band's edge is inside it", evaluatePace(cutA, edge - 0.004).flag === "green");
  check("a rate one step past the edge is not", evaluatePace(cutA, edge - 0.01).flag !== "green");
}
check("cut losing far too fast is red", evaluatePace(cutA, -2.5).flag === "red");
check("cut losing too fast asks for MORE food", (evaluatePace(cutA, -2.5).kcalDelta ?? 0) > 0);
check("cut losing too slowly asks for less food", (evaluatePace(cutA, -0.3).kcalDelta ?? 0) < 0);
check("cut gaining weight is red / wrong way", evaluatePace(cutA, +0.5).kind === "wrong_way");
const build1 = phase("Build 1"); // band 0–0.97 gain
check("build gaining on target is green", evaluatePace(build1, +0.45).flag === "green");
check("build gaining too fast is flagged", evaluatePace(build1, +1.6).kind === "too_fast");
check("build gaining too fast asks for less food", (evaluatePace(build1, +1.6).kcalDelta ?? 0) < 0);
check("build losing weight is wrong way", evaluatePace(build1, -0.5).kind === "wrong_way");
const gate = phase("Gate 1");
check("maintenance steady is green", evaluatePace(gate, -0.2).flag === "green");
check("maintenance drifting 1.5 lb/wk is red", evaluatePace(gate, +1.5).flag === "red");

console.log("Dates");
check("start date is week 1", programWeek("2026-07-20", "2026-07-20") === 1);
check("day 7 is week 2", programWeek("2026-07-27", "2026-07-20") === 2);
check("across the Oct DST change", programWeek("2026-11-15", "2026-07-20") === 17);
check("before start is week 0 or less", programWeek("2026-07-19", "2026-07-20") <= 0);

console.log("Trend weight + day target");
const start = "2026-07-20";
const logs: DailyLog[] = [];
for (let i = 0; i < 42; i++) {
  const date = addDaysISO("2026-10-04", i);
  logs.push({
    id: i + 1, date, week: programWeek(date, start), phase: null,
    morningWeight: +(200 - i * (1.3 / 7) + (i % 2 ? 0.6 : -0.6)).toFixed(1),
    kcal: 2300, proteinG: 190, carbG: 220, fatG: 80, steps: 11000,
    whoopRecovery: 60, whoopStrain: null, ouraSleepScore: null, sleepHours: 7.5,
    rhr: 52, hrv: 65, energy: 7, hunger: 5, mood: 7, libido: 7, caffeineMg: 150, rest: false, notes: null,
  } as DailyLog);
}
const t = trendWeights(logs);
check("trend has one point per day", t.length === 42);
const r = trendRate(logs, 14);
check("trend rate is negative while losing", r != null && r < -0.8 && r > -2, `got ${r}`);
const target = dayTarget(logs, start, "2026-11-15"); // Sunday, Gate 1
check("Sunday is a rest/flat day target", !!target && target.kcal > 0);
// Cut A runs Wk 5-15 (to 2026-11-01); logs start 2026-10-04, so 29 paired days by then.
const cutTarget = dayTarget(logs, start, "2026-11-01");
check("Cut A switches to observed TDEE after 28 paired days", !!cutTarget && cutTarget.usesObserved === true, JSON.stringify(cutTarget?.status));
// Gates are only 2-3 weeks, so observed TDEE must come from the prior 28 paired
// days across phase boundaries — otherwise a gate could never re-baseline.
check("2-week Gate 1 re-baselines off the prior 28 days", !!target && target.usesObserved === true, JSON.stringify(target?.status));
const gateRow = empiricalRows(logs, start, "2026-11-15").find(r => r.name === "Gate 1")!;
check("Gate 1 observed TDEE is near intake + loss (~2950)", gateRow.observedTdee != null && Math.abs(gateRow.observedTdee - 2950) < 250, String(gateRow.observedTdee));
// Pace guardrail only uses days inside the phase: Cut B on its 5th day has no rate yet.
const earlyCut = empiricalRows(logs, start, "2026-11-20").find(r => r.name === "Cut B")!;
check("new phase uses observed TDEE but waits for its own pace data", earlyCut.usesObserved && earlyCut.actualRate == null);
const gapLogs = logs.filter((_, i) => i % 7 !== 3); // skip one day a week
check("a few missed days don't block the switch", dayTarget(gapLogs, start, "2026-11-15")?.usesObserved === true);
const rest = dayTarget(logs, start, "2026-11-18", { rest: true });
check("rest toggle returns a target", !!rest && rest.kcal > 0);

console.log("Alerts + caffeine");
check("Gate 1 caffeine ceiling is 150", caffeineCeilingMg("Gate 1") === 150);
check("Cut B caffeine ceiling is 200", caffeineCeilingMg("Cut B") === 200);
const quiet = evaluateAlerts(logs, start, "2026-11-14");
check("healthy logs raise no red/yellow alerts", quiet.filter(a => a.severity !== "info").length === 0, quiet.map(a => a.id).join(","));
const tired = logs.map(l => l.date >= "2026-11-13" ? { ...l, sleepHours: 5.2 } : l);
check("two short nights trigger sleep-degraded", evaluateAlerts(tired, start, "2026-11-14").some(a => a.id === "sleep-degraded"));
const wired = logs.map(l => l.date === "2026-11-14" ? { ...l, caffeineMg: 300 } : l);
check("caffeine over ceiling is flagged", evaluateAlerts(wired, start, "2026-11-14").some(a => a.id === "caffeine-ceiling"));

console.log("Phase schedule + restart");
check("shared schedule matches PHASES", PHASE_SCHEDULE.length === PHASES.length
  && PHASES.every((p, i) => PHASE_SCHEDULE[i].name === p.name && PHASE_SCHEDULE[i].weekStart === p.weekStart && PHASE_SCHEDULE[i].weekEnd === p.weekEnd));
check("Cut A on Mon 4 Jan 2027 → week 1 is Mon 7 Dec 2026", programStartForPhase("2027-01-04", 5) === "2026-12-07");
check("…and Cut A then runs 4 Jan – 21 Mar", JSON.stringify(phaseDates("2026-12-07", "Cut A")) === JSON.stringify({ start: "2027-01-04", end: "2027-03-21" }));
check("10% lands 10 Oct 2027 for a 7 Dec start", phaseDates("2026-12-07", "Cut D -> 10%")?.end === "2027-10-10");
check("week end crosses the March clock change cleanly", weekEndDate("2027-03-22", 1) === "2027-03-28");

console.log("Device mapping + merge");
// WHOOP v2: a night ending 07:10 BST on 15 Jun belongs to 15 Jun.
const w = mapWhoop({
  sleeps: [
    { id: "s1", nap: false, score_state: "SCORED", start: "2027-06-14T22:30:00.000Z", end: "2027-06-15T06:10:00.000Z", timezone_offset: "+01:00",
      score: { stage_summary: { total_light_sleep_time_milli: 13_000_000, total_slow_wave_sleep_time_milli: 6_000_000, total_rem_sleep_time_milli: 6_200_000 } } },
    { id: "nap", nap: true, score_state: "SCORED", end: "2027-06-15T14:00:00.000Z", score: { stage_summary: { total_light_sleep_time_milli: 1_800_000 } } },
  ],
  recoveries: [{ sleep_id: "s1", score_state: "SCORED", created_at: "2027-06-15T06:15:00.000Z", score: { recovery_score: 68, resting_heart_rate: 51, hrv_rmssd_milli: 62.4 } }],
  cycles: [{ start: "2027-06-15T06:10:00.000Z", timezone_offset: "+01:00", score_state: "PENDING_SCORE", score: { strain: 9.8 } }],
}, "Europe/London");
check("WHOOP sleep assigned to the wake-up date", w["2027-06-15"]?.sleepHours != null && Math.abs(w["2027-06-15"].sleepHours! - 7.0) < 0.01, JSON.stringify(w));
check("WHOOP naps ignored", Object.keys(w).length === 1);
check("WHOOP recovery/HRV/RHR mapped", w["2027-06-15"]?.whoopRecovery === 68 && w["2027-06-15"]?.hrv === 62.4 && w["2027-06-15"]?.rhr === 51);
check("WHOOP strain mapped (in-progress day)", w["2027-06-15"]?.whoopStrain === 9.8);
check("timestamp without offset uses London time", localDateFor("2027-06-14T23:30:00Z", null, "Europe/London") === "2027-06-15");
// Oura v2: prefer long_sleep over a nap; seconds → hours.
const o = mapOura({
  dailySleep: [{ day: "2027-06-15", score: 82 }],
  sleep: [
    { day: "2027-06-15", type: "late_nap", total_sleep_duration: 1800, average_hrv: 20, lowest_heart_rate: 60 },
    { day: "2027-06-15", type: "long_sleep", total_sleep_duration: 25_200, average_hrv: 48, lowest_heart_rate: 49 },
  ],
  activity: [{ day: "2027-06-15", steps: 12_345 }],
});
check("Oura uses the main sleep, not the nap", o["2027-06-15"]?.sleepHours === 7 && o["2027-06-15"]?.hrv === 48 && o["2027-06-15"]?.rhr === 49);
check("Oura sleep score + steps mapped", o["2027-06-15"]?.ouraSleepScore === 82 && o["2027-06-15"]?.steps === 12345);
// Apple Health Shortcut payloads (strings, kg, two days).
const a = mapAppleEntries({ entries: [
  { date: "2027-06-15", weight: "86,2", weightUnit: "kg" },
  { date: "2027-06-14", steps: "11873", kcal: "2310", protein: 192, carbs: "210", fat: "74" },
  { date: "2027-07-30", steps: 5 },           // future → ignored
] }, "2027-06-15");
check("Apple weight in kg converted to lb", Math.abs((a["2027-06-15"]?.morningWeight ?? 0) - 190.04) < 0.05, JSON.stringify(a));
check("Apple yesterday's food + steps go to yesterday", a["2027-06-14"]?.kcal === 2310 && a["2027-06-14"]?.steps === 11873 && a["2027-06-14"]?.fatG === 74);
check("Apple future dates ignored", !a["2027-07-30"]);
check("absurd weight rejected", mapAppleEntries({ weight: 86, weightUnit: "lb" }, "2027-06-15")["2027-06-15"]?.morningWeight === 86 * 1 && mapAppleEntries({ weight: 20 }, "2027-06-15")["2027-06-15"] === undefined);
// Merge rules.
check("fills an empty field", shouldFill(null, null, 51));
check("never overwrites what you typed", !shouldFill(55, null, 51));
check("updates a value a device wrote earlier", shouldFill(9.8, 9.8, 14.2));
check("doesn't overwrite after you edited a device value", !shouldFill(12, 9.8, 14.2));
check("sleep hours prefer Oura over WHOOP", pickValue({ whoop: { sleepHours: 7.0 }, oura: { sleepHours: 7.4 } }, "sleepHours")?.source === "oura");
check("HRV prefers WHOOP over Oura", pickValue({ whoop: { hrv: 62 }, oura: { hrv: 48 } }, "hrv")?.source === "whoop");
check("falls back when the preferred source is missing", pickValue({ oura: { hrv: 48 } }, "hrv")?.value === 48);
check("weight: normal day-to-day change accepted", weightRejectReason(209.8, 211.6) === null);
check("weight: kg sent as lb rejected", /mixed up/.test(weightRejectReason(466.5, 211.6) ?? ""));
check("weight: lb sent as kg rejected", weightRejectReason(96.0, 211.6) !== null);
check("weight: no recent weight -> accepted", weightRejectReason(466.5, null) === null);
check("steps come from Oura", pickValue({ oura: { steps: 9000 } }, "steps")?.value === 9000);
check("Apple Health no longer feeds anything", pickValue({ apple: { steps: 11000, morningWeight: 190, kcal: 2300 } } as any, "steps") === null && pickValue({ apple: { morningWeight: 190 } } as any, "morningWeight") === null);
check("WHOOP cycle step_count mapped to the wake-up date", mapWhoop({ sleeps: [], recoveries: [], cycles: [{ start: "2026-11-22T07:10:00Z", timezone_offset: "+00:00", step_count: 11450, score: { strain: 9.1 } }] }, "Europe/London")["2026-11-22"]?.steps === 11450);
check("WHOOP null steps ignored", mapWhoop({ sleeps: [], recoveries: [], cycles: [{ start: "2026-11-22T07:10:00Z", step_count: null, score: { strain: 9.1 } }] }, "Europe/London")["2026-11-22"]?.steps === undefined);
check("steps switch: WHOOP chosen", pickValue({ oura: { steps: 13000 }, whoop: { steps: 11000 } }, "steps", { steps: "whoop", weight: "manual" })?.value === 11000);
check("steps switch: Oura chosen", pickValue({ oura: { steps: 13000 }, whoop: { steps: 11000 } }, "steps", { steps: "oura", weight: "manual" })?.value === 13000);
check("weight typed by default (no device source)", priorityFor("morningWeight").length === 0);
check("weight switch: WHOOP chosen", pickValue({ whoop: { morningWeight: 207.5 }, oura: { morningWeight: 210 } }, "morningWeight", { steps: "oura", weight: "whoop" })?.value === 207.5);
check("profile weight kg -> lb, nonsense rejected", Math.abs((profileWeightLb(94.1) ?? 0) - 207.45) < 0.05 && profileWeightLb(0) === null && profileWeightLb("x") === null);
{
  const g = (iso: string, value: number, unit = -3, category = 1) => ({ date: Date.parse(iso) / 1000, category, measures: [{ type: 1, value, unit }] });
  const w = mapWithings([g("2026-11-24T06:40:00Z", 94100), g("2026-11-24T19:10:00Z", 95300), g("2026-11-24T08:00:00Z", 70000, -3, 2), g("2026-11-23T23:30:00Z", 94500)], "Europe/London");
  check("Withings: first weigh-in of the day kept (kg -> lb)", Math.abs((w["2026-11-24"]?.morningWeight ?? 0) - 207.45) < 0.05);
  check("Withings: goals (category 2) ignored", Object.keys(w).length === 2);
  check("Withings: late-night reading lands on its local date", Math.abs((w["2026-11-23"]?.morningWeight ?? 0) - 208.34) < 0.05);
  check("weight switch: Withings chosen", pickValue({ withings: { morningWeight: 207.4 }, whoop: { morningWeight: 210 } }, "morningWeight", { steps: "oura", weight: "withings" })?.value === 207.4);
}
check("integer fields rounded, weight to 0.1", roundField("hrv", 62.4) === 62 && roundField("morningWeight", 190.04) === 190);

{
  // Known truth: eat 2,200 and lose exactly r lb/wk, so maintenance is 2,200 + 500r.
  const logs = (r: number) => Array.from({ length: 42 }, (_, i) => ({ date: addDaysISO("2026-11-01", i), week: null, morningWeight: 200 - (r * i) / 7, kcal: 2200 })) as unknown as DailyLog[];
  for (const r of [0.5, 1.05, 1.5]) {
    for (const days of [14, 21, 28]) {
      const o = phaseObserved(logs(r), addDaysISO("2026-12-12", 1 - days), "2026-12-12");
      check(`a true ${r} lb/wk loss reads as ${r} after ${days} days in a phase`, Math.abs((o.actualRate ?? 9) + r) < 0.011);
      check(`and maintenance as ${2200 + 500 * r}`, Math.abs((o.observedTdee ?? 0) - (2200 + 500 * r)) <= 1);
    }
  }
  const gaps = logs(1.05).filter((_, i) => i % 5 !== 2);
  check("missed days do not change the measured rate", Math.abs((phaseObserved(gaps, "2026-11-15", "2026-12-12").actualRate ?? 9) + 1.05) < 0.011);
}
{
  for (const p of PHASE_CONSTS) for (const [w, over] of [[205, 150], [198, 70], [170, 0], [230, 300]]) {
    const days = cycledDays(p, p.wkAvg + over, 10 * (w / 2.20462) + 1174.75 - 150, w);
    const n = days.reduce((a, d) => a + d.n, 0), avg = days.reduce((a, d) => a + d.kcal * d.n, 0) / n;
    if (Math.abs(avg - (p.wkAvg + over)) > 5) check(`${p.name} at ${w} lb: days average ${avg.toFixed(0)}, target ${p.wkAvg + over}`, false);
    if (days.some(d => d.f < 0.4 * w - 0.5)) check(`${p.name} at ${w} lb: fat target under the app's own 0.40 g/lb floor`, false);
    if (days.some(d => Math.abs(4 * d.p + 4 * d.c + 9 * d.f - d.kcal) > 3)) check(`${p.name} at ${w} lb: macros do not add up to the calories`, false);
  }
  check("day targets average the weekly target, clear the fat floor and add up, in all 18 phases", failures === 0);
}
{
  // Drifting through a gate must not raise a pace warning once the next cut has begun.
  const logs = Array.from({ length: 56 }, (_, i) => { const date = addDaysISO("2026-11-02", i); return { date, week: programWeek(date, "2026-06-01"), morningWeight: 205 - i * 0.17, kcal: 2200, fatG: 90, proteinG: 200 }; }) as unknown as DailyLog[];
  check("last phase's pace is not judged in this one", !evaluateAlerts(logs, "2026-06-01", "2026-12-27").some(a => a.id === "pace-off"));
  check("but it is while that phase runs", evaluateAlerts(logs.filter(l => l.date <= "2026-12-20"), "2026-06-01", "2026-12-20").some(a => a.id === "pace-off"));
}

if (failures) { console.log(`\n${failures} FAILURE(S)`); process.exit(1); }
console.log("\nALL PROGRESS GUARDS PASS");
