import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MACROS, APPROVED_FOODS, PHASES, DAY_TYPES, type DayType, getPhaseForWeek, PROGRAM_START, VERSION, PROTOCOL_VERSION } from "@/lib/planData";
import type { Settings } from "@shared/schema";
import { localTodayISO, programWeek } from "@/lib/progress";
import { cn } from "@/lib/utils";

const TYPE_LABEL: Record<DayType["type"], string> = { train: "Train", rest: "Rest", refeed: "Refeed" };
const TYPE_DOT: Record<DayType["type"], string> = { train: "bg-primary", rest: "bg-muted-foreground", refeed: "bg-chart-2" };

export default function Macros() {
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const currentPhaseName = getPhaseForWeek(Math.max(1, programWeek(localTodayISO(), programStart)))?.name ?? null;
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · §3</div>
        <h1 className="text-xl font-semibold tracking-tight">Macros & diet</h1>
        <p className="text-sm text-muted-foreground">Spec {VERSION} / protocol {PROTOCOL_VERSION} · one row per phase, {MACROS.length} phases. Protein is anchored to <strong className="text-foreground">phase-average fat-free mass</strong>, not bodyweight; fat then carbs are back-solved from the remaining calories. The intake column is the weekly average across that phase&apos;s day-type rotation and is the canonical number used in all deficit math.</p>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">Macros by phase (weekly average)</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Phase</th>
                  <th className="pr-3">Weeks</th>
                  <th className="pr-3 text-right">Intake</th>
                  <th className="pr-3 text-right">TDEE</th>
                  <th className="pr-3 text-right">Protein</th>
                  <th className="pr-3 text-right">Fat</th>
                  <th className="pr-3 text-right">Fat %</th>
                  <th className="pr-3 text-right">Carbs</th>
                </tr>
              </thead>
              <tbody>
                {MACROS.map((m, i) => {
                  const phase = PHASES[i];
                  return (
                    <tr key={m.phase} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3 font-medium">{m.phase}</td>
                      <td className="pr-3 text-muted-foreground">{m.weekRange}</td>
                      <td className="pr-3 text-right">{m.kcal.toLocaleString()}</td>
                      <td className="pr-3 text-right text-muted-foreground">{phase.tdee.toLocaleString()}</td>
                      <td className="pr-3 text-right">{m.protein} g</td>
                      <td className="pr-3 text-right">{m.fat} g</td>
                      <td className="pr-3 text-right tabular-nums">{m.fatPct}%</td>
                      <td className="pr-3 text-right">{m.carb} g</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
            <strong className="text-foreground">Intake</strong> is the n-weighted weekly average across the phase&apos;s day types (train / refeed / rest) and is the canonical number used in deficit math. <strong className="text-foreground">Protein anchor:</strong> g per kg of <em>phase-average FFM</em> — 2.4 in build and maintenance phases, 2.8 in cuts while body fat is above 12%, and 3.1 below 12% (the deep cut and all three mini-cuts, which each finish at 10%). That is why protein <em>rises</em> as calories fall: the deficit phases are where muscle is at risk. The gram figures are rounded to whole meal portions. <strong className="text-foreground">Fat</strong> is the greater of 25% of intake or 0.40 g/lb bodyweight; carbs are the remainder, front-loaded onto training and refeed days. Rest-day intake never goes below BMR.
          </p>
        </CardContent>
      </Card>

      <Card data-testid="card-day-type-targets">
        <CardHeader><CardTitle className="text-base">Targets by day type</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Phase</th>
                  <th className="pr-3">Day type</th>
                  <th className="pr-3">Days</th>
                  <th className="pr-3 text-right">kcal</th>
                  <th className="pr-3 text-right">Protein</th>
                  <th className="pr-3 text-right">Carbs</th>
                  <th className="pr-3 text-right">Fat</th>
                  <th className="pr-3 text-right">Fat %</th>
                </tr>
              </thead>
              <tbody>
                {DAY_TYPES.map((d, i) => {
                  const firstOfPhase = i === 0 || DAY_TYPES[i - 1].phase !== d.phase;
                  const isNow = d.phase === currentPhaseName;
                  const fatPct = Math.round((d.fat * 9 / d.kcal) * 100);
                  // Only deficit phases have to clear the 25% fat floor (1 point of rounding slack);
                  // maintenance and build days legitimately sit lower.
                  const phaseType = PHASES.find(p => p.name === d.phase)?.type;
                  const fatFloorOk = !(phaseType === "cut" || phaseType === "deep_cut") || fatPct >= 24;
                  return (
                    <tr
                      key={d.id}
                      data-testid={`row-day-type-${d.id}`}
                      className={cn("border-border", firstOfPhase && i > 0 && "border-t", isNow && "bg-primary/5")}
                    >
                      <td className="py-1.5 pr-3 font-medium whitespace-nowrap">
                        {firstOfPhase && <>{d.phase}{isNow && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-primary">now</span>}</>}
                      </td>
                      <td className="pr-3 whitespace-nowrap">
                        <span className={cn("inline-block w-2 h-2 rounded-full mr-2", TYPE_DOT[d.type])} />{TYPE_LABEL[d.type]}
                      </td>
                      <td className="pr-3 text-muted-foreground">{d.freq}</td>
                      <td className="pr-3 text-right">{d.kcal.toLocaleString()}</td>
                      <td className="pr-3 text-right">{d.protein} g</td>
                      <td className="pr-3 text-right">{d.carb} g</td>
                      <td className="pr-3 text-right">{d.fat} g</td>
                      <td className={cn("pr-3 text-right", fatFloorOk ? "text-muted-foreground" : "text-destructive")}>{fatPct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
            One row per day type in each phase, from the §4 day-cycling table. These are the daily targets behind the weekly averages above. A fat % shown in red is a day in a deficit phase sitting under the 25% fat floor.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Day-type rotation</CardTitle></CardHeader>
        <CardContent className="text-sm leading-relaxed space-y-2">
          <div className="flex justify-between gap-3"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Maintenance phases</span><span className="tabular-nums text-muted-foreground text-right">1 flat day type every day (train &amp; rest)</span></div>
          <div className="flex justify-between gap-3"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Cut A / Cut B</span><span className="tabular-nums text-muted-foreground text-right">5 train + 2 rest</span></div>
          <div className="flex justify-between gap-3"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Cut C / D · Mini-cuts</span><span className="tabular-nums text-muted-foreground text-right">4 train + 2 rest + 1 refeed</span></div>
          <div className="flex justify-between gap-3"><span><span className="inline-block w-2 h-2 rounded-full bg-primary mr-2" />Build 1 / 2 / 3</span><span className="tabular-nums text-muted-foreground text-right">5 train + 2 rest</span></div>
          <p className="text-xs text-muted-foreground pt-2">
            <strong className="text-foreground">Maintenance phases</strong> (M0 discovery, Gates, Diet break, Reverse diet) run one flat target every day, with no train/rest split, to measure or restore metabolism. They have a single row in the table above.
          </p>
          <p className="text-xs text-muted-foreground pt-2">
            <strong className="text-foreground">Refeed days</strong> appear in the deeper cuts and mini-cuts (Cut C onward): one training day a week becomes a higher-carbohydrate plate — protein unchanged, fat held at or a little above its floor — on <strong className="text-foreground">Saturday, the heaviest session</strong>, to fuel it and top up glycogen. The Dashboard and Daily Log targets follow the same Mon/Tue/Thu/Fri train · Sat refeed · Wed/Sun rest calendar.
          </p>
          <p className="text-xs text-muted-foreground pt-2">
            5 lifting sessions/week, ~80 min each; steps held flat at <strong className="text-foreground">12,000/day</strong> across every phase.
          </p>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base">Approved foods</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <Group title="Proteins" items={APPROVED_FOODS.proteins} />
            <Group title="Carbs" items={APPROVED_FOODS.carbs} />
            <Group title="Fats" items={APPROVED_FOODS.fats} />
            <Group title="Fruits" items={APPROVED_FOODS.fruits} />
            <Group title="Vegetables" items={APPROVED_FOODS.vegetables} />
            <Group title="Beverages" items={APPROVED_FOODS.beverages} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base text-destructive">Off-limits</CardTitle></CardHeader>
          <CardContent className="text-sm">
            <ul className="space-y-1.5">
              {APPROVED_FOODS.forbidden.map(o => (
                <li key={o} className="flex gap-2"><span className="text-destructive">✗</span><span>{o}</span></li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground mt-4 leading-relaxed">
              <strong className="text-foreground">Fat floor:</strong> every day type sits at or above the greater of 25% of intake and 0.40 g/lb bodyweight — a hedge on testosterone at low body fat. Ratio Protein yogurt is the only allowed dairy.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Refeed, rest-day and maintenance rules</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed">
          <p><strong>Maintenance gates</strong> are true maintenance, not surpluses: intake equals the modelled TDEE, flat across all seven days. Every gate is also where you <strong>re-baseline TDEE empirically</strong> from the prior four weeks of paired intake and actual weight change — after that, your observed TDEE replaces the model. The modelled figure carries a ±225 kcal band and is more likely overstated than understated, so expect the empirical number to come in lower.</p>
          <p><strong>Refeeds.</strong> One training day converts to a refeed in any deficit phase running below 15% body fat — the phases where the day-mix column above shows a refeed. Carbs are lifted, fat holds its floor, protein stays at the phase target. <strong>Rest days</strong> are the low-calorie end of the rotation but never dip below BMR.</p>
          <p><strong>Social meals</strong> are not built into the plan. If they happen, log honestly — the weekly review will absorb a single deviation, and the Empirical Plan re-bases your intake off the rolling empirical TDEE if the trend drifts.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function Group({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5">{title}</div>
      <ul className="space-y-1">
        {items.map(i => <li key={i} className="flex gap-2"><span className="text-primary">✓</span><span>{i}</span></li>)}
      </ul>
    </div>
  );
}
