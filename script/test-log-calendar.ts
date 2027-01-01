/**
 * Guards for the Daily Log month calendar (client/src/lib/logCalendar.ts).
 * Run: npm test
 *
 * The calendar ticks a day only when it has a morning weight, calories AND a
 * weight training session, unless the day is a rest day. Device sync inserts
 * daily_logs rows by itself, so a row existing must never be enough to show a
 * day as logged.
 */
import {
  logStatus, dayStatus, missingParts, isRestDay, statusByDate, monthGrid, monthKeyOf, shiftMonth, daysInMonth,
  currentStreak, monthSummary, WEEKDAY_LABELS,
} from "../client/src/lib/logCalendar";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
const row = (date: string, morningWeight: number | null, kcal: number | null, rest?: boolean | null) =>
  ({ date, morningWeight, kcal, rest });

console.log("Log status");
check("no row is none", logStatus(undefined) === "none");
check("weight + calories is logged", logStatus(row("2026-12-01", 201.4, 2300)) === "logged");
check("device-only row (no weight, no calories) is partial", logStatus(row("2026-12-01", null, null)) === "partial");
check("weight without calories is partial", logStatus(row("2026-12-01", 201.4, null)) === "partial");
check("calories without weight is partial", logStatus(row("2026-12-01", null, 2300)) === "partial");
check("0 kcal still counts as entered", logStatus(row("2026-12-01", 201.4, 0)) === "logged");

console.log("Day complete: training");
// 2026-12-01 is a Tuesday (training day), 2026-12-02 a Wednesday and 2026-12-06 a Sunday (plan rest days).
const TUE = "2026-12-01", WED = "2026-12-02", SUN = "2026-12-06";
check("training day, numbers in, no session: partial", dayStatus(row(TUE, 201.4, 2300, false), TUE, false) === "partial");
check("training day, numbers in, session logged: complete", dayStatus(row(TUE, 201.4, 2300, false), TUE, true) === "logged");
check("rest day, numbers in, no session: complete", dayStatus(row(TUE, 201.4, 2300, true), TUE, false) === "logged");
check("rest day with a session anyway: complete", dayStatus(row(TUE, 201.4, 2300, true), TUE, true) === "logged");
check("session logged but calories missing: partial", dayStatus(row(TUE, 201.4, null, false), TUE, true) === "partial");
check("rest day but weight missing: partial", dayStatus(row(TUE, null, 2300, true), TUE, false) === "partial");
check("session with no daily-log row: partial", dayStatus(undefined, TUE, true) === "partial");
check("nothing at all: none", dayStatus(undefined, TUE, false) === "none");
check("the saved switch beats the calendar: Wednesday marked training needs a session",
  dayStatus(row(WED, 201.4, 2300, false), WED, false) === "partial");
check("no saved switch (device-only row): Wednesday is a rest day", dayStatus(row(WED, 201.4, 2300, null), WED, false) === "logged");
check("no saved switch: Sunday is a rest day", dayStatus(row(SUN, 201.4, 2300), SUN, false) === "logged");
check("no saved switch: Tuesday is a training day", dayStatus(row(TUE, 201.4, 2300, null), TUE, false) === "partial");
check("isRestDay follows the saved switch", isRestDay(row(TUE, null, null, true), TUE) && !isRestDay(row(SUN, null, null, false), SUN));
check("isRestDay falls back to Wed/Sun", isRestDay(undefined, WED) && isRestDay(undefined, SUN) && !isRestDay(undefined, TUE));
check("missing parts listed in order",
  missingParts(row(TUE, null, null, false), TUE, false).join() === "weight,calories,workout");
check("only the session missing", missingParts(row(TUE, 201.4, 2300, false), TUE, false).join() === "workout");
check("rest day never lists the session", missingParts(row(TUE, null, 2300, true), TUE, false).join() === "weight");
check("nothing missing once complete", missingParts(row(TUE, 201.4, 2300, false), TUE, true).length === 0);
const st = statusByDate(
  [row("2026-12-01", 201, 2300, false), row("2026-12-03", 201, 2300, false), row("2026-12-04", 201, 2300, true)],
  new Set(["2026-12-01", "2026-12-05"]),
);
check("statusByDate: trained training day is complete", st.get("2026-12-01") === "logged");
check("statusByDate: untrained training day is partial", st.get("2026-12-03") === "partial");
check("statusByDate: rest day is complete", st.get("2026-12-04") === "logged");
check("statusByDate: session without a row shows as partial", st.get("2026-12-05") === "partial");
check("statusByDate: untouched day is absent", !st.has("2026-12-02"));
check("weekly-review count still ignores training", logStatus(row(TUE, 201.4, 2300, false)) === "logged");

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
// Every day here is a training day with a session logged, so only the numbers vary.
const streakRows = [
  row("2026-12-20", 203, 2300, false),
  row("2026-12-22", 202.6, 2300, false),
  row("2026-12-23", 202.4, 2300, false),
  row("2026-12-24", 202.1, 2300, false),
  row("2026-12-25", null, null),   // device-only
  row("2026-12-26", 201.8, 2300, false),
  row("2026-12-27", 201.5, 2300, false),
];
const allTrained = new Set(streakRows.map(r => r.date));
const s = statusByDate(streakRows, allTrained);
check("streak counts back from today", currentStreak(s, "2026-12-27") === 2);
check("a partial day breaks the streak", currentStreak(s, "2026-12-24") === 3);
check("today not logged yet: streak runs to yesterday", currentStreak(s, "2026-12-28") === 2);
check("two days missed: streak is 0", currentStreak(s, "2026-12-29") === 0);
check("a gap day breaks the streak", currentStreak(s, "2026-12-22") === 1);
check("no logs: streak is 0", currentStreak(new Map(), "2026-12-27") === 0);
const skipped = new Set(allTrained); skipped.delete("2026-12-26");
check("a training day with no session breaks the streak", currentStreak(statusByDate(streakRows, skipped), "2026-12-27") === 1);
const restRows = streakRows.map(r => r.date === "2026-12-26" ? { ...r, rest: true } : r);
check("a rest day with no session keeps the streak", currentStreak(statusByDate(restRows, skipped), "2026-12-27") === 2);

console.log("Month summary");
const sum = monthSummary(s, "2026-12", "2026-12-27");
check("logged days counted", sum.logged === 6, String(sum.logged));
check("partial days counted", sum.partial === 1, String(sum.partial));
const sumSkipped = monthSummary(statusByDate(streakRows, skipped), "2026-12", "2026-12-27");
check("an untrained training day moves from complete to partial", sumSkipped.logged === 5 && sumSkipped.partial === 2,
  `${sumSkipped.logged}/${sumSkipped.partial}`);
check("elapsed runs from the first entry to today", sum.elapsed === 8, String(sum.elapsed)); // 20th..27th
const early = statusByDate([row("2026-11-10", 205, 2300, true), ...[...s.keys()].map(d => row(d, 200, 2300, true))]);
check("earlier first entry: elapsed runs from the 1st", monthSummary(early, "2026-12", "2026-12-27").elapsed === 27);
check("a finished month counts all its days", monthSummary(early, "2026-11", "2026-12-27").elapsed === 21); // 10th..30th
check("a future month has nothing to log", monthSummary(early, "2027-01", "2026-12-27").elapsed === 0);
check("a month before the first entry has nothing to log", monthSummary(early, "2026-10", "2026-12-27").elapsed === 0);
check("no logs at all: nothing elapsed", monthSummary(new Map(), "2026-12", "2026-12-27").elapsed === 0);

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll log calendar checks passed");
