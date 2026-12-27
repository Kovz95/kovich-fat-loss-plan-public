import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  PHASES,
  PROGRAM_START,
  BASELINE,
  TARGET,
  DEXA_MILESTONES,
  getPhaseForWeek,
  projectedWeight,
  ffmiFromFfm,
  rewriteDayStructure,
  VERSION,
  PROTOCOL_VERSION,
} from "@/lib/planData";
import type { DailyLog, Settings } from "@shared/schema";
import { latestTrend } from "@/lib/progress";

// Projected body-fat % at a given program week, from the DEXA milestone curve.
// Exact at milestone weeks; linearly interpolated between them.
function projectedBfAtWeek(week: number): number | null {
  const ms = [...DEXA_MILESTONES].sort((a, b) => a.week - b.week);
  if (ms.length === 0) return null;
  const exact = ms.find(m => m.week === week);
  if (exact) return exact.bf;
  if (week <= ms[0].week) return ms[0].bf;
  if (week >= ms[ms.length - 1].week) return ms[ms.length - 1].bf;
  for (let i = 0; i < ms.length - 1; i++) {
    const a = ms[i], b = ms[i + 1];
    if (week > a.week && week < b.week) {
      const t = (week - a.week) / (b.week - a.week);
      return a.bf + t * (b.bf - a.bf);
    }
  }
  return null;
}

// --- Date helpers ---
function parseISO(s: string): Date {
  // Treat as local-midnight to avoid TZ drift in week math
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
function fmtDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function fmtDateShort(d: Date): string {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function diffDays(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 86_400_000);
}

// Week 1 = days 0-6 from programStart
function dateForWeekStart(week: number, programStartISO: string): Date {
  return addDays(parseISO(programStartISO), (week - 1) * 7);
}
function dateForWeekEnd(week: number, programStartISO: string): Date {
  return addDays(dateForWeekStart(week, programStartISO), 6);
}
function currentWeek(now: Date, programStartISO: string): number {
  const start = parseISO(programStartISO);
  const days = diffDays(now, start);
  if (days < 0) return 0; // pre-program
  return Math.floor(days / 7) + 1;
}

// --- Tracker page ---
export default function PhaseTracker() {
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  // Baseline of the ACTIVE plan variant; used to rewrite dayStructure's stale
  // "N weekly sets" fragment. /api/volume returns totalSetsBaseline as the same
  // reduce over live exercises the Total/wk row uses, so the string stays in
  // sync with the actual prescribed volume.
  const { data: volumeData } = useQuery<{ totalSetsBaseline: number; setsAsWritten?: boolean }>({
    queryKey: ["/api/volume"],
  });
  const activeBaseline = volumeData?.totalSetsBaseline;
  const setsAsWritten = volumeData?.setsAsWritten;
  const programStartISO = settings?.programStartDate ?? PROGRAM_START;
  const TOTAL_WEEKS = PHASES[PHASES.length - 1].weekEnd;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const programStart = parseISO(programStartISO);
  const week = currentWeek(today, programStartISO);
  const inProgram = week >= 1 && week <= TOTAL_WEEKS;
  const dayOfProgram = Math.max(0, diffDays(today, programStart));
  const totalDays = TOTAL_WEEKS * 7;
  const programPct = Math.min(100, (dayOfProgram / totalDays) * 100);

  const phase = inProgram ? getPhaseForWeek(week) : undefined;
  const phaseStartDate = phase ? dateForWeekStart(phase.weekStart, programStartISO) : null;
  const phaseEndDate = phase ? dateForWeekEnd(phase.weekEnd, programStartISO) : null;
  const weekInPhase = phase ? week - phase.weekStart + 1 : 0;
  const phaseTotalWeeks = phase ? phase.weekEnd - phase.weekStart + 1 : 0;
  const phasePct = phase ? Math.min(100, (weekInPhase / phaseTotalWeeks) * 100) : 0;
  const daysIntoPhase = phaseStartDate ? Math.max(0, diffDays(today, phaseStartDate)) : 0;
  const daysLeftInPhase = phaseEndDate ? Math.max(0, diffDays(phaseEndDate, today)) : 0;

  // Pre-program countdown
  const daysToStart = inProgram ? 0 : Math.max(0, diffDays(programStart, today));

  // Daily logs (for actual completion + actual weight)
  const { data: logs = [] } = useQuery<DailyLog[]>({ queryKey: ["/api/daily-logs"] });

  const logsByWeek = useMemo(() => {
    const map = new Map<number, DailyLog[]>();
    for (const l of logs) {
      if (l.week == null) continue;
      if (!map.has(l.week)) map.set(l.week, []);
      map.get(l.week)!.push(l);
    }
    return map;
  }, [logs]);

  // Smoothed trend weight (not a single weigh-in) so day-to-day water doesn't swing the verdict.
  const latestWeight = useMemo(() => latestTrend(logs), [logs]);
  const projectedNow = inProgram ? projectedWeight(week) : BASELINE.weightLb;
  const deltaVsPlan = latestWeight != null ? latestWeight - projectedNow : null;
  // Heavier than plan is "behind" in a cut but "ahead" in a build.
  const gaining = phase?.type === "build" || (phase?.paceLbWk ?? 0) > 0;
  const deltaLabel = (d: number) => {
    if (Math.abs(d) <= 0.5) return "On pace";
    if (phase?.type === "maintenance" && !gaining) return d > 0 ? "Above plan weight" : "Below plan weight";
    const heavier = d > 0;
    return heavier === gaining ? "Ahead of pace" : "Behind pace";
  };

  // Next DEXA milestone
  const nextMilestone = useMemo(() => {
    return DEXA_MILESTONES.find(m => m.week > week);
  }, [week]);
  const nextMilestoneDate = nextMilestone ? dateForWeekEnd(nextMilestone.week, programStartISO) : null;
  const daysToNextMilestone = nextMilestoneDate ? Math.max(0, diffDays(nextMilestoneDate, today)) : null;

  // Next phase — if in program, the phase after current; if pre-program, the first phase
  const currentPhaseIdx = phase ? PHASES.findIndex(p => p.id === phase.id) : -1;
  const nextPhase = !inProgram
    ? PHASES[0]
    : currentPhaseIdx >= 0 && currentPhaseIdx < PHASES.length - 1
    ? PHASES[currentPhaseIdx + 1]
    : null;
  const nextPhaseStartDate = nextPhase ? dateForWeekStart(nextPhase.weekStart, programStartISO) : null;
  const daysToNextPhase = nextPhaseStartDate ? Math.max(0, diffDays(nextPhaseStartDate, today)) : null;
  const nextPhaseLabel = !inProgram ? "Program start" : "Next phase transition";

  return (
    <div className="space-y-8" data-testid="page-phase-tracker">
      {/* Header */}
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Phase Tracker · spec {VERSION} / protocol {PROTOCOL_VERSION}</div>
        <h1 className="text-3xl font-semibold tracking-tight">Where you are in the protocol</h1>
        <p className="text-muted-foreground text-sm">
          Program starts {fmtDate(programStart)}. {PHASES.length}-phase / {TARGET.horizonWeeks}-week Three-Year Recomposition Protocol — cut arc to {TARGET.cutBottomBf}% BF, then 3 build cycles. Last scheduled phase ends {fmtDate(dateForWeekEnd(TOTAL_WEEKS, programStartISO))}.
        </p>
      </header>

      {/* Hero: current position */}
      {!inProgram && week < 1 && (
        <Card>
          <CardContent className="p-6">
            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Pre-program</div>
            <div className="text-3xl font-semibold" data-testid="text-days-to-start">{daysToStart}</div>
            <div className="text-sm text-muted-foreground">days until program start</div>
          </CardContent>
        </Card>
      )}

      {inProgram && phase && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiCard
            label="Current week"
            value={`${week} / ${TOTAL_WEEKS}`}
            sub={`${fmtDateShort(dateForWeekStart(week, programStartISO))} – ${fmtDateShort(dateForWeekEnd(week, programStartISO))}`}
            testid="kpi-week"
          />
          <KpiCard
            label="Phase"
            value={phase.name}
            sub={`Week ${weekInPhase} of ${phaseTotalWeeks}`}
            testid="kpi-phase"
          />
          <KpiCard
            label="Days into phase"
            value={`${daysIntoPhase}`}
            sub={`${daysLeftInPhase} days remaining`}
            testid="kpi-days-into-phase"
          />
          <KpiCard
            label="Program progress"
            value={`${Math.round(programPct)}%`}
            sub={`${dayOfProgram} / ${totalDays} days`}
            testid="kpi-program-progress"
          />
        </div>
      )}

      {inProgram && phase && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Phase progress — {phase.name}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
                <span>{phaseStartDate && fmtDateShort(phaseStartDate)}</span>
                <span className="font-medium text-foreground">{Math.round(phasePct)}%</span>
                <span>{phaseEndDate && fmtDateShort(phaseEndDate)}</span>
              </div>
              <div className="h-2.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-500"
                  style={{ width: `${phasePct}%` }}
                  data-testid="bar-phase-progress"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <Stat label="Target deficit" value={phase.deficitPct != null ? `${phase.deficitPct}%` : "—"} />
              <Stat label="Pace target" value={phase.paceLbWk != null && phase.paceLbWk !== 0 ? `${phase.paceLbWk > 0 ? "+" : "−"}${Math.abs(phase.paceLbWk).toFixed(2)} lb/wk` : "flat"} />
              <Stat label="Kcal target" value={phase.kcal != null ? `${phase.kcal} kcal/d` : "—"} />
              <Stat label="Day structure" value={rewriteDayStructure(phase.dayStructure, phase.type, activeBaseline, setsAsWritten)} />
            </div>

            {phase.notes && (
              <p className="text-sm text-muted-foreground leading-relaxed border-l-2 border-primary/40 pl-3">
                {phase.notes}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Trajectory: planned vs actual */}
      {inProgram && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <KpiCard
            label="Planned weight now"
            value={`${projectedNow.toFixed(1)} lb`}
            sub={`From ${BASELINE.weightLb} lb baseline`}
            testid="kpi-planned-weight"
          />
          <KpiCard
            label="Actual weight"
            value={latestWeight != null ? `${latestWeight.toFixed(1)} lb` : "—"}
            sub={latestWeight != null ? "Trend weight (smoothed)" : "No data yet"}
            testid="kpi-actual-weight"
          />
          <KpiCard
            label="Vs. plan"
            value={
              deltaVsPlan == null
                ? "—"
                : deltaVsPlan === 0
                ? "On plan"
                : `${deltaVsPlan > 0 ? "+" : ""}${deltaVsPlan.toFixed(1)} lb`
            }
            sub={deltaVsPlan == null ? "" : deltaLabel(deltaVsPlan)}
            tone={
              deltaVsPlan == null
                ? "neutral"
                : Math.abs(deltaVsPlan) > 1.5
                ? "warning"
                : "neutral"
            }
            testid="kpi-delta"
          />
        </div>
      )}

      {/* All phases ladder */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">All phases</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-phases">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Phase</th>
                  <th className="text-left px-4 py-2.5 font-medium">Weeks</th>
                  <th className="text-left px-4 py-2.5 font-medium">Dates</th>
                  <th className="text-left px-4 py-2.5 font-medium">Kcal</th>
                  <th className="text-left px-4 py-2.5 font-medium">Pace</th>
                  <th className="text-left px-4 py-2.5 font-medium">Projected end weight</th>
                  <th className="text-left px-4 py-2.5 font-medium">Projected BF%</th>
                  <th className="text-left px-4 py-2.5 font-medium">Proj. FFMI</th>
                  <th className="text-left px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {PHASES.map(p => {
                  const startD = dateForWeekStart(p.weekStart, programStartISO);
                  const endD = dateForWeekEnd(p.weekEnd, programStartISO);
                  const status: "done" | "current" | "upcoming" =
                    week > p.weekEnd ? "done" : week >= p.weekStart && week <= p.weekEnd ? "current" : "upcoming";
                  const endProjWeight = projectedWeight(p.weekEnd);
                  const endProjBf = projectedBfAtWeek(p.weekEnd);
                  return (
                    <tr key={p.id} className={cn("border-t border-border", status === "current" && "bg-primary/5")}>
                      <td className="px-4 py-3 font-medium">{p.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {p.weekStart === p.weekEnd ? `Wk ${p.weekStart}` : `Wk ${p.weekStart}–${p.weekEnd}`}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {fmtDateShort(startD)} – {fmtDateShort(endD)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-nums">
                        {p.kcal != null ? `${p.kcal}` : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-nums">
                        {p.paceLbWk != null && p.paceLbWk !== 0 ? `${p.paceLbWk > 0 ? "+" : "−"}${Math.abs(p.paceLbWk).toFixed(2)} lb/wk` : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-nums">
                        {endProjWeight.toFixed(1)} lb
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-nums">
                        {endProjBf != null ? `${endProjBf.toFixed(1)}%` : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-nums">
                        {(() => { const ms = DEXA_MILESTONES.find(x => x.week === p.weekEnd); return ms ? ffmiFromFfm(ms.ffm).adjusted.toFixed(1) : "—"; })()}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Next milestones */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium text-muted-foreground">{nextPhaseLabel}</CardTitle>
          </CardHeader>
          <CardContent>
            {nextPhase ? (
              <div className="space-y-1">
                <div className="text-2xl font-semibold" data-testid="text-next-phase">{nextPhase.name}</div>
                <div className="text-sm text-muted-foreground">
                  {nextPhaseStartDate && fmtDate(nextPhaseStartDate)} · in {daysToNextPhase} days
                </div>
                <div className="text-xs text-muted-foreground pt-2">
                  {rewriteDayStructure(nextPhase.dayStructure, nextPhase.type, activeBaseline, setsAsWritten)} · {nextPhase.kcal != null ? `${nextPhase.kcal} kcal/d avg` : "TDEE"}
                </div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">Final phase. Target: {TARGET.weightLb} lb / {TARGET.bfPct}% BF.</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium text-muted-foreground">Next DEXA checkpoint</CardTitle>
          </CardHeader>
          <CardContent>
            {nextMilestone && nextMilestoneDate ? (
              <div className="space-y-1">
                <div className="text-2xl font-semibold" data-testid="text-next-dexa">{nextMilestone.label}</div>
                <div className="text-sm text-muted-foreground">
                  Wk {nextMilestone.week} · {fmtDate(nextMilestoneDate)} · in {daysToNextMilestone} days
                </div>
                <div className="text-xs text-muted-foreground pt-2 tabular-nums">
                  Target: {nextMilestone.weight} lb · {nextMilestone.bf}% BF · {nextMilestone.ffm} lb FFM
                </div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">All checkpoints complete.</div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Full-horizon completion grid */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{TOTAL_WEEKS}-week map</CardTitle>
          <p className="text-xs text-muted-foreground">
            Each square is one week, colored by phase. Solid weeks have at least one logged day; outlined weeks have none.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-13 gap-1.5" style={{ gridTemplateColumns: "repeat(13, minmax(0, 1fr))" }}>
            {Array.from({ length: TOTAL_WEEKS }, (_, i) => i + 1).map(wk => {
              const p = getPhaseForWeek(wk);
              const status: "past" | "current" | "future" =
                wk < week ? "past" : wk === week ? "current" : "future";
              const logged = (logsByWeek.get(wk)?.length ?? 0) > 0;
              return (
                <WeekCell
                  key={wk}
                  week={wk}
                  phase={p?.type ?? "rest"}
                  status={status}
                  logged={logged}
                  date={dateForWeekStart(wk, programStartISO)}
                />
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 mt-4 text-xs text-muted-foreground">
            <LegendDot className="bg-[hsl(var(--phase-cut2))]" label="Cut" />
            <LegendDot className="bg-[hsl(var(--phase-cut4))]" label="Deep cut" />
            <LegendDot className="bg-[hsl(var(--phase-break))]" label="Maintenance / gate" />
            <LegendDot className="bg-[hsl(var(--phase-cut1))]" label="Build" />
            <LegendDot className="ring-2 ring-foreground/60" label="Current week" />
            <LegendDot className="bg-transparent border border-muted-foreground" label="Nothing logged" />
            <LegendDot className="bg-muted-foreground/20" label="Future" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// --- Sub-components ---

function KpiCard({
  label, value, sub, tone = "neutral", testid,
}: {
  label: string; value: string; sub?: string;
  tone?: "neutral" | "warning"; testid?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
        <div
          className={cn(
            "text-2xl font-semibold tabular-nums",
            tone === "warning" && "text-[hsl(var(--warning,30_80%_55%))]"
          )}
          data-testid={testid}
        >
          {value}
        </div>
        {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium tabular-nums">{value}</div>
    </div>
  );
}

function StatusPill({ status }: { status: "done" | "current" | "upcoming" }) {
  const styles = {
    done: "bg-muted text-muted-foreground",
    current: "bg-primary/15 text-primary border border-primary/30",
    upcoming: "border border-border text-muted-foreground",
  } as const;
  const labels = { done: "Complete", current: "Active", upcoming: "Upcoming" } as const;
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium", styles[status])}>
      {labels[status]}
    </span>
  );
}

function WeekCell({
  week, phase, status, logged, date,
}: {
  week: number; phase: string; status: "past" | "current" | "future"; logged: boolean; date: Date;
}) {
  // Keyed on phase TYPE, not phase id, so it survives plan-version changes.
  const phaseVar: Record<string, string> = {
    build: "--phase-cut1", cut: "--phase-cut2", deep_cut: "--phase-cut4", maintenance: "--phase-break",
  };
  const color = (alpha: number) => `hsl(var(${phaseVar[phase] ?? "--muted-foreground"}) / ${alpha})`;
  const state = status === "future" ? "future" : logged ? "logged" : "empty";
  return (
    <div
      title={`Week ${week} · ${fmtDateShort(date)}${state === "logged" ? " · logged" : state === "empty" ? " · nothing logged" : ""}`}
      data-testid={`cell-week-${week}`}
      data-state={state}
      className={cn(
        "aspect-square rounded-sm border flex items-center justify-center text-[10px] font-medium tabular-nums",
        state === "logged" ? "text-black/80" : "text-muted-foreground",
        status === "current" && "ring-2 ring-foreground/70",
      )}
      style={{
        backgroundColor: color(state === "logged" ? 1 : state === "future" ? 0.18 : 0),
        borderColor: state === "future" ? "transparent" : color(state === "logged" ? 1 : 0.7),
      }}
    >
      {week}
    </div>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("inline-block w-3 h-3 rounded-sm bg-muted", className)} />
      {label}
    </span>
  );
}
