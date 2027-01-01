/**
 * Guards for kg/lb switching on the workout tracker. Run: npm test
 *
 * Weights are stored in lb and shown in the chosen unit. These checks pin the
 * rule that switching units changes how a weight is SHOWN, never the weight:
 * 135 typed in lb once became 135 kg (297.6 lb) when the unit was switched.
 */
import {
  lbToKg, kgToLb, displayWeight, parseDisplayWeight, otherUnitWeight,
  plateMathLb, plateMathKg, snapToLoad, prefillWeight, plateMathFor, convertDraftWeight, trimWeight, textInUnit, wholeOrNull, plateRoundLb, plateRoundKg } from "../client/src/components/workout/units";
import { relabelWeightLb, numberInUnit } from "../shared/units";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) < tol;

console.log("Conversion");
check("1 kg = 2.20462 lb", near(kgToLb(1), 2.20462262185));
check("100 kg = 220.46 lb", near(kgToLb(100), 220.462262185));
check("225 lb = 102.06 kg", near(lbToKg(225), 102.058283, 1e-5));
for (const kg of [1.25, 20, 22.5, 60, 61.25, 100, 142.5, 200]) {
  check(`${kg} kg survives kg → lb → kg`, near(lbToKg(kgToLb(kg)), kg, 1e-9));
}
for (const lb of [2.5, 45, 135, 137.5, 225, 315, 405]) {
  check(`${lb} lb survives lb → kg → lb`, near(kgToLb(lbToKg(lb)), lb, 1e-9));
}

console.log("Showing a stored weight");
check("135 lb shows as 135 in lb", displayWeight(135, "lb") === "135");
check("135 lb shows as 61.2 in kg", displayWeight(135, "kg") === "61.2");
check("60 kg logged shows as 60.0 in kg", displayWeight(parseDisplayWeight("60", "kg"), "kg") === "60.0");
check("60 kg logged shows as 132.3 in lb", displayWeight(parseDisplayWeight("60", "kg"), "lb") === "132.3");
check("22.5 kg → 49.6 lb beside it", otherUnitWeight(parseDisplayWeight("22.5", "kg"), "kg") === "49.6 lb");
check("135 lb → 61.2 kg beside it", otherUnitWeight(135, "lb") === "61.2 kg");
check("blank stays blank", parseDisplayWeight("", "kg") === null && displayWeight(null, "kg") === "—");

console.log("Switching units with a weight typed in the box");
{
  const toKg = convertDraftWeight("135", "lb", "kg");
  check("135 lb typed, switch to kg → box reads 61.2", toKg.text === "61.2", toKg.text);
  check("…and still saves as 135 lb, not 135 kg", toKg.lb === 135, String(toKg.lb));
  const back = convertDraftWeight(toKg.text, "kg", "lb", toKg.lb);
  check("switch back → box reads 135 again", back.text === "135" && back.lb === 135, back.text);
  const toLb = convertDraftWeight("60", "kg", "lb");
  check("60 kg typed, switch to lb → box reads 132.3", toLb.text === "132.3", toLb.text);
  check("…and still saves as exactly 60 kg", near(lbToKg(toLb.lb!), 60, 1e-9));
  let d = { text: "102.5", lb: null as number | null }, u: "kg" | "lb" = "kg";
  for (let i = 0; i < 10; i++) { const n = u === "kg" ? "lb" : "kg"; d = convertDraftWeight(d.text, u, n, d.lb); u = n; }
  check("ten switches in a row do not drift", d.text === "102.5" && near(lbToKg(d.lb!), 102.5, 1e-9), d.text);
  const junk = convertDraftWeight("abc", "lb", "kg");
  check("unreadable text is left alone", junk.text === "abc" && junk.lb === null);
}

console.log("Suggested / prescribed weights");
check("135 lb barbell in lb → 135", prefillWeight(135, "lb", "barbell") === "135");
check("135 lb barbell in kg → 60 (loadable), not 61.25", prefillWeight(135, "kg", "barbell") === "60", prefillWeight(135, "kg", "barbell"));
check("225 lb barbell in kg → 102.5", prefillWeight(225, "kg", "barbell") === "102.5");
check("60 kg barbell in kg → 60", prefillWeight(kgToLb(60), "kg", "barbell") === "60");
check("61.25 kg logged in kg comes back as 61.25", prefillWeight(kgToLb(61.25), "kg", "barbell") === "61.25");
check("137.5 lb logged in lb comes back as 137.5", prefillWeight(137.5, "lb", "barbell") === "137.5");
check("60 kg barbell in lb → 130 (loadable)", prefillWeight(kgToLb(60), "lb", "barbell") === "130", prefillWeight(kgToLb(60), "lb", "barbell"));
check("132 lb (non-barbell) → 132.5, not 133", prefillWeight(132, "lb", "dumbbell") === "132.5", prefillWeight(132, "lb", "dumbbell"));
check("37 lb (non-barbell) → 37.5, not 38", prefillWeight(37, "lb", "machine") === "37.5", prefillWeight(37, "lb", "machine"));
check("50 lb dumbbell in kg → 22.5", prefillWeight(50, "kg", "dumbbell") === "22.5");
check("no padded zeros", trimWeight(60) === "60" && trimWeight(62.5) === "62.5" && trimWeight(61.25) === "61.25");
check("nothing to prefill → blank", prefillWeight(null, "kg") === "");

console.log("Plate maths matches the weight shown");
for (const lb of [95, 135, 140, 185, 225, 275, 315, 405]) {
  for (const unit of ["lb", "kg"] as const) {
    const shown = snapToLoad(lb, unit, "barbell");
    const plates = plateMathFor(lb, unit, "barbell");
    const perSide = plates === "bar only" ? 0 : plates.split("+").reduce((s, p) => s + parseFloat(p), 0);
    const bar = unit === "lb" ? 45 : 20;
    check(`${lb} lb barbell in ${unit}: ${shown} = bar + 2×(${plates})`, !plates.includes("off") && near(bar + 2 * perSide, shown), plates);
  }
}
check("135 lb = 45 a side", plateMathLb(135) === "45");
check("100 kg = 25+15 a side", plateMathKg(100) === "25+15");
check("60 kg logged → 20 a side in kg", plateMathKg(lbToKg(kgToLb(60))) === "20");

console.log("Suggestion wording");
check("lb wording untouched in lb", textInUnit("Add +5 lb → 140 lb.", "lb") === "Add +5 lb → 140 lb.");
check("lb wording converted in kg", textInUnit("Add +5 lb → 140 lb.", "kg") === "Add +2.3 kg → 63.5 kg.", textInUnit("Add +5 lb → 140 lb.", "kg"));
check("non-weights left alone", textInUnit("Avg RPE 8.5, 10 of 8-12 reps at 137.5 lb", "kg") === "Avg RPE 8.5, 10 of 8-12 reps at 62.4 kg");

console.log("Whole-number boxes (caffeine, duration)");
check("0 is kept as 0, not blank", wholeOrNull("0") === 0);
check("200 → 200", wholeOrNull("200") === 200);
check("blank → nothing saved", wholeOrNull("") === null);
check("unreadable or negative → nothing saved", wholeOrNull("abc") === null && wholeOrNull("-5") === null);

console.log("Keep the number, change the unit (sets typed under the wrong unit)");
check("100 logged as lb, meant as kg: becomes 100 kg", near(relabelWeightLb(100, "lb", "kg"), kgToLb(100)));
check("and it shows as 100.0 in kg", displayWeight(relabelWeightLb(100, "lb", "kg"), "kg") === "100.0");
check("100 logged as kg, meant as lb: becomes 100 lb", near(relabelWeightLb(kgToLb(100), "kg", "lb"), 100));
check("it is not a conversion: 100 lb does not become 45.4 kg", !near(relabelWeightLb(100, "lb", "kg"), 100));
check("there and back returns the original weight", near(relabelWeightLb(relabelWeightLb(137.5, "lb", "kg"), "kg", "lb"), 137.5));
check("a quarter-kilo number survives: 61.25 kg to 61.25 lb", near(relabelWeightLb(kgToLb(61.25), "kg", "lb"), 61.25));
check("bodyweight (0) stays 0", relabelWeightLb(0, "lb", "kg") === 0);
check("same unit changes nothing", relabelWeightLb(135, "lb", "lb") === 135);
check("the number read back is clean after a round trip", numberInUnit(kgToLb(102.5), "kg") === 102.5);

console.log("Plate calculator rounds to what the plates can make");
check("227 lb → 225", plateRoundLb(227) === 225);
check("228 lb → 230", plateRoundLb(228) === 230);
check("101 kg → 100", plateRoundKg(101) === 100);
check("101.5 kg → 102.5", plateRoundKg(101.5) === 102.5);

if (failures) { console.log(`\n${failures} UNIT CHECK(S) FAILED`); process.exit(1); }
console.log("\nALL UNIT CHECKS PASS");
