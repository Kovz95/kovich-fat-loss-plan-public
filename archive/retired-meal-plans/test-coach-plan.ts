// Every phase/day-type: the coach's plan, rescaled, lands on the app's targets
// (within rounding to whole portions) and keeps the same meals and ingredients.
import { DAY_TYPES } from "../client/src/lib/planData";
import { scaleDay, templateFor, COACH_TEMPLATES, qtyText, noteText } from "../client/src/lib/coachPlan";

let failures = 0;
const verbose = process.argv.includes("--report");
const base = (id: "train" | "rest") => COACH_TEMPLATES.find(t => t.id === id)!;
for (const id of ["train", "rest"] as const) {
  for (const w of ["cooked", "raw"] as const) {
    const b = scaleDay(base(id), { kcal: 0, p: 0, c: 0, f: 0 }, { weighing: w, mode: "proportional" }).base;
    console.log(`coach ${id} (${w}): ${Math.round(b.kcal)} kcal · P ${Math.round(b.p)} · C ${Math.round(b.c)} · F ${Math.round(b.f)}`);
  }
}
for (const d of DAY_TYPES) {
  for (const w of ["cooked", "raw"] as const) {
    const t = templateFor(d.type);
    const r = scaleDay(t, { kcal: d.targetKcal, p: d.targetProtein, c: d.targetCarb, f: d.targetFat }, { weighing: w });
    const dp = r.totals.p - d.targetProtein, dc = r.totals.c - d.targetCarb, df = r.totals.f - d.targetFat, dk = r.totals.kcal - d.targetKcal;
    const ok = Math.abs(dp) <= 6 && Math.abs(dc) <= 10 && Math.abs(df) <= 5 && Math.abs(dk) <= 75;
    const same = r.meals.length === t.meals.length && r.meals.every((m, i) => m.items.length === t.meals[i].items.length && m.items.every((it, j) => it.food === t.meals[i].items[j].food && (it.qty > 0 || it.role === "fat")));
    if (!ok || !same) { failures++; console.log(`FAIL ${d.id} (${w}): ΔP ${dp.toFixed(1)} ΔC ${dc.toFixed(1)} ΔF ${df.toFixed(1)} Δkcal ${dk.toFixed(0)}${same ? "" : " · structure changed"}`); }
    else if (verbose && w === "cooked") console.log(`ok ${d.id}: ` + r.meals.map(m => `${m.name}: ${m.items.map(i => `${i.qty}${i.unit} ${i.food}`).join(", ")}`).join(" | "));
  }
}
// every amount switches with the Units toggle
for (const d of DAY_TYPES) {
  const r = scaleDay(templateFor(d.type), { kcal: d.targetKcal, p: d.targetProtein, c: d.targetCarb, f: d.targetFat });
  for (const m of r.meals) for (const i of m.items) for (const q of [i.qty, i.base]) {
    const met = qtyText(i, q, "metric") + " " + (noteText(i, "metric", q) ?? "");
    const imp = qtyText(i, q, "imperial") + " " + (noteText(i, "imperial", q) ?? "");
    if (i.unit !== "serving" && i.unit !== "whole" && !/\d g\b/.test(qtyText(i, q, "metric"))) { failures++; console.log(`FAIL metric not in grams: ${d.id} ${i.food} -> ${met}`); }
    if (/\b(oz|cups?|tbsp|scoops?)\b/.test(met)) { failures++; console.log(`FAIL metric shows imperial: ${d.id} ${i.food} -> ${met}`); }
    const impQty = qtyText(i, q, "imperial");
    if (i.unit === "g" ? !/\d g\b/.test(impQty) : /\d g\b/.test(imp)) { failures++; console.log(`FAIL imperial units: ${d.id} ${i.food} -> ${imp}`); }
  }
}
// proportional mode keeps the coach's ratios and hits calories
const cutA = DAY_TYPES.find(d => d.id === "cut-a-train")!;
const prop = scaleDay(templateFor("train"), { kcal: cutA.targetKcal, p: 0, c: 0, f: 0 }, { mode: "proportional" });
if (Math.abs(prop.totals.kcal - cutA.targetKcal) > 120) { failures++; console.log("FAIL proportional kcal", prop.totals.kcal); }
console.log(failures ? `\n${failures} FAILURE(S)` : "ALL COACH PLAN CHECKS PASS");
process.exit(failures ? 1 : 0);
