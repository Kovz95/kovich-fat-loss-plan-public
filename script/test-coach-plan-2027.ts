// Guards for the coach's 2027 meal plan (client/src/lib/coachPlan2027.ts).
// The expectations below are the sheet's meal tables entered a second time, so a
// slip in the data file shows up here -- with the user's two swaps applied:
// "lean protein" -> lean minced beef (5% fat), and 1/2 tbsp honey -> 3 tbsp
// jasmine rice. Everything else is the sheet's own wording.
// Run: npx tsx script/test-coach-plan-2027.ts   (part of `npm test`)
import { COACH_2027, FOOD_LISTS_2027, dayTotals, mealTotals, weeklyAverage, amountText, foodText } from "../client/src/lib/coachPlan2027";

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => { if (!ok) { failures++; console.log(`FAIL ${name}${detail ? `: ${detail}` : ""}`); } };
const line = (day: "train" | "rest", meal: string) =>
  COACH_2027.find(d => d.id === day)!.meals.find(m => m.name === meal)?.items.map(i => `${amountText(i, "imperial")} ${foodText(i)}`.toLowerCase()).join(" + ") ?? "(missing)";

const SHEET: Record<"train" | "rest", Record<string, string>> = {
  train: {
    "Meal 1": "5 oz lean minced beef (5% fat) + 1 cup carb of your choice + 3 tbsp jasmine rice + 1 medjool date + 1 golden kiwi + 140 ml organic beef broth + 1 tbsp coconut oil",
    "Meal 2": "6 oz chicken breast + ⅓ cup jasmine rice + 3 oz vegetables",
    "Meal 3": "6 oz lean minced beef (5% fat) + ½ cup jasmine rice + 1 golden kiwi + 4 oz vegetables + 1 serving of fat",
    "Pre-workout": "3½ oz chicken breast + 150 g greek yogurt + 1 cup jasmine rice + 3 tbsp jasmine rice + 2 oz vegetables + 16 g peanut butter",
    "Post-workout": "2 scoops iso protein + 1 cup carb of your choice",
    "Snacks": "100 g berries + 10 walnuts",
  },
  rest: {
    "Meal 1": "5 oz lean minced beef (5% fat) + ¾ cup carb of your choice + 3 tbsp jasmine rice + 1 medjool date + 1 golden kiwi + 140 ml organic beef broth + 1 tbsp coconut oil",
    "Meal 2": "6 oz chicken breast + ½ cup jasmine rice + 3 oz vegetables",
    "Meal 3": "6 oz lean minced beef (5% fat) + ½ cup jasmine rice + 4 oz vegetables",
    "Meal 4": "4 oz beef liver + ½ cup carb of your choice + 2 oz vegetables + 1 serving of fat",
    "Meal 5": "1 scoop protein powder + 150 g greek yogurt + ½ cup carb of your choice + 1 golden kiwi + 1 serving of fat",
  },
};
for (const id of ["train", "rest"] as const) {
  const day = COACH_2027.find(d => d.id === id)!;
  check(`${id}: meals in sheet order`, day.meals.map(m => m.name).join("|") === Object.keys(SHEET[id]).join("|"), day.meals.map(m => m.name).join("|"));
  for (const [meal, want] of Object.entries(SHEET[id])) check(`${id} ${meal}`, line(id, meal) === want, line(id, meal));
}
// The two swaps: no honey and no open "lean protein" line is left, every swapped
// line names what the coach wrote, and nothing else carries a "coach:" note.
const allItems = COACH_2027.flatMap(d => d.meals.flatMap(m => m.items.map(i => ({ day: d.id, meal: m.name, i }))));
check("no honey left anywhere", !allItems.some(x => /honey/i.test(x.i.food)));
check("no open lean-protein choice left", !allItems.some(x => /^lean protein$/i.test(x.i.food)));
const swapped = allItems.filter(x => /coach:/.test(x.i.note ?? ""));
check("swapped lines: mince x2 per day, rice-for-honey x2 on training days and x1 on the rest day",
  swapped.map(x => `${x.day} ${x.meal} ${x.i.food}`).join(" | ") === [
    "train Meal 1 Lean minced beef (5% fat)", "train Meal 1 Jasmine rice", "train Meal 3 Lean minced beef (5% fat)", "train Pre-workout Jasmine rice",
    "rest Meal 1 Lean minced beef (5% fat)", "rest Meal 1 Jasmine rice", "rest Meal 3 Lean minced beef (5% fat)",
  ].join(" | "), swapped.map(x => `${x.day} ${x.meal} ${x.i.food}`).join(" | "));
check("mince lines say the coach wrote lean protein", swapped.filter(x => /mince/i.test(x.i.food)).every(x => /coach: lean protein/.test(x.i.note!)));
check("rice-for-honey lines say the coach wrote ½ tbsp honey", swapped.filter(x => /rice/i.test(x.i.food)).every(x => /coach: ½ tbsp honey/.test(x.i.note!)));
const riceSwap = swapped.find(x => /rice/i.test(x.i.food))!.i;
check("3 tbsp rice carries the honey's carbs (about 8.5 g)", Math.abs(riceSwap.per.c * riceSwap.qty - 8.6) < 0.5, String(riceSwap.per.c * riceSwap.qty));
check("3 tbsp rice is about 30 g cooked", amountText(riceSwap, "metric") === "30 g");

check("six training days and one rest day", COACH_2027.find(d => d.id === "train")!.perWeek === 6 && COACH_2027.find(d => d.id === "rest")!.perWeek === 1);

// Food lists: 13 proteins, carbs and vegetables, 12 fat servings, as on the sheet.
check("food list sizes", FOOD_LISTS_2027.protein.length === 13 && FOOD_LISTS_2027.carbs.length === 13 && FOOD_LISTS_2027.veg.length === 13 && FOOD_LISTS_2027.fats.length === 12);
check("fat servings as written", ["Macadamia nuts|18 pieces", "Peanuts|26 pieces", "Almonds|24 pieces", "Raw avocado|3 oz", "Natural peanut butter|1.5 tbsp (24 g)", "Olive oil|1 tbsp"]
  .every(x => FOOD_LISTS_2027.fats.some(f => `${f.source}|${f.imperial}` === x)));

// Units: metric shows no oz / cups / tbsp / scoops, and every weighed food is in grams or ml.
for (const d of COACH_2027) for (const m of d.meals) for (const i of m.items) {
  const met = amountText(i, "metric");
  check(`metric text for ${i.food}`, !/\b(oz|cups?|tbsp|scoops?)\b/.test(met) && (["whole", "pieces", "serving"].includes(i.unit) || /\d (g|ml)\b/.test(met)), met);
}

// Estimates: internally consistent and in a plausible range (they are estimates, so only sanity is checked).
for (const d of COACH_2027) for (const w of ["cooked", "raw"] as const) {
  const t = dayTotals(d, w);
  const sum = d.meals.reduce((a, m) => a + mealTotals(m, w).kcal, 0);
  check(`${d.id} ${w}: day = sum of meals`, Math.abs(sum - t.kcal) < 1e-6);
  check(`${d.id} ${w}: kcal = 4P + 4C + 9F`, Math.abs(t.kcal - (4 * t.p + 4 * t.c + 9 * t.f)) < 1e-6);
  console.log(`coach 2027 ${d.id} (${w}): ${Math.round(t.kcal)} kcal · P ${Math.round(t.p)} · C ${Math.round(t.c)} · F ${Math.round(t.f)}`);
}
const tr = dayTotals(COACH_2027[0]), re = dayTotals(COACH_2027[1]), avg = weeklyAverage();
check("training day is 2,600 to 3,200 kcal (cooked)", tr.kcal > 2600 && tr.kcal < 3200, String(Math.round(tr.kcal)));
check("rest day is 2,100 to 2,800 kcal and below the training day", re.kcal > 2100 && re.kcal < 2800 && re.kcal < tr.kcal, String(Math.round(re.kcal)));
check("rest day has fewer carbs than a training day", re.c < tr.c);
check("weekly average = (6 x train + rest) / 7", Math.abs(avg.kcal - (6 * tr.kcal + re.kcal) / 7) < 1e-6);
check("weighing meat raw lowers protein, not carbs", dayTotals(COACH_2027[0], "raw").p < tr.p && Math.abs(dayTotals(COACH_2027[0], "raw").c - tr.c) < 1);

console.log(failures ? `\n${failures} FAILURE(S)` : "ALL COACH 2027 MEAL PLAN CHECKS PASS");
process.exit(failures ? 1 : 0);
