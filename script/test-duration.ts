// Guards for the workout time estimate (shared/workoutDuration.ts).
// Run: npx tsx script/test-duration.ts   (part of `npm test`)
import { estimateWorkout, formatAbout, restSecondsFor, workSecondsPerSet, type DurationExercise } from "../shared/workoutDuration";
import { loadCoachProgram, loadCoachAdditions } from "./lib/program";
import { COACH_DAY_KEYS } from "../shared/planVariant";

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
  if (!ok) failures++;
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const ex = (o: Partial<DurationExercise> & { id: number }): DurationExercise => ({
  name: "Lift", category: "accessory", muscleGroup: "chest", prescribedSets: 4, prescribedRepsLow: 10, prescribedRepsHigh: 12,
  restSeconds: null, isMainLift: false, notes: null, ...o,
});

console.log("\n[1] arithmetic");
const one = ex({ id: 1 });                                  // 4 sets, 11 reps -> 43 s work, 75 s rest
check("work per set = reps x 3 + 10", near(workSecondsPerSet(one), 43));
check("default rest: 75 s accessory, 90 s compound, 120 s main",
  restSecondsFor(one) === 75 && restSecondsFor(ex({ id: 1, category: "compound" })) === 90 && restSecondsFor(ex({ id: 1, isMainLift: true })) === 120);
check("an exercise's own rest time wins", restSecondsFor(ex({ id: 1, restSeconds: 180, category: "compound" })) === 180);
check("one exercise = sets x work + (sets-1) x rest + 90 s changeover",
  near(estimateWorkout([one]).totalMin, (4 * 43 + 3 * 75 + 90) / 60));
check("nothing prescribed = no time", estimateWorkout([]).totalMin === 0 && estimateWorkout([ex({ id: 1, prescribedSets: 0 })]).totalMin === 0);
check("a to-failure lift still gets a finite set time", near(workSecondsPerSet(ex({ id: 1, prescribedRepsLow: null, prescribedRepsHigh: null })), 40));
check("work per set is capped at 75 s", workSecondsPerSet(ex({ id: 1, prescribedRepsLow: 30, prescribedRepsHigh: 40 })) === 75);
check("one-side-at-a-time lifts take twice as long per set",
  near(workSecondsPerSet(ex({ id: 1, notes: "Coach reps: 12-12-10 each leg." })), 2 * workSecondsPerSet(one)));
check("holds read reps as seconds, per side doubled",
  near(workSecondsPerSet(ex({ id: 1, prescribedRepsLow: 20, prescribedRepsHigh: 40, notes: "Reps = seconds per side." })), 60));
check("superset partners share one rest", restSecondsFor(ex({ id: 1, notes: "Superset with front raises." })) === 37.5);
check("a superset pair is quicker than the same two lifts done straight",
  estimateWorkout([ex({ id: 1, notes: "Superset with B." }), ex({ id: 2, notes: "Superset with A." })]).totalMin < estimateWorkout([ex({ id: 1 }), ex({ id: 2 })]).totalMin);
check("a main lift carries 3 min of warm-up", near(estimateWorkout([ex({ id: 1, isMainLift: true })]).totalMin - (4 * 43 + 3 * 120 + 90) / 60, 3));

console.log("\n[2] cardio");
const cardio = ex({ id: 9, name: "Cardio", muscleGroup: "cardio", category: "cardio", prescribedSets: 1, prescribedRepsLow: 30, prescribedRepsHigh: 30 });
const both = estimateWorkout([one, cardio]);
check("cardio line counts its minutes, not sets", both.cardioMin === 30 && both.sets === 4);
check("total = lifting + cardio", near(both.totalMin, both.liftingMin + both.cardioMin));

console.log("\n[3] time left in an open session");
check("nothing logged: time left = whole session", near(both.remainingMin, both.totalMin));
let prev = both.remainingMin, monotone = true;
for (let n = 1; n <= 4; n++) { const r = estimateWorkout([one, cardio], { 1: n }).remainingMin; if (!(r < prev)) monotone = false; prev = r; }
check("each logged set brings time left down", monotone);
check("lifts done, cardio not: exactly the cardio is left", near(estimateWorkout([one, cardio], { 1: 4 }).remainingMin, 30));
check("everything logged: nothing left", estimateWorkout([one, cardio], { 1: 4, 9: 1 }).remainingMin === 0);
check("extra sets beyond the plan never make time left negative", estimateWorkout([one], { 1: 9 }).remainingMin === 0);
check("the whole-session estimate does not move as sets are logged", near(estimateWorkout([one, cardio], { 1: 2 }).totalMin, both.totalMin));

console.log("\n[4] display");
check("rounded to 5 minutes", formatAbout(112) === "1h 50m" && formatAbout(113) === "1h 55m" && formatAbout(58) === "1h" && formatAbout(42) === "40 min");
check("never shows 0 for something that takes time", formatAbout(1) === "5 min" && formatAbout(0) === "0 min");

console.log("\n[5] the coach plan's days come out as sensible session lengths");
for (const v of ["coach", "coach_recovery"] as const) {
  const all = [...loadCoachProgram(v), ...loadCoachAdditions(v)];
  const mins = COACH_DAY_KEYS.map((d) => estimateWorkout(all.filter((e) => e.day === d).map((e, i) => ({
    id: i, name: e.name, muscleGroup: e.muscle, prescribedSets: e.sets, isMainLift: e.main, notes: e.notes,
    prescribedRepsLow: e.repsNull ? null : e.repsLo, prescribedRepsHigh: e.repsNull ? null : e.repsHi,
  }))).totalMin);
  console.log(`     ${v}: ${COACH_DAY_KEYS.map((d, i) => `${d} ${formatAbout(mins[i])}`).join(" · ")}`);
  check(`${v}: every day is between 1h and 2h 30m`, mins.every((m) => m >= 60 && m <= 150), mins.map((m) => m.toFixed(0)).join(","));
  check(`${v}: Day 2 (most sets) is the longest and Day 6 the shortest`, Math.max(...mins) === mins[1] && Math.min(...mins) === mins[5]);
}

console.log(failures === 0 ? "\nALL DURATION CHECKS PASS\n" : `\n${failures} DURATION CHECK(S) FAILED\n`);
if (failures > 0) process.exit(1);
