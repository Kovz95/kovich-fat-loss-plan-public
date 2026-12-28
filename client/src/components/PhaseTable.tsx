import { Fragment, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { rewriteDayStructure, PHASES } from "@/lib/planData";
import { PROTOCOL_TABLES } from "@/lib/protocolTables";
import { phaseRows, type ForecastId, type PhaseRow } from "@/lib/phaseTable";
import { localTodayISO, programWeek } from "@/lib/progress";
import { useProgramStart, fmtDay } from "@/hooks/use-program-start";
import { weekStartDate, weekEndDate } from "@shared/phaseSchedule";

type View = "schedule" | "calories" | "body";
const VIEWS: { id: View; label: string }[] = [
  { id: "schedule", label: "Schedule" },
  { id: "calories", label: "Calories" },
  { id: "body", label: "Weight & body fat" },
];

type Column = { head: string; right?: boolean; muted?: boolean; planOnly?: boolean; cell: (r: PhaseRow) => ReactNode };

const signed = (n: number, dp = 2) => (n === 0 ? "—" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(dp)}`);
const range = (a: number, b: number) => (a === b ? a.toFixed(1) : `${a.toFixed(1)} → ${b.toFixed(1)}`);

/** The app's one phase table: all 18 phases, a few columns at a time, for either forecast. */
export default function PhaseTable() {
  const [view, setView] = useState<View>("schedule");
  const [forecast, setForecast] = useState<ForecastId>("v1");
  const programStart = useProgramStart();
  const week = programWeek(localTodayISO(), programStart);
  // Set counts in the day mix follow whichever exercise plan is live.
  const { data: volume } = useQuery<{ totalSetsBaseline: number; setsAsWritten?: boolean }>({ queryKey: ["/api/volume"] });
  const isPlan = forecast === "v1";
  const rows = phaseRows(forecast);
  const version = PROTOCOL_TABLES.versions.find(v => v.id === forecast)!;

  const columns: Record<View, Column[]> = {
    schedule: [
      { head: "Status", planOnly: true, cell: r => <StatusPill status={week > r.weekEnd ? "done" : week >= r.weekStart ? "current" : "upcoming"} /> },
      { head: "Dates", muted: true, cell: r => <span className="whitespace-nowrap">{fmtDay(weekStartDate(programStart, r.weekStart))} – {fmtDay(weekEndDate(programStart, r.weekEnd))}</span> },
      { head: "Length", muted: true, right: true, cell: r => <span className="whitespace-nowrap">{r.weeks} wk</span> },
      { head: "Type", muted: true, cell: r => <span className="capitalize whitespace-nowrap">{r.type}</span> },
      { head: "Day mix", muted: true, planOnly: true, cell: r => <span className="text-xs">{rewriteDayStructure(r.dayStructure!, PHASES[r.num - 1].type, volume?.totalSetsBaseline, volume?.setsAsWritten)}</span> },
      { head: "Your age", muted: true, right: true, planOnly: true, cell: r => r.age },
    ],
    calories: [
      { head: "Calories/day", right: true, cell: r => <span className="font-medium">{r.kcal.toLocaleString()}</span> },
      { head: "Maintenance (TDEE)", right: true, muted: true, cell: r => r.tdee.toLocaleString() },
      { head: "Deficit or surplus", right: true, cell: r => r.deficit === 0 ? "—" : <span className="whitespace-nowrap">{r.deficit > 0 ? "−" : "+"}{Math.abs(r.deficit)} <span className="text-xs text-muted-foreground">({r.deficit > 0 ? "−" : "+"}{Math.abs(r.deficitPct).toFixed(1)}%)</span></span> },
      { head: "Protein", right: true, planOnly: true, cell: r => <span className="whitespace-nowrap">{r.protein} g</span> },
      { head: "Pace, lb/wk", right: true, cell: r => signed(r.pace) },
      { head: "Adaptation", right: true, muted: true, cell: r => `${r.adaptation.toFixed(1)}%` },
    ],
    body: [
      { head: "Weight, lb", right: true, cell: r => <span className="whitespace-nowrap">{range(r.startLb, r.endLb)}</span> },
      { head: "Body fat, %", right: true, cell: r => <span className="whitespace-nowrap">{range(r.startBf, r.endBf)}</span> },
      { head: "End lean mass (FFM), lb", right: true, cell: r => r.endFfm.toFixed(1) },
      { head: "End FFMI, raw / adjusted", right: true, cell: r => <span className="whitespace-nowrap">{r.ffmiRaw.toFixed(1)} <span className="text-muted-foreground">/ {r.ffmiAdj.toFixed(1)}</span></span> },
    ],
  };
  const cols = columns[view].filter(c => isPlan || !c.planOnly);

  return (
    <div className="space-y-4" data-testid="phase-table">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Columns" options={VIEWS} value={view} onChange={setView} />
        <Segmented label="Forecast" options={PROTOCOL_TABLES.versions.map(v => ({ id: v.id as ForecastId, label: v.label }))} value={forecast} onChange={setForecast} />
      </div>
      <p className="text-sm text-muted-foreground">
        {isPlan ? "The plan the app runs on. " : "Optimistic reference only; the app does not use it for your targets. "}
        Ends at <span className="tabular-nums text-foreground">{version.endpoint.lb} lb, {version.endpoint.bf}% body fat</span> in week {version.endpoint.weeks} (FFM {version.endpoint.ffm} lb, raw FFMI {rows[rows.length - 1].ffmiRaw.toFixed(1)}).
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-muted-foreground border-b border-border">
              <th className="sticky left-0 bg-card py-2 pr-4 font-medium">Phase</th>
              {cols.map(c => <th key={c.head} className={cn("px-3 py-2 font-medium", c.right && "text-right")}>{c.head}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const now = isPlan && week >= r.weekStart && week <= r.weekEnd;
              return (
                <Fragment key={r.num}>
                  {r.group !== rows[i - 1]?.group && (
                    <tr className="border-b border-border bg-muted/30">
                      <td colSpan={cols.length + 1} className="py-1.5 px-2 text-xs uppercase tracking-wider text-muted-foreground"><span className="sticky left-2">{r.group}</span></td>
                    </tr>
                  )}
                  <tr data-testid={`phase-row-${r.num}`} className={cn("border-b border-border last:border-0", now && "bg-primary/5")}>
                    <td className="sticky left-0 bg-card py-2 pr-4">
                      <div className="font-medium whitespace-nowrap">{r.name}{now && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-primary">now</span>}</div>
                      <div className="text-xs text-muted-foreground whitespace-nowrap">Wk {r.weekStart}–{r.weekEnd}</div>
                    </td>
                    {cols.map(c => <td key={c.head} className={cn("px-3", c.right && "text-right", c.muted && "text-muted-foreground")}>{c.cell(r)}</td>)}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="space-y-1.5 text-xs text-muted-foreground leading-relaxed">
        {view === "calories" && <>
          <p>The deficit is the design choice; pace is what follows from it. Deficits are the same in both forecasts. A minus is a deficit or weight loss, a plus is a surplus or gain. Every deficit phase sits at or below the muscle-safe weekly rate for a trained lifter.</p>
          <p>These are modelled calories at the forecast weight. Your daily target is worked out from your own weight and observed burn on the Empirical Plan tab. Adaptation is the average metabolic slowdown the model assumes across that phase.</p>
        </>}
        {view === "body" && <p>Arrows run from the start to the end of the phase. FFMI is lean mass for your height; the adjusted figure is height-corrected (Kouri 1995) and reads lower. The goal is stated in raw FFMI.</p>}
        {!isPlan && <p>This forecast covers outcomes only, so it has no day mix or protein targets.</p>}
      </div>
    </div>
  );
}

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-md border border-border p-0.5">
      {options.map(o => (
        <button
          key={o.id}
          type="button"
          data-testid={`button-${label.toLowerCase()}-${o.id}`}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn("rounded px-3 py-1.5 text-sm", value === o.id ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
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
  return <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium", styles[status])}>{labels[status]}</span>;
}
