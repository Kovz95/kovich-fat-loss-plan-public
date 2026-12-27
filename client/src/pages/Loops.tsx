import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { LOOP_ARCHITECTURE, LoopPart, LONGTERM_LOOPS, TARGET, ENDPOINT_SCENARIOS, ffmiFromFfm, weeklySetTargetsFor } from "@/lib/planData";
import { TrendingUp, Info } from "lucide-react";
import { useProgramStart, fmtMonth } from "@/hooks/use-program-start";
import { weekStartDate, weekEndDate } from "@shared/phaseSchedule";

function kindColor(kind: LoopPart["kind"]): string {
  if (kind === "minicut") return "text-[color:var(--chart-terra,#A84B2F)]";
  if (kind === "gate") return "text-muted-foreground";
  return "text-primary";
}

// Per-part coaching note. Text is generated from the part's own numbers so it can
// never drift out of sync with the phase table above it.
// Set counts follow the active plan's baseline (140 standard, 145 recovery), same as Training / Plan Overview.
type SetTargets = ReturnType<typeof weeklySetTargetsFor>;
function phaseNote(p: LoopPart, sets: SetTargets): string {
  const wk = `Wk ${p.weekStart}-${p.weekEnd}`;
  if (p.kind === "bulk") {
    return `${wk}. ${p.weeks} weeks at ${p.kcal.toLocaleString()} kcal on training days' weekly average, protein ${p.protein} g/day. Scale weight climbs ${p.startW.toFixed(1)} → ${p.endW.toFixed(1)} lb at ${p.pace} lb/wk, body fat ${p.startBf.toFixed(1)} → ${p.endBf.toFixed(1)}%. Full build volume (${sets.build} sets/wk). Drive the six tracked lifts up week over week; the surplus is small, so a fast scale climb means the surplus drifted — recompute it off your trailing 2-week average, not off the forecast.`;
  }
  if (p.kind === "minicut") {
    return `${wk}. ${p.weeks} weeks stripping ${(p.startW - p.endW).toFixed(1)} lb at ${p.pace} lb/wk to bring body fat from ${p.startBf.toFixed(1)}% back to the ${p.endBf.toFixed(1)}% floor. Protein goes UP to ${p.protein} g/day (the cut g/kg-FFM rule) to spare muscle; weekly sets drop to ${sets.cut}. Hold training intensity — the strength index is the halt criterion, not the scale.`;
  }
  return `${wk}. ${p.weeks}-week maintenance hold at ${p.kcal.toLocaleString()} kcal, protein ${p.protein} g/day. DEXA + full lab panel. This is the GATE: only start the next build if the panel is healthy, and re-measure your real maintenance TDEE here so the next surplus is anchored to observed data rather than the model.`;
}

export default function Loops() {
  const programStart = useProgramStart();
  const { data: volumeData } = useQuery<{ totalSetsBaseline: number; setsAsWritten?: boolean }>({ queryKey: ["/api/volume"] });
  const setTargets = weeklySetTargetsFor(volumeData?.totalSetsBaseline, volumeData?.setsAsWritten);
  const noteByLoop = Object.fromEntries(LONGTERM_LOOPS.map((l) => [l.loop, l.note]));
  const goalFfmi = ffmiFromFfm(TARGET.ffmLb);
  const v1 = ENDPOINT_SCENARIOS[0];
  const endpointLabel = `${v1.endpoint.weightLb} lb at ${v1.endpoint.bfPct}% BF (FFM ${v1.endpoint.ffmLb} lb, raw FFMI ${v1.ffmi.raw}) by Wk ${v1.endpoint.week}`;
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Roadmap reference · spec v2.1 / protocol v3.5 · build cycles</div>
        <h1 className="text-xl font-semibold tracking-tight">The 3 build cycles that follow the cut arc</h1>
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Goal: {TARGET.weightLb} lb at {TARGET.bfPct}% BF — FFM {TARGET.ffmLb} lb, raw FFMI {TARGET.ffmiRaw}.</strong> The Three-Year Recomposition Protocol runs {TARGET.horizonWeeks} weeks in two arcs. The first arc cuts to {TARGET.cutBottomWeight} lb at {TARGET.cutBottomBf}% BF (Wk {TARGET.cutBottomWeek}) and reverse-diets back to {TARGET.postReverseWeight} lb. Everything on this page is the second arc: three build cycles, each one a build block → a mini-cut back to the {TARGET.bfFloor}% BF floor → a two-week gate with DEXA and labs. The v1 realistic forecast lands at {endpointLabel} — short of the {TARGET.ffmLb} lb FFM goal, which is honest: the goal is the target line, not a promise this horizon reaches it. See the <Link href="/plan" className="text-primary hover:underline">Plan Overview</Link> for the full phase table and both forecast brackets.
        </p>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Info className="w-4 h-4" /> How to read this</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
          <p>Every cycle has the same three parts:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Build</strong> — a small surplus (170-200 kcal/day) at full training volume, <strong>{setTargets.build} sets/wk</strong>. Body fat is allowed to drift up to the {TARGET.bfCeiling}% ceiling and no further.</li>
            <li><strong>Mini-cut</strong> — 8 weeks at a ~435 kcal deficit back down to the <strong>{TARGET.bfFloor}% floor</strong>, protein raised, volume cut to {setTargets.cut} sets/wk.</li>
            <li><strong>Gate</strong> — 2 weeks at maintenance. DEXA + labs, and the go/no-go decision for the next cycle. Also where you re-measure maintenance TDEE.</li>
          </ul>
          <p>Weights, BF%, FFM and FFMI are shown at each part's <em>end</em>. <strong className="text-foreground">FFMI is shown raw / adjusted</strong> — the goal is <strong className="text-foreground">raw FFMI {TARGET.ffmiRaw}</strong> (FFM {TARGET.ffmLb} lb, adjusted {goalFfmi.adjusted}); the adjusted (Kouri height-corrected) number is smaller. Calories are <strong>modelled starting points</strong>. Intake is always a function of your measured weight, never of the forecast weight in these tables — after four weeks of paired intake and trend data, your observed TDEE replaces the model.</p>
        </CardContent>
      </Card>

      {LOOP_ARCHITECTURE.map((L) => {
        const totalWeeks = L.parts.reduce((s, p) => s + p.weeks, 0);
        return (
          <Card key={L.loop}>
            <CardHeader>
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-0.5">
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-primary" />
                    {L.loop}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Age ~{L.ageStart} at start · {totalWeeks} wk total · {L.startW.toFixed(1)} → peak {L.peakW.toFixed(1)} → <strong className="text-foreground">{L.cutW.toFixed(1)} lb @ {TARGET.bfFloor}%</strong>
                  </p>
                </div>
                <div className="flex gap-4 text-right">
                  <div>
                    <div className="text-lg font-semibold tabular-nums">{L.netFfm > 0 ? "+" : ""}{L.netFfm.toFixed(1)}</div>
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">net FFM (lb)</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold tabular-nums">{L.cutFfmiRaw.toFixed(1)}</div>
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">end FFMI (raw)</div>
                    <div className="text-[10px] text-muted-foreground tabular-nums">{L.cutFfmiAdj.toFixed(1)} adj</div>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground italic">{noteByLoop[L.loop]}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground border-b border-border">
                      <th className="py-2 pr-3">Phase</th>
                      <th className="pr-3">Wks</th>
                      <th className="pr-3">Dates</th>
                      <th className="pr-3 text-right">Weight</th>
                      <th className="pr-3 text-right">BF%</th>
                      <th className="pr-3 text-right">End FFM</th>
                      <th className="pr-3 text-right">FFMI<br/><span className="font-normal normal-case">raw / adj</span></th>
                      <th className="pr-3 text-right">kcal/d</th>
                      <th className="pr-3 text-right">Protein</th>
                      <th className="pr-3 text-right">Pace/wk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {L.parts.map((p) => (
                      <tr key={p.phase} className={"border-b border-border last:border-0 " + (p.kind === "minicut" ? "bg-primary/5 " : p.kind === "gate" ? "bg-muted/40 " : "")}>
                        <td className="py-2 pr-3">
                          <span className={"font-medium " + kindColor(p.kind)}>{p.phase}</span>
                        </td>
                        <td className="pr-3 text-muted-foreground">{p.weeks}</td>
                        <td className="pr-3 text-muted-foreground text-xs">{fmtMonth(weekStartDate(programStart, p.weekStart))} → {fmtMonth(weekEndDate(programStart, p.weekEnd))}</td>
                        <td className="pr-3 text-right">{p.startW.toFixed(1)}→{p.endW.toFixed(1)}</td>
                        <td className="pr-3 text-right">{p.startBf.toFixed(1)}→{p.endBf.toFixed(1)}%</td>
                        <td className="pr-3 text-right">{p.ffm.toFixed(1)}</td>
                        <td className="pr-3 text-right"><span className="font-medium">{p.ffmiRaw.toFixed(1)}</span><span className="text-muted-foreground text-xs"> / {p.ffmiAdj.toFixed(1)}</span></td>
                        <td className="pr-3 text-right">{p.kcal.toLocaleString()}</td>
                        <td className="pr-3 text-right">{p.protein} g</td>
                        <td className="pr-3 text-right">{p.pace} lb</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-2">
                {L.parts.map((p) => (
                  <div key={p.phase} className="text-xs leading-relaxed">
                    <span className={"font-medium " + kindColor(p.kind)}>{p.phase}</span>
                    <span className="text-muted-foreground"> — {phaseNote(p, setTargets)}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}

      <Card className="border-border bg-muted/30">
        <CardContent className="pt-6 text-xs text-muted-foreground space-y-2 leading-relaxed">
          <p><strong className="text-foreground">Reality check.</strong> These calorie numbers are modelled starting points, not gospel. The modelled TDEE carries a ±225 kcal band and is more likely overstated than understated, so a build that isn't moving the scale usually means the surplus is smaller than the table says. Every cycle ends in a gate where you re-measure maintenance and re-set the next surplus — and where the lab panel decides whether the next build starts at all.</p>
          <p><strong className="text-foreground">Why the gains shrink.</strong> Net FFM per cycle decays across the three cycles as training age advances: {LONGTERM_LOOPS.map((l) => `${l.loop} ends at FFM ${l.ffm} lb (raw FFMI ${l.ffmiRaw})`).join(", ")}. That decay is physiology, not the plan failing. Across the full {TARGET.horizonWeeks}-week horizon the v1 realistic forecast reaches FFM {LONGTERM_LOOPS[LONGTERM_LOOPS.length - 1].ffm} lb — real progress, but still short of the {TARGET.ffmLb} lb / raw FFMI {TARGET.ffmiRaw} goal. Reaching the goal means more cycles past this horizon, not a faster version of these three.</p>
        </CardContent>
      </Card>
    </div>
  );
}
