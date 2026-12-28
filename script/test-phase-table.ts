/** Guards for the one phase table: it must carry every figure the tables it replaced did. Run: npm test */
import { phaseRows } from "../client/src/lib/phaseTable";
import { BASELINE, CUT_ARC_END_WEEK, DEXA_MILESTONES, PHASES, ffmiFromFfm, projectedWeight } from "../client/src/lib/planData";
import { PROTOCOL_TABLES } from "../client/src/lib/protocolTables";
import { PHASE_SCHEDULE } from "../shared/phaseSchedule";

let failures = 0;
function check(name: string, cond: boolean) { console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; }
const v1 = phaseRows("v1"), v2 = phaseRows("v2");
const all = (f: (r: (typeof v1)[number], i: number) => boolean) => v1.length === 18 && v1.every(f);

check("same phases, order and weeks as the schedule", all((r, i) => r.name === PHASE_SCHEDULE[i].name && r.weekStart === PHASE_SCHEDULE[i].weekStart && r.weekEnd === PHASE_SCHEDULE[i].weekEnd && r.weeks === r.weekEnd - r.weekStart + 1));
check("calories, TDEE, protein, pace and day mix match the plan", all((r, i) => { const p = PHASES[i]; return r.kcal === p.kcal && r.tdee === p.tdee && r.protein === p.protein && r.pace === p.paceLbWk && r.dayStructure === p.dayStructure; }));
check("deficit agrees with TDEE minus calories, and with the plan's percentage", all((r, i) => r.deficit === r.tdee - r.kcal && Math.abs(r.deficitPct - PHASES[i].deficitPct!) < 0.06));
check("end weight, body fat, lean mass and FFMI match the plan", all((r, i) => { const p = PHASES[i], f = ffmiFromFfm(p.endFfmLb); return r.endLb === p.endLb && r.endLb === projectedWeight(r.weekEnd) && r.endBf === p.endBfPct && r.endFfm === p.endFfmLb && r.ffmiRaw === f.raw && r.ffmiAdj === f.adjusted; }));
for (const [id, rows] of [["v1", v1], ["v2", v2]] as const) {
  check(`${id}: each phase starts where the last one ended, from the baseline`, rows.every((r, i) => i === 0 ? r.startLb === BASELINE.weightLb && r.startBf === DEXA_MILESTONES[0].bf : r.startLb === rows[i - 1].endLb && r.startBf === rows[i - 1].endBf));
  const e = PROTOCOL_TABLES.versions.find(v => v.id === id)!.endpoint, last = rows[17];
  check(`${id}: last row is the stated end point`, last.endLb === e.lb && last.endBf === e.bf && last.endFfm === e.ffm && last.weekEnd === e.weeks);
}
check("grouped as the cut arc then three cycles", [...new Set(v1.map(r => r.group))].join() === "Cut arc,Cycle 1,Cycle 2,Cycle 3" && v1.filter(r => r.group === "Cut arc").at(-1)!.weekEnd === CUT_ARC_END_WEEK);
check("v2 claims no protein, age or day mix", v2.every(r => r.protein === null && r.age === null && r.dayStructure === null));

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll phase table checks passed");
