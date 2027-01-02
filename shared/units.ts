// Weight units. Every weight is stored in lb; kg is a way of showing it.

export const LB_PER_KG = 2.20462262185;
export type WeightUnit = "lb" | "kg";

/** Cardio speed is written down in the machine's own unit; nothing converts it. */
export type SpeedUnit = "mph" | "kmh";
export const SPEED_UNITS: readonly SpeedUnit[] = ["kmh", "mph"];
export const DEFAULT_SPEED_UNIT: SpeedUnit = "kmh";
export const isSpeedUnit = (u: unknown): u is SpeedUnit => u === "mph" || u === "kmh";
export const speedUnitLabel = (u: SpeedUnit) => (u === "kmh" ? "km/h" : "mph");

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
