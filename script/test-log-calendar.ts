/**
 * Guards for the Daily Log month calendar (client/src/lib/logCalendar.ts).
 * Run: npm test
 *
 * The calendar ticks a day only when it has BOTH a morning weight and
 * calories. Device sync inserts daily_logs rows by itself, so a row existing
 * must never be enough to show a day as logged.
 */
import {
  logStatus, statusByDate, monthGrid, monthKeyOf, shiftMonth, daysInMonth,
  currentStreak, monthSummary, WEEKDAY_LABELS,
} from "../client/src/lib/logCalendar";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
const row = (date: string, morningWeight: number | null, kcal: number | null) => ({ date, morningWeight, kcal });

console.log("Log status");
check("no row is none", logStatus(undefined) === "none");
check("weight + calories is logged", logStatus(row("2026-12-01", 201.4, 2300)) === "logged");
check("device-only row (no weight, no calories) is partial", logStatus(row("2026-12-01", null, null)) === "partial");
check("weight without calories is partial", logStatus(row("2026-12-01", 201.4, null)) === "partial");
check("calories without weight is partial", logStatus(row("2026-12-01", null, 2300)) === "partial");
check("0 kcal still counts as entered", logStatus(row("2026-12-01", 201.4, 0)) === "logged");

console.log("Month grid");
check("week starts Monday", WEEKDAY_LABELS[0] === "Mon" && WEEKDAY_LABELS[6] === "Sun");
const dec = monthGrid("2026-12"); // 1 Dec 2026 is a Tuesday
check("Dec 2026: every row has 7 cells", dec.every(r => r.length === 7));
check("Dec 2026: the 1st sits under Tue", dec[0][0] === null && dec[0][1] === "2026-12-01");
check("Dec 2026: 31 days, none repeated", new Set(dec.flat().filter(Boolean)).size === 31);
check("Dec 2026: the 27th is a Sunday", dec.find(r => r.includes("2026-12-27"))!.indexOf("2026-12-27") === 6);
check("Dec 2026: ends on the 31st", dec.flat().filter(Boolean).pop() === "2026-12-31");
const feb = monthGrid("2027-02"); // 1 Feb 2027 is a Monday, 28 days: exactly 4 rows
check("Feb 2027 fits 4 full rows", feb.length === 4 && feb[0][0] === "2027-02-01" && feb[3][6] === "2027-02-28");
const mar = monthGrid("2026-03"); // US clocks change 8 Mar 2026
check("Mar 2026 (DST change): 31 distinct days", new Set(mar.flat().filter(Boolean)).size === 31);
const nov = monthGrid("2026-11"); // 1 Nov 2026 is a Sunday: 6 rows, and clocks go back
check("Nov 2026: the 1st sits under Sun", nov[0][6] === "2026-11-01" && nov[0][5] === null);
check("Nov 2026: 30 distinct days over 6 rows", nov.length === 6 && new Set(nov.flat().filter(Boolean)).size === 30);
check("leap February has 29 days", daysInMonth("2028-02") === 29);

console.log("Month navigation");
check("month key of a date", monthKeyOf("2026-12-27") === "2026-12");
check("next month rolls the year", shiftMonth("2026-12", 1) === "2027-01");
check("previous month rolls the year", shiftMonth("2027-01", -1) === "2026-12");
check("12 months back", shiftMonth("2026-12", -12) === "2025-12");

console.log("Streak");
const s = statusByDate([
  row("2026-12-20", 203, 2300),
  row("2026-12-22", 202.6, 2300),
  row("2026-12-23", 202.4, 2300),
  row("2026-12-24", 202.1, 2300),
  row("2026-12-25", null, null),   // device-only
  row("2026-12-26", 201.8, 2300),
  row("2026-12-27", 201.5, 2300),
]);
check("streak counts back from today", currentStreak(s, "2026-12-27") === 2);
check("a partial day breaks the streak", currentStreak(s, "2026-12-24") === 3);
check("today not logged yet: streak runs to yesterday", currentStreak(s, "2026-12-28") === 2);
check("two days missed: streak is 0", currentStreak(s, "2026-12-29") === 0);
check("a gap day breaks the streak", currentStreak(s, "2026-12-22") === 1);
check("no logs: streak is 0", currentStreak(new Map(), "2026-12-27") === 0);

console.log("Month summary");
const sum = monthSummary(s, "2026-12", "2026-12-27");
check("logged days counted", sum.logged === 6, String(sum.logged));
check("partial days counted", sum.partial === 1, String(sum.partial));
check("elapsed runs from the first entry to today", sum.elapsed === 8, String(sum.elapsed)); // 20th..27th
const early = statusByDate([row("2026-11-10", 205, 2300), ...[...s.keys()].map(d => row(d, 200, 2300))]);
check("earlier first entry: elapsed runs from the 1st", monthSummary(early, "2026-12", "2026-12-27").elapsed === 27);
check("a finished month counts all its days", monthSummary(early, "2026-11", "2026-12-27").elapsed === 21); // 10th..30th
check("a future month has nothing to log", monthSummary(early, "2027-01", "2026-12-27").elapsed === 0);
check("a month before the first entry has nothing to log", monthSummary(early, "2026-10", "2026-12-27").elapsed === 0);
check("no logs at all: nothing elapsed", monthSummary(new Map(), "2026-12", "2026-12-27").elapsed === 0);

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll log calendar checks passed");
