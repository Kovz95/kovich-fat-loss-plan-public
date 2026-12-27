/** Guards for the input limits shared by the forms and the server. Run: npm test */
import { dailyLogProblem, dexaProblem, findOutOfRange, isRealDate, rangeProblem } from "../shared/limits";

let failures = 0;
function check(name: string, cond: boolean) { console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; }
const T = "2026-12-27";
const day = { date: T, morningWeight: 198.2, kcal: 2300, energy: 7, sleepHours: 7.4 };

check("real dates only", isRealDate("2028-02-29") && !isRealDate("2026-02-31") && !isRealDate("2026-13-45") && !isRealDate("not-a-date") && !isRealDate(null));
check("a normal day passes", dailyLogProblem(day, T) === null);
check("a steps-only day passes", dailyLogProblem({ date: T, steps: 9000 }, T) === null);
check("a fasting day (0 kcal) passes", dailyLogProblem({ date: T, kcal: 0 }, T) === null);
for (const [k, v] of Object.entries({ morningWeight: -5, kcal: 50000, energy: 42, sleepHours: 30 })) check(`${k} = ${v} is refused`, dailyLogProblem({ ...day, [k]: v }, T) !== null);
check("a future day is refused", dailyLogProblem({ ...day, date: "2027-03-01" }, T) !== null);
check("a blank day is refused", dailyLogProblem({ date: T, rest: true, notes: null }, T) !== null);
check("a normal set passes", rangeProblem("set", { weightLb: 205, reps: 5, rpe: 8.5 }) === null);
check("bodyweight and missed sets pass", rangeProblem("set", { weightLb: 0, reps: 0, rpe: null }) === null);
for (const bad of [{ weightLb: -50 }, { weightLb: 99999 }, { reps: 500 }, { reps: 5.5 }, { rpe: 15 }, { weightLb: NaN }]) check(`set ${JSON.stringify(bad)} is refused`, rangeProblem("set", bad) !== null);
check("a normal scan passes", dexaProblem({ date: T, week: 0, weightLb: 205, bodyFatPct: 24, ffmLb: 155.8 }, T) === null);
check("150% body fat and week -5 are refused", dexaProblem({ bodyFatPct: 150 }, T) !== null && dexaProblem({ week: -5 }, T) !== null);
check("FFM above body weight is refused", dexaProblem({ weightLb: 180, ffmLb: 190 }, T) !== null);
const found = findOutOfRange({ dailyLogs: [day, { ...day, morningWeight: 19.8 }, { ...day, date: "2031-01-01" }], dexa: [], sessions: [{ date: T, energy: 99 }], sets: [{ sessionDate: T, exerciseName: "Bench", row: { weightLb: 2050 } }] }, T);
check("the review list finds exactly the bad entries", found.length === 4);

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll input limit checks passed");
