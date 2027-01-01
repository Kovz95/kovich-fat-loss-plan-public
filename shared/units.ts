// Weight units. Every weight is stored in lb; kg is a way of showing it.

export const LB_PER_KG = 2.20462262185;
export type WeightUnit = "lb" | "kg";

/**
 * The number a stored weight stands for in `unit`, to two decimals. Two is
 * enough for every plate (1.25 kg) and clears the noise a kg <-> lb round trip
 * leaves behind.
 */
export function numberInUnit(weightLb: number, unit: WeightUnit): number {
  const n = unit === "kg" ? weightLb / LB_PER_KG : weightLb;
  return Math.round(n * 100) / 100;
}

/**
 * Keep the number, change the unit. For a set typed under the wrong unit:
 * "100" logged as lb but meant as kg. Returns the corrected weight in lb.
 * This is the opposite of switching the display unit, which keeps the weight
 * and changes the number.
 */
export function relabelWeightLb(weightLb: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return weightLb;
  const n = numberInUnit(weightLb, from);
  return to === "kg" ? n * LB_PER_KG : n;
}
