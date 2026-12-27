/** Guards for week numbers when the program start date moves. Run: npm test */
import { moveReviewWeek, moveScanWeek, weekAndPhase, addDaysISO } from "../shared/phaseSchedule";
import { programWeek } from "../client/src/lib/progress";

let failures = 0;
function check(name: string, cond: boolean) { console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; }
const A = "2026-06-01", B = "2026-06-08";

check("server and client agree on the week for 3 years of days", Array.from({ length: 1100 }, (_, i) => addDaysISO("2026-05-01", i)).every(d => weekAndPhase(d, A).week === programWeek(d, A)));
check("phase follows the week", weekAndPhase("2026-12-27", A).phase === "Cut C" && weekAndPhase("2026-12-27", B).phase === "Gate 2" && weekAndPhase("2026-05-01", A).phase === null);
check("a review moves with its days", moveReviewWeek(30, A, B) === 29 && moveReviewWeek(29, B, A) === 30);
check("a shift under half a week keeps the number, over half moves it", moveReviewWeek(30, A, "2026-06-04") === 30 && moveReviewWeek(30, A, "2026-06-05") === 29);
for (const s of ["2026-06-03", "2026-06-06", "2027-01-04", "2026-03-02"]) check(`no two reviews collide moving to ${s}`, new Set(Array.from({ length: 156 }, (_, i) => moveReviewWeek(i + 1, A, s))).size === 156);
check("a scan moves with its date", moveScanWeek(30, "2026-12-27", A, B) === 29);
check("a scan a day after its milestone week keeps that milestone", moveScanWeek(29, "2026-12-21", A, B) === 28);
check("a scan with an unrelated week is put right from its date", moveScanWeek(0, "2026-12-27", A, B) === 29);
check("the baseline scan stays week 0", moveScanWeek(0, "2026-05-26", A, B) === 0 && moveScanWeek(0, "2026-06-01", A, A) === 0);

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll week number checks passed");
