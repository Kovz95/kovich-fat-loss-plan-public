// PhaseBanner — shows the active training phase aligned with the diet
// program (M0 / Block 1 / M1 / Block 2 / M2 / Block 3 / Reverse). The user can
// switch the active phase from here without leaving the page.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronUp, Activity, Bed, Flame, Coffee, TrendingUp } from "lucide-react";
import { localTodayISO } from "@/lib/progress";
import { setsAsWritten } from "@shared/planVariant";

export type TrainingPhase = {
  id: number;
  name: string;
  type: "accumulation" | "maintenance" | "deload" | "intensification" | "reverse";
  startDate: string;
  endDate: string;
  setMultiplier: number;
  rpeTarget: string | null;
  repFocus: string | null;
  isActive: boolean | null;
  notes: string | null;
  sortOrder: number | null;
};

type PhaseListResponse = {
  phases: TrainingPhase[];
  activePhaseId: number | null;
  scheduledPhaseId: number | null;
  /** The live phase was picked by hand; it lapses on manualUntil. */
  manual: boolean;
  manualUntil: string | null;
};

const PHASE_META: Record<
  TrainingPhase["type"],
  { icon: typeof Activity; tint: string; bg: string }
> = {
  accumulation: {
    icon: Activity,
    tint: "text-emerald-400",
    bg: "bg-emerald-500/10 border-emerald-500/30",
  },
  maintenance: {
    icon: Coffee,
    tint: "text-slate-300",
    bg: "bg-slate-500/10 border-slate-400/30",
  },
  deload: {
    icon: Bed,
    tint: "text-sky-400",
    bg: "bg-sky-500/10 border-sky-500/30",
  },
  intensification: {
    icon: Flame,
    tint: "text-amber-400",
    bg: "bg-amber-500/10 border-amber-500/30",
  },
  reverse: {
    icon: TrendingUp,
    tint: "text-fuchsia-400",
    bg: "bg-fuchsia-500/10 border-fuchsia-500/30",
  },
};

function fmtDate(s: string): string {
  // Parse as local midnight to avoid TZ drift.
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function daysBetween(startISO: string, endISOInclusive: string): number {
  const [sy, sm, sd] = startISO.split("-").map(Number);
  const [ey, em, ed] = endISOInclusive.split("-").map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function PhaseBanner() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<PhaseListResponse>({
    queryKey: ["/api/training-phases"],
    staleTime: 5_000,
    refetchOnWindowFocus: true,
  });
  const activate = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/training-phases/${id}/activate`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("activate failed");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/training-phases"] });
      qc.invalidateQueries({ queryKey: ["/api/volume"] });
      qc.invalidateQueries({ queryKey: ["/api/exercises"] });
      // Weight suggestions depend on the phase too.
      qc.invalidateQueries({ predicate: q => String(q.queryKey[0]).includes("/suggest") });
    },
  });
  const [open, setOpen] = useState(false);
  // On the coach plan the phase's set multiplier is not applied (sets are shown
  // as written), so the banner must not claim it is.
  const { data: variantData } = useQuery<{ active: string }>({
    queryKey: ["/api/plan-variant"],
  });
  const asWritten = setsAsWritten(variantData?.active);

  if (isLoading || !data) return null;

  const active =
    data.phases.find((p) => p.id === data.activePhaseId) ?? data.phases[0];
  if (!active) return null;

  const meta = PHASE_META[active.type];
  const Icon = meta.icon;
  const today = localTodayISO();
  const totalDays = daysBetween(active.startDate, active.endDate);
  // Days elapsed = today − start + 1, clamped to [0, totalDays].
  const elapsed = Math.max(
    0,
    Math.min(totalDays, daysBetween(active.startDate, today)),
  );
  const weekTotal = Math.ceil(totalDays / 7);
  const weekCurrent = Math.min(weekTotal, Math.ceil(elapsed / 7));
  const pct = Math.min(100, (elapsed / totalDays) * 100);
  const multPct = Math.round(active.setMultiplier * 100);
  const kicker: Record<TrainingPhase["type"], string> = {
    accumulation: "Training block",
    maintenance: "Maintenance week",
    deload: "Deload week",
    intensification: "Intensification",
    reverse: "Reverse diet",
  };

  return (
    <Card className={`border ${meta.bg}`}>
      <CardContent className="py-3 px-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex-shrink-0 rounded-full bg-background/30 p-2 ${meta.tint}`}
          >
            <Icon size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <div className="flex items-baseline gap-2 flex-wrap">
                <div className={`text-xs uppercase tracking-wider ${meta.tint}`}>
                  {kicker[active.type]}
                </div>
                <div className="text-sm font-semibold">{active.name}</div>
                <Badge variant="outline" className="text-xs">
                  Week {weekCurrent} of {weekTotal}
                </Badge>
              </div>
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              >
                {open ? "Hide" : "Switch phase"}
                {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                {fmtDate(active.startDate)} → {fmtDate(active.endDate)}
              </span>
              {asWritten ? (
                <span>
                  Sets: <span className="text-foreground">as written (coach plan)</span>
                </span>
              ) : (
                <span>
                  Set multiplier: <span className="text-foreground">{multPct}%</span>
                </span>
              )}
              {!asWritten && active.rpeTarget && (
                <span>
                  RPE: <span className="text-foreground">{active.rpeTarget}</span>
                </span>
              )}
              {!asWritten && active.repFocus && (
                <span>
                  Reps: <span className="text-foreground">{active.repFocus}</span>
                </span>
              )}
            </div>
            {/* Progress bar */}
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted/40">
              <div
                className={`h-full ${
                  active.type === "deload"
                    ? "bg-sky-500"
                    : active.type === "maintenance"
                      ? "bg-slate-400"
                      : active.type === "intensification"
                        ? "bg-amber-500"
                        : active.type === "reverse"
                          ? "bg-fuchsia-500"
                          : "bg-emerald-500"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {active.notes && (
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {active.notes}
              </p>
            )}
            {asWritten && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground" data-testid="phase-as-written-note">
                The coach plan carries its own sets and reps, so this phase&apos;s volume, RPE and rep
                targets are not applied to it. The phase still drives the diet side.
              </p>
            )}

            {data.manual && data.scheduledPhaseId != null && (
              <p className="mt-2 text-xs text-muted-foreground" data-testid="phase-manual-note">
                You picked this phase. {data.manualUntil ? `The schedule takes over on ${fmtDate(data.manualUntil)}.` : "It stays until you change it."}{" "}
                <button
                  type="button" data-testid="button-phase-schedule" disabled={activate.isPending}
                  onClick={() => activate.mutate(data.scheduledPhaseId!)}
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  Back to {data.phases.find(p => p.id === data.scheduledPhaseId)?.name}
                </button>
              </p>
            )}

            {open && (
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {data.phases.map((p) => {
                  const pm = PHASE_META[p.type];
                  const PIcon = pm.icon;
                  const isActive = p.id === active.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={isActive || activate.isPending}
                      onClick={() => activate.mutate(p.id)}
                      className={`text-left rounded-md border px-3 py-2 transition ${
                        isActive
                          ? `${pm.bg} border-2`
                          : "border-border hover:border-foreground/30 hover:bg-muted/30"
                      } disabled:cursor-default`}
                    >
                      <div className="flex items-center gap-2">
                        <PIcon size={14} className={pm.tint} />
                        <div className="text-xs font-semibold">{p.name}</div>
                        {isActive && (
                          <Badge variant="outline" className="text-[10px]">
                            Active
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {fmtDate(p.startDate)} → {fmtDate(p.endDate)} ·{" "}
                        {Math.round(p.setMultiplier * 100)}% sets
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
