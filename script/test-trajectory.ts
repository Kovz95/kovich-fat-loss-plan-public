/** Guards for the Dashboard weight chart's maths. Run: npm test */
import { weeksSince, viewWindow, dateTicks, spreadLabels } from "../client/src/lib/trajectory";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
}
const START = "2026-07-20";
check("start date is week 0", weeksSince(START, START) === 0);
check("whole weeks across a clock change", weeksSince("2026-11-16", START) === 17);

const inside = (v: "now" | "cut" | "full", x: number, end: number) => { const [a, b] = viewWindow(v, x, end, 48, 154); return a <= x && x <= b && a >= 0 && b <= 154 && b > a; };
check("today is inside every view, all program long", Array.from({ length: 154 }, (_, i) => i).every(x => (["now", "cut", "full"] as const).every(v => inside(v, x, Math.min(154, x + 5)))));
check("now view ends with the phase", viewWindow("now", 29.9, 35, 48, 154)[1] === 35);
check("before the program starts the window is still valid", viewWindow("now", -3, 4, 48, 154)[0] === 0);

for (const w of [240, 600, 1000]) for (const win of [[0, 154], [0, 48], [20, 35]] as [number, number][]) {
  const t = dateTicks(win, START, w);
  const gaps = t.slice(1).map((k, i) => (k.x - t[i].x) * w / (win[1] - win[0]));
  check(`ticks fit: ${win.join("-")} at ${w}px`, t.length >= 2 && Math.min(...gaps) >= 50, `${t.length} ticks, min gap ${Math.min(...gaps).toFixed(0)}`);
}
const s = spreadLabels([100, 102, 101], 16, 0, 200);
check("labels are pushed apart in order", s[2] - s[0] >= 16 && s[1] - s[2] >= 16);
check("labels stay in range", spreadLabels([198, 199], 16, 0, 200).every(y => y <= 200));

if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll trajectory chart checks passed");
