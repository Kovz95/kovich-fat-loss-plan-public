import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Trash2 } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { DailyLog, WeeklyReview, Settings, SetLog, Exercise, WorkoutSession } from "@shared/schema";
import { getPhaseForWeek, PROGRAM_START, TARGET } from "@/lib/planData";
import { computeVolume, type PhaseType, type MuscleVolume } from "@shared/volumeMap";
import { logStatus } from "@/lib/logCalendar";
import { evaluatePace, phaseConstForWeek, programWeek, localTodayISO, type PaceFlag } from "@/lib/progress";

function avg(arr: (number | null | undefined)[]): number | null {
  const v = arr.filter((x): x is number => x != null && !isNaN(x));
  if (v.length === 0) return null;
  return v.reduce((s, x) => s + x, 0) / v.length;
}

export default function WeeklyReviewPage() {
  const { toast } = useToast();
  const { data: logs = [] } = useQuery<DailyLog[]>({ queryKey: ["/api/daily-logs"] });
  const { data: reviews = [] } = useQuery<WeeklyReview[]>({ queryKey: ["/api/weekly-reviews"] });
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const { data: allSets = [] } = useQuery<SetLog[]>({ queryKey: ["/api/set-logs"] });
  const { data: allExercises = [] } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  const { data: allSessions = [] } = useQuery<WorkoutSession[]>({ queryKey: ["/api/workout-sessions"] });

  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const currentWeek = Math.min(TARGET.horizonWeeks, Math.max(1, programWeek(localTodayISO(), programStart)));
  const [week, setWeek] = useState<number>(currentWeek);
  // Jump to the current week once settings load (the start date may differ from the default).
  const [weekTouched, setWeekTouched] = useState(false);
  useEffect(() => { if (!weekTouched) setWeek(currentWeek); }, [currentWeek, weekTouched]);
  const { data: volumeData } = useQuery<{ phase: { type: string } | null }>({ queryKey: ["/api/volume"] });
  const [adjustment, setAdjustment] = useState("");
  const [notes, setNotes] = useState("");

  const phase = getPhaseForWeek(week);

  const weekLogs = useMemo(() => logs.filter(l => l.week === week), [logs, week]);
  const prevWeekLogs = useMemo(() => logs.filter(l => l.week === week - 1), [logs, week]);

  // Count the days that feed the averages below: weight and calories both in.
  // (The Daily Log calendar also asks for a weight session on training days.)
  const daysLogged = weekLogs.filter(l => logStatus(l) === "logged").length;
  const daysPartial = weekLogs.length - daysLogged;

  const avgWeight = avg(weekLogs.map(l => l.morningWeight));
  const prevAvgWeight = avg(prevWeekLogs.map(l => l.morningWeight));
  // SIGNED weekly change (negative = losing) — same convention as phase.paceLbWk.
  const actualPace = avgWeight != null && prevAvgWeight != null ? avgWeight - prevAvgWeight : null;
  const targetPace = phase?.paceLbWk ?? 0;
  const phaseConst = phaseConstForWeek(week);
  const verdict = actualPace != null && phaseConst ? evaluatePace(phaseConst, actualPace) : null;
  const paceFlag: PaceFlag | null = verdict?.flag ?? null;

  // Protocol "Pace off target" fires after TWO consecutive weeks outside the band.
  const prev2Avg = avg(logs.filter(l => l.week === week - 2).map(l => l.morningWeight));
  const prevPhaseConst = phaseConstForWeek(week - 1);
  const prevVerdict = prevAvgWeight != null && prev2Avg != null && prevPhaseConst && prevPhaseConst.id === phaseConst?.id
    ? evaluatePace(prevPhaseConst, prevAvgWeight - prev2Avg) : null;
  const sustainedOffPace = !!verdict && !!prevVerdict
    && verdict.kind !== "on_target" && verdict.kind === prevVerdict.kind;

  // Logged working sets for the selected week, attributed to muscles with the
  // same table and phase-aware landmarks as the Weekly Volume page.
  const muscleVolume: MuscleVolume[] = useMemo(() => {
    const sessionIds = new Set(allSessions.filter(s => s.week === week).map(s => s.id));
    const setsByExercise = new Map<number, number>();
    for (const s of allSets) {
      if (s.isWarmup || !sessionIds.has(s.sessionId)) continue;
      setsByExercise.set(s.exerciseId, (setsByExercise.get(s.exerciseId) ?? 0) + 1);
    }
    const exerciseById = new Map(allExercises.map(e => [e.id, e]));
    const inputs = Array.from(setsByExercise.entries()).map(([id, n]) => {
      const ex = exerciseById.get(id);
      return { name: ex?.name ?? "", muscleGroup: ex?.muscleGroup, prescribedSets: n };
    });
    const phaseType = (volumeData?.phase?.type as PhaseType | undefined) ?? null;
    return computeVolume(inputs, { setMultiplier: 1, phaseType }).filter(m => m.total > 0);
  }, [allSets, allExercises, allSessions, week, volumeData]);
  const totalHardSets = useMemo(() => {
    const ids = new Set(allSessions.filter(s => s.week === week).map(s => s.id));
    return allSets.filter(s => !s.isWarmup && ids.has(s.sessionId)).length;
  }, [allSets, allSessions, week]);

  const avgKcal = avg(weekLogs.map(l => l.kcal));
  const avgProtein = avg(weekLogs.map(l => l.proteinG));
  const avgSteps = avg(weekLogs.map(l => l.steps));
  const avgRecovery = avg(weekLogs.map(l => l.whoopRecovery));
  const avgSleep = avg(weekLogs.map(l => l.sleepHours));
  const avgEnergy = avg(weekLogs.map(l => l.energy));
  const avgHunger = avg(weekLogs.map(l => l.hunger));

  // Load existing review if present
  const existing = reviews.find(r => r.week === week);
  useEffect(() => {
    setAdjustment(existing?.adjustment ?? "");
    setNotes(existing?.notes ?? "");
  }, [week, existing]);

  const save = useMutation({
    mutationFn: async () => {
      const payload: any = {
        week, phase: phase?.name ?? null,
        avgWeight, prevAvgWeight, actualPace, targetPace,
        paceFlag,
        avgKcal: avgKcal != null ? Math.round(avgKcal) : null,
        avgProtein: avgProtein != null ? Math.round(avgProtein) : null,
        avgSteps: avgSteps != null ? Math.round(avgSteps) : null,
        avgRecovery: avgRecovery != null ? Math.round(avgRecovery) : null,
        avgSleep, avgEnergy, avgHunger,
        adjustment: adjustment || null,
        notes: notes || null,
      };
      const res = await apiRequest("POST", "/api/weekly-reviews", payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/weekly-reviews"] });
      toast({ title: "Saved", description: `Week ${week} review.` });
    },
    onError: () => toast({ title: "Save failed", variant: "destructive" }),
  });

  const del = useMutation({
    mutationFn: async (w: number) => { await apiRequest("DELETE", `/api/weekly-reviews/${w}`); },
    onSuccess: (_d, w) => {
      queryClient.invalidateQueries({ queryKey: ["/api/weekly-reviews"] });
      toast({ title: "Deleted", description: `Week ${w} review.` });
    },
    onError: () => toast({ title: "Delete failed", variant: "destructive" }),
  });

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Track</div>
        <h1 className="text-xl font-semibold tracking-tight">Weekly review</h1>
        <p className="text-sm text-muted-foreground">Run every Sunday. Auto-computes pace vs target — flag triggers adjustments.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center justify-between gap-4 flex-wrap">
            <span>Week selector</span>
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground">Week</Label>
              <Select value={week.toString()} onValueChange={v => { setWeekTouched(true); setWeek(parseInt(v)); }}>
                <SelectTrigger data-testid="select-week" className="w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: TARGET.horizonWeeks }, (_, i) => i + 1).map(w => (
                    <SelectItem key={w} value={w.toString()}>Week {w}{w === currentWeek ? " (now)" : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardTitle>
          {phase && <p className="text-xs text-muted-foreground tabular-nums">{phase.name} · target pace {targetPace > 0 ? "+" : targetPace < 0 ? "−" : ""}{Math.abs(targetPace).toFixed(2)} lb/wk · {phase.kcal ?? phase.tdee} kcal</p>}
        </CardHeader>
        <CardContent className="space-y-6">
          {weekLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No daily logs in this week yet. Log at least 5 days for an accurate review.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="Days logged" value={`${daysLogged}/7`} />
                <Stat label="Avg weight" value={avgWeight != null ? `${avgWeight.toFixed(1)} lb` : "—"} />
                <Stat label="Δ vs prev week" value={actualPace != null ? `${actualPace > 0 ? "+" : actualPace < 0 ? "−" : ""}${Math.abs(actualPace).toFixed(2)} lb` : "—"} />
                <Stat
                  label="Pace flag"
                  value={paceFlag ?? "—"}
                  color={paceFlag === "green" ? "text-primary" : paceFlag === "yellow" ? "text-chart-5" : paceFlag === "red" ? "text-destructive" : ""}
                />
                <Stat label="Avg kcal" value={avgKcal != null ? Math.round(avgKcal).toString() : "—"} />
                <Stat label="Avg protein" value={avgProtein != null ? `${Math.round(avgProtein)} g` : "—"} />
                <Stat label="Avg steps" value={avgSteps != null ? Math.round(avgSteps).toLocaleString() : "—"} />
                <Stat label="Avg Whoop rec" value={avgRecovery != null ? `${Math.round(avgRecovery)}%` : "—"} />
                <Stat label="Avg sleep" value={avgSleep != null ? `${avgSleep.toFixed(1)} h` : "—"} />
                <Stat label="Avg energy" value={avgEnergy != null ? avgEnergy.toFixed(1) : "—"} />
                <Stat label="Avg hunger" value={avgHunger != null ? avgHunger.toFixed(1) : "—"} />
                <Stat label="Target pace" value={`${targetPace > 0 ? "+" : targetPace < 0 ? "−" : ""}${Math.abs(targetPace).toFixed(2)} lb/wk`} />
              </div>

              {daysPartial > 0 && (
                <p className="text-xs text-muted-foreground" data-testid="text-partial-days">
                  {daysPartial === 1 ? "1 more day has" : `${daysPartial} more days have`} an entry without a weight or calories, so {daysPartial === 1 ? "it isn't" : "they aren't"} counted.
                </p>
              )}

              {verdict && (
                <div className={`p-3 rounded-md border text-sm ${
                  verdict.flag === "green" ? "border-primary/40 bg-primary/5"
                  : verdict.flag === "yellow" ? "border-chart-5/40 bg-chart-5/10"
                  : "border-destructive/40 bg-destructive/10"}`} data-testid="text-pace-verdict">
                  <div>{verdict.message}</div>
                  {sustainedOffPace && verdict.kcalDelta != null && verdict.kcalDelta !== 0 && (
                    <div className="mt-1.5">
                      <strong>Pace off target 2 weeks running:</strong> adjust intake by{" "}
                      <span className="tabular-nums font-medium">{verdict.kcalDelta > 0 ? "+" : "−"}{Math.abs(verdict.kcalDelta)} kcal/day</span>{" "}
                      (pace gap × 500). Hold the change at least 7 days before judging it.
                    </div>
                  )}
                  {!sustainedOffPace && verdict.kind !== "on_target" && (
                    <div className="mt-1.5 text-muted-foreground text-xs">One week off pace — the protocol waits for a second week before adjusting.</div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="input-adjustment" className="text-xs text-muted-foreground">Adjustment (if any)</Label>
                  <Input id="input-adjustment" data-testid="input-adjustment" value={adjustment} onChange={e => setAdjustment(e.target.value)} placeholder="+100 kcal/d, extra rest day, etc." />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="input-notes" className="text-xs text-muted-foreground">Notes</Label>
                  <Textarea id="input-notes" data-testid="input-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={3} />
                </div>
                <div className="flex justify-end">
                  <Button data-testid="button-save-review" onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? "Saving…" : existing ? "Update review" : "Save review"}
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center justify-between">
            <span>Volume by muscle group · week {week}</span>
            <span className="text-xs text-muted-foreground font-normal tabular-nums">
              {totalHardSets} hard set{totalHardSets === 1 ? "" : "s"} this week
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {totalHardSets === 0 ? (
            <p className="text-sm text-muted-foreground">No sets logged this week yet. Numbers exclude warm-ups; assign a muscle group to every exercise in the library for accurate roll-ups.</p>
          ) : (
            <div className="space-y-2">
              {muscleVolume.map(m => {
                const scale = Math.max(m.mav, m.total, 1);
                const flagColor = m.status === "in_zone" ? "bg-primary"
                  : m.status === "below_mev" ? "bg-chart-5"
                  : m.status === "no_landmark" ? "bg-muted-foreground"
                  : "bg-destructive/70";
                const flagLabel = { below_mv: "below MV", below_mev: "MV–MEV", in_zone: "productive", above_mav: "over MAV", no_landmark: "" }[m.status];
                const fmt = (x: number) => (Number.isInteger(x) ? x.toString() : x.toFixed(1));
                return (
                  <div key={m.muscle} data-testid={`mg-row-${m.muscle}`} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span>{m.label}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        <span className="font-semibold text-foreground">{fmt(m.total)}</span> sets
                        {m.indirect > 0 && <> ({fmt(m.direct)} direct + {fmt(m.indirect)} indirect)</>}
                        {m.mav > 0 && <> · MEV {m.mev} / MAV {m.mav}</>}
                        {flagLabel && <> · <span className="italic">{flagLabel}</span></>}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className={`h-full ${flagColor} transition-all`} style={{ width: `${Math.min(100, (m.total / scale) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
              <p className="text-[10px] text-muted-foreground mt-3">
                Logged working sets (warm-ups excluded), attributed to muscles and judged against the same phase-aware MV / MEV / MAV landmarks as the Weekly Volume page. Secondary muscles get 0.5× credit.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">All reviews</CardTitle></CardHeader>
        <CardContent>
          {reviews.length === 0 ? (
            <p className="text-sm text-muted-foreground">No reviews yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 pr-3">Wk</th>
                    <th className="pr-3">Phase</th>
                    <th className="pr-3">Avg wt</th>
                    <th className="pr-3">Δ lb</th>
                    <th className="pr-3">vs target</th>
                    <th className="pr-3">Flag</th>
                    <th className="pr-3">kcal</th>
                    <th className="pr-3">Adjust</th>
                    <th className="w-8"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {reviews.map(r => {
                    // Averages, Δ, target and flag are read live from the logs and the plan, so a
                    // review stays right after a start-date change. Saved figures are the fallback.
                    const wAvg = avg(logs.filter(l => l.week === r.week).map(l => l.morningWeight));
                    const pAvg = avg(logs.filter(l => l.week === r.week - 1).map(l => l.morningWeight));
                    const liveDelta = wAvg != null && pAvg != null ? wAvg - pAvg : null;
                    const pc = phaseConstForWeek(r.week);
                    const liveFlag = liveDelta != null && pc ? evaluatePace(pc, liveDelta).flag : null;
                    return (
                    <tr key={r.week} data-testid={`row-review-${r.week}`} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3">{r.week}</td>
                      <td className="pr-3">{r.phase ?? "—"}</td>
                      <td className="pr-3">{(wAvg ?? r.avgWeight)?.toFixed(1) ?? "—"}</td>
                      <td className="pr-3">{liveDelta != null ? `${liveDelta > 0 ? "+" : ""}${liveDelta.toFixed(2)}` : "—"}</td>
                      <td className="pr-3">{(getPhaseForWeek(r.week)?.paceLbWk ?? r.targetPace)?.toFixed(2) ?? "—"}</td>
                      <td className="pr-3"><span className={`uppercase text-xs ${liveFlag === "green" ? "text-primary" : liveFlag === "yellow" ? "text-chart-5" : liveFlag === "red" ? "text-destructive" : "text-muted-foreground"}`}>{liveFlag ?? "—"}</span></td>
                      <td className="pr-3">{r.avgKcal ?? "—"}</td>
                      <td className="pr-3">{r.adjustment ?? "—"}</td>
                      <td className="text-right">
                        <Button
                          type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive"
                          aria-label={`Delete week ${r.week} review`} data-testid={`button-delete-review-${r.week}`} disabled={del.isPending}
                          onClick={() => { if (window.confirm(`Delete the week ${r.week} review? Your daily logs are kept. This cannot be undone.`)) del.mutate(r.week); }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div data-testid={`stat-${label.toLowerCase().replace(/\s+/g, "-")}`} className="rounded-md border border-border p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 text-sm font-semibold tabular-nums uppercase ${color ?? ""}`}>{value}</div>
    </div>
  );
}
