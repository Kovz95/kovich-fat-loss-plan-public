import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { RotateCcw, AlertTriangle } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { PHASES } from "@/lib/planData";
import { programStartForPhase, phaseDates, weekEndDate } from "@shared/phaseSchedule";

type RestartResponse = {
  settings: { programStartDate: string };
  cleared: Record<string, number>;
  recomputed: boolean;
};

type WipeFlags = {
  sessions: boolean;
  dailyLogs: boolean;
  weeklyReviews: boolean;
  strengthLogs: boolean;
  phaseTransitions: boolean;
};

const DATA_TYPES: Array<{ key: keyof WipeFlags; label: string; desc: string }> = [
  { key: "sessions", label: "Workout sessions & set logs", desc: "All logged training sessions and the sets inside them." },
  { key: "dailyLogs", label: "Daily logs", desc: "Morning weight, calories, sleep, mood, etc." },
  { key: "weeklyReviews", label: "Weekly reviews", desc: "Saved Sunday review entries with pace flags." },
  { key: "strengthLogs", label: "Strength logs", desc: "Standalone strength-log entries (not session set logs)." },
  { key: "phaseTransitions", label: "Phase transitions / DEXA", desc: "Phase milestone snapshots." },
];

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmt(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

const FIRST_PHASE_ID = PHASES[0].id; // week 1

export function RestartPlanDialog({ currentStart }: { currentStart: string }) {
  const [open, setOpen] = useState(false);
  // Pick the phase to (re)start from and the date that phase should BEGIN.
  // The program start date is derived so that phase lands on that date —
  // e.g. "Cut A on Mon 4 Jan" sets week 1 to Mon 7 Dec.
  const [phaseId, setPhaseId] = useState<string>(FIRST_PHASE_ID);
  const [phaseStartDate, setPhaseStartDate] = useState(todayISO());
  const selectedPhase = PHASES.find(p => p.id === phaseId) ?? PHASES[0];
  const newStartDate = /^\d{4}-\d{2}-\d{2}$/.test(phaseStartDate)
    ? programStartForPhase(phaseStartDate, selectedPhase.weekStart)
    : "";
  const [wipe, setWipe] = useState<WipeFlags>({
    sessions: false,
    dailyLogs: false,
    weeklyReviews: false,
    strengthLogs: false,
    phaseTransitions: false,
  });
  const [confirmed, setConfirmed] = useState(false);
  const qc = useQueryClient();

  const restart = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/restart-plan", { newStartDate, wipe });
      return (await res.json()) as RestartResponse;
    },
    onSuccess: () => {
      // Invalidate every query that depends on plan data. This includes both
      // the data we may have wiped AND derived state that re-anchors when the
      // program start date changes (training phases, volume targets, weekly
      // metrics on the dashboard).
      qc.invalidateQueries({ queryKey: ["/api/settings"] });
      qc.invalidateQueries({ queryKey: ["/api/daily-logs"] });
      qc.invalidateQueries({ queryKey: ["/api/weekly-reviews"] });
      qc.invalidateQueries({ queryKey: ["/api/strength-logs"] });
      qc.invalidateQueries({ queryKey: ["/api/phase-transitions"] });
      qc.invalidateQueries({ queryKey: ["/api/workout-sessions"] });
      qc.invalidateQueries({ queryKey: ["/api/set-logs"] });
      // Training periodization re-anchors to new programStartDate on the
      // server — force a refetch so Training/Volume pages pick up the new
      // phase dates and active phase.
      qc.invalidateQueries({ queryKey: ["/api/training-phases"] });
      qc.invalidateQueries({ queryKey: ["/api/volume"] });
      qc.invalidateQueries({ queryKey: ["/api/exercises"] });
      setOpen(false);
      // Reset local state for next open
      setConfirmed(false);
    },
  });

  // Reset all transient dialog state to defaults. Called whenever the dialog
  // closes so reopening always starts clean (date = today, no phase, no wipe
  // acknowledgement, no stale success/error banner).
  const resetState = () => {
    setPhaseStartDate(todayISO());
    setPhaseId(FIRST_PHASE_ID);
    setConfirmed(false);
    setWipe({ sessions: false, dailyLogs: false, weeklyReviews: false, strengthLogs: false, phaseTransitions: false });
    restart.reset();
  };

  const anyWipe = Object.values(wipe).some(Boolean);
  const sameDate = newStartDate === currentStart;
  const noOp = !anyWipe && sameDate;
  const canSubmit = !noOp && /^\d{4}-\d{2}-\d{2}$/.test(newStartDate) && (!anyWipe || confirmed);

  return (
    <Dialog open={open} onOpenChange={(o) => {
      setOpen(o);
      if (!o) resetState();
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" data-testid="button-restart-plan">
          <RotateCcw className="w-4 h-4 mr-2" />
          Restart plan
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Restart plan</DialogTitle>
          <DialogDescription>
Choose the phase to start from and the day it should begin. Every date in the app — diet and training phases, DEXA checkpoints, week numbers, volume targets — re-anchors automatically. Optionally wipe historical data to start fresh.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="restart-phase">Start from phase</Label>
              <Select value={phaseId} onValueChange={setPhaseId}>
                <SelectTrigger id="restart-phase" data-testid="select-restart-phase">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PHASES.map((p) => (
                    <SelectItem key={p.id} value={p.id} data-testid={`phase-option-${p.id}`}>
                      {p.name} — Wk {p.weekStart}–{p.weekEnd}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="restart-date">{selectedPhase.name} begins on</Label>
              <Input
                id="restart-date"
                type="date"
                value={phaseStartDate}
                onChange={(e) => setPhaseStartDate(e.target.value)}
                data-testid="input-restart-date"
              />
            </div>
          </div>

          {newStartDate && (
            <div className="rounded-md border p-3 text-xs space-y-1" data-testid="restart-preview">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Week 1 (program start)</span>
                <span className="font-medium tabular-nums">{fmt(newStartDate)}</span>
              </div>
              {[selectedPhase.name, "Cut A", "Cut D -> 10%", "Reverse diet"]
                .filter((n, i, a) => a.indexOf(n) === i)
                .map(n => {
                  const d = phaseDates(newStartDate, n);
                  if (!d) return null;
                  const label = n === "Cut D -> 10%" ? "Reach 10% (end of Cut D)" : `${n} starts`;
                  const value = n === "Cut D -> 10%" ? d.end : d.start;
                  return (
                    <div key={n} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="font-medium tabular-nums">{fmt(value)}</span>
                    </div>
                  );
                })}
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Plan ends (Wk {PHASES[PHASES.length - 1].weekEnd})</span>
                <span className="font-medium tabular-nums">{fmt(weekEndDate(newStartDate, PHASES[PHASES.length - 1].weekEnd))}</span>
              </div>
              <p className="text-muted-foreground pt-1">
                Currently week 1 is {fmt(currentStart)}.
                {selectedPhase.weekStart > 1 && " Earlier phases are dated in the past and treated as done."}
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label>Wipe data (optional)</Label>
            <div className="space-y-2 rounded-md border p-3">
              {DATA_TYPES.map(({ key, label, desc }) => (
                <label key={key} className="flex gap-3 items-start cursor-pointer hover-elevate rounded p-1.5 -m-1.5">
                  <Checkbox
                    checked={wipe[key]}
                    onCheckedChange={(c) => setWipe(w => ({ ...w, [key]: !!c }))}
                    data-testid={`check-wipe-${key}`}
                    className="mt-0.5"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">{label}</div>
                    <div className="text-xs text-muted-foreground">{desc}</div>
                  </div>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Exercise library, custom exercises, and saved workout templates are always preserved. Anything else you keep is renumbered to match the new start date.
            </p>
          </div>

          {anyWipe && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <div className="space-y-2">
                  <p>This permanently deletes the selected data. There is no undo.</p>
                  <label className="flex gap-2 items-center cursor-pointer">
                    <Checkbox
                      checked={confirmed}
                      onCheckedChange={(c) => setConfirmed(!!c)}
                      data-testid="check-confirm-wipe"
                    />
                    <span className="text-sm">I understand and want to delete the checked data.</span>
                  </label>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {!anyWipe && !sameDate && (
            <p className="text-xs text-muted-foreground">
              No data will be deleted. Week numbers on existing logs will be recomputed against the new start date.
            </p>
          )}

          {restart.isError && (
            <Alert variant="destructive">
              <AlertDescription>{String((restart.error as Error)?.message ?? "Restart failed")}</AlertDescription>
            </Alert>
          )}

          {restart.isSuccess && (
            <Alert>
              <AlertDescription>
                Plan restarted — {selectedPhase.name} begins {fmt(phaseStartDate)} (week 1 = {fmt(newStartDate)}).
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => { setOpen(false); resetState(); }} data-testid="button-restart-cancel">
            Cancel
          </Button>
          <Button
            onClick={() => restart.mutate()}
            disabled={!canSubmit || restart.isPending}
            data-testid="button-restart-confirm"
          >
            {restart.isPending ? "Restarting…" : "Restart plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
