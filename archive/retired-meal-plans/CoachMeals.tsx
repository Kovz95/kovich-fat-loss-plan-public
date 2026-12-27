import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DAY_TYPES, type DayType, getPhaseForWeek, PROGRAM_START } from "@/lib/planData";
import type { Settings } from "@shared/schema";
import { localTodayISO, programWeek } from "@/lib/progress";
import { cn } from "@/lib/utils";
import {
  scaleDay, templateFor, qtyText, foodText, noteText, coachAsWritten, COACH_DAYS_PER_WEEK, FAT_SERVING_KEY, CARB_SWAP_NOTE,
  type Column, type Mode, type Weighing, type ScaledDay, type Units,
} from "@/lib/coachPlan";

// Your coach's Cut 5 meal plan (same meals and ingredients), with quantities
// rescaled to each phase's day-type targets from the day-cycling table.
const PHASE_TABS = [
  "M0 discovery", "Cut A", "Gate 1", "Cut B", "Gate 2", "Cut C", "Diet break", "Cut D -> 10%", "Reverse diet",
  "Build 1", "Mini-cut 1", "Gate C1", "Build 2", "Mini-cut 2", "Gate C2", "Build 3", "Mini-cut 3", "Gate C3",
] as const;

const TYPE_LABEL: Record<DayType["type"], string> = { train: "Train day", rest: "Rest day", refeed: "Refeed day" };
const TYPE_DOT: Record<DayType["type"], string> = { train: "bg-primary", rest: "bg-muted-foreground", refeed: "bg-chart-2" };
const COLS: { key: Column; label: string }[] = [
  { key: "protein", label: "Protein" }, { key: "carbs", label: "Carbs" }, { key: "veg", label: "Vegetables" }, { key: "fats", label: "Fats" },
];

const load = <T extends string>(k: string, fallback: T, ok: readonly T[]): T => {
  try { const v = localStorage.getItem(k) as T | null; return v && ok.includes(v) ? v : fallback; } catch { return fallback; }
};
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

export default function CoachMeals() {
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const currentPhaseName = getPhaseForWeek(Math.max(1, programWeek(localTodayISO(), programStart)))?.name ?? "M0 discovery";
  const [activePhase, setActivePhase] = useState<string>(currentPhaseName);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched) setActivePhase(currentPhaseName); }, [currentPhaseName, touched]);

  const [mode, setMode] = useState<Mode>(() => load("coachMeals.mode", "targets", ["targets", "proportional"] as const));
  const [weighing, setWeighing] = useState<Weighing>(() => load("coachMeals.weighing", "cooked", ["cooked", "raw"] as const));
  useEffect(() => save("coachMeals.mode", mode), [mode]);
  useEffect(() => save("coachMeals.weighing", weighing), [weighing]);
  const [units, setUnits] = useState<Units>(() => load("coachMeals.units", "metric", ["metric", "imperial"] as const));
  useEffect(() => save("coachMeals.units", units), [units]);

  const dayTypes = DAY_TYPES.filter(d => d.phase === activePhase);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · coach plan (Cut 5)</div>
        <h1 className="text-xl font-semibold tracking-tight">Coach meal plan</h1>
        <p className="text-sm text-muted-foreground max-w-3xl">
          Your coach's meals and ingredients, unchanged — only the quantities move to hit each phase's targets.
          Training days (and refeeds) use the coach's training-day meals; rest days use the day-7 meals.
          The small grey amount under each food is the coach's original portion.
        </p>
      </header>

      <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Scale to</span>
          <Button size="sm" variant={mode === "targets" ? "default" : "outline"} onClick={() => setMode("targets")} data-testid="button-mode-targets">Your phase macros</Button>
          <Button size="sm" variant={mode === "proportional" ? "default" : "outline"} onClick={() => setMode("proportional")} data-testid="button-mode-proportional">Coach's proportions</Button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Meat weighed</span>
          <Button size="sm" variant={weighing === "cooked" ? "default" : "outline"} onClick={() => setWeighing("cooked")} data-testid="button-weigh-cooked">Cooked</Button>
          <Button size="sm" variant={weighing === "raw" ? "default" : "outline"} onClick={() => setWeighing("raw")} data-testid="button-weigh-raw">Raw</Button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Units</span>
          <Button size="sm" variant={units === "metric" ? "default" : "outline"} onClick={() => setUnits("metric")} data-testid="button-units-metric">Metric (g)</Button>
          <Button size="sm" variant={units === "imperial" ? "default" : "outline"} onClick={() => setUnits("imperial")} data-testid="button-units-imperial">Imperial (oz, cups)</Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground -mt-5 max-w-3xl">
        {mode === "targets"
          ? "Hits the phase's protein, carbs and fat. Your coach's plan is higher in protein than your phase targets, so protein portions come down and carbs go up."
          : "Every portion moves by the same factor to match the phase's calories, keeping the coach's high-protein balance. Protein, carbs and fat won't match the phase targets exactly."}
      </p>

      <div className="flex gap-1 border-b border-border overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0" data-testid="tabs-phase">
        {PHASE_TABS.map(p => (
          <button key={p} onClick={() => { setTouched(true); setActivePhase(p); }}
            className={cn("px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0",
              activePhase === p ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {p}{p === currentPhaseName ? " · now" : ""}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {dayTypes.map(dt => <CoachDayCard key={dt.id} day={dt} mode={mode} weighing={weighing} units={units} />)}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Swaps and servings</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
          <p><strong className="text-foreground">Fats.</strong> {FAT_SERVING_KEY[units]}.</p>
          <p><strong className="text-foreground">Carbs.</strong> {CARB_SWAP_NOTE[units]}</p>
          <p><strong className="text-foreground">Fixed protein pattern.</strong> Meal 1 is chicken thighs every day; steak (flank or sirloin) is Meal 2 on training days and Meal 3 on rest days; Meal 3 on training days stays chicken thighs and rest-day Meal 2 stays 96/4 beef.</p>
          <p><strong className="text-foreground">Estimates.</strong> Macros use typical values for each food ({weighing} weight for meat). The amounts are rounded to practical portions, so the day lands within a few grams of the target.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function CoachDayCard({ day, mode, weighing, units }: { day: DayType; mode: Mode; weighing: Weighing; units: Units }) {
  const r: ScaledDay = useMemo(
    () => scaleDay(templateFor(day.type), { kcal: day.targetKcal, p: day.targetProtein, c: day.targetCarb, f: day.targetFat }, { mode, weighing }),
    [day, mode, weighing],
  );
  const t = r.totals;
  const cell = (n: number, target: number) => (
    <span><strong>{Math.round(n)}</strong><span className="text-xs text-muted-foreground"> / {target}</span></span>
  );
  return (
    <Card data-testid={`card-coach-${day.id}`}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={cn("inline-block w-2 h-2 rounded-full", TYPE_DOT[day.type])} />
            <CardTitle className="text-base">{day.phase} · {TYPE_LABEL[day.type]}</CardTitle>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">{day.freq}</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums pt-1">
          <span>{cell(t.kcal, day.targetKcal)} <span className="text-xs text-muted-foreground">kcal</span></span>
          <span>P {cell(t.p, day.targetProtein)}</span>
          <span>C {cell(t.c, day.targetCarb)}</span>
          <span>F {cell(t.f, day.targetFat)}</span>
          <span className="text-xs text-muted-foreground ml-auto">plan / target</span>
        </div>
        {(() => {
          const id = day.type === "rest" ? "rest" : "train";
          const o = coachAsWritten(id, weighing);
          const diff = Math.round(o.kcal - day.targetKcal);
          return (
            <div className="text-xs text-muted-foreground tabular-nums pt-1" data-testid={`coach-original-${day.id}`}>
              Coach as written ({id === "rest" ? "rest" : "training"} day, {COACH_DAYS_PER_WEEK[id]}×/wk): {Math.round(o.kcal).toLocaleString()} kcal · P {Math.round(o.p)} · C {Math.round(o.c)} · F {Math.round(o.f)}
              <span className={cn("ml-1", diff > 0 ? "text-amber-500" : "text-muted-foreground")}>({diff > 0 ? "+" : ""}{diff.toLocaleString()} kcal vs this phase)</span>
            </div>
          );
        })()}
      </CardHeader>
      <CardContent className="pt-0">
        {/* Phone: one block per meal */}
        <div className="md:hidden divide-y divide-border/50">
          {r.meals.map(m => (
            <div key={m.name} className="py-2.5 text-sm">
              <div className="flex justify-between">
                <span className="font-medium">{m.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">P {Math.round(m.macros.p)} · C {Math.round(m.macros.c)} · F {Math.round(m.macros.f)}</span>
              </div>
              {m.items.map((i, n) => (
                <div key={n} className="flex gap-2 mt-1">
                  <span className="w-16 shrink-0 text-xs text-muted-foreground pt-0.5">{COLS.find(c => c.key === i.col)!.label}</span>
                  <span className={cn(i.qty === 0 && "text-muted-foreground")}>
                    {i.qty === 0 ? <span>Skip {foodText(i, units).toLowerCase()} today</span> : <><span className="tabular-nums font-medium">{qtyText(i, i.qty, units)}</span> {foodText(i, units)}</>}
                    {i.qty !== i.base && <span className="text-[11px] text-muted-foreground tabular-nums"> · coach {qtyText(i, i.base, units)}</span>}
                    {i.qty > 0 && noteText(i, units) && <span className="block text-[11px] text-muted-foreground">{noteText(i, units)}</span>}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b border-border">
                <th className="py-2 pr-3 w-28">Meal</th>
                {COLS.map(c => <th key={c.key} className="pr-3">{c.label}</th>)}
                <th className="pr-1 text-right w-24 tabular-nums">P · C · F</th>
              </tr>
            </thead>
            <tbody>
              {r.meals.map(m => (
                <tr key={m.name} className="border-b border-border/50 align-top">
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">{m.name}</td>
                  {COLS.map(c => (
                    <td key={c.key} className="py-2 pr-3">
                      {m.items.filter(i => i.col === c.key).map((i, n) => (
                        <div key={n} className="mb-1">
                          <div className={cn(i.qty === 0 && "text-muted-foreground")}>
                            {i.qty === 0 ? <>Skip {foodText(i, units).toLowerCase()}</> : <>
                              <span className="tabular-nums font-medium">{qtyText(i, i.qty, units)}</span>{" "}
                              {foodText(i, units)}
                            </>}
                          </div>
                          {i.qty !== i.base && <div className="text-[11px] text-muted-foreground tabular-nums">coach {qtyText(i, i.base, units)}</div>}
                          {i.qty > 0 && noteText(i, units) && <div className="text-[11px] text-muted-foreground">{noteText(i, units)}</div>}
                        </div>
                      ))}
                    </td>
                  ))}
                  <td className="py-2 pr-1 text-right tabular-nums text-xs text-muted-foreground whitespace-nowrap">
                    {Math.round(m.macros.p)} · {Math.round(m.macros.c)} · {Math.round(m.macros.f)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
