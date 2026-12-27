import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "wouter";
import { PHASES, BASELINE, TARGET, ENDPOINT_SCENARIOS, SCENARIO_READ_MARKERS, DEXA_MILESTONES, projectedWeight, FUTURE_PHASES, FUTURE_MILESTONES, ffmiFromFfm, LONGTERM_LOOPS, LOOP_SUBPHASES, CURRENT_CUT_PHASES, weeklySetTargetsFor, rewriteDayStructure, VERSION, PROTOCOL_VERSION } from "@/lib/planData";
import { useQuery } from "@tanstack/react-query";
import { type PlanVariant, normalizeVariant, trackedLifts } from "@shared/planVariant";
import { ArrowRight } from "lucide-react";
import { useProgramStart, fmtMonth } from "@/hooks/use-program-start";
import { phaseDates } from "@shared/phaseSchedule";

// Projected BF% at a program week, from the DEXA milestone curve (interpolated between milestones).
function projBf(week: number): number | null {
  const ms = [...DEXA_MILESTONES].sort((a, b) => a.week - b.week);
  if (!ms.length) return null;
  const exact = ms.find(m => m.week === week);
  if (exact) return exact.bf;
  if (week <= ms[0].week) return ms[0].bf;
  if (week >= ms[ms.length - 1].week) return ms[ms.length - 1].bf;
  for (let i = 0; i < ms.length - 1; i++) {
    const a = ms[i], b = ms[i + 1];
    if (week > a.week && week < b.week) return a.bf + ((week - a.week) / (b.week - a.week)) * (b.bf - a.bf);
  }
  return null;
}

function signed(n: number, dp = 2): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(dp)}`;
}

export default function PlanOverview() {
  // Strength-index lifts are variant-specific: four of the six standard lifts do
  // not exist in the recovery variant, so this list must follow the active plan.
  const programStart = useProgramStart();
  const { data: variantData } = useQuery<{ active: PlanVariant }>({
    queryKey: ["/api/plan-variant"],
  });
  const lifts = trackedLifts(normalizeVariant(variantData?.active));
  // Set targets are baseline-relative, and the baseline differs per variant (140
  // standard vs 145 recovery). /api/volume reports the active plan's baseline, so
  // the prose below tracks whichever plan is live instead of always saying 140/102.
  const { data: volumeData } = useQuery<{ totalSetsBaseline: number; setsAsWritten?: boolean }>({
    queryKey: ["/api/volume"],
  });
  const setTargets = weeklySetTargetsFor(volumeData?.totalSetsBaseline, volumeData?.setsAsWritten);
  const base = ffmiFromFfm(BASELINE.ffmLb);
  const v1 = ENDPOINT_SCENARIOS[0];
  const cutArcPhases = PHASES.slice(0, 9);
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · spec {VERSION} / protocol {PROTOCOL_VERSION}</div>
        <h1 className="text-xl font-semibold tracking-tight">Three-Year Recomposition Protocol — {PHASES.length} phases, {TARGET.horizonWeeks} weeks, 2 arcs</h1>
        <p className="text-sm text-muted-foreground">
          Goal: <strong className="text-foreground">{TARGET.weightLb} lb at {TARGET.bfPct}% BF — FFM {TARGET.ffmLb} lb, raw FFMI {TARGET.ffmiRaw}</strong>. Arc 1 is a nine-phase cut from {BASELINE.weightLb} lb / {BASELINE.bfPct}% down to {TARGET.cutBottomWeight} lb at {TARGET.cutBottomBf}% (Wk {TARGET.cutBottomWeek}), then a reverse diet to {TARGET.postReverseWeight} lb. Arc 2 is three build cycles, each a build → mini-cut to the {TARGET.bfFloor}% floor → a two-week DEXA/lab gate. Intake is anchored to measured weight, never to the forecast.
        </p>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">Executive summary</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed">
          <p><strong>Two arcs, {TARGET.horizonWeeks} weeks.</strong> The cut arc (phases 1–9, Wk 1–48) opens with a 4-week M0 discovery block at maintenance to measure your real TDEE, then runs four cuts — Cut A, Cut B, Cut C, and a deep Cut D — separated by maintenance gates, and closes with a reverse diet. It lands at <strong>{TARGET.cutBottomWeight} lb / {TARGET.cutBottomBf}% BF (FFM {TARGET.cutBottomFfm} lb) at Wk {TARGET.cutBottomWeek}</strong>, then reverses to {TARGET.postReverseWeight} lb still at {TARGET.postReverseBf}%. The build arc (phases 10–18, Wk 49–154) is three build cycles.</p>
          <p><strong>Every cycle is the same three parts.</strong> A build at a small surplus (170–200 kcal/day) and full volume — <strong>{setTargets.build} sets/wk</strong> — letting body fat drift to the {TARGET.bfCeiling}% ceiling and no further. Then an 8-week mini-cut at a ~435 kcal deficit back to the <strong>{TARGET.bfFloor}% floor</strong>, protein raised, volume down to {setTargets.cut} sets/wk. Then a 2-week gate at maintenance: DEXA, full lab panel, a re-measured maintenance TDEE, and the go/no-go call on the next build.</p>
          <p><strong>Protein is anchored to fat-free mass, not bodyweight.</strong> Build and maintenance phases run 2.4 g/kg of phase-average FFM; cuts run 2.8 while above 12% body fat and 3.1 below it — the deep cut and the three mini-cuts. That is why protein <em>rises</em> going into a cut (up to {Math.max(...PHASES.map(p => p.protein))} g/day in {PHASES.reduce((a, b) => (b.protein > a.protein ? b : a)).name}) even as calories fall — muscle sparing is the whole point of the deficit phases.</p>
          <p><strong>The calorie numbers are modelled starting points.</strong> The modelled TDEE carries a <strong>±225 kcal band</strong> and is more likely overstated than understated, so a phase that isn't moving the scale usually means the real deficit is smaller than the table claims. After four weeks of paired intake and weight-trend data, your <strong>observed TDEE replaces the model</strong> — permanently. Adaptive thermogenesis is modelled from an entry suppression of {(BASELINE.entryAT * 100).toFixed(0)}%, accruing in deficits and unwinding at maintenance, capped at 12%.</p>
          <p><strong>Training is the muscle-retention lever.</strong> Five sessions a week, {BASELINE.sessionMinutes} minutes each, {BASELINE.stepsPerDay.toLocaleString()} steps/day. Volume scales by phase type: {setTargets.build} sets/wk in builds and maintenance, {setTargets.cut} in cuts, {setTargets.deepCut} in the deep cut, {setTargets.deload} on a deload. Six lifts are tracked for the strength index ({lifts.join(", ")}); the halt criterion in any deficit is a strength index below 0.95 for three consecutive weeks — that, not the scale, is what stops a cut.</p>
          <p><strong>What the forecast actually says.</strong> The default v1 realistic bracket reaches <strong>FFM {v1.endpoint.ffmLb} lb at {v1.endpoint.weightLb} lb / {v1.endpoint.bfPct}% BF by Wk {v1.endpoint.week}</strong> — raw FFMI {v1.ffmi.raw.toFixed(1)}. That is real progress and it is <em>short of the {TARGET.ffmLb} lb / raw FFMI {TARGET.ffmiRaw} goal</em>. The goal is the target line, not a promise this horizon reaches it; getting there means more cycles past Wk {TARGET.horizonWeeks}, not a faster version of these three. The v2 novice-favourable bracket is plotted for reference only.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Baseline & target</CardTitle></CardHeader>
        <CardContent>
          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Baseline DEXA ({BASELINE.dexaDate})</div>
              <Row k="Age" v={`${BASELINE.age} y`} />
              <Row k="Height" v={`6'2" (${BASELINE.heightIn}")`} />
              <Row k="Weight" v={`${BASELINE.weightLb} lb`} />
              <Row k="Body fat" v={`${BASELINE.bfPct}%`} />
              <Row k="Fat mass" v={`${BASELINE.fmLb} lb`} />
              <Row k="FFM" v={`${BASELINE.ffmLb} lb`} />
              <Row k="FFMI (raw / adj.)" v={`${base.raw.toFixed(1)} / ${base.adjusted.toFixed(1)}`} />
              <Row k="BMD T-score" v={`+${BASELINE.bmdTscore}`} />
            </div>
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Goal & v1 realistic forecast</div>
              <Row k="Goal weight" v={`${TARGET.weightLb} lb`} />
              <Row k="Goal BF" v={`${TARGET.bfPct}%`} />
              <Row k="Goal FFM / raw FFMI" v={`${TARGET.ffmLb} lb / ${TARGET.ffmiRaw}`} highlight />
              <Row k={`Cut bottom (Wk ${TARGET.cutBottomWeek})`} v={`${TARGET.cutBottomWeight} lb @ ${TARGET.cutBottomBf}%`} />
              <Row k="Post-reverse weight (Wk 48)" v={`${TARGET.postReverseWeight} lb @ ${TARGET.postReverseBf}%`} />
              <Row k={`Forecast end (Wk ${v1.endpoint.week})`} v={`${TARGET.predictedEndWeight} lb @ ${TARGET.predictedEndBf}%`} />
              <Row k="Forecast end FFM" v={`${TARGET.predictedEndFfm} lb`} />
              <Row k="FFM vs baseline" v={`${TARGET.predictedFfmRetention}%`} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-4">The forecast end state ({TARGET.predictedEndFfm} lb FFM) is below the {TARGET.ffmLb} lb goal. That gap is stated deliberately rather than modelled away.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Forecast brackets — v1 realistic (default) vs v2 novice-favourable</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Two self-consistent forecasts of the same protocol under different partitioning assumptions. <strong>No probabilities are shown, because the source data supplies none</strong> — v1 is the default and drives every projection in this app; v2 is the optimistic ceiling, plotted for reference. Starting baseline (Wk 0): <strong>{BASELINE.weightLb} lb / {BASELINE.ffmLb} lb FFM / {BASELINE.bfPct}% BF / FFMI {base.raw.toFixed(1)} raw, {base.adjusted.toFixed(1)} adj.</strong>
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Bracket</th>
                  <th className="pr-3 text-right">Net ΔFFM</th>
                  <th className="pr-3">Cut bottom @ {TARGET.bfFloor}%</th>
                  <th className="pr-3">Post-reverse</th>
                  <th className="pr-3">Horizon endpoint</th>
                  <th className="pr-3 text-right">End FFMI (raw / adj.)</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINT_SCENARIOS.map(s => (
                  <tr key={s.id} className="border-b border-border last:border-0 align-top">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{s.label}</div>
                      <div className="text-xs text-muted-foreground">{s.sublabel}</div>
                    </td>
                    <td className="pr-3 text-right">{s.netFfmChange}</td>
                    <td className="pr-3 text-xs">
                      <div>{s.cutBottom.weightLb} lb <span className="text-muted-foreground">· Wk {s.cutBottom.week}</span></div>
                      <div className="text-muted-foreground">{s.cutBottom.ffmLb} lb FFM</div>
                      <div className="text-muted-foreground">{s.cutBottom.bfPct}% BF</div>
                    </td>
                    <td className="pr-3 text-xs">
                      <div>{s.postReverse.weightLb} lb <span className="text-muted-foreground">· Wk {s.postReverse.week}</span></div>
                      <div className="text-muted-foreground">{s.postReverse.ffmLb} lb FFM</div>
                      <div className="text-muted-foreground">{s.postReverse.bfPct}% BF</div>
                    </td>
                    <td className="pr-3 text-xs">
                      <div>{s.endpoint.weightLb} lb <span className="text-muted-foreground">· Wk {s.endpoint.week}</span></div>
                      <div className="text-muted-foreground">{s.endpoint.ffmLb} lb FFM</div>
                      <div className="text-muted-foreground">{s.endpoint.bfPct}% BF</div>
                    </td>
                    <td className="pr-3 text-right font-medium">{s.ffmi.raw.toFixed(1)} / {s.ffmi.adjusted.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-2 text-sm">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Which bracket you're tracking — earliest read is the Gate 1 DEXA (end of Wk 17)</div>
            {SCENARIO_READ_MARKERS.map(m => {
              const scen = ENDPOINT_SCENARIOS.find(s => s.id === m.id);
              return (
                <div key={m.id} className="border-l-2 border-primary/40 pl-3">
                  <div className="font-medium">{scen?.label} track</div>
                  <div className="text-muted-foreground text-xs leading-relaxed">{m.text}</div>
                </div>
              );
            })}
          </div>
          <div className="space-y-2 text-xs text-muted-foreground leading-relaxed border-t border-border pt-3">
            {ENDPOINT_SCENARIOS.map(s => (
              <p key={s.id}><strong className="text-foreground">{s.label} requires:</strong> {s.requires}</p>
            ))}
            <p>FFMI is shown raw and Kouri-1995 height-adjusted for a {BASELINE.heightIn}" frame; the adjusted number reads lower. The goal is stated in <strong>raw</strong> FFMI ({TARGET.ffmiRaw}).</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Phase architecture — all {PHASES.length} phases</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Phase</th>
                  <th className="pr-3">Type</th>
                  <th className="pr-3">Weeks</th>
                  <th className="pr-3">Day mix</th>
                  <th className="pr-3 text-right">TDEE</th>
                  <th className="pr-3 text-right">kcal/d</th>
                  <th className="pr-3 text-right">Deficit</th>
                  <th className="pr-3 text-right">Pace lb/wk</th>
                  <th className="pr-3 text-right">Protein</th>
                  <th className="pr-3 text-right">End wt</th>
                  <th className="pr-3 text-right">End BF%</th>
                  <th className="pr-3 text-right">End FFMI (raw / adj.)</th>
                </tr>
              </thead>
              <tbody>
                {PHASES.map(p => (
                  <tr key={p.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3 font-medium">{p.name}</td>
                    <td className="pr-3 text-xs text-muted-foreground">{p.type.replace("_", " ")}</td>
                    <td className="pr-3 text-muted-foreground">{p.weekStart}{p.weekEnd > p.weekStart ? `-${p.weekEnd}` : ""}</td>
                    <td className="pr-3 text-xs text-muted-foreground">{rewriteDayStructure(p.dayStructure, p.type, volumeData?.totalSetsBaseline, volumeData?.setsAsWritten)}</td>
                    <td className="pr-3 text-right">{p.tdee.toLocaleString()}</td>
                    <td className="pr-3 text-right">{(p.kcal ?? p.tdee).toLocaleString()}</td>
                    <td className="pr-3 text-right">{p.deficitPct != null && p.deficitPct !== 0 ? `${signed(p.deficitPct, 1)}%` : "—"}</td>
                    <td className="pr-3 text-right">{p.paceLbWk != null ? signed(p.paceLbWk) : "—"}</td>
                    <td className="pr-3 text-right">{p.protein} g</td>
                    <td className="pr-3 text-right tabular-nums">{projectedWeight(p.weekEnd).toFixed(1)}</td>
                    <td className="pr-3 text-right tabular-nums">{projBf(p.weekEnd) != null ? `${projBf(p.weekEnd)!.toFixed(1)}%` : "—"}</td>
                    <td className="pr-3 text-right tabular-nums">{(() => { const f = ffmiFromFfm(p.endFfmLb); return `${f.raw.toFixed(1)} / ${f.adjusted.toFixed(1)}`; })()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3">A negative deficit percentage is a surplus. Pace is signed: negative is losing, positive is gaining. Every deficit phase sits at or below the muscle-safe weekly rate for a trained lifter, and each carries its own rate band in the phase notes below.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Phase narratives</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed">
          {PHASES.map(p => (
            <div key={p.id} className="border-l-2 border-primary/40 pl-4">
              <div className="font-medium">{p.name} <span className="text-muted-foreground font-normal tabular-nums">— Wk {p.weekStart}{p.weekEnd > p.weekStart ? `-${p.weekEnd}` : ""}</span></div>
              <p className="text-muted-foreground mt-1">{p.notes}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Arc 2: the three build cycles (Wk 49–{TARGET.horizonWeeks - 2})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed">
          <p className="text-muted-foreground">
            Gated on healthy end-of-reverse labs, and starting from the reverse-diet endpoint ({TARGET.postReverseWeight} lb / {TARGET.postReverseBf}% BF). Each cycle is a build at a 170–200 kcal/day surplus to the {TARGET.bfCeiling}% BF ceiling, an 8-week mini-cut at a ~435 kcal deficit back to the {TARGET.bfFloor}% floor, and a 2-week gate with DEXA plus a full lab panel. Net FFM per cycle decays as training age advances — that decay is physiology, not the plan failing. See the <Link href="/loops" className="text-primary hover:underline">build-cycles page</Link> for the per-part detail.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Phase</th>
                  <th className="pr-3">Weeks</th>
                  <th className="pr-3 text-right">kcal/d</th>
                  <th className="pr-3 text-right">Pace lb/wk</th>
                  <th className="pr-3 text-right">Protein</th>
                  <th className="pr-3 text-right">End wt</th>
                  <th className="pr-3 text-right">End BF%</th>
                  <th className="pr-3 text-right">End FFM</th>
                  <th className="pr-3 text-right">End FFMI (raw / adj.)</th>
                </tr>
              </thead>
              <tbody>
                {FUTURE_PHASES.map((p, i) => {
                  const m = FUTURE_MILESTONES[i];
                  const f = m ? ffmiFromFfm(m.ffm) : null;
                  return (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3 font-medium">{p.name}</td>
                      <td className="pr-3 text-muted-foreground">{p.weekStart}-{p.weekEnd}</td>
                      <td className="pr-3 text-right">{(p.kcal ?? p.tdee).toLocaleString()}</td>
                      <td className="pr-3 text-right">{p.paceLbWk != null ? signed(p.paceLbWk) : "—"}</td>
                      <td className="pr-3 text-right">{p.protein} g</td>
                      <td className="pr-3 text-right tabular-nums">{m?.weight.toFixed(1)}</td>
                      <td className="pr-3 text-right tabular-nums">{m?.bf.toFixed(1)}%</td>
                      <td className="pr-3 text-right tabular-nums">{m?.ffm.toFixed(1)}</td>
                      <td className="pr-3 text-right tabular-nums">{f ? `${f.raw.toFixed(1)} / ${f.adjusted.toFixed(1)}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {FUTURE_PHASES.map(p => (
            <div key={p.id} className="border-l-2 border-primary/40 pl-4">
              <div className="font-medium">{p.name} <span className="text-muted-foreground font-normal tabular-nums">— Wk {p.weekStart}-{p.weekEnd}</span></div>
              <p className="text-muted-foreground mt-1">{p.notes}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Full timeline — cut arc to {TARGET.bfFloor}%, then three build cycles</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed">
          <p className="text-muted-foreground">
            One continuous {TARGET.horizonWeeks}-week view. The <strong>Cut arc</strong> (shaded) is phases 1–{cutArcPhases.length}, from {BASELINE.weightLb} lb / {BASELINE.bfPct}% BF down to {TARGET.cutBottomWeight} lb at {TARGET.cutBottomBf}% and back up to {TARGET.postReverseWeight} lb on the reverse. Then <strong>Cycle 1–3</strong>: build → mini-cut to the {TARGET.bfFloor}% floor → gate. Weight and BF% columns show start→end; FFM and FFMI are the value at each phase's end. Calories and protein are modelled starting points that scale with measured bodyweight — recompute them off your empirical TDEE at every gate.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Arc / cycle</th>
                  <th className="pr-3">Phase</th>
                  <th className="pr-3">Wks</th>
                  <th className="pr-3">Dates</th>
                  <th className="pr-3 text-right">Age</th>
                  <th className="pr-3 text-right">Weight</th>
                  <th className="pr-3 text-right">BF%</th>
                  <th className="pr-3 text-right">End FFM</th>
                  <th className="pr-3 text-right">End FFMI<br/><span className="font-normal">raw / adj</span></th>
                  <th className="pr-3 text-right">kcal/d</th>
                  <th className="pr-3 text-right">Protein</th>
                  <th className="pr-3 text-right">Pace/wk</th>
                </tr>
              </thead>
              <tbody>
                {[...CURRENT_CUT_PHASES, ...LOOP_SUBPHASES].map((s, i, arr) => {
                  const isCutArc = s.loop === "Cut arc";
                  const prev = i > 0 ? arr[i - 1] : null;
                  const groupStart = !prev || prev.loop !== s.loop;
                  const isFloorLanding = s.phase.startsWith("Mini-cut") || s.phase === "Cut D -> 10%";
                  return (
                    <tr key={s.loop + s.phase} className={"border-b border-border last:border-0 " + (groupStart ? "border-t-2 border-t-border/70 " : "") + (isCutArc ? "bg-amber-500/5 " : "") + (isFloorLanding ? "bg-primary/10" : "")}>
                      <td className="py-2 pr-3 font-medium">{groupStart ? s.loop : ""}</td>
                      <td className={"pr-3 " + (groupStart ? "text-foreground" : "text-muted-foreground")}>{s.phase}</td>
                      <td className="pr-3 text-muted-foreground">{s.weeks}</td>
                      <td className="pr-3 text-muted-foreground text-xs">{(() => { const d = phaseDates(programStart, s.phase); return d ? `${fmtMonth(d.start)} → ${fmtMonth(d.end)}` : `${s.start}→${s.end}`; })()}</td>
                      <td className="pr-3 text-right text-muted-foreground">{s.age}</td>
                      <td className="pr-3 text-right">{s.startW.toFixed(1)}→{s.endW.toFixed(1)}</td>
                      <td className="pr-3 text-right">{s.startBf.toFixed(1)}→{s.endBf.toFixed(1)}%</td>
                      <td className="pr-3 text-right">{s.ffm.toFixed(1)}</td>
                      <td className="pr-3 text-right"><span className="font-medium">{s.ffmiRaw.toFixed(1)}</span><span className="text-muted-foreground text-xs"> / {s.ffmiAdj.toFixed(1)}</span></td>
                      <td className="pr-3 text-right">{s.kcal.toLocaleString()}</td>
                      <td className="pr-3 text-right">{s.protein} g</td>
                      <td className="pr-3 text-right">{s.pace} lb</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="space-y-1.5">
            {LONGTERM_LOOPS.map(l => (
              <div key={l.loop} className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{l.loop}</span> — {l.note}</div>
            ))}
          </div>
          <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
            <p><strong className="text-foreground">Honest bottom line.</strong> Your goal is <strong>raw FFMI {TARGET.ffmiRaw}</strong> — FFM {TARGET.ffmLb} lb at {TARGET.weightLb} lb / {TARGET.bfPct}% BF. Over these {TARGET.horizonWeeks} weeks the v1 realistic forecast reaches <strong>FFM {v1.endpoint.ffmLb} lb (raw FFMI {v1.ffmi.raw.toFixed(1)})</strong> at {v1.endpoint.weightLb} lb / {v1.endpoint.bfPct}% BF. That is <strong>short of the goal</strong>, and it is stated that way on purpose. Net FFM per cycle decays across the three cycles ({LONGTERM_LOOPS.map(l => `${l.loop} → ${l.ffm} lb`).join(", ")}) because training age advances, not because the plan is failing. Reaching raw FFMI {TARGET.ffmiRaw} means more cycles beyond this horizon — not a more aggressive version of these three.</p>
            <p>Deeper surpluses or a higher body-fat ceiling would only add fat you'd have to cut back off; they do not raise the ceiling. The levers that actually matter are adherence to the protein floors, hitting the weekly set targets, sleep, and honestly re-measuring TDEE at every gate.</p>
          </div>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        <QuickLink href="/macros" title="Macros & diet" />
        <QuickLink href="/coach-meals-2027" title="Meal plan" />
        <QuickLink href="/training" title="Training program" />
        <QuickLink href="/caffeine" title="Caffeine protocol" />
      </div>
    </div>
  );
}

function Row({ k, v, highlight }: { k: string; v: string; highlight?: boolean }) {
  return (
    <div className="flex justify-between py-1 text-sm border-b border-border last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className={`tabular-nums font-medium ${highlight ? "text-primary" : ""}`}>{v}</span>
    </div>
  );
}

function QuickLink({ href, title }: { href: string; title: string }) {
  return (
    <Link href={href} className="block">
      <Card className="hover-elevate cursor-pointer">
        <CardContent className="pt-6 flex items-center justify-between">
          <span className="font-medium">{title}</span>
          <ArrowRight className="w-4 h-4 text-muted-foreground" />
        </CardContent>
      </Card>
    </Link>
  );
}
