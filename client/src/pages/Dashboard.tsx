import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip, ReferenceLine, ReferenceDot, Legend } from "recharts";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, AlertTriangle, AlertCircle, Info, CheckCircle2 } from "lucide-react";
import type { DailyLog, WeeklyReview, Settings } from "@shared/schema";
import { PHASES, BASELINE, TARGET, PROGRAM_START, getPhaseForWeek, projectedWeight, projectedWeightV2, rewriteDayStructure, VERSION, PROTOCOL_VERSION, caffeineCeilingMg } from "@/lib/planData";
import { localTodayISO, programWeek, trendWeights, trendRate, dayTarget, evaluatePace, phaseConstForWeek, parseLocalISO } from "@/lib/progress";
import { evaluateAlerts, type Alert } from "@/lib/alerts";
import { RestartPlanDialog } from "@/components/RestartPlanDialog";

export default function Dashboard() {
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const { data: logs = [] } = useQuery<DailyLog[]>({ queryKey: ["/api/daily-logs"] });
  const { data: reviews = [] } = useQuery<WeeklyReview[]>({ queryKey: ["/api/weekly-reviews"] });
  // Active-plan baseline for dayStructure's "N weekly sets" fragment. Standard
  // returns 140; recovery returns 145, and the fragment is rewritten so the
  // Day mix stat matches the actual prescribed volume.
  const { data: volumeData } = useQuery<{ totalSetsBaseline: number; setsAsWritten?: boolean }>({ queryKey: ["/api/volume"] });

  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const today = localTodayISO();
  const week = Math.max(0, Math.min(TARGET.horizonWeeks, programWeek(today, programStart)));
  const phase = getPhaseForWeek(Math.max(1, week));

  // Smoothed trend weight: each day moves 10% toward the scale, so water swings barely register.
  const trend = trendWeights(logs);
  const currentTrend = trend.length ? trend[trend.length - 1].trend : null;
  const rate14 = trendRate(logs, 14);
  const phaseConst = phaseConstForWeek(Math.max(1, week));
  const paceNow = rate14 != null && phaseConst ? evaluatePace(phaseConst, rate14) : null;

  const target = dayTarget(logs.filter(l => l.date < today), programStart, today);
  const caffeineCeiling = caffeineCeilingMg(phase?.name);
  const alerts = evaluateAlerts(logs, programStart, today);

  // Chart: plan lines per week, daily scale readings and the trend line on a
  // fractional-week x axis (day 0 = programStart = week 0).
  const TOTAL_WEEKS = PHASES[PHASES.length - 1].weekEnd;
  const startDate = parseLocalISO(programStart);
  const xOf = (dateISO: string) => +((parseLocalISO(dateISO).getTime() - startDate.getTime()) / (7 * 86_400_000)).toFixed(3);
  const planData = [{ week: 0, target: BASELINE.weightLb, optimistic: BASELINE.weightLb },
    ...Array.from({ length: TOTAL_WEEKS }, (_, i) => ({ week: i + 1, target: projectedWeight(i + 1), optimistic: projectedWeightV2(i + 1) }))];
  const trendData = trend.filter(t => xOf(t.date) >= 0).map(t => ({ week: xOf(t.date), trend: t.trend, scale: t.weight }));
  const lastX = trendData.length ? trendData[trendData.length - 1].week : null;
  const hasProjection = rate14 != null && currentTrend != null && lastX != null;
  // Project the current pace only to the end of this phase — the next phase
  // changes intake, so extrapolating further would be meaningless.
  const projEnd = Math.max(lastX ?? 0, Math.min(TOTAL_WEEKS, phase?.weekEnd ?? TOTAL_WEEKS));
  const projectionData = hasProjection && projEnd > lastX!
    ? [{ week: lastX!, projected: currentTrend! }, { week: projEnd, projected: +(currentTrend! + rate14! * (projEnd - lastX!)).toFixed(1) }]
    : [];

  const allVals = [
    ...planData.flatMap(d => [d.target, d.optimistic]),
    ...trendData.flatMap(d => [d.trend, d.scale]).filter((v): v is number => v != null),
    ...projectionData.map(d => d.projected),
  ];
  const yMin = Math.floor(Math.min(...allVals, TARGET.weightLb) - 2);
  const yMax = Math.ceil(Math.max(...allVals, BASELINE.weightLb) + 2);

  const recentReview = reviews.slice(-1)[0];
  const totalLogged = logs.length;

  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">spec {VERSION} / protocol {PROTOCOL_VERSION} · Three-Year Recomposition Protocol · {PHASES.length} phases / {TARGET.horizonWeeks} weeks · cut arc to {TARGET.cutBottomBf}% then 3 build cycles</div>
          <h1 className="text-xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Program starts {new Date(programStart + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}.</p>
        </div>
        <RestartPlanDialog currentStart={programStart} />
      </header>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <KPI label="Week" value={week <= 0 ? "Pre" : `${week}`} sub={phase ? phase.name : "Not started"} />
        <KPI label="Trend weight" value={currentTrend != null ? currentTrend.toFixed(1) : "—"} sub={rate14 != null ? `lb · ${rate14 > 0 ? "+" : rate14 < 0 ? "−" : ""}${Math.abs(rate14).toFixed(2)} lb/wk (14 d)` : "lb"} />
        <KPI label="Target end" value={`${TARGET.weightLb}`} sub={`${TARGET.bfPct}% BF`} />
        <KPI label="Logged days" value={`${totalLogged}`} sub="entries" />
      </div>

      {/* Weight trend chart */}
      <Card data-testid="card-weight-trend">
        <CardHeader>
          <CardTitle className="text-base">Weight trajectory</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart margin={{ top: 28, right: 72, bottom: 20, left: 8 }}>
                <XAxis
                  dataKey="week"
                  type="number"
                  domain={[0, TOTAL_WEEKS]}
                  allowDuplicatedCategory={false}
                  ticks={Array.from({ length: Math.floor(TOTAL_WEEKS / 13) + 1 }, (_, i) => i * 13)}
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={{ stroke: "hsl(var(--border))" }}
                  label={{ value: "Week", position: "insideBottom", offset: -8, style: { fontSize: 11, fill: "hsl(var(--muted-foreground))" } }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={{ stroke: "hsl(var(--border))" }}
                  domain={[yMin, yMax]}
                  width={48}
                  unit=" lb"
                />
                <Tooltip
                  contentStyle={{ backgroundColor: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12 }}
                  labelStyle={{ color: "hsl(var(--foreground))" }}
                  labelFormatter={(w) => `Week ${Number(w).toFixed(1)}`}
                  formatter={(v, n) => (typeof v === "number" ? [`${v.toFixed(1)} lb`, String(n)] : ["—", String(n)])}
                />
                <ReferenceLine y={TARGET.weightLb} stroke="hsl(var(--chart-2))" strokeDasharray="4 4" />
                <ReferenceDot x={TARGET.cutBottomWeek} y={TARGET.cutBottomWeight} r={5} fill="hsl(var(--chart-2))" stroke="hsl(var(--background))" strokeWidth={1.5} label={{ value: `Cut bottom ${TARGET.cutBottomWeight}`, fontSize: 10, fill: "hsl(var(--chart-2))", position: "bottom", offset: 10 }} />
                <ReferenceDot x={48} y={TARGET.postReverseWeight} r={5} fill="hsl(var(--chart-4))" stroke="hsl(var(--background))" strokeWidth={1.5} label={{ value: `Post-rev ${TARGET.postReverseWeight}`, fontSize: 10, fill: "hsl(var(--chart-4))", position: "bottom", offset: 10 }} />
                <ReferenceDot x={TOTAL_WEEKS} y={TARGET.predictedEndWeight} r={5} fill="hsl(var(--chart-3))" stroke="hsl(var(--background))" strokeWidth={1.5} label={{ value: `Forecast ${TARGET.predictedEndWeight}`, fontSize: 10, fill: "hsl(var(--chart-3))", position: "top", offset: 10 }} />
                <Line data={planData} type="monotone" dataKey="target" stroke="hsl(var(--muted-foreground))" strokeWidth={1.75} strokeDasharray="4 4" dot={false} name="v1 realistic (plan target)" isAnimationActive={false} />
                <Line data={planData} type="monotone" dataKey="optimistic" stroke="hsl(var(--chart-4))" strokeWidth={1.25} strokeDasharray="2 5" dot={false} name="v2 optimistic bracket" isAnimationActive={false} />
                {trendData.length > 0 && (
                  <Line data={trendData} type="linear" dataKey="scale" stroke="none" dot={{ r: 1.5, fill: "hsl(var(--primary))", fillOpacity: 0.35 }} name="Scale" legendType="none" isAnimationActive={false} />
                )}
                {trendData.length > 0 && (
                  <Line data={trendData} type="monotone" dataKey="trend" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={false} name="Trend weight" isAnimationActive={false} />
                )}
                {projectionData.length > 0 && (
                  <Line data={projectionData} type="linear" dataKey="projected" stroke="hsl(var(--chart-3))" strokeWidth={2} strokeDasharray="6 3" dot={false} name={`Current pace to end of ${phase?.name ?? "phase"} (${rate14! >= 0 ? "+" : ""}${rate14!.toFixed(2)} lb/wk)`} isAnimationActive={false} />
                )}
                <Legend verticalAlign="bottom" height={28} iconType="plainline" wrapperStyle={{ fontSize: 11, color: "hsl(var(--muted-foreground))", paddingTop: 8 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {!hasProjection && (
            <p className="mt-2 text-xs text-muted-foreground">Log about a week of morning weights to see your trend rate and trajectory.</p>
          )}
          {paceNow && (
            <p className={`mt-2 text-xs ${paceNow.flag === "green" ? "text-muted-foreground" : paceNow.flag === "yellow" ? "text-chart-5" : "text-destructive"}`}>
              14-day trend vs {phase?.name}: {paceNow.message}
            </p>
          )}
        </CardContent>
      </Card>

      <AlertsCard alerts={alerts} hasLogs={logs.length > 0} />

      {/* Quick links */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card data-testid="card-quick-log">
          <CardHeader><CardTitle className="text-base">Today</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {phase && (
              <div className="text-sm space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">Phase</span><span className="font-medium">{phase.name}</span></div>
                {target && (
                  <>
                    <div className="flex justify-between"><span className="text-muted-foreground">Today ({target.dayType} day)</span><span className="font-medium tabular-nums">{target.kcal.toLocaleString()} kcal</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Macros</span><span className="font-medium tabular-nums">{target.protein} P · {target.carb} C · {target.fat} F</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Weekly-avg target</span><span className="font-medium tabular-nums">{target.weeklyTarget.toLocaleString()} <span className="text-xs text-muted-foreground">{target.usesObserved ? "(your observed TDEE)" : "(modelled)"}</span></span></div>
                  </>
                )}
                <div className="flex justify-between"><span className="text-muted-foreground">Modelled TDEE</span><span className="font-medium tabular-nums text-muted-foreground">{phase.tdee.toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Day mix</span><span className="font-medium text-xs text-right">{rewriteDayStructure(phase.dayStructure, phase.type, volumeData?.totalSetsBaseline, volumeData?.setsAsWritten)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Caffeine ceiling</span><span className="font-medium tabular-nums">{caffeineCeiling != null ? `${caffeineCeiling} mg` : "—"}</span></div>
              </div>
            )}
            <Link href="/daily-log" className="flex items-center justify-between bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-medium hover-elevate" data-testid="link-log-today">
              <span>Log today's data</span><ArrowRight className="w-4 h-4" />
            </Link>
          </CardContent>
        </Card>

        <Card data-testid="card-latest-review">
          <CardHeader><CardTitle className="text-base">Latest weekly review</CardTitle></CardHeader>
          <CardContent>
            {recentReview ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Week</span><span className="font-medium">{recentReview.week} ({recentReview.phase})</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Avg weight</span><span className="font-medium tabular-nums">{recentReview.avgWeight?.toFixed(1)} lb</span></div>
                {(() => {
                  // Recomputed from logs — reviews saved before the sign fix stored loss as positive.
                  const wk = (w: number) => { const v = logs.filter(l => l.week === w && l.morningWeight != null).map(l => l.morningWeight as number); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
                  const a = wk(recentReview.week), b = wk(recentReview.week - 1);
                  const delta = a != null && b != null ? a - b : null;
                  const pc = phaseConstForWeek(recentReview.week);
                  const flag = delta != null && pc ? evaluatePace(pc, delta).flag : null;
                  const sign = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(2)}`;
                  const tp = getPhaseForWeek(recentReview.week)?.paceLbWk ?? 0;
                  return (
                    <>
                      <div className="flex justify-between"><span className="text-muted-foreground">Change vs target</span><span className="font-medium tabular-nums">{delta != null ? sign(delta) : "—"} / {sign(tp)} lb</span></div>
                      <div className="flex justify-between items-center"><span className="text-muted-foreground">Flag</span><PaceBadge flag={flag} /></div>
                    </>
                  );
                })()}
                {recentReview.adjustment && (
                  <div className="mt-2 p-2 bg-accent text-accent-foreground rounded text-xs flex gap-2 items-start">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{recentReview.adjustment}</span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No weekly reviews yet. Log 7 days and submit your first review.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Protocol callout */}
      <Card data-testid="card-v95-notice" className="border-primary/40 bg-accent">
        <CardContent className="pt-6 flex gap-3 items-start">
          <ArrowRight className="w-5 h-5 text-accent-foreground shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-medium text-accent-foreground">Three-Year Recomposition Protocol — goal {TARGET.weightLb} lb @ {TARGET.bfPct}% BF (FFM {TARGET.ffmLb} lb, raw FFMI {TARGET.ffmiRaw})</div>
            <p className="text-muted-foreground mt-1">{PHASES.length} phases over {TARGET.horizonWeeks} weeks in two arcs. <strong>Arc 1 (Wk 1-48)</strong> opens with a 4-week M0 discovery block at maintenance to measure your real TDEE, then cuts to <strong>{TARGET.cutBottomWeight} lb @ {TARGET.cutBottomBf}% BF at Wk {TARGET.cutBottomWeek}</strong> and reverse-diets to {TARGET.postReverseWeight} lb / {TARGET.postReverseBf}%. <strong>Arc 2 (Wk 49-{TARGET.horizonWeeks - 2})</strong> is three build cycles: build to the {TARGET.bfCeiling}% ceiling → mini-cut to the {TARGET.bfFloor}% floor → 2-week DEXA/lab gate. Protein is anchored to phase-average FFM, so it rises going into cuts. The dashed grey line is the <strong>v1 realistic</strong> forecast (the plan target); the faint line is the <strong>v2 optimistic</strong> bracket. Modelled TDEE carries a ±225 kcal band and is more likely overstated than understated — after 4 weeks of paired intake and trend data, your observed TDEE replaces the model. <Link href="/plan" className="text-primary hover:underline">Full plan overview →</Link></p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function KPI({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card data-testid={`kpi-${label.toLowerCase().replace(/\s+/g, "-")}`}>
      <CardContent className="pt-6">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
        {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function PaceBadge({ flag }: { flag: string | null }) {
  if (!flag) return <Badge variant="secondary">—</Badge>;
  const styles: Record<string, string> = {
    green: "bg-primary/20 text-primary border-primary/30",
    yellow: "bg-chart-5/20 text-chart-5 border-chart-5/30",
    red: "bg-destructive/20 text-destructive border-destructive/30",
  };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs border ${styles[flag] ?? ""}`}>{flag.toUpperCase()}</span>;
}

function AlertsCard({ alerts, hasLogs }: { alerts: Alert[]; hasLogs: boolean }) {
  return (
    <Card data-testid="card-alerts">
      <CardHeader>
        <CardTitle className="text-base flex items-center justify-between">
          <span>Protocol checks</span>
          <Link href="/triggers" className="text-xs font-normal text-primary hover:underline">Rules →</Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!hasLogs ? (
          <p className="text-sm text-muted-foreground">Start logging and the triggers, sleep, recovery, caffeine and macro floors are checked here automatically.</p>
        ) : alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-primary" /> All clear — no trigger, floor or wearable rule is firing on your recent logs.</p>
        ) : (
          <ul className="space-y-2">
            {alerts.map(a => {
              const Icon = a.severity === "red" ? AlertTriangle : a.severity === "yellow" ? AlertCircle : Info;
              const tone = a.severity === "red" ? "border-destructive/40 bg-destructive/5" : a.severity === "yellow" ? "border-chart-5/40 bg-chart-5/5" : "border-border";
              const iconTone = a.severity === "red" ? "text-destructive" : a.severity === "yellow" ? "text-chart-5" : "text-muted-foreground";
              return (
                <li key={a.id} data-testid={`alert-${a.id}`} className={`rounded-md border p-3 text-sm flex gap-2 items-start ${tone}`}>
                  <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconTone}`} />
                  <div className="space-y-0.5">
                    <div className="font-medium">{a.title} <span className="text-xs font-normal text-muted-foreground">· {a.detail}</span></div>
                    <div className="text-xs text-muted-foreground">{a.action} <span className="opacity-70">({a.source})</span></div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
