// Pure maths behind the Dashboard's weight chart (components/WeightTrajectory.tsx).
//
// The x axis is in fractional program weeks: 0 = the program start date.

import { addDaysISO, parseLocalISO } from "@/lib/progress";

export type ChartView = "now" | "cut" | "full";
export type AxisTick = { x: number; label: string };

/** Fractional program weeks from the start date to a date (DST-safe). */
export function weeksSince(dateISO: string, programStartISO: string): number {
  const days = Math.round((parseLocalISO(dateISO).getTime() - parseLocalISO(programStartISO).getTime()) / 86_400_000);
  return days / 7;
}

/** The weeks each view covers. "now" is the last 10 weeks through the end of the current phase. */
export function viewWindow(
  view: ChartView, nowX: number, phaseEndWeek: number, cutEndWeek: number, totalWeeks: number,
): [number, number] {
  if (view === "full") return [0, totalWeeks];
  // Once the cut arc is over, keep today inside its view.
  if (view === "cut") return [0, Math.min(totalWeeks, Math.max(cutEndWeek, Math.ceil(nowX)))];
  const x = Math.min(totalWeeks, Math.max(0, nowX));
  const end = Math.min(totalWeeks, Math.max(phaseEndWeek, x + 3));
  return [Math.max(0, Math.min(x - 10, end - 8)), end];
}

const shortDate = (iso: string) => parseLocalISO(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Calendar-date ticks that fit the width: week starts on short windows, month starts on long ones. */
export function dateTicks([x0, x1]: [number, number], programStartISO: string, widthPx: number): AxisTick[] {
  const span = x1 - x0;
  if (span <= 0 || widthPx <= 0) return [];
  const pxPerWeek = widthPx / span;
  if (span <= 26) {
    const step = [1, 2, 3, 4, 6, 8, 13].find(s => s * pxPerWeek >= 64) ?? 26;
    const out: AxisTick[] = [];
    for (let w = Math.ceil(x0 / step) * step; w <= x1; w += step) out.push({ x: w, label: shortDate(addDaysISO(programStartISO, w * 7)) });
    return out;
  }
  const step = [1, 2, 3, 6, 12].find(s => s * 4.35 * pxPerWeek >= 56) ?? 12;
  const start = parseLocalISO(programStartISO);
  const out: AxisTick[] = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  for (let i = 0; i < 60; i++) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    if (d.getMonth() % step !== 0) continue;
    const x = weeksSince(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`, programStartISO);
    if (x < x0) continue;
    if (x > x1) break;
    out.push({ x, label: d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString("en-US", { month: "short" }) });
  }
  return out;
}

/** Push label positions apart so none are closer than `gap`, keeping their order and staying in range. */
export function spreadLabels(ys: number[], gap: number, min: number, max: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b]);
  const out = [...ys];
  order.forEach((i, k) => { out[i] = Math.max(out[i], k === 0 ? min : out[order[k - 1]] + gap); });
  for (let k = order.length - 1; k >= 0; k--) {
    const limit = k === order.length - 1 ? max : out[order[k + 1]] - gap;
    out[order[k]] = Math.min(out[order[k]], limit);
  }
  return out;
}
