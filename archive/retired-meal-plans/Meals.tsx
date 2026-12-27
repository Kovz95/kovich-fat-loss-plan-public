import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DAY_TYPES, type DayType, getPhaseForWeek, PROGRAM_START } from "@/lib/planData";
import type { Settings } from "@shared/schema";
import { localTodayISO, programWeek } from "@/lib/progress";
import { cn } from "@/lib/utils";

// Phase tabs mirror the 18 phases of the three-year recomposition (spec v2.1 / protocol v3.5).
// Names match DAY_TYPES[].phase exactly so the filter below resolves.
const PHASE_TABS = [
  "M0 discovery", "Cut A", "Gate 1", "Cut B", "Gate 2", "Cut C", "Diet break", "Cut D -> 10%", "Reverse diet",
  "Build 1", "Mini-cut 1", "Gate C1", "Build 2", "Mini-cut 2", "Gate C2", "Build 3", "Mini-cut 3", "Gate C3",
] as const;

const TYPE_LABEL: Record<DayType["type"], string> = {
  train: "Train",
  rest: "Rest",
  refeed: "Refeed",
};

const TYPE_DOT: Record<DayType["type"], string> = {
  train: "bg-primary",
  rest: "bg-muted-foreground",
  refeed: "bg-chart-2",
};

export default function Meals() {
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const currentPhaseName = getPhaseForWeek(Math.max(1, programWeek(localTodayISO(), programStart)))?.name ?? "M0 discovery";
  const [activePhase, setActivePhase] = useState<string>(currentPhaseName);
  const [touched, setTouched] = useState(false);
  // Open on the phase you're in now (once settings load), unless you've picked one.
  useEffect(() => { if (!touched) setActivePhase(currentPhaseName); }, [currentPhaseName, touched]);
  const dayTypes = DAY_TYPES.filter(d => d.phase === activePhase);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · protocol v3.5 · 18 phases</div>
        <h1 className="text-xl font-semibold tracking-tight">Meal plans</h1>
        <p className="text-sm text-muted-foreground">
          Every day-type is solved to the exact protein / fat / carbohydrate target from the §4 day-cycling table, using the approved whole-food set. Protein is <strong className="text-foreground">FFM-anchored</strong> and keyed to <strong className="text-foreground">measured leanness, not the phase label</strong> (2.4 g/kg build &amp; maintenance, 2.8 g/kg while above 12% body fat, 3.1 g/kg below 12% — so the three mini-cuts, which each end at 10%, take the 3.1 tier just like the deep cut), so it rises going into cuts even as bodyweight falls. Fat follows the plan rule (deficit days floored at 25% of intake or 0.40 g/lb, whichever is higher); on high-carbohydrate surplus days fat sits lower by design. All meat weights are <strong className="text-foreground">cooked oz</strong>; oats are <strong className="text-foreground">dry g</strong>; rice is <strong className="text-foreground">cooked cups</strong>; yogurt is 1 cup = 150 g (Ratio Protein only). Per-meal macros sum to day totals within rounding.
        </p>
      </header>

      {/* Phase tabs */}
      <div className="flex gap-1 border-b border-border overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0" data-testid="tabs-phase">
        {PHASE_TABS.map(p => (
          <button
            key={p}
            onClick={() => { setTouched(true); setActivePhase(p); }}
            data-testid={`tab-${p.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            className={cn(
              "px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0",
              activePhase === p
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {p}{p === currentPhaseName ? " · now" : ""}
          </button>
        ))}
      </div>

      {/* Day-type cards */}
      <div className="grid lg:grid-cols-2 gap-4">
        {dayTypes.map(dt => (
          <DayCard key={dt.id} day={dt} />
        ))}
      </div>

      {/* Schedule + interchange notes */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base">Day-type rotation</CardTitle></CardHeader>
          <CardContent className="text-sm leading-relaxed space-y-2">
            <div className="flex justify-between"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Maintenance phases</span><span className="tabular-nums text-muted-foreground">1 flat plate every day (train &amp; rest)</span></div>
            <div className="flex justify-between"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Cut A / Cut B</span><span className="tabular-nums text-muted-foreground">5 train + 2 rest</span></div>
            <div className="flex justify-between"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Cut C / D · Mini-cuts</span><span className="tabular-nums text-muted-foreground">4 train + 2 rest + 1 refeed</span></div>
            <div className="flex justify-between"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Build 1 / 2 / 3</span><span className="tabular-nums text-muted-foreground">5 train + 2 rest</span></div>
            <p className="text-xs text-muted-foreground pt-2">
              <strong className="text-foreground">Maintenance phases</strong> (M0 discovery, Gates, Diet break, Reverse diet) run one flat plate every day — no train/rest split — to measure or restore metabolism. The card above shows that single plate.
            </p>
            <p className="text-xs text-muted-foreground pt-2">
              <strong className="text-foreground">Refeed days</strong> appear in the deeper cuts and mini-cuts (Cut C onward): one training day a week becomes a higher-carbohydrate plate — protein unchanged, fat held at or a little above its floor — on <strong className="text-foreground">Saturday, the heaviest session</strong>, to fuel it and top up glycogen. The Dashboard and Daily Log targets follow the same Mon/Tue/Thu/Fri train · Sat refeed · Wed/Sun rest calendar.
            </p>
            <p className="text-xs text-muted-foreground pt-2">
              5 lifting sessions/week, ~80 min each; steps held flat at <strong className="text-foreground">12,000/day</strong> across every phase.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Protein interchange</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground leading-relaxed">
            Proteins interchange freely within the approved set (chicken thigh skinless, flank steak, 96/4 ground beef, top sirloin) at <strong className="text-foreground">equal cooked weight</strong> — swap to taste without re-running the math. Whey isolate and Ratio Protein yogurt are NOT interchangeable with cooked proteins (different macros). Sear in refined avocado oil spray; ground beef needs no added cooking fat.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DayCard({ day }: { day: DayType }) {
  const fatKcal = day.fat * 9;
  const fatPct = Math.round((fatKcal / day.kcal) * 100);
  // Deficit days must clear the 25% fat floor; surplus/high-carb build days legitimately sit lower.
  const isDeficitLike = day.type === "rest" || (day.type === "train" && day.carb <= 260);
  const fatFloorOk = !isDeficitLike || fatPct >= 24;
  return (
    <Card data-testid={`card-day-${day.id}`}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={cn("inline-block w-2 h-2 rounded-full", TYPE_DOT[day.type])} />
            <CardTitle className="text-base">{day.phase} · {TYPE_LABEL[day.type]} day</CardTitle>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">{day.freq}</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums pt-1">
          <span><strong className="text-base">{day.kcal.toLocaleString()}</strong> <span className="text-xs text-muted-foreground">kcal</span></span>
          <span>P <strong>{day.protein}</strong> <span className="text-xs text-muted-foreground">g</span></span>
          <span>C <strong>{day.carb}</strong> <span className="text-xs text-muted-foreground">g</span></span>
          <span>F <strong>{day.fat}</strong> <span className="text-xs text-muted-foreground">g</span></span>
          <span className={cn("text-xs ml-auto tabular-nums", fatFloorOk ? "text-muted-foreground" : "text-destructive")}>fat {fatPct}%</span>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b border-border">
                <th className="py-2 pr-2 w-40">Meal</th>
                <th className="pr-2">Food</th>
                <th className="pr-2 text-right w-10">P</th>
                <th className="pr-2 text-right w-10">C</th>
                <th className="pr-2 text-right w-10">F</th>
              </tr>
            </thead>
            <tbody>
              {day.meals.map((m, i) => (
                <tr key={i} className="border-b border-border last:border-0 align-top">
                  <td className="py-2 pr-2 font-medium text-xs">{m.meal}</td>
                  <td className="pr-2 text-xs leading-snug">{m.food}</td>
                  <td className="pr-2 text-right">{m.p}</td>
                  <td className="pr-2 text-right">{m.c}</td>
                  <td className="pr-2 text-right">{m.f}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
