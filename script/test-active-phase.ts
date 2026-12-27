/** Guards for which training phase is live, and which phases put progression on hold. Run: npm test */
import { isDeficitPhase, overrideUntil, resolvePhase, scheduledPhase } from "../shared/activePhase";
import { PHASE_SCHEDULE, addDaysISO, weekEndDate, weekStartDate } from "../shared/phaseSchedule";
import { PHASES } from "../client/src/lib/planData";

let failures = 0;
function check(name: string, cond: boolean) { console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; }
const START = "2026-06-01";
const phases = PHASE_SCHEDULE.map((p, i) => ({ id: i + 1, name: p.name, startDate: weekStartDate(START, p.weekStart), endDate: weekEndDate(START, p.weekEnd) }));
const nameOn = (d: string) => scheduledPhase(phases, d)?.name;

check("every day of the plan lands in the phase its dates say", phases.every(p => nameOn(p.startDate) === p.name && nameOn(p.endDate) === p.name));
check("the phase changes the day after the last one ends", nameOn(addDaysISO(phases[5].endDate, 1)) === "Diet break");
check("before the start: first phase; after the end: last phase", nameOn("2026-01-01") === "M0 discovery" && nameOn("2030-01-01") === "Gate C3");
const gappy = [{ id: 1, startDate: "2026-01-01", endDate: "2026-01-31" }, { id: 2, startDate: "2026-03-01", endDate: "2026-03-31" }];
check("a gap keeps the phase that just ended", scheduledPhase(gappy, "2026-02-10")?.id === 1);

const today = "2026-12-27"; // Cut C
const pick = { phaseId: 1, until: overrideUntil(phases, today) };
check("a manual pick lasts until the next scheduled phase", pick.until === phases[6].startDate);
check("the pick applies today", resolvePhase(phases, today, pick).active?.id === 1 && resolvePhase(phases, today, pick).manual);
check("the pick still applies the day before", resolvePhase(phases, addDaysISO(pick.until, -1), pick).active?.id === 1);
check("the calendar takes over on the day", resolvePhase(phases, pick.until, pick).active?.name === "Diet break" && !resolvePhase(phases, pick.until, pick).manual);
check("picking the scheduled phase is not an override", !resolvePhase(phases, today, { ...pick, phaseId: 6 }).manual);
check("a pick that no longer exists is ignored", resolvePhase(phases, today, { ...pick, phaseId: 99 }).active?.name === "Cut C");
check("deficit phases match the plan's cut phases", PHASES.every(p => isDeficitPhase(p.name) === (p.type === "cut" || p.type === "deep_cut")));

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll active phase checks passed");
