// Coach's 2027 meal plan ("Intro 2027" sheet): one training-day menu for
// Day 1 to Day 6 and one rest-day menu. Unlike coachPlan.ts (the earlier Cut 5
// plan, rescaled to each phase's targets) nothing here is scaled: amounts are
// the sheet's.
//
// TWO SWAPS ARE THE USER'S, NOT THE COACH'S, and each swapped line says so in
// its note ("coach: ..."):
//   "lean protein" (your choice)  -> lean minced beef, 5% fat, same weight
//   1/2 tbsp honey                -> 3 tbsp cooked jasmine rice (same carbs, about 8 g)
// Everything else is as written.
//
// The sheet gives no calories or macros. The numbers this file can produce are
// ESTIMATES from typical food values, and two lines on the sheet are open
// choices that had to be modelled as something:
//   "1 cup your choice"     -> cooked jasmine rice (the sheet: 1 cup is 42-47 g carbs)
//   "1 serving" of fat      -> the average of the sheet's fat list
// Pure data and functions, tested in script/test-coach-plan-2027.ts.

/** Grams of protein, carbohydrate and fat. */
export type Macros = { p: number; c: number; f: number };
/** Metric (g) or the coach's own units (oz, cups). */
export type Units = "metric" | "imperial";
/** Whether meat and rice amounts are read as cooked or raw weights. */
export type Weighing = "cooked" | "raw";

export type Col27 = "protein" | "carbs" | "veg" | "fats";
export type Unit27 = "oz" | "cup" | "tbsp" | "g" | "ml" | "scoop" | "whole" | "serving" | "pieces";
export type Item27 = {
  col: Col27; qty: number; unit: Unit27; food: string;
  /** macros per unit (meat: cooked weight; perRaw when weighed raw) */
  per: Macros; perRaw?: Macros;
  /** grams per cup / tbsp / scoop, for the metric display */
  gPer?: number;
  note?: string;
};
export type Meal27 = { name: string; items: Item27[] };
export type Day27 = { id: "train" | "rest"; label: string; perWeek: number; meals: Meal27[] };

// ---------------------------------------------------------------- food values
// Meat per oz, same sources as coachPlan.ts: chicken breast roasted 31 P / 3.6 F
// per 100 g (raw 22.5 / 2.6). Beef liver braised 29.1 P / 5.1 C / 5.3 F per 100 g
// (raw 20.4 / 3.9 / 3.6).
const BREAST = { per: { p: 8.8, c: 0, f: 1.0 }, perRaw: { p: 6.4, c: 0, f: 0.74 } };
// UK 5% fat beef mince: raw about 21 P / 5 F per 100 g, pan-browned about 28.5 / 6.8.
const MINCE = { per: { p: 8.1, c: 0, f: 1.9 }, perRaw: { p: 5.95, c: 0, f: 1.42 } };
const LIVER = { per: { p: 8.25, c: 1.45, f: 1.5 }, perRaw: { p: 5.8, c: 1.1, f: 1.0 } };
const V = {
  rice: { p: 4.3, c: 45, f: 0.4 },            // per cup cooked jasmine rice (~158 g)
  date: { p: 0.4, c: 18, f: 0 },              // 1 pitted Medjool date (~24 g)
  kiwi: { p: 0.8, c: 12.8, f: 0.2 },          // 1 golden kiwi (~81 g flesh)
  broth: { p: 0.011, c: 0.001, f: 0.002 },    // per ml beef broth
  coconutOil: { p: 0, c: 0, f: 14 },          // per tbsp
  veg: { p: 0.7, c: 1.8, f: 0.1 },            // per oz green vegetables
  fatServing: { p: 3, c: 4, f: 13.5 },        // 1 serving, averaged over the fat list
  greekYogurt: { p: 0.103, c: 0.03, f: 0 },   // per g, 0% fat
  pb: { p: 0.25, c: 0.2, f: 0.5 },            // per g natural peanut butter
  whey: { p: 25, c: 1, f: 0.5 },              // per scoop isolate (~30 g)
  berries: { p: 0.0074, c: 0.145, f: 0.0033 },// per g, modelled as blueberries
  walnut: { p: 0.3, c: 0.27, f: 1.3 },        // per walnut half (~2 g)
};

// Your swap: the coach's "lean protein" (your choice) is lean minced beef.
const lean = (qty: number): Item27 => ({ col: "protein", qty, unit: "oz", food: "Lean minced beef (5% fat)", ...MINCE, note: "coach: lean protein, your choice" });
const breast = (qty: number): Item27 => ({ col: "protein", qty, unit: "oz", food: "Chicken breast", ...BREAST });
const jasmine = (qty: number): Item27 => ({ col: "carbs", qty, unit: "cup", food: "Jasmine rice", per: V.rice, gPer: 158 });
const choice = (qty: number): Item27 => ({ col: "carbs", qty, unit: "cup", food: "Carb of your choice", per: V.rice, gPer: 158, note: "from the carb list" });
// Your swap: each 1/2 tbsp of honey (8.6 g carbs) is 3 tbsp of cooked jasmine rice (8.4 g carbs).
// The constant keeps its name because it sits in the honey's slot in each meal.
const honey: Item27 = {
  col: "carbs", qty: 3, unit: "tbsp", food: "Jasmine rice", gPer: 158 / 16,
  per: { p: V.rice.p / 16, c: V.rice.c / 16, f: V.rice.f / 16 }, note: "extra, cooked · coach: ½ tbsp honey",
};
const date: Item27 = { col: "carbs", qty: 1, unit: "whole", food: "Medjool date", per: V.date };
const kiwi: Item27 = { col: "carbs", qty: 1, unit: "whole", food: "Golden kiwi", per: V.kiwi };
const broth: Item27 = { col: "veg", qty: 140, unit: "ml", food: "Organic beef broth", per: V.broth, note: "you can cook your rice with it" };
const veg = (qty: number): Item27 => ({ col: "veg", qty, unit: "oz", food: "Vegetables", per: V.veg, note: "from the vegetable list" });
const coconutOil: Item27 = { col: "fats", qty: 1, unit: "tbsp", food: "Coconut oil", per: V.coconutOil, gPer: 14 };
const fatServing: Item27 = { col: "fats", qty: 1, unit: "serving", food: "Fat serving", per: V.fatServing, note: "one line from the fat list" };
const yogurt: Item27 = { col: "protein", qty: 150, unit: "g", food: "Greek yogurt", per: V.greekYogurt };

export const COACH_2027: Day27[] = [
  {
    id: "train", label: "Training day (Day 1 to Day 6)", perWeek: 6,
    meals: [
      { name: "Meal 1", items: [lean(5), choice(1), honey, date, kiwi, broth, coconutOil] },
      { name: "Meal 2", items: [breast(6), jasmine(1 / 3), veg(3)] },
      { name: "Meal 3", items: [lean(6), jasmine(0.5), kiwi, veg(4), fatServing] },
      { name: "Pre-workout", items: [
        breast(3.5), yogurt, jasmine(1), honey, veg(2),
        { col: "fats", qty: 16, unit: "g", food: "Peanut butter", per: V.pb },
      ] },
      { name: "Post-workout", items: [
        { col: "protein", qty: 2, unit: "scoop", food: "Iso protein", per: V.whey, gPer: 30 },
        choice(1),
      ] },
      { name: "Snacks", items: [
        // The sheet lists the snack in its first column. Shown under Carbs and Fats here.
        { col: "carbs", qty: 100, unit: "g", food: "Berries", per: V.berries },
        { col: "fats", qty: 10, unit: "pieces", food: "Walnuts", per: V.walnut, note: "counted as 10 halves, about 20 g" },
      ] },
    ],
  },
  {
    id: "rest", label: "Rest day", perWeek: 1,
    meals: [
      { name: "Meal 1", items: [lean(5), choice(0.75), honey, date, kiwi, broth, coconutOil] },
      { name: "Meal 2", items: [breast(6), jasmine(0.5), veg(3)] },
      { name: "Meal 3", items: [lean(6), jasmine(0.5), veg(4)] },
      { name: "Meal 4", items: [
        { col: "protein", qty: 4, unit: "oz", food: "Beef liver", ...LIVER },
        choice(0.5), veg(2), fatServing,
      ] },
      { name: "Meal 5", items: [
        { col: "protein", qty: 1, unit: "scoop", food: "Protein powder", per: V.whey, gPer: 30 },
        yogurt, choice(0.5), kiwi, fatServing,
      ] },
    ],
  },
];

// ---------------------------------------------------------------- the sheet's food lists
export const FOOD_LISTS_2027 = {
  protein: [
    "Chicken breast", "Egg whites (2 cups)", "99% ground turkey", "96% ground beef", "Turkey breast", "Shrimp / scallops",
    "Tilapia / cod", "Protein shakes", "Halibut / tuna", "Salmon", "Flank / sirloin steak", "London broil", "Whole eggs (1.75 cups)",
  ],
  carbs: [
    "Brown or white rice", "Sweet potatoes", "Oatmeal", "Cream of rice or wheat", "Whole wheat pasta", "Quinoa", "Ezekiel bread",
    "Yams", "Red / white potatoes", "Russet potatoes", "Whole wheat tortillas", "Grits", "Plain rice cakes",
  ],
  veg: [
    "Asparagus", "Broccoli", "Green beans", "Cauliflower", "Lettuce", "Spinach", "Okra", "Brussels sprouts", "Zucchini",
    "Collard greens", "Turnip greens", "Green / sweet peas", "Swiss chard",
  ],
  /** One fat serving: source and amount, as the sheet gives them. */
  fats: [
    { source: "Flax seed oil", imperial: "1 tbsp", metric: "14 g" }, { source: "Olive oil", imperial: "1 tbsp", metric: "14 g" },
    { source: "Macadamia nuts", imperial: "18 pieces", metric: "18 pieces" }, { source: "Coconut oil", imperial: "1 tbsp", metric: "14 g" },
    { source: "Fish oil", imperial: "1 tbsp", metric: "14 g" }, { source: "Almond oil", imperial: "1 tbsp", metric: "14 g" },
    { source: "Avocado oil", imperial: "1 tbsp", metric: "14 g" }, { source: "Raw avocado", imperial: "3 oz", metric: "85 g" },
    { source: "Peanuts", imperial: "26 pieces", metric: "26 pieces" }, { source: "Natural peanut butter", imperial: "1.5 tbsp (24 g)", metric: "24 g" },
    { source: "Natural almond butter", imperial: "1.5 tbsp (24 g)", metric: "24 g" }, { source: "Almonds", imperial: "24 pieces", metric: "24 pieces" },
  ],
};
/** The coach's note under the lists. */
export const CARB_CUP_NOTE_2027 =
  "1 cup typically measures 42 to 47 g of carbs. Use MyFitnessPal to stay in that range if you pick Ezekiel bread, whole wheat tortillas, grits, cream of rice or cream of wheat.";

// ---------------------------------------------------------------- estimates
export type Totals = Macros & { kcal: number };
const kcal = (m: Macros) => m.p * 4 + m.c * 4 + m.f * 9;

export function itemMacros(it: Item27, weighing: Weighing = "cooked"): Macros {
  const m = weighing === "raw" && it.perRaw ? it.perRaw : it.per;
  return { p: m.p * it.qty, c: m.c * it.qty, f: m.f * it.qty };
}
export function mealTotals(meal: Meal27, weighing: Weighing = "cooked"): Totals {
  const t = meal.items.reduce((a, it) => { const m = itemMacros(it, weighing); return { p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }; }, { p: 0, c: 0, f: 0 });
  return { ...t, kcal: kcal(t) };
}
export function dayTotals(day: Day27, weighing: Weighing = "cooked"): Totals {
  const t = day.meals.reduce((a, m) => { const x = mealTotals(m, weighing); return { p: a.p + x.p, c: a.c + x.c, f: a.f + x.f }; }, { p: 0, c: 0, f: 0 });
  return { ...t, kcal: kcal(t) };
}
/** Average day across the week: six training days and one rest day. */
export function weeklyAverage(weighing: Weighing = "cooked"): Totals {
  const days = COACH_2027.reduce((n, d) => n + d.perWeek, 0);
  const t = COACH_2027.reduce((a, d) => { const x = dayTotals(d, weighing); return { p: a.p + x.p * d.perWeek, c: a.c + x.c * d.perWeek, f: a.f + x.f * d.perWeek }; }, { p: 0, c: 0, f: 0 });
  const avg = { p: t.p / days, c: t.c / days, f: t.f / days };
  return { ...avg, kcal: kcal(avg) };
}

// ---------------------------------------------------------------- display
const FRAC: [number, string][] = [[1 / 3, "⅓"], [2 / 3, "⅔"], [0.25, "¼"], [0.5, "½"], [0.75, "¾"]];
function fracText(x: number): string {
  const whole = Math.floor(x + 1e-9), rest = x - whole;
  const f = FRAC.find(([v]) => Math.abs(v - rest) < 0.01)?.[1] ?? (rest > 0.01 ? String(Math.round(rest * 100) / 100).replace(/^0/, "") : "");
  return whole ? `${whole}${f}` : (f || "0");
}
const grams = (g: number) => `${Math.max(5, Math.round(g / 5) * 5)} g`;

/** The amount as the sheet writes it (imperial), or converted to grams (metric). */
export function amountText(it: Item27, units: Units): string {
  const metric = units === "metric";
  switch (it.unit) {
    case "oz": return metric ? grams(it.qty * 28.35) : `${fracText(it.qty)} oz`;
    case "cup": return metric && it.gPer ? `${grams(it.qty * it.gPer)} cooked` : `${fracText(it.qty)} cup`;
    case "tbsp": return metric && it.gPer ? `${Math.round(it.qty * it.gPer)} g` : `${fracText(it.qty)} tbsp`;
    case "scoop": return metric && it.gPer ? grams(it.qty * it.gPer) : `${fracText(it.qty)} scoop${it.qty > 1 ? "s" : ""}`;
    case "g": return `${it.qty} g`;
    case "ml": return `${it.qty} ml`;
    case "whole": case "pieces": return fracText(it.qty);
    case "serving": return `${fracText(it.qty)} serving${it.qty > 1 ? "s" : ""}`;
  }
}
/** "1 golden kiwi", "10 walnuts", "170 g Chicken breast". */
export function foodText(it: Item27): string {
  if (it.unit === "whole") return it.food.toLowerCase();
  if (it.unit === "pieces") return it.food.toLowerCase();
  if (it.unit === "serving") return "of fat";
  return it.food;
}
