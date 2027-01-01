// Unit conversion and plate maths shared by the workout tracker.

// ============================================================
// Unit conversion + plate math
// ============================================================
import { LB_PER_KG } from "@shared/units";
export { LB_PER_KG };
export function lbToKg(lb: number): number { return lb / LB_PER_KG; }
export function kgToLb(kg: number): number { return kg * LB_PER_KG; }

// Round to nearest plate increment.
//  LB bar: 45 lb + plates [45, 35, 25, 10, 5, 2.5] → smallest pair = 5 lb
//  KG bar: 20 kg + plates [25, 20, 15, 10, 5, 2.5, 1.25] → smallest pair = 2.5 kg
export function plateRoundLb(weight: number): number {
  return Math.round(weight / 5) * 5;
}
export function plateRoundKg(weight: number): number {
  return Math.round(weight / 2.5) * 2.5;
}

// Plate math: given a total weight and unit, return the per-side plate stack as a string.
export function plateMathLb(totalLb: number): string {
  const bar = 45;
  if (totalLb < bar) return totalLb > 0 ? `(no bar)` : "—";
  let perSide = (totalLb - bar) / 2;
  if (perSide < 0) return "—";
  if (perSide === 0) return "bar only";
  const plates = [45, 35, 25, 10, 5, 2.5];
  const stack: number[] = [];
  for (const p of plates) {
    while (perSide >= p - 1e-6) { stack.push(p); perSide -= p; }
  }
  if (perSide > 0.1) return stack.join("+") + ` (+${perSide.toFixed(1)} off)`;
  return stack.length ? stack.join("+") : "—";
}
export function plateMathKg(totalKg: number): string {
  const bar = 20;
  if (totalKg < bar) return totalKg > 0 ? `(no bar)` : "—";
  let perSide = (totalKg - bar) / 2;
  if (perSide === 0) return "bar only";
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
  const stack: number[] = [];
  for (const p of plates) {
    while (perSide >= p - 1e-6) { stack.push(p); perSide -= p; }
  }
  if (perSide > 0.1) return stack.join("+") + ` (+${perSide.toFixed(2)} off)`;
  return stack.length ? stack.join("+") : "—";
}

// Display helpers — canonical storage is always LB; display in chosen unit.
export function displayWeight(lb: number | null | undefined, unit: "lb" | "kg"): string {
  if (lb == null) return "—";
  if (unit === "lb") return lb.toFixed(lb % 1 === 0 ? 0 : 1);
  return lbToKg(lb).toFixed(1);
}
export function parseDisplayWeight(value: string, unit: "lb" | "kg"): number | null {
  const n = parseFloat(value);
  if (isNaN(n)) return null;
  if (unit === "lb") return n;
  return kgToLb(n);
}

// Same week maths as every other page (local calendar, DST-safe).
export { programWeek as weekFromDate } from "@/lib/progress";

// Group exercises by day template.
// NOTE: these are the canonical stored dayTemplate values and are identical for
// both plan variants. The "(Recovery)" suffix is a DISPLAY concern applied via
// dayLabel() — see shared/planVariant.ts for why it is not stored.
// The coach plan is the exception: it trains on numbered days ("Day 1".."Day 6"),
// so anything that lists days must ask dayKeysFor(activeVariant) instead of
// reading this constant.
export const DAY_TEMPLATES = ["Mon", "Tue", "Thu", "Fri", "Sat"] as const;
// Rep target as text. An exercise with no rep numbers is a "to failure" lift
// (the coach plan has several: pull-ups, chin-ups, hanging knee raises).
export function repsText(lo: number | null | undefined, hi: number | null | undefined, sep = "-"): string {
  if (lo == null && hi == null) return "to failure";
  if (lo == null || hi == null || lo === hi) return String(lo ?? hi);
  return `${lo}${sep}${hi}`;
}

export const BLANK_OPTION = "__blank__";   // sentinel for select; sent to API as null dayTemplate + empty exerciseIdsJson

// The same weight in the other unit, for showing beside the main one (e.g. "132.3 lb" next to 60 kg).
export function otherUnitWeight(lb: number | null | undefined, unit: "lb" | "kg"): string {
  if (lb == null) return "";
  const other = unit === "lb" ? lbToKg(lb) : lb;
  const label = unit === "lb" ? "kg" : "lb";
  return `${other.toFixed(other % 1 === 0 ? 0 : 1)} ${label}`;
}

// ============================================================
// Switching units without changing the weight
// ============================================================
export type WeightUnit = "lb" | "kg";

// 60 → "60", 62.5 → "62.5", 61.25 → "61.25" (no padded zeros, no float noise).
export function trimWeight(n: number): string {
  return String(+n.toFixed(2));
}

// A weight snapped to something you can load, in the display unit.
//  - Already on the plate grid for this unit (2.5 lb / 1.25 kg)? Left alone, so a
//    weight logged in this unit always comes back as it was typed.
//  - Otherwise it came from the other unit: snap to the nearest loadable step.
//    A barbell moves in pairs of the smallest plate (5 lb / 2.5 kg), which is
//    what plateMathLb / plateMathKg can build; everything else uses the fine grid.
export function snapToLoad(lb: number, unit: WeightUnit, equipment?: string | null): number {
  const v = unit === "lb" ? lb : lbToKg(lb);
  const fine = unit === "lb" ? 2.5 : 1.25;
  const onFine = Math.round(v / fine) * fine;
  if (Math.abs(v - onFine) < 0.005) return onFine;
  const barbell = (equipment ?? "").toLowerCase().includes("barbell");
  const step = barbell ? fine * 2 : fine;
  return Math.round(v / step) * step;
}

// Text for a suggested / prescribed weight: the snapped weight in the display unit.
export function prefillWeight(lb: number | null | undefined, unit: WeightUnit, equipment?: string | null): string {
  if (lb == null) return "";
  return trimWeight(snapToLoad(lb, unit, equipment));
}

// Plates for the weight prefillWeight shows, so the number and the plates agree.
export function plateMathFor(lb: number, unit: WeightUnit, equipment?: string | null): string {
  const w = snapToLoad(lb, unit, equipment);
  return unit === "lb" ? plateMathLb(w) : plateMathKg(w);
}

// Carry a typed weight across a unit switch: 135 typed in lb becomes "61.2" in kg,
// never "135 kg". `lb` is the exact weight behind the rounded text; pass it back
// in as exactLb on the next switch (and save it) so nothing drifts.
export function convertDraftWeight(
  text: string, from: WeightUnit, to: WeightUnit, exactLb?: number | null,
): { text: string; lb: number | null } {
  const lb = exactLb ?? parseDisplayWeight(text, from);
  if (lb == null) return { text, lb: null };
  return { text: displayWeight(lb, to), lb };
}

// The suggestion engine writes its reasoning in lb ("Add +5 lb → 140 lb"). Show the
// same sentence in the display unit: every "<number> lb" becomes "<number> kg".
export function textInUnit(text: string, unit: WeightUnit): string {
  if (unit === "lb") return text;
  return text.replace(/(\d+(?:\.\d+)?) lb\b/g, (_m, n) => `${trimWeight(+lbToKg(parseFloat(n)).toFixed(1))} kg`);
}

// A whole-number box (caffeine mg, duration min): blank or unreadable → null,
// anything else → the number. 0 is a real answer ("no caffeine"), not blank.
export function wholeOrNull(text: string): number | null {
  const n = parseInt(text, 10);
  return Number.isNaN(n) || n < 0 ? null : n;
}
