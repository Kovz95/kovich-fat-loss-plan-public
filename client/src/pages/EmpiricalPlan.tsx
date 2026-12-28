import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DailyLog, Settings } from "@shared/schema";
import { PROGRAM_START } from "@/lib/planData";
import { PROTOCOL_VERSION, EMPIRICAL_MIN_DAYS, type GuardrailStatus } from "@/lib/dailyTarget";
import { empiricalRows, localTodayISO, GUARDRAIL_MIN_DAYS, OBSERVED_LOOKBACK_DAYS, type EmpiricalPlanRow } from "@/lib/progress";
import { cn } from "@/lib/utils";
import {
  Activity, CheckCircle2, Info, AlertTriangle, ArrowUpCircle,
  ArrowDownCircle, Database, Gauge,
} from "lucide-react";

// -------------- status presentation --------------
const STATUS_META: Record<GuardrailStatus, { label: string; tone: string; Icon: any }> = {
  on_track:    { label: "On track",           tone: "text-green-600",  Icon: CheckCircle2 },
  too_fast:    { label: "Too fast · eased",   tone: "text-amber-600",  Icon: ArrowUpCircle },
  too_slow:    { label: "Too slow · pushed",  tone: "text-sky-600",    Icon: ArrowDownCircle },
  no_data:     { label: "Need more data",     tone: "text-muted-foreground", Icon: Database },
  maintenance: { label: "Maintenance",        tone: "text-muted-foreground", Icon: Info },
};

function fmtRate(r: number | null): string {
  if (r == null) return "—";
  if (Math.abs(r) < 0.005) return "0.00";
  const sign = r < 0 ? "−" : "+";
  return `${sign}${Math.abs(r).toFixed(2)}`;
}
function fmtBand(lo: number, hi: number): string {
  if (hi === 0) return "—";
  return `${lo.toFixed(2)}–${hi.toFixed(2)}`;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export default function EmpiricalPlan() {
  const { data: logs = [] } = useQuery<DailyLog[]>({ queryKey: ["/api/daily-logs"] });
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const today = localTodayISO();
  // Shared with the Dashboard and Daily Log, so "today's target" everywhere
  // is exactly the intake shown in this table. Like them it reads up to yesterday,
  // so the target holds still while you log today.
  const rows: EmpiricalPlanRow[] = useMemo(() => empiricalRows(logs.filter(l => l.date < today), programStart, today), [logs, programStart, today]);

  const current = rows.find(r => r.isCurrent);
  const anyObserved = rows.some(r => r.usesObserved);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          Plan reference · §5 empirical · protocol {PROTOCOL_VERSION}
        </div>
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" /> Empirical plan
        </h1>
        <p className="text-sm text-muted-foreground max-w-3xl">
          The full 18-phase table, rebuilt off your <strong className="text-foreground">own observed TDEE</strong> once you have{" "}
          <strong className="text-foreground">{EMPIRICAL_MIN_DAYS} days ({EMPIRICAL_MIN_DAYS / 7} weeks)</strong> of paired
          intake + weight data, up to yesterday. Observed TDEE uses your most recent {EMPIRICAL_MIN_DAYS} paired days <em>whatever phase they fall in</em>, so
          short gates re-baseline off the prior four weeks. Each phase's intake = observed TDEE − its published deficit. A{" "}
          <strong className="text-foreground">guardrail</strong> then checks your actual rate — measured only inside the phase, after{" "}
          {GUARDRAIL_MIN_DAYS} days — against the phase's published band; if you're losing/gaining <em>too fast or too slow</em>, it re-centres
          intake on the phase's target pace. Without enough data a phase falls back to the modelled TDEE and is marked <em>model</em>. The
          adjusted intake for the current phase is what the Dashboard's <em>Today</em> card and the Daily Log's <em>Fill from plan</em> button use.
        </p>
      </header>

      {/* Current-phase guardrail banner */}
      {current && (
        <Card className={cn(
          current.status === "too_fast" && "border-amber-500/40 bg-amber-500/5",
          current.status === "too_slow" && "border-sky-500/40 bg-sky-500/5",
          current.status === "on_track" && "border-green-500/40 bg-green-500/5",
        )}>
          <CardContent className="pt-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Gauge className="h-4 w-4 text-primary" />
              Current phase — {current.name} (Wk {current.weekStart}–{current.weekEnd})
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat label="TDEE in use" value={`${current.tdeeUsed.toLocaleString()} kcal`} sub={current.usesObserved ? "observed" : "modelled (need data)"} />
              <Stat label="Your actual rate" value={`${fmtRate(current.actualRate)} lb/wk`} sub={`band ${fmtBand(current.band.lo, current.band.hi)}`} />
              <Stat label="Adjusted intake" value={`${current.adjustedIntake.toLocaleString()} kcal`} sub={current.delta !== 0 ? `${current.delta > 0 ? "+" : "−"}${Math.abs(current.delta)} vs base` : "base intake"} />
              <Stat label="Status" value={STATUS_META[current.status].label} />
            </div>

            {/* Empirical-switch progress indicator */}
            {(() => {
              const need = EMPIRICAL_MIN_DAYS;
              const have = Math.min(current.pairedDays, need);
              const pct = Math.round((have / need) * 100);
              const done = current.usesObserved;
              const remaining = Math.max(0, need - current.pairedDays);
              return (
                <div className="rounded-lg border p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                      {done
                        ? <><CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> Empirical TDEE active</>
                        : <><Database className="h-3.5 w-3.5 text-primary" /> Days of data toward empirical switch</>}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {current.pairedDays}/{need} paired days ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all", done ? "bg-green-500" : "bg-primary")}
                      style={{ width: `${Math.max(pct, 2)}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {done
                      ? `This phase is running on your own observed TDEE — the ±225 kcal model band is gone.`
                      : remaining > 0
                        ? `${remaining} more day${remaining === 1 ? "" : "s"} of paired weight + intake logs (in the last ${OBSERVED_LOOKBACK_DAYS} days) and this phase flips from the model to your observed TDEE automatically.`
                        : `Enough data logged — computing your observed trend now.`}
                  </p>
                </div>
              );
            })()}

            {current.status === "too_fast" && (
              <p className="text-sm text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                You're moving faster than the {current.name} band ({fmtBand(current.band.lo, current.band.hi)} lb/wk). Intake was
                raised by {Math.abs(current.delta)} kcal to {current.adjustedIntake.toLocaleString()} to pull the rate back toward the
                target {Math.abs(current.targetRate).toFixed(2)} lb/wk and protect lean mass.
              </p>
            )}
            {current.status === "too_slow" && (
              <p className="text-sm text-sky-700 dark:text-sky-400 flex items-start gap-1.5">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                You're moving slower than the {current.name} band ({fmtBand(current.band.lo, current.band.hi)} lb/wk). Intake was
                lowered by {Math.abs(current.delta)} kcal to {current.adjustedIntake.toLocaleString()} to bring the rate up toward the
                target {Math.abs(current.targetRate).toFixed(2)} lb/wk.
              </p>
            )}
            {current.status === "on_track" && (
              <p className="text-sm text-green-700 dark:text-green-400 flex items-start gap-1.5">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                Your actual rate is inside the {current.name} band — intake holds at {current.adjustedIntake.toLocaleString()} kcal, no
                adjustment needed.
              </p>
            )}
            {current.status === "no_data" && (
              <p className="text-sm text-muted-foreground flex items-start gap-1.5">
                <Info className="h-4 w-4 mt-0.5 shrink-0" />
                {current.usesObserved
                  ? <>Intake is already built off your observed TDEE. The pace guardrail switches on after {GUARDRAIL_MIN_DAYS} days of paired data inside {current.name} ({current.phaseDays}/{GUARDRAIL_MIN_DAYS} so far).</>
                  : <>Not enough paired data yet ({current.pairedDays}/{EMPIRICAL_MIN_DAYS} days). Running on the modelled TDEE until the empirical trend is reliable, then the guardrail activates.</>}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Full 18-phase empirical table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-primary" /> All 18 phases — empirical intake &amp; guardrail
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left font-medium py-2 pr-3">Phase</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Modelled TDEE</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Observed TDEE</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Deficit</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Target rate</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Band (lb/wk)</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Actual rate</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Intake</th>
                  <th className="text-left font-medium py-2 pl-3 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const meta = STATUS_META[r.status];
                  return (
                    <tr key={r.id} className={cn(
                      "border-b last:border-0 hover:bg-muted/40",
                      r.isCurrent && "bg-primary/5",
                    )}>
                      <td className="py-1.5 pr-3">
                        <div className="font-medium flex items-center gap-1.5">
                          {r.name}
                          {r.isCurrent && <span className="text-[10px] uppercase tracking-wide text-primary font-semibold">now</span>}
                        </div>
                        <div className="text-xs text-muted-foreground">Wk {r.weekStart}–{r.weekEnd}</div>
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{r.modelledTdee.toLocaleString()}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {r.observedTdee != null
                          ? <span className="font-medium text-foreground">{r.observedTdee.toLocaleString()}</span>
                          : <span className="text-muted-foreground italic">model</span>}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {(() => {
                          // Unadjusted rows show the plan's own deficit, not it plus a few kcal of rounding.
                          const d = r.delta === 0 ? r.deficit : r.adjustedDeficit;
                          return d === 0 ? "0" : d > 0 ? `−${d}` : `+${Math.abs(d)}`;
                        })()}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{r.targetRate === 0 ? "—" : fmtRate(r.targetRate)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{fmtBand(r.band.lo, r.band.hi)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{fmtRate(r.actualRate)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums font-semibold text-primary">{r.adjustedIntake.toLocaleString()}</td>
                      <td className="py-1.5 pl-3">
                        <span className={cn("inline-flex items-center gap-1 text-xs whitespace-nowrap", meta.tone)}>
                          <meta.Icon className="h-3.5 w-3.5" /> {meta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            Intake column is the guardrail-adjusted number: <strong>observed TDEE − deficit</strong>, re-centred on the phase target pace if your
            actual rate left the band. Deficit column reflects that adjustment (negative = deficit, positive = surplus). Rates are signed
            (− losing, + gaining). {anyObserved
              ? "Phases with your own data drive off observed TDEE; the rest stay on the model until they have data."
              : `You don't have ${EMPIRICAL_MIN_DAYS} days of paired data yet — every row is on the modelled TDEE. Keep logging weight + intake and rows flip to observed automatically.`}
          </p>
        </CardContent>
      </Card>

      {/* How it works */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">How the guardrail decides</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>
            <strong className="text-foreground">1. Observe.</strong> Each phase's TDEE is measured from your logs:
            <span className="font-mono text-xs"> observed_TDEE = mean intake + trend × 3500 / 7</span>, over your most recent {EMPIRICAL_MIN_DAYS} paired days, with each end averaged over a week to damp water noise.
          </p>
          <p>
            <strong className="text-foreground">2. Rebuild.</strong> Intake = observed TDEE − the phase's published deficit. Because it's driven
            by <em>your</em> TDEE, it self-corrects as your metabolism adapts.
          </p>
          <p>
            <strong className="text-foreground">3. Guard.</strong> Your actual measured rate is compared to the phase's published band. Inside the
            band → hold. Outside → intake is re-centred on the phase's target pace (raise to slow loss, lower to speed it) and flagged, so you never
            drift too far from the plan.
          </p>
          <p className="flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            Nothing here is fabricated to hit a motivational target — every number traces to your observed TDEE, the published phase deficit, or the
            published rate band. Model carries a ±225 kcal band; the empirical override removes that once your own data exists.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
