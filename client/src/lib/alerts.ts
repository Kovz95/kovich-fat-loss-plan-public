// Live checks of the protocol's rules against what you've actually logged.
// Every rule here is transcribed from the Triggers, Hormonal Protection or
// Caffeine pages — this module only evaluates them, it does not invent new ones.

import type { DailyLog } from "@shared/schema";
import { getPhaseForWeek, caffeineCeilingMg } from "@/lib/planData";
import { addDaysISO, localTodayISO, programWeek, latestTrend, evaluatePace, phaseConstForWeek } from "@/lib/progress";

export type Alert = {
  id: string;
  severity: "red" | "yellow" | "info";
  title: string;
  detail: string;
  action: string;
  source: string; // which page the rule lives on
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function evaluateAlerts(logs: DailyLog[], programStart: string, today = localTodayISO()): Alert[] {
  const out: Alert[] = [];
  const byDate = new Map(logs.map(l => [l.date, l]));
  const window = (days: number, endOffset = 0) => {
    const res: DailyLog[] = [];
    for (let i = endOffset; i < endOffset + days; i++) {
      const l = byDate.get(addDaysISO(today, -i));
      if (l) res.push(l);
    }
    return res;
  };
  const vals = (ls: DailyLog[], k: keyof DailyLog) =>
    ls.map(l => l[k]).filter((v): v is number => typeof v === "number");

  const week = Math.max(1, programWeek(today, programStart));
  const phase = getPhaseForWeek(week);
  const last3 = window(3);
  const last7 = window(7);

  // --- Logging gap
  const recentWeigh = window(3).some(l => l.morningWeight != null);
  if (logs.length > 0 && !recentWeigh) {
    out.push({
      id: "logging-gap", severity: "info", title: "No weigh-in for 3 days",
      detail: "Every pace check and the empirical TDEE run off daily morning weights.",
      action: "Log today's weight in the Daily Log.", source: "Daily Log",
    });
  }

  // --- Sleep degraded: 2 consecutive nights under 6 h (Triggers)
  const s0 = byDate.get(today)?.sleepHours, s1 = byDate.get(addDaysISO(today, -1))?.sleepHours;
  const s2 = byDate.get(addDaysISO(today, -2))?.sleepHours;
  if ((s0 != null && s1 != null && s0 < 6 && s1 < 6) || (s0 == null && s1 != null && s2 != null && s1 < 6 && s2 < 6)) {
    out.push({
      id: "sleep-degraded", severity: "yellow", title: "Sleep degraded",
      detail: "Two consecutive nights under 6 hours.",
      action: "Skip cardio and hold the deficit flat today.", source: "Triggers & Rules",
    });
  } else {
    // --- Sleep floor: 7 h actual (Hormonal Protection)
    const sleep3 = mean(vals(last3, "sleepHours"));
    if (sleep3 != null && vals(last3, "sleepHours").length >= 2 && sleep3 < 7) {
      out.push({
        id: "sleep-floor", severity: "yellow", title: "Below the 7-hour sleep floor",
        detail: `3-day average ${sleep3.toFixed(1)} h.`,
        action: "Protect sleep: light cut-off an hour before bed, no caffeine past noon.", source: "Hormonal Protection",
      });
    }
  }

  // --- Whoop recovery ≥50 on a 3-day rolling average (Hormonal Protection + Caffeine)
  const rec = vals(last3, "whoopRecovery");
  const rec3 = mean(rec);
  if (rec3 != null && rec.length >= 2 && rec3 < 50) {
    out.push({
      id: "recovery-low", severity: "yellow", title: "Recovery below 50",
      detail: `Whoop recovery 3-day average ${Math.round(rec3)}%.`,
      action: "Pause caffeine entirely and add a rest day.", source: "Caffeine Protocol",
    });
  }

  // --- RHR drift: +5 bpm over the prior 7-day average (Hormonal Protection)
  const rhrToday = (byDate.get(today) ?? byDate.get(addDaysISO(today, -1)))?.rhr;
  const rhrBase = mean(vals(window(7, 1), "rhr"));
  if (rhrToday != null && rhrBase != null && vals(window(7, 1), "rhr").length >= 4 && rhrToday >= rhrBase + 5) {
    out.push({
      id: "rhr-drift", severity: "yellow", title: "Resting HR drifting up",
      detail: `${rhrToday} bpm vs a ${rhrBase.toFixed(0)} bpm 7-day average.`,
      action: "Early sign of allostatic load — drop one caffeine dose for 5 days.", source: "Hormonal Protection",
    });
  }

  // --- HRV drift: −15% off the 30-day baseline (Hormonal Protection)
  const hrv3 = mean(vals(last3, "hrv"));
  const hrvBaseVals = vals(window(30, 3), "hrv");
  const hrvBase = mean(hrvBaseVals);
  if (hrv3 != null && hrvBase != null && hrvBaseVals.length >= 10 && hrv3 < hrvBase * 0.85) {
    out.push({
      id: "hrv-drift", severity: "yellow", title: "HRV down >15% from baseline",
      detail: `3-day average ${hrv3.toFixed(0)} ms vs a ${hrvBase.toFixed(0)} ms 30-day baseline.`,
      action: "Force a caffeine-free day and reassess.", source: "Hormonal Protection",
    });
  }

  // --- Caffeine over the phase ceiling (Caffeine Protocol)
  const ceiling = caffeineCeilingMg(phase?.name);
  const overDays = last3.filter(l => l.caffeineMg != null && ceiling != null && l.caffeineMg > ceiling);
  if (ceiling != null && overDays.length > 0) {
    out.push({
      id: "caffeine-ceiling", severity: "yellow", title: "Caffeine over the phase ceiling",
      detail: `${overDays.length} of the last 3 days above ${ceiling} mg (${phase?.name}).`,
      action: `Keep to ${ceiling} mg/day this phase.`, source: "Caffeine Protocol",
    });
  }

  // --- Protein floor (Macros) — 7-day average vs the phase target
  const prot = vals(last7, "proteinG");
  const prot7 = mean(prot);
  if (phase && prot7 != null && prot.length >= 4 && prot7 < phase.protein - 10) {
    out.push({
      id: "protein-floor", severity: "yellow", title: "Protein under the phase floor",
      detail: `7-day average ${Math.round(prot7)} g vs ${phase.protein} g target.`,
      action: "Protein protects lean mass, most of all in deficits — bring it back to target.", source: "Macros & Diet",
    });
  }

  // --- Fat floor: 0.40 g/lb bodyweight (Macros)
  const fat = vals(last7, "fatG");
  const fat7 = mean(fat);
  const bw = latestTrend(logs);
  if (fat7 != null && bw != null && fat.length >= 4 && fat7 < 0.4 * bw - 2) {
    out.push({
      id: "fat-floor", severity: "yellow", title: "Fat under the hormonal floor",
      detail: `7-day average ${Math.round(fat7)} g vs ${Math.round(0.4 * bw)} g (0.40 g/lb).`,
      action: "Fat is steroid-hormone substrate — keep at or above the floor.", source: "Hormonal Protection",
    });
  }

  // --- Steps floor: 8,000/day (Hormonal Protection)
  const steps = vals(last7, "steps");
  const steps7 = mean(steps);
  if (steps7 != null && steps.length >= 4 && steps7 < 8000) {
    out.push({
      id: "steps-floor", severity: "info", title: "Steps below the 8,000 floor",
      detail: `7-day average ${Math.round(steps7).toLocaleString()} (plan target 12,000).`,
      action: "Walk more — the TDEE model assumes 12k/day.", source: "Hormonal Protection",
    });
  }

  // --- Endocrine Stage 1 (subjective): 2 weeks of low energy / libido (Triggers)
  const last14 = window(14);
  const energy = vals(last14, "energy"), libido = vals(last14, "libido");
  const e14 = mean(energy), l14 = mean(libido);
  if ((e14 != null && energy.length >= 10 && e14 <= 4) || (l14 != null && libido.length >= 10 && l14 <= 4)) {
    out.push({
      id: "endocrine-subjective", severity: "yellow", title: "Endocrine Stage 1 — subjective flags",
      detail: `Two weeks of low ${e14 != null && e14 <= 4 ? `energy (avg ${e14.toFixed(1)})` : ""}${e14 != null && e14 <= 4 && l14 != null && l14 <= 4 ? " and " : ""}${l14 != null && l14 <= 4 ? `libido (avg ${l14.toFixed(1)})` : ""}.`,
      action: "Pause loss, drop the deficit to zero, and contact your physician.", source: "Triggers & Rules",
    });
  }

  // --- Pace off target for 2 consecutive completed weeks (Triggers)
  if (week >= 3) {
    const wkAvg = (w: number) => {
      const ws = logs.filter(l => l.week === w).map(l => l.morningWeight).filter((x): x is number => x != null);
      return ws.length >= 3 ? mean(ws) : null; // one or two weigh-ins are mostly water
    };
    const a = wkAvg(week - 1), b = wkAvg(week - 2), c = wkAvg(week - 3);
    const p1 = phaseConstForWeek(week - 1), p2 = phaseConstForWeek(week - 2);
    // Only while that phase is still running: last week's gate says nothing about this week's cut.
    if (a != null && b != null && c != null && p1 && p2 && p1.id === p2.id && phaseConstForWeek(week)?.id === p1.id) {
      const v1 = evaluatePace(p1, a - b), v2 = evaluatePace(p2, b - c);
      if (v1.kind !== "on_target" && v1.kind === v2.kind) {
        out.push({
          id: "pace-off", severity: v1.flag === "red" ? "red" : "yellow", title: "Pace off target 2 weeks running",
          detail: v1.message,
          action: v1.kcalDelta ? `Adjust intake ${v1.kcalDelta > 0 ? "+" : "−"}${Math.abs(v1.kcalDelta)} kcal/day (pace gap × 500) and hold it 7 days.` : "Review intake against your observed TDEE.",
          source: "Triggers & Rules",
        });
      }
    }
  }

  const rank = { red: 0, yellow: 1, info: 2 } as const;
  return out.sort((x, y) => rank[x.severity] - rank[y.severity]);
}
