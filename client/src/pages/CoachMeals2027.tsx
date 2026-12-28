import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DAY_TYPES, getPhaseForWeek, PROGRAM_START } from "@/lib/planData";
import type { Settings } from "@shared/schema";
import { localTodayISO, programWeek } from "@/lib/progress";
import { cn } from "@/lib/utils";
import {
  COACH_2027, FOOD_LISTS_2027, CARB_CUP_NOTE_2027, dayTotals, mealTotals, weeklyAverage, amountText, foodText,
  type Col27, type Day27, type Units, type Weighing,
} from "@/lib/coachPlan2027";

// Your coach's 2027 meal plan: one menu for the six training days and one for the
// rest day, as written on the sheet apart from your two swaps (lean minced beef
// for "lean protein", jasmine rice for honey), each marked on its line. Nothing is
// rescaled to the phase targets here. The calories and macros are estimates; the
// sheet gives none. This is the app's only meal plan: the app's own menus and the
// older Cut 5 coach plan were retired (archive/retired-meal-plans/).
const COLS: { key: Col27; label: string }[] = [
  { key: "protein", label: "Protein" }, { key: "carbs", label: "Carbs" }, { key: "veg", label: "Vegetables" }, { key: "fats", label: "Fats" },
];

// Keys kept from the retired Coach Meal Plan page, so a saved units / weighing choice carries over.
const load = <T extends string>(k: string, fallback: T, ok: readonly T[]): T => {
  try { const v = localStorage.getItem(k) as T | null; return v && ok.includes(v) ? v : fallback; } catch { return fallback; }
};
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

export default function CoachMeals2027() {
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const phaseName = getPhaseForWeek(Math.max(1, programWeek(localTodayISO(), programStart)))?.name ?? null;

  const [weighing, setWeighing] = useState<Weighing>(() => load("coachMeals.weighing", "cooked", ["cooked", "raw"] as const));
  const [units, setUnits] = useState<Units>(() => load("coachMeals.units", "metric", ["metric", "imperial"] as const));
  useEffect(() => save("coachMeals.weighing", weighing), [weighing]);
  useEffect(() => save("coachMeals.units", units), [units]);

  const avg = weeklyAverage(weighing);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · coach plan (2027)</div>
        <h1 className="text-xl font-semibold tracking-tight">Coach meal plan 2027</h1>
        <p className="text-sm text-muted-foreground max-w-3xl">
          The meals from your coach&apos;s 2027 sheet: one menu for the six training days and one for the rest day.
          Amounts are the coach&apos;s and are not adjusted to your phase targets. Two swaps are yours: lean minced beef
          wherever the sheet says lean protein, and 3 tbsp of cooked jasmine rice in place of each ½ tbsp of honey.
          The small grey line under a swapped food shows what the coach wrote. The sheet gives no calories, so the
          kcal and macro figures here are estimates.
        </p>
      </header>

      <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Units</span>
          <Button size="sm" variant={units === "metric" ? "default" : "outline"} onClick={() => setUnits("metric")} data-testid="button-units-metric">Metric (g)</Button>
          <Button size="sm" variant={units === "imperial" ? "default" : "outline"} onClick={() => setUnits("imperial")} data-testid="button-units-imperial">Coach&apos;s units (oz, cups)</Button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Meat weighed</span>
          <Button size="sm" variant={weighing === "cooked" ? "default" : "outline"} onClick={() => setWeighing("cooked")} data-testid="button-weigh-cooked">Cooked</Button>
          <Button size="sm" variant={weighing === "raw" ? "default" : "outline"} onClick={() => setWeighing("raw")} data-testid="button-weigh-raw">Raw</Button>
        </div>
      </div>

      <div className="text-sm tabular-nums" data-testid="coach2027-week">
        <span className="text-muted-foreground">Average day across the week (6 training + 1 rest): </span>
        <strong>about {(Math.round(avg.kcal / 10) * 10).toLocaleString()} kcal</strong>
        <span className="text-muted-foreground"> · P {Math.round(avg.p)} · C {Math.round(avg.c)} · F {Math.round(avg.f)}</span>
      </div>

      <div className="space-y-4">
        {COACH_2027.map(d => <DayCard key={d.id} day={d} units={units} weighing={weighing} phaseName={phaseName} />)}
      </div>

      <Card data-testid="card-food-lists">
        <CardHeader><CardTitle className="text-base">Food lists</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Where a meal says a carb of your choice, vegetables or a serving of fat, pick from these. The protein list
            is what the coach&apos;s &ldquo;lean protein&rdquo; lines allow; you have set those to lean minced beef.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <FoodList title="Protein" items={FOOD_LISTS_2027.protein} />
            <FoodList title="Carbs" items={FOOD_LISTS_2027.carbs} />
            <FoodList title="Vegetables" items={FOOD_LISTS_2027.veg} />
            <div>
              <div className="font-medium mb-1.5">Fats · one serving is</div>
              <ul className="space-y-0.5 text-muted-foreground">
                {FOOD_LISTS_2027.fats.map(f => (
                  <li key={f.source} className="flex justify-between gap-2">
                    <span>{f.source}</span><span className="tabular-nums whitespace-nowrap">{f[units]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="text-sm text-muted-foreground"><strong className="text-foreground">Coach&apos;s note on carbs.</strong> {CARB_CUP_NOTE_2027}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">About the estimates</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2 leading-relaxed">
          <p>The foods and amounts are your coach&apos;s. The calories and macros are worked out by this app from typical food values ({weighing} weight for meat) and are not on the sheet.</p>
          <p><strong className="text-foreground">Counted as:</strong> minced beef as 5% fat, a cup of &ldquo;your choice&rdquo; carbs as cooked jasmine rice (about 45 g carbs), a serving of fat as the average of the fat list (about 13.5 g fat), Greek yogurt as 0% fat, berries as blueberries, and 10 walnuts as 10 halves (about 20 g).</p>
          <p>Use 10% fat mince, full-fat yogurt or whole walnuts and the real day runs higher than shown.</p>
          <p><strong className="text-foreground">Your swaps.</strong> Minced beef in place of chicken breast as the lean protein takes protein down by about 8 g a day and fat up by about 10 g. Rice in place of honey keeps the carbs the same.</p>
          <p>The snack is listed in the first column on the sheet; it is shown here with the berries under Carbs and the walnuts under Fats.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function FoodList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="font-medium mb-1.5">{title}</div>
      <ul className="space-y-0.5 text-muted-foreground">{items.map(i => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

function DayCard({ day, units, weighing, phaseName }: { day: Day27; units: Units; weighing: Weighing; phaseName: string | null }) {
  const t = dayTotals(day, weighing);
  // Your current phase's target for the same kind of day, for comparison only.
  const target = phaseName ? DAY_TYPES.find(d => d.phase === phaseName && d.type === day.id) : undefined;
  const diff = target ? Math.round((t.kcal - target.targetKcal) / 10) * 10 : null;
  return (
    <Card data-testid={`card-coach2027-${day.id}`}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={cn("inline-block w-2 h-2 rounded-full", day.id === "train" ? "bg-primary" : "bg-muted-foreground")} />
            <CardTitle className="text-base">{day.label}</CardTitle>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">{day.perWeek}×/wk</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums pt-1" data-testid={`coach2027-totals-${day.id}`}>
          <span><strong>about {(Math.round(t.kcal / 10) * 10).toLocaleString()}</strong> <span className="text-xs text-muted-foreground">kcal</span></span>
          <span>P <strong>{Math.round(t.p)}</strong></span>
          <span>C <strong>{Math.round(t.c)}</strong></span>
          <span>F <strong>{Math.round(t.f)}</strong></span>
          <span className="text-xs text-muted-foreground ml-auto">estimate</span>
        </div>
        {target && diff != null && (
          <div className="text-xs text-muted-foreground tabular-nums pt-1" data-testid={`coach2027-vs-phase-${day.id}`}>
            The plan&apos;s {target.phase} {day.id === "train" ? "train" : "rest"}-day target: {target.targetKcal.toLocaleString()} kcal · P {target.targetProtein} · C {target.targetCarb} · F {target.targetFat}
            <span className={cn("ml-1", diff > 0 ? "text-amber-500" : "text-muted-foreground")}>(coach plan {diff > 0 ? "+" : ""}{diff.toLocaleString()} kcal)</span>
          </div>
        )}
      </CardHeader>
      <CardContent className="pt-0">
        {/* Phone: one block per meal */}
        <div className="md:hidden divide-y divide-border/50">
          {day.meals.map(m => {
            const mt = mealTotals(m, weighing);
            return (
              <div key={m.name} className="py-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">P {Math.round(mt.p)} · C {Math.round(mt.c)} · F {Math.round(mt.f)}</span>
                </div>
                {m.items.map((i, n) => (
                  <div key={n} className="flex gap-2 mt-1">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground pt-0.5">{COLS.find(c => c.key === i.col)!.label}</span>
                    <span>
                      <span className="tabular-nums font-medium">{amountText(i, units)}</span> {foodText(i)}
                      {i.note && <span className="block text-[11px] text-muted-foreground">{i.note}</span>}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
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
              {day.meals.map(m => {
                const mt = mealTotals(m, weighing);
                return (
                  <tr key={m.name} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">{m.name}</td>
                    {COLS.map(c => (
                      <td key={c.key} className="py-2 pr-3">
                        {m.items.filter(i => i.col === c.key).map((i, n) => (
                          <div key={n} className="mb-1">
                            <div><span className="tabular-nums font-medium">{amountText(i, units)}</span> {foodText(i)}</div>
                            {i.note && <div className="text-[11px] text-muted-foreground">{i.note}</div>}
                          </div>
                        ))}
                      </td>
                    ))}
                    <td className="py-2 pr-1 text-right tabular-nums text-xs text-muted-foreground whitespace-nowrap">
                      {Math.round(mt.p)} · {Math.round(mt.c)} · {Math.round(mt.f)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
