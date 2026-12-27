import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { MuscleVolume } from "@shared/volumeMap";
import { PhaseBanner, type TrainingPhase } from "@/components/PhaseBanner";

type VolumeResponse = {
  volume: MuscleVolume[];
  totalSets: number;
  totalSetsBaseline?: number;
  exerciseCount: number;
  setsByDay: Record<string, number>;
  setsByDayBaseline?: Record<string, number>;
  setsAsWritten?: boolean;
  phase?: TrainingPhase | null;
};

const STATUS_META: Record<
  MuscleVolume["status"],
  { label: string; badgeClass: string; barClass: string; ord: number }
> = {
  below_mv: {
    label: "Below MV",
    badgeClass: "bg-red-500/15 text-red-400 border-red-500/30",
    barClass: "bg-red-500",
    ord: 0,
  },
  below_mev: {
    label: "Below MEV",
    badgeClass: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    barClass: "bg-amber-500",
    ord: 1,
  },
  in_zone: {
    label: "In MEV–MAV",
    badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    barClass: "bg-emerald-500",
    ord: 2,
  },
  above_mav: {
    label: "Above MAV",
    badgeClass: "bg-orange-500/15 text-orange-400 border-orange-500/30",
    barClass: "bg-orange-500",
    ord: 3,
  },
  no_landmark: {
    label: "—",
    badgeClass: "bg-muted/30 text-muted-foreground border-border",
    barClass: "bg-muted-foreground/50",
    ord: 4,
  },
};

function VolumeBar({ row }: { row: MuscleVolume }) {
  // Scale so MAV is at ~80% of the bar (gives room for "above MAV" to extend).
  // If no landmark, use total as the scale.
  const scale = row.mav > 0 ? row.mav * 1.25 : Math.max(row.total, 10);
  const directPct = Math.min(100, (row.direct / scale) * 100);
  const indirectPct = Math.min(100 - directPct, (row.indirect / scale) * 100);
  const mvPct = row.mv > 0 ? Math.min(100, (row.mv / scale) * 100) : null;
  const mevPct = row.mev > 0 ? Math.min(100, (row.mev / scale) * 100) : null;
  const mavPct = row.mav > 0 ? Math.min(100, (row.mav / scale) * 100) : null;
  const meta = STATUS_META[row.status];

  return (
    <div className="relative h-4 w-full rounded-sm bg-muted/30 overflow-hidden">
      {/* Direct sets bar */}
      <div
        className={`absolute left-0 top-0 h-full ${meta.barClass}`}
        style={{ width: `${directPct}%` }}
      />
      {/* Indirect sets bar (lighter shade, stacked on direct) */}
      <div
        className={`absolute top-0 h-full ${meta.barClass} opacity-40`}
        style={{ left: `${directPct}%`, width: `${indirectPct}%` }}
      />
      {/* MV tick (dashed, fainter) */}
      {mvPct !== null && (
        <div
          className="absolute top-0 h-full w-px bg-foreground/40"
          style={{ left: `${mvPct}%` }}
          title={`MV ${row.mv}`}
        />
      )}
      {/* MEV tick */}
      {mevPct !== null && (
        <div
          className="absolute top-0 h-full w-px bg-foreground/60"
          style={{ left: `${mevPct}%` }}
          title={`MEV ${row.mev}`}
        />
      )}
      {/* MAV tick */}
      {mavPct !== null && (
        <div
          className="absolute top-0 h-full w-px bg-foreground/80"
          style={{ left: `${mavPct}%` }}
          title={`MAV ${row.mav}`}
        />
      )}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-1.5">
        <div className="h-2.5 w-3.5 rounded-sm bg-emerald-500" /> Direct sets
      </div>
      <div className="flex items-center gap-1.5">
        <div className="h-2.5 w-3.5 rounded-sm bg-emerald-500/40" /> Indirect (0.5×)
      </div>
      <div className="flex items-center gap-1.5">
        <div className="h-3 w-px bg-foreground/40" />
        <span>MV</span>
        <div className="ml-2 h-3 w-px bg-foreground/60" />
        <span>MEV</span>
        <div className="ml-2 h-3 w-px bg-foreground/80" />
        <span>MAV</span>
      </div>
    </div>
  );
}

export default function Volume() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery<VolumeResponse>({
    queryKey: ["/api/volume"],
    // Always refetch when this page mounts so edits made on other pages are
    // reflected immediately when the user navigates back.
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 0,
    // No polling: the global QueryClient already refetches on focus, and the
    // subscription below invalidates this query whenever exercises change.
  });

  // Belt & suspenders: when the exercises cache updates anywhere in the app
  // (mutation success / refetch / focus refetch), invalidate volume so this
  // page auto-refreshes without depending on every mutation site to remember.
  useEffect(() => {
    const unsub = qc.getQueryCache().subscribe((event) => {
      if (event.type !== "updated") return;
      const action: any = (event as any).action;
      if (!action || action.type !== "success") return;
      const k = event.query.queryKey;
      if (Array.isArray(k) && k[0] === "/api/exercises" && k.length === 1) {
        qc.invalidateQueries({ queryKey: ["/api/volume"] });
      }
    });
    return () => unsub();
  }, [qc]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (isLoading) {
    return (
      <div className="space-y-8">
        <header>
          <h1 className="text-xl font-semibold tracking-tight">Weekly volume</h1>
        </header>
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            Loading volume data…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-8">
        <header>
          <h1 className="text-xl font-semibold tracking-tight">Weekly volume</h1>
        </header>
        <Card>
          <CardContent className="py-8 text-sm text-red-400">
            Failed to load volume data.
          </CardContent>
        </Card>
      </div>
    );
  }

  // Only show muscles that have any contribution.
  const visible = data.volume.filter((v) => v.direct + v.indirect > 0);

  // Counts by status for the summary chips.
  const counts = visible.reduce<Record<string, number>>((acc, v) => {
    acc[v.status] = (acc[v.status] || 0) + 1;
    return acc;
  }, {});

  const dayKeys = Object.keys(data.setsByDay).sort((a, b) => {
    // Put unassigned last
    if (a === "(unassigned)") return 1;
    if (b === "(unassigned)") return -1;
    return a.localeCompare(b);
  });

  // Per-day × per-muscle breakdown, derived from the same contributor data that
  // feeds the weekly table. Each contributor carries its day template and credit
  // (1.0× direct / 0.5× indirect), so we can re-bucket by day without a server
  // round-trip. Muscle order within each day follows data.volume (MUSCLE_ORDER).
  type DayCell = {
    muscle: string;
    label: string;
    direct: number;
    indirect: number;
    total: number;
  };
  const byDayMuscle: Record<string, Record<string, DayCell>> = {};
  for (const m of data.volume) {
    for (const c of m.contributors) {
      const day = c.day || "(unassigned)";
      const bucket = (byDayMuscle[day] = byDayMuscle[day] || {});
      const cell = (bucket[m.muscle] = bucket[m.muscle] || {
        muscle: m.muscle,
        label: m.label,
        direct: 0,
        indirect: 0,
        total: 0,
      });
      if (c.role === "primary") cell.direct += c.credit;
      else cell.indirect += c.credit;
      cell.total += c.credit;
    }
  }

  // Preferred reading order: the training week as the user thinks of it.
  const DAY_ORDER = ["Upper A", "Upper B", "Lower A", "Lower B", "Saturday"];
  const orderedDays = Object.keys(byDayMuscle).sort((a, b) => {
    if (a === "(unassigned)") return 1;
    if (b === "(unassigned)") return -1;
    const ia = DAY_ORDER.indexOf(a);
    const ib = DAY_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  // Match the weekly table's number formatting: integers stay clean, indirect
  // half-sets show a single decimal.
  const fmt = (n: number) => n.toFixed(n % 1 ? 1 : 0);

  const phase = data.phase ?? null;
  const phaseType = phase?.type ?? null;
  const isDeload = phaseType === "deload";
  const isMaintenance = phaseType === "maintenance";
  const isIntensification = phaseType === "intensification";
  const isReverse = phaseType === "reverse";
  // The growth-zone label changes by phase. We re-label the green "in zone"
  // status so the user reads volume against the right target per phase.
  const inZoneLabel = isDeload
    ? "In recovery zone"
    : isMaintenance
      ? "In maintenance zone"
      : isIntensification
        ? "In peak zone"
        : isReverse
          ? "In growth+ zone"
          : "In growth zone";
  const subtitle = data.setsAsWritten
    ? "Coach plan. Sets are counted exactly as your coach wrote them and are not trimmed by the training phase; cardio is left out. The MV / MEV / MAV zones still follow the active phase, so read them as a reference, not a target."
    : isDeload
    ? "Recovery week. Volume is intentionally below MEV — the bars show your reduced set load. Status badges target a recovery zone, not growth."
    : isMaintenance
      ? "Maintenance gate. Set volume pulled back ~15%, MAV ceiling trimmed to mid-band. Hold muscle while diet sits at maintenance kcal — don't chase peak volume here."
      : isIntensification
        ? "Block 3 — final cut block. Set volume trimmed ~25%, load and RPE pushed. Targets sit between MEV and mid-MAV — do not chase MAV during heavy work."
        : isReverse
          ? "Reverse diet. Calories climbing weekly — use the extra fuel to push set volume above baseline MAV (ceiling +15%). This is the growth window of the program."
          : "Direct + indirect prescribed sets per muscle group, computed from your active exercises. Landmarks (MV / MEV / MAV) follow Renaissance Periodization conventions for an intermediate lifter; direct sets only count toward landmark zones.";

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          Workout tracker · live program
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Weekly volume</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </header>

      <PhaseBanner />

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="py-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Exercises
            </div>
            <div className="mt-1 text-2xl font-semibold">{data.exerciseCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Total sets / wk
            </div>
            <div className="mt-1 text-2xl font-semibold">{data.totalSets}</div>
            {data.totalSetsBaseline !== undefined &&
              data.totalSetsBaseline !== data.totalSets && (
                <div className="text-[11px] text-muted-foreground">
                  baseline {data.totalSetsBaseline}
                </div>
              )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              {inZoneLabel}
            </div>
            <div className="mt-1 text-2xl font-semibold text-emerald-400">
              {counts.in_zone || 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Below MV / MEV
            </div>
            <div className="mt-1 text-2xl font-semibold text-amber-400">
              {(counts.below_mv || 0) + (counts.below_mev || 0)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-muscle table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sets by muscle group</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Legend />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3 w-8"></th>
                  <th className="py-2 pr-3">Muscle</th>
                  <th className="py-2 pr-3 text-right">Direct</th>
                  <th className="py-2 pr-3 text-right">Indirect</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 pr-3 text-right" title="Maintenance Volume">MV</th>
                  <th className="py-2 pr-3 text-right" title="Minimum Effective Volume">MEV</th>
                  <th className="py-2 pr-3 text-right" title="Maximum Adaptive Volume">MAV</th>
                  <th className="py-2 pr-3 min-w-[180px]">Volume</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const meta = STATUS_META[row.status];
                  const isOpen = !!expanded[row.muscle];
                  return (
                    <Fragment key={row.muscle}>
                      <tr
                        className="border-b border-border/50 hover:bg-muted/20 cursor-pointer"
                        onClick={() =>
                          setExpanded((s) => ({ ...s, [row.muscle]: !s[row.muscle] }))
                        }
                        data-testid={`volume-row-${row.muscle}`}
                      >
                        <td className="py-2 pr-3 text-muted-foreground">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </td>
                        <td className="py-2 pr-3 font-medium">{row.label}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {row.direct.toFixed(row.direct % 1 ? 1 : 0)}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                          {row.indirect.toFixed(row.indirect % 1 ? 1 : 0)}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {row.total.toFixed(row.total % 1 ? 1 : 0)}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                          {row.mv || row.mv === 0 ? row.mv : "—"}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                          {row.mev || "—"}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                          {row.mav || "—"}
                        </td>
                        <td className="py-2 pr-3">
                          <VolumeBar row={row} />
                        </td>
                        <td className="py-2">
                          <Badge
                            variant="outline"
                            className={`${meta.badgeClass} text-xs font-medium`}
                          >
                            {meta.label}
                          </Badge>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-border/50 bg-muted/10">
                          <td></td>
                          <td colSpan={9} className="py-3 pr-3">
                            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                              Contributors
                            </div>
                            {row.contributors.length === 0 ? (
                              <div className="text-sm text-muted-foreground">
                                No exercises contribute to this muscle.
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {row.contributors.map((c, i) => (
                                  <div
                                    key={`${c.name}-${i}`}
                                    className="flex items-baseline justify-between gap-3 text-sm"
                                  >
                                    <div className="flex items-baseline gap-2 min-w-0">
                                      <span className="font-medium truncate">
                                        {c.name}
                                      </span>
                                      <span className="text-xs text-muted-foreground shrink-0">
                                        {c.day || "(unassigned)"}
                                      </span>
                                      {c.role === "secondary" && (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px] py-0 px-1.5 h-4 bg-muted/30 text-muted-foreground border-border"
                                        >
                                          indirect
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="tabular-nums text-muted-foreground shrink-0">
                                      {c.sets} sets ×{" "}
                                      {c.role === "primary" ? "1.0" : "0.5"} ={" "}
                                      <span className="text-foreground">
                                        {c.credit.toFixed(c.credit % 1 ? 1 : 0)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Sets per day */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sets per day</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dayKeys.map((day) => {
              const eff = data.setsByDay[day];
              const base = data.setsByDayBaseline?.[day];
              const showBaseline = base !== undefined && base !== eff;
              return (
                <div
                  key={day}
                  className="flex items-baseline justify-between rounded-md border border-border px-3 py-2"
                >
                  <span className="text-sm font-medium">{day}</span>
                  <span className="text-sm tabular-nums">
                    {eff} sets
                    {showBaseline && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        (baseline {base})
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Per-day muscle breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Volume by day &amp; muscle</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Direct + indirect sets each muscle group sees per workout. The faint
            split shows direct + indirect (0.5×) where they differ.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {orderedDays.map((day) => {
              const cells = data.volume
                .map((m) => byDayMuscle[day]?.[m.muscle])
                .filter((c): c is DayCell => !!c);
              // Header shows the actual sets performed that day (matches the
              // "Sets per day" card). The per-muscle rows below are direct +
              // indirect credit, so they intentionally sum to more than this —
              // one set can hit several muscles. Don't sum the rows here.
              const daySets = data.setsByDay[day] ?? 0;
              return (
                <div
                  key={day}
                  className="rounded-lg border border-border"
                  data-testid={`day-muscle-${day}`}
                >
                  <div className="flex items-baseline justify-between border-b border-border px-3 py-2">
                    <span className="text-sm font-semibold">{day}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {fmt(daySets)} sets
                    </span>
                  </div>
                  {cells.length === 0 ? (
                    <div className="px-3 py-2 text-sm text-muted-foreground">
                      No exercises.
                    </div>
                  ) : (
                    <div className="divide-y divide-border/40">
                      {cells.map((c) => (
                        <div
                          key={c.muscle}
                          className="flex items-baseline justify-between gap-2 px-3 py-1.5 text-sm"
                        >
                          <span className="truncate">{c.label}</span>
                          <span className="tabular-nums shrink-0">
                            {fmt(c.total)}
                            {c.indirect > 0 && (
                              <span className="ml-1.5 text-[11px] text-muted-foreground">
                                ({fmt(c.direct)}+{fmt(c.indirect)})
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Methodology */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Methodology</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            <span className="text-foreground font-medium">Direct sets:</span> exercises
            where the muscle is the prime mover. Counts at 1.0× the prescribed sets.
          </p>
          <p>
            <span className="text-foreground font-medium">Indirect sets:</span> secondary
            movers on compound lifts. Counts at 0.5× per the standard hypertrophy
            convention (Schoenfeld et al.).
          </p>
          <p>
            <span className="text-foreground font-medium">Landmarks:</span> MV
            (maintenance volume), MEV (minimum effective volume), MAV (maximum adaptive
            volume) follow Renaissance Periodization defaults for an intermediate lifter.
            Sets below MV are likely junk volume; in MEV–MAV is the growth zone; above MAV
            risks recovery debt. <span className="italic">Only direct sets are scored
            against landmarks.</span>
          </p>
          <p>
            Exercises are mapped to muscles by name pattern (e.g., "bench press" →
            chest prime / triceps + front-delt secondary). Click any row to see which
            exercises contribute.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
