// Coach's meal plan (Cut 5 — training day ×6, rest day ×1), rescaled to each
// phase's day-type targets. Structure, meals and ingredients never change; only
// quantities do. Pure functions — tested in script/test-coach-plan.ts.

export type Macros = { p: number; c: number; f: number };
export type Column = "protein" | "carbs" | "veg" | "fats";
/** How an item scales: protein foods, starches, fruit (half as elastic as starch), fat servings, or fixed. */
export type Role = "protein" | "starch" | "fruit" | "fat" | "fixed";
export type Unit = "oz" | "g" | "cup" | "scoop" | "serving" | "whole" | "container";

export type Item = {
  col: Column; food: string; qty: number; unit: Unit; step: number; role: Role;
  /** macros per unit; meat items carry cooked and raw values */
  per: Macros; perRaw?: Macros;
  /** shown under the food; a pair when the wording depends on the unit system */
  note?: string | { metric: string; imperial: string };
  /** kitchen-measure conversions for gram/count items */
  gPerCup?: number; gPerTbsp?: number; gPerScoop?: number; gPerWhole?: number;
};
export type MealT = { name: string; items: Item[] };
export type Template = { id: "train" | "rest"; label: string; meals: MealT[] };

// ---------------------------------------------------------------- foods (per unit)
const MEAT = {
  // USDA per oz. Breast roasted 31 P / 3.6 F per 100 g (raw 22.5 / 2.6);
  // thigh meat roasted 25.9 / 10.9 (raw 19.7 / 4.1); 96/4 beef pan-browned ~29 / 6.3 (raw 21.5 / 4).
  choice: { per: { p: 8.8, c: 0, f: 1.0 }, perRaw: { p: 6.4, c: 0, f: 0.74 } },   // modelled as chicken breast
  breast: { per: { p: 8.8, c: 0, f: 1.0 }, perRaw: { p: 6.4, c: 0, f: 0.74 } },
  thigh:  { per: { p: 7.4, c: 0, f: 3.1 }, perRaw: { p: 5.6, c: 0, f: 1.2 } },
  beef96: { per: { p: 8.3, c: 0, f: 1.8 }, perRaw: { p: 6.1, c: 0, f: 1.15 } },
  // Flank steak broiled ~27.7 P / 8.3 F per 100 g (raw 21 / 7.2). "Thighs or steak"
  // counts the average of the two, so either works in any meal.
  thighOrSteak: { per: { p: 7.6, c: 0, f: 2.7 }, perRaw: { p: 5.8, c: 0, f: 1.6 } },
  steak:  { per: { p: 7.85, c: 0, f: 2.35 }, perRaw: { p: 5.95, c: 0, f: 2.0 } },
};
const F = {
  whey: { p: 25, c: 1, f: 0.5 },            // per scoop
  ratio: { p: 25, c: 9, f: 3.5 },           // per 150 g container (label: 170 kcal)
  greekYogurt: { p: 0.103, c: 0.03, f: 0 }, // per g, Fage Total 0% (UK label: 54 kcal / 100 g)
  oats: { p: 0.13, c: 0.66, f: 0.065 },     // per g dry
  creamRice: { p: 0.06, c: 0.8, f: 0.005 }, // per g dry
  rice: { p: 4.3, c: 45, f: 0.4 },          // per cup cooked
  blueberries: { p: 0.0074, c: 0.145, f: 0.0033 }, // per g
  banana: { p: 1.3, c: 27, f: 0.4 },        // per medium banana
  grapefruit: { p: 1.5, c: 21, f: 0.3 },    // per small grapefruit (~200 g)
  pineapple: { p: 0.005, c: 0.13, f: 0.001 }, // per g
  veg: { p: 0.7, c: 1.8, f: 0.1 },          // per oz, green vegetables (broccoli, green beans, asparagus avg)
  fatServing: { p: 3, c: 4, f: 13.5 },      // 1 serving, averaged over the fat list (oil 14 F; nuts/avocado/PB ~12–14 F with some P and C)
  pb: { p: 0.25, c: 0.2, f: 0.5 },          // per g natural peanut butter
};

const meat = (food: string, qty: number, m: keyof typeof MEAT): Item => ({ col: "protein", food, qty, unit: "oz", step: 0.5, role: "protein", ...MEAT[m] });
const veg = (qty: number): Item => ({ col: "veg", food: "Vegetables, your choice", qty, unit: "oz", step: 0.5, role: "fixed", per: F.veg });
const fat = (qty: number): Item => ({ col: "fats", food: "Fat, your choice", qty, unit: "serving", step: 0.5, role: "fat", per: F.fatServing });

export const COACH_TEMPLATES: Template[] = [
  {
    id: "train", label: "Training day (days 1–6)",
    meals: [
      { name: "Meal 1", items: [
        { ...meat("Chicken thighs", 7, "thigh"), note: "coach: protein of your choice" },
        { col: "carbs", food: "Oats", qty: 40, unit: "g", step: 5, role: "starch", per: F.oats, gPerCup: 80, note: "or the same carbs from the carb list" },
        { col: "carbs", food: "Blueberries", qty: 60, unit: "g", step: 10, role: "fruit", per: F.blueberries, gPerCup: 148 },
        veg(3), fat(1),
      ] },
      { name: "Meal 2", items: [
        { ...meat("Steak (flank or sirloin)", 8, "steak"), note: "coach: lean protein" },
        { col: "carbs", food: "Blueberries", qty: 60, unit: "g", step: 10, role: "fruit", per: F.blueberries, gPerCup: 148 },
        veg(4), fat(1),
      ] },
      { name: "Meal 3", items: [
        // You swapped the coach's 5 oz breast + 2 oz thighs for all thighs.
        { ...meat("Chicken thighs", 7, "thigh"), note: { metric: "coach: 140 g breast + 55 g thighs", imperial: "coach: 5 oz breast + 2 oz thighs" } },
        { col: "carbs", food: "Jasmine rice", qty: 0.5, unit: "cup", step: 0.25, role: "starch", per: F.rice },
        { col: "carbs", food: "Grapefruit (small)", qty: 0.5, unit: "whole", step: 0.25, role: "fruit", per: F.grapefruit, gPerWhole: 200 },
        veg(2), fat(0.5),
      ] },
      { name: "Post-workout", items: [
        { col: "protein", food: "Whey isolate", qty: 2, unit: "scoop", step: 0.5, role: "protein", per: F.whey, gPerScoop: 30 },
        // You swapped the coach's 35 g cream of rice for oats at equal carbs (~28 g).
        { col: "carbs", food: "Oats", qty: 40, unit: "g", step: 5, role: "starch", per: F.oats, gPerCup: 80, note: "coach: 35 g cream of rice" },
        { col: "carbs", food: "Banana", qty: 0.5, unit: "whole", step: 0.25, role: "fruit", per: F.banana, gPerWhole: 118 },
      ] },
      { name: "Snack", items: [
        { col: "protein", food: "0% fat Greek yogurt (e.g. Fage Total 0%)", qty: 250, unit: "g", step: 25, role: "fixed", per: F.greekYogurt, gPerCup: 245, note: "coach: 1 Ratio yogurt (not sold in the UK) — same protein" },
        { col: "fats", food: "Natural peanut butter", qty: 16, unit: "g", step: 2, role: "fat", per: F.pb, gPerTbsp: 16 },
      ] },
    ],
  },
  {
    id: "rest", label: "Rest day (day 7)",
    meals: [
      { name: "Meal 1", items: [
        { ...meat("Chicken thighs", 7.5, "thigh"), note: "coach: protein of your choice" },
        { col: "carbs", food: "Oats", qty: 60, unit: "g", step: 5, role: "starch", per: F.oats, gPerCup: 80 },
        { col: "carbs", food: "Blueberries", qty: 50, unit: "g", step: 10, role: "fruit", per: F.blueberries, gPerCup: 148 },
        fat(1),
      ] },
      { name: "Meal 2", items: [
        meat("96/4 ground beef", 7.5, "beef96"),
        { col: "carbs", food: "Jasmine rice", qty: 0.5, unit: "cup", step: 0.25, role: "starch", per: F.rice },
        veg(4),
      ] },
      { name: "Meal 3", items: [
        { ...meat("Steak (flank or sirloin)", 7.5, "steak"), note: "coach: lean protein" },
        { col: "carbs", food: "Jasmine rice", qty: 0.5, unit: "cup", step: 0.25, role: "starch", per: F.rice },
        veg(4),
      ] },
      { name: "Meal 4", items: [
        { col: "protein", food: "Whey isolate", qty: 1, unit: "scoop", step: 0.5, role: "protein", per: F.whey, gPerScoop: 30 },
        { col: "protein", food: "0% fat Greek yogurt (e.g. Fage Total 0%)", qty: 250, unit: "g", step: 25, role: "fixed", per: F.greekYogurt, gPerCup: 245, note: "coach: 1 Ratio yogurt (not sold in the UK) — same protein" },
        { col: "carbs", food: "Blueberries", qty: 60, unit: "g", step: 10, role: "fruit", per: F.blueberries, gPerCup: 148 },
        fat(0.5),
      ] },
      { name: "Snack", items: [
        { col: "carbs", food: "Pineapple", qty: 100, unit: "g", step: 10, role: "fruit", per: F.pineapple, gPerCup: 165 },
      ] },
    ],
  },
];

/**
 * The coach's plan exactly as written (before your swaps: breast for "your
 * choice" / "lean protein", Ratio yogurt, cream of rice), for comparison.
 */
const RATIO = { p: 25, c: 9, f: 3.5 };      // per container, US label
const AS_WRITTEN: Record<"train" | "rest", { per: Macros; perRaw?: Macros; qty: number }[]> = {
  train: [
    { ...MEAT.choice, qty: 7 }, { per: F.oats, qty: 40 }, { per: F.blueberries, qty: 60 }, { per: F.veg, qty: 3 }, { per: F.fatServing, qty: 1 },
    { ...MEAT.choice, qty: 8 }, { per: F.blueberries, qty: 60 }, { per: F.veg, qty: 4 }, { per: F.fatServing, qty: 1 },
    { ...MEAT.breast, qty: 5 }, { ...MEAT.thigh, qty: 2 }, { per: F.rice, qty: 0.5 }, { per: F.grapefruit, qty: 0.5 }, { per: F.veg, qty: 2 }, { per: F.fatServing, qty: 0.5 },
    { per: F.whey, qty: 2 }, { per: F.creamRice, qty: 35 }, { per: F.banana, qty: 0.5 },
    { per: RATIO, qty: 1 }, { per: F.pb, qty: 16 },
  ],
  rest: [
    { ...MEAT.choice, qty: 7.5 }, { per: F.oats, qty: 60 }, { per: F.blueberries, qty: 50 }, { per: F.fatServing, qty: 1 },
    { ...MEAT.beef96, qty: 7.5 }, { per: F.rice, qty: 0.5 }, { per: F.veg, qty: 4 },
    { ...MEAT.choice, qty: 7.5 }, { per: F.rice, qty: 0.5 }, { per: F.veg, qty: 4 },
    { per: F.whey, qty: 1 }, { per: RATIO, qty: 1 }, { per: F.blueberries, qty: 60 }, { per: F.fatServing, qty: 0.5 },
    { per: F.pineapple, qty: 100 },
  ],
};
export const COACH_DAYS_PER_WEEK = { train: 6, rest: 1 } as const;
export function coachAsWritten(id: "train" | "rest", weighing: Weighing = "cooked"): Macros & { kcal: number } {
  const t = AS_WRITTEN[id].reduce((a, it) => {
    const m = weighing === "raw" && it.perRaw ? it.perRaw : it.per;
    return { p: a.p + m.p * it.qty, c: a.c + m.c * it.qty, f: a.f + m.f * it.qty };
  }, { p: 0, c: 0, f: 0 });
  return { ...t, kcal: t.p * 4 + t.c * 4 + t.f * 9 };
}

export const FAT_SERVING_KEY = {
  imperial: "1 serving = 1 tbsp oil (olive, flax, coconut, avocado, almond, fish) · 18 macadamias · 24 almonds · 26 peanuts · 3 oz avocado · 1½ tbsp natural peanut or almond butter",
  metric: "1 serving = 14 g oil (olive, flax, coconut, avocado, almond, fish) · 18 macadamias · 24 almonds (28 g) · 26 peanuts (25 g) · 85 g avocado · 24 g natural peanut or almond butter",
};
export const CARB_SWAP_NOTE = {
  imperial: "Carb swaps from the coach's list (sweet potato, quinoa, pasta, potatoes, Ezekiel bread, tortillas, grits, rice cakes…): match the carbs — 1 cup of most cooked starches is roughly 42–47 g carbs.",
  metric: "Carb swaps from the coach's list (sweet potato, quinoa, pasta, potatoes, Ezekiel bread, tortillas, grits, rice cakes…): match the carbs — about 160 g of most cooked starches is roughly 42–47 g carbs.",
};

// ---------------------------------------------------------------- scaling
export type Weighing = "cooked" | "raw";
export type Mode = "targets" | "proportional";
export type Target = { kcal: number; p: number; c: number; f: number };
export type ScaledItem = Item & { base: number; macros: Macros };
export type ScaledMeal = { name: string; items: ScaledItem[]; macros: Macros };
export type ScaledDay = { meals: ScaledMeal[]; totals: Macros & { kcal: number }; base: Macros & { kcal: number } };

const kcalOf = (m: Macros) => m.p * 4 + m.c * 4 + m.f * 9;
const perOf = (it: Item, w: Weighing) => (w === "raw" && it.perRaw ? it.perRaw : it.per);
const roundTo = (x: number, step: number) => Math.round(x / step) * step;

function totalsFor(items: Item[], qtys: number[], w: Weighing): Macros {
  const t = { p: 0, c: 0, f: 0 };
  items.forEach((it, i) => { const m = perOf(it, w); t.p += m.p * qtys[i]; t.c += m.c * qtys[i]; t.f += m.f * qtys[i]; });
  return t;
}

/** Rescale a template to a day target. */
export function scaleDay(t: Template, target: Target, opts: { weighing?: Weighing; mode?: Mode } = {}): ScaledDay {
  const w = opts.weighing ?? "cooked", mode = opts.mode ?? "targets";
  const items = t.meals.flatMap(m => m.items);
  const base = items.map(i => i.qty);
  const baseT = totalsFor(items, base, w);
  const scalable = (i: Item) => i.role !== "fixed";
  // Added fats may drop to zero (skipped) when the protein foods already bring enough fat.
  const minQty = (i: Item) => (i.role === "fat" ? 0 : i.step);
  let q: number[];

  if (mode === "proportional") {
    // Every portion × the same factor, so the coach's macro proportions stay intact.
    const k = target.kcal / kcalOf(baseT);
    q = items.map((it, i) => scalable(it) ? Math.max(minQty(it), roundTo(base[i] * k, it.step)) : base[i]);
  } else {
    // Solve one factor each for protein foods, starches (fruit at half the
    // elasticity) and fats so the day lands on the P / C / F targets…
    const sum = (role: Role, key: keyof Macros) => items.reduce((a, it, i) => a + (it.role === role ? perOf(it, w)[key] * base[i] : 0), 0);
    let kp = 1, ks = 1, kf = 1;
    const kfr = () => Math.max(0.25, 1 + 0.5 * (ks - 1));
    for (let iter = 0; iter < 50; iter++) {
      const other = (key: keyof Macros, skip: Role) => (["protein", "starch", "fruit", "fat", "fixed"] as Role[])
        .filter(r => r !== skip).reduce((a, r) => a + sum(r, key) * (r === "protein" ? kp : r === "starch" ? ks : r === "fruit" ? kfr() : r === "fat" ? kf : 1), 0);
      kp = Math.max(0.15, (target.p - other("p", "protein")) / sum("protein", "p"));
      const cRest = (["protein", "fat", "fixed"] as Role[]).reduce((a, r) => a + sum(r, "c") * (r === "protein" ? kp : r === "fat" ? kf : 1), 0);
      ks = Math.max(0.15, (target.c - cRest - sum("fruit", "c") * 0.5) / (sum("starch", "c") + 0.5 * sum("fruit", "c")));
      kf = Math.max(0, (target.f - other("f", "fat")) / sum("fat", "f"));
    }
    const kOf = (r: Role) => r === "protein" ? kp : r === "starch" ? ks : r === "fruit" ? kfr() : r === "fat" ? kf : 1;
    const ideal = items.map((it, i) => base[i] * kOf(it.role));
    q = items.map((it, i) => scalable(it) ? Math.max(minQty(it), roundTo(ideal[i], it.step)) : base[i]);
    // …then nudge single portions by one step while that brings the rounded day
    // closer — never more than one step from the exact scaled amount, so every
    // meal keeps the coach's proportions.
    const cost = (m: Macros) => ((m.p - target.p) / 4) ** 2 + ((m.c - target.c) / 6) ** 2 + ((m.f - target.f) / 3) ** 2;
    for (let iter = 0; iter < 60; iter++) {
      let best = cost(totalsFor(items, q, w)), move: [number, number] | null = null;
      items.forEach((it, i) => {
        if (!scalable(it)) return;
        for (const d of [-it.step, it.step]) {
          const v = q[i] + d;
          if (v < minQty(it) || Math.abs(v - ideal[i]) > it.step + 1e-9) continue;
          const trial = q.slice(); trial[i] = v;
          const c = cost(totalsFor(items, trial, w));
          if (c < best - 1e-9) { best = c; move = [i, v]; }
        }
      });
      if (!move) break;
      q[move[0]] = move[1];
    }
  }

  let k = 0;
  const meals: ScaledMeal[] = t.meals.map(m => {
    const its = m.items.map(it => {
      const qty = q[k], b = base[k]; k++;
      const per = perOf(it, w);
      return { ...it, qty, base: b, macros: { p: per.p * qty, c: per.c * qty, f: per.f * qty } };
    });
    const macros = its.reduce((a, i) => ({ p: a.p + i.macros.p, c: a.c + i.macros.c, f: a.f + i.macros.f }), { p: 0, c: 0, f: 0 });
    return { name: m.name, items: its, macros };
  });
  const tot = totalsFor(items, q, w);
  return { meals, totals: { ...tot, kcal: kcalOf(tot) }, base: { ...baseT, kcal: kcalOf(baseT) } };
}

export function templateFor(dayType: "train" | "rest" | "refeed"): Template {
  return COACH_TEMPLATES.find(t => t.id === (dayType === "rest" ? "rest" : "train"))!;
}

// ---------------------------------------------------------------- display
export type Units = "metric" | "imperial";
const G_PER_OZ = 28.35, G_PER_CUP_RICE = 158; // 1 cup cooked jasmine rice ≈ 158 g
const FRAC: Record<string, string> = { "0.125": "⅛", "0.25": "¼", "0.375": "⅜", "0.5": "½", "0.625": "⅝", "0.75": "¾", "0.875": "⅞" };
function fracText(x: number): string {
  const whole = Math.floor(x + 1e-9), rest = Math.round((x - whole) * 1000) / 1000;
  const f = FRAC[String(rest)] ?? (rest ? String(rest).replace(/^0/, "") : "");
  return whole ? `${whole}${f}` : (f || "0");
}
const grams = (g: number) => `${Math.max(5, Math.round(g / 5) * 5)} g`;
const nearest = (x: number, step: number) => Math.max(step, Math.round(x / step) * step);
const cups = (n: number) => `${fracText(nearest(n, 0.125))} cup`;
const tbsp = (n: number) => `${fracText(nearest(n, 0.5))} tbsp`;

type Shown = Pick<Item, "qty" | "unit" | "gPerCup" | "gPerTbsp" | "gPerScoop" | "gPerWhole">;
/** The amount in the chosen system. Metric: grams. Imperial: oz, cups and scoops, but foods the coach measured in grams stay in grams. Fruit is a portion in both. */
export function qtyText(it: Shown, qty = it.qty, units: Units = "imperial"): string {
  const metric = units === "metric";
  switch (it.unit) {
    case "oz": return metric ? grams(qty * G_PER_OZ) : `${fracText(qty)} oz`;
    case "cup": return metric ? `${grams(qty * G_PER_CUP_RICE)} cooked` : `${fracText(qty)} cup`;
    case "g": return `${Math.round(qty)} g`; // the coach measured these in grams — grams in both systems
    case "scoop": return metric && it.gPerScoop ? grams(qty * it.gPerScoop) : `${fracText(qty)} scoop${qty > 1 ? "s" : ""}`;
    case "whole": return fracText(qty); // banana, grapefruit: a portion in both systems
    case "serving": return `${fracText(qty)} serving${qty > 1 ? "s" : ""}`;
    case "container": return fracText(qty);
  }
}

/** Food name to print after the amount ("½ banana", "115 g Chicken thighs"). */
export function foodText(it: Pick<Item, "unit" | "food" | "gPerWhole">, units: Units): string {
  if (it.unit === "whole") return it.food.toLowerCase();
  return it.food.replace(/, your choice/, " (your choice)");
}

/** Extra line under an item: unit-aware note, or what a fat serving is in kitchen terms. */
export function noteText(it: Pick<Item, "unit" | "note" | "qty">, units: Units, qty = it.qty): string | null {
  if (it.unit === "serving") {
    return units === "metric"
      ? `≈ ${Math.round(qty * 14)} g oil or ${Math.round(qty * 24)} g nut butter`
      : `≈ ${tbsp(qty)} oil or ${tbsp(qty * 1.5)} nut butter`;
  }
  if (!it.note) return null;
  return typeof it.note === "string" ? it.note : it.note[units];
}
