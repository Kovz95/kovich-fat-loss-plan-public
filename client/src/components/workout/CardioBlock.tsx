import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, History, X as XIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { rangeProblem } from "@shared/limits";
import type { Exercise, SetLog, Settings } from "@shared/schema";
import { DEFAULT_SPEED_UNIT, SPEED_UNITS, isSpeedUnit, speedUnitLabel, type SpeedUnit } from "@shared/units";

// ============================================================
// A cardio line in a session. Cardio is logged as time, speed and incline,
// not sets, reps and weight.
//
// Each entry is still one set_logs row, so sessions, exports and the "done"
// ticks keep working: the minutes also go into reps (rounded) with weight 0,
// which is how cardio was logged before this card existed. Entries from then
// have no speed or incline and show their reps as the minutes.
// ============================================================

/** Minutes of one entry: the stored duration, or the old "reps = minutes". */
export function cardioMinutes(s: Pick<SetLog, "durationMin" | "reps">): number {
  return s.durationMin ?? s.reps ?? 0;
}
const fmtMin = (m: number) => `${Number.isInteger(m) ? m : m.toFixed(1)} min`;
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "32 min · 5.5 km/h · incline 10%". An entry logged before the unit choice shows "speed 5.5". */
export function cardioSummary(s: Pick<SetLog, "durationMin" | "reps" | "speed" | "speedUnit" | "incline">): string {
  return [
    fmtMin(cardioMinutes(s)),
    s.speed == null ? null : isSpeedUnit(s.speedUnit) ? `${fmtNum(s.speed)} ${speedUnitLabel(s.speedUnit)}` : `speed ${fmtNum(s.speed)}`,
    s.incline != null ? `incline ${fmtNum(s.incline)}%` : null,
  ].filter(Boolean).join(" · ");
}

/** The plan's note, minus the old instructions for logging cardio as a set. */
function cardioNote(notes: string | null | undefined): string {
  return (notes ?? "")
    .replace(/Reps\s*=\s*minutes:\s*/i, "")
    .replace(/\s*Log 0 as the weight\.?/i, "")
    .trim();
}

export function CardioBlock({
  exercise, sessionId, existingSets, onRemove, hasLoggedSets, onLogged,
}: {
  exercise: Exercise;
  sessionId: number;
  existingSets: SetLog[];
  onRemove?: () => void;
  hasLoggedSets?: boolean;
  /** Called after an entry is added or deleted, to refresh history elsewhere. */
  onLogged?: () => void;
}) {
  const { toast } = useToast();
  const entries = useMemo(
    () => [...existingSets].sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0)),
    [existingSets],
  );
  // The plan writes the cardio minutes in the reps column.
  const targetMin = exercise.prescribedRepsLow ?? exercise.prescribedRepsHigh ?? null;
  const doneMin = entries.reduce((sum, s) => sum + cardioMinutes(s), 0);
  const isComplete = entries.length > 0 && (targetMin == null || doneMin >= targetMin);
  const isInProgress = entries.length > 0 && !isComplete;

  const { data: history = [] } = useQuery<Array<SetLog & { sessionDate: string }>>({
    queryKey: [`/api/exercises/${exercise.id}/history`],
  });
  const last = history.find((h) => h.sessionId !== sessionId);

  const [duration, setDuration] = useState("");
  const [speed, setSpeed] = useState("");
  const [incline, setIncline] = useState("");

  // mph or km/h. Starts from what this cardio line last used (this session,
  // then earlier ones), then the last unit picked anywhere, then km/h.
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const [pickedUnit, setPickedUnit] = useState<SpeedUnit | null>(null);
  const usedBefore = [...entries].reverse().find((s) => isSpeedUnit(s.speedUnit))?.speedUnit ?? (isSpeedUnit(last?.speedUnit) ? last?.speedUnit : null);
  const speedUnit: SpeedUnit = pickedUnit
    ?? (isSpeedUnit(usedBefore) ? usedBefore : null)
    ?? (isSpeedUnit(settings?.cardioSpeedUnit) ? settings.cardioSpeedUnit : null)
    ?? DEFAULT_SPEED_UNIT;
  const pickUnit = (u: SpeedUnit) => {
    setPickedUnit(u);
    // Remembered for other cardio lines and devices. The entry itself carries its own unit.
    apiRequest("POST", "/api/settings/cardio-speed-unit", { unit: u })
      .then(() => queryClient.invalidateQueries({ queryKey: ["/api/settings"] }))
      .catch(() => {});
  };
  const num = (s: string) => (s.trim() === "" ? null : Number(s));

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
    queryClient.invalidateQueries({ queryKey: ["/api/set-logs"] });
    onLogged?.();
  };
  const add = useMutation({
    mutationFn: async () => {
      const durationMin = num(duration);
      const entry = { durationMin, speed: num(speed), incline: num(incline), speedUnit: num(speed) == null ? null : speedUnit };
      if (durationMin == null || !(durationMin > 0)) throw new Error("Enter the time in minutes.");
      const problem = rangeProblem("set", entry);
      if (problem) throw new Error(problem);
      const res = await apiRequest("POST", "/api/set-logs", {
        sessionId, exerciseId: exercise.id,
        setNumber: (entries[entries.length - 1]?.setNumber ?? 0) + 1,
        ...entry,
        // Kept in step for everything that still reads a set as weight x reps.
        weightLb: 0, reps: Math.max(1, Math.round(durationMin)),
        isWarmup: false, isWorking: true, failed: false, notes: null,
      });
      return res.json();
    },
    onSuccess: () => { refresh(); setDuration(""); },   // speed and incline stay for a second entry
    onError: (e: any) => toast({ title: "Cardio not logged", description: e.message, variant: "destructive" }),
  });
  const del = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/set-logs/${id}`); },
    onSuccess: refresh,
    onError: () => toast({ title: "Entry not deleted", description: "Check your connection and try again.", variant: "destructive" }),
  });

  const note = cardioNote(exercise.notes);
  const field = (label: string, value: string, set: (v: string) => void, key: string, placeholder: string, step: string, className = "") => (
    <div className={`space-y-1 ${className}`}>
      <Label htmlFor={`input-cardio-${key}-${exercise.id}`} className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</Label>
      <Input
        id={`input-cardio-${key}-${exercise.id}`}
        data-testid={`input-cardio-${key}-${exercise.id}`}
        type="number" step={step} inputMode="decimal"
        value={value} onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        className="tabular-nums h-9"
      />
    </div>
  );

  return (
    <div
      className={
        "rounded-lg border bg-card/50 transition-colors " +
        (isComplete ? "border-green-500/60 bg-green-500/5" : isInProgress ? "border-amber-500/40" : "border-border")
      }
      data-exercise-status={isComplete ? "done" : isInProgress ? "in-progress" : "pending"}
      data-testid={`cardio-block-${exercise.id}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5">
        <span
          className={
            "inline-flex items-center justify-center w-5 h-5 rounded-full flex-shrink-0 " +
            (isComplete ? "bg-green-500 text-white" : isInProgress ? "border-2 border-amber-500 bg-amber-500/20" : "border-2 border-muted-foreground/40")
          }
          aria-label={isComplete ? "Cardio complete" : isInProgress ? "In progress" : "Not started"}
        >
          {isComplete && <Check className="w-3.5 h-3.5" />}
        </span>
        <span className={"font-medium text-sm " + (isComplete ? "line-through decoration-green-500/60 text-muted-foreground" : "")}>
          {exercise.name}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {targetMin != null ? `${fmtMin(doneMin)} of ${targetMin} min` : entries.length > 0 ? fmtMin(doneMin) : "time, speed and incline"}
        </span>
        {onRemove && (
          <button
            type="button"
            data-testid={`button-remove-ex-${exercise.id}`}
            onClick={() => {
              if (hasLoggedSets && !window.confirm(`Remove "${exercise.name}" from this session?\n\nThis also deletes what you logged for it here. This cannot be undone.`)) return;
              onRemove();
            }}
            className="ml-auto text-muted-foreground hover:text-destructive p-1 -m-1"
            title="Remove from this session"
            aria-label="Remove exercise from session"
          >
            <XIcon className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="px-3 pb-3 space-y-3 border-t border-border">
        {(note || last) && (
          <div className="pt-3 text-xs space-y-1">
            {note && <p className="text-muted-foreground italic">{note}</p>}
            {last && (
              <p className="text-muted-foreground tabular-nums" data-testid={`cardio-last-${exercise.id}`}>
                <History className="inline w-3 h-3 mr-1 -mt-0.5" aria-hidden="true" />
                Last time ({last.sessionDate}): <span className="text-foreground">{cardioSummary(last)}</span>
              </p>
            )}
          </div>
        )}

        {entries.length > 0 && (
          <ul className="text-sm tabular-nums divide-y divide-border rounded-md border border-border">
            {entries.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5" data-testid={`cardio-entry-${s.id}`}>
                <span className="font-medium">{cardioSummary(s)}</span>
                <button
                  type="button"
                  data-testid={`button-delete-set-${s.id}`}
                  disabled={del.isPending}
                  onClick={() => { if (window.confirm(`Delete this cardio entry (${cardioSummary(s)})? This cannot be undone.`)) del.mutate(s.id); }}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Delete cardio entry"
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid grid-cols-2 gap-2 items-end pt-1 sm:grid-cols-4">
          {field("Time (min)", duration, setDuration, "duration", targetMin != null ? String(targetMin) : "30", "1")}
          <div className="order-3 col-span-2 space-y-1 sm:order-none sm:col-span-1">
            <Label htmlFor={`input-cardio-speed-${exercise.id}`} className="text-[10px] uppercase tracking-wider text-muted-foreground">Speed</Label>
            <div className="flex items-center gap-1.5">
              <Input
                id={`input-cardio-speed-${exercise.id}`}
                data-testid={`input-cardio-speed-${exercise.id}`}
                type="number" step="0.1" inputMode="decimal"
                value={speed} onChange={(e) => setSpeed(e.target.value)}
                placeholder="opt"
                className="tabular-nums h-9 min-w-0 flex-1"
              />
              <div className="flex h-9 shrink-0 overflow-hidden rounded-md border border-border text-xs" role="group" aria-label="Speed unit">
                {SPEED_UNITS.map((u) => (
                  <button
                    key={u}
                    type="button"
                    data-testid={`button-speed-unit-${u}-${exercise.id}`}
                    aria-pressed={speedUnit === u}
                    onClick={() => pickUnit(u)}
                    className={`px-2 ${speedUnit === u ? "bg-foreground text-background font-medium" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {speedUnitLabel(u)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {field("Incline (%)", incline, setIncline, "incline", "opt", "0.5", "order-2 sm:order-none")}
          <Button
            data-testid={`button-log-cardio-${exercise.id}`}
            size="sm"
            className="order-4 col-span-2 sm:order-none sm:col-span-1"
            onClick={() => add.mutate()}
            disabled={add.isPending || !duration.trim()}
          >
            {add.isPending ? "…" : "Log cardio"}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">Speed and incline are optional. The speed unit you pick is saved with the entry and offered first next time.</p>
      </div>
    </div>
  );
}
