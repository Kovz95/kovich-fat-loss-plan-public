import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Link } from "wouter";
import { Check } from "lucide-react";
import type { DailyLog, Settings, WorkoutDay } from "@shared/schema";
import { getPhaseForWeek, PROGRAM_START, caffeineCeilingMg } from "@/lib/planData";
import { formulaTdee, empiricalTdee } from "@/lib/tdeeEstimate";
import { localTodayISO, programWeek, dayTarget } from "@/lib/progress";
import { dailyLogProblem } from "@shared/limits";
import { LogCalendar } from "@/components/LogCalendar";

type DeviceDay = {
  metrics: { source: string; field: string; value: number }[];
  used: { field: string; value: number; source: string }[];
};
const DEVICE_SOURCE: Record<string, string> = { whoop: "WHOOP", oura: "Oura", withings: "Withings", apple: "Apple Health" };
const DEVICE_FIELD: Record<string, string> = {
  morningWeight: "Weight (lb)", steps: "Steps", whoopRecovery: "Recovery %", whoopStrain: "Strain",
  ouraSleepScore: "Oura sleep score", sleepHours: "Sleep (h)", rhr: "Resting HR", hrv: "HRV (ms)",
  kcal: "Calories", proteinG: "Protein", carbG: "Carbs", fatG: "Fat",
};
const DEVICE_ORDER = Object.keys(DEVICE_FIELD);
const fmtVal = (v: number) => (Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1));

const todayStr = () => localTodayISO();
const weekFromDate = programWeek;

// Blank → null, but a real 0 stays 0 (e.g. a caffeine-free day).
// Whole-number fields round a pasted decimal rather than cutting it off.
function toInt(s: string): number | null {
  if (s.trim() === "") return null;
  const n = Math.round(Number(s));
  return Number.isFinite(n) ? n : null;
}
function toFloat(s: string): number | null {
  if (s.trim() === "") return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

const emptyForm = {
  morningWeight: "", kcal: "", proteinG: "", carbG: "", fatG: "",
  steps: "", whoopRecovery: "", whoopStrain: "",
  ouraSleepScore: "", sleepHours: "", rhr: "", hrv: "",
  energy: "", hunger: "", mood: "", libido: "",
  caffeineMg: "", rest: false, notes: "",
};

export default function DailyLog() {
  const { toast } = useToast();
  const [date, setDate] = useState(todayStr());
  const [form, setForm] = useState(emptyForm);

  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  // Derive existing from allLogs to avoid 404 spam
  const { data: allLogs = [] } = useQuery<DailyLog[]>({ queryKey: ["/api/daily-logs"] });
  const existing = allLogs.find(l => l.date === date);
  // Days with a logged weight session. Always re-read on opening the page, so
  // a session finished a moment ago in the tracker counts straight away.
  const { data: workoutDays = [] } = useQuery<WorkoutDay[]>({ queryKey: ["/api/workout-days"], staleTime: 0 });
  const workout = workoutDays.find(w => w.date === date);
  const { data: deviceDay } = useQuery<DeviceDay>({ queryKey: ["/api/integrations/day", date] });
  const usedBy = new Map((deviceDay?.used ?? []).map(u => [u.field, u]));
  const deviceRows = DEVICE_ORDER
    .map(field => ({ field, values: (deviceDay?.metrics ?? []).filter(m => m.field === field) }))
    .filter(r => r.values.length > 0);
  const programStart = settings?.programStartDate ?? PROGRAM_START;
  const week = weekFromDate(date, programStart);
  const phase = getPhaseForWeek(Math.max(1, week));
  // Calendar day type (Wed/Sun rest) pre-sets the rest toggle on new entries.
  const calendarTarget = dayTarget(allLogs, programStart, date);
  const defaultRest = calendarTarget?.dayType === "rest";

  // Populate the form when the selected date changes, or when that date's saved
  // entry first appears. When the saved entry changes in the background (e.g.
  // WHOOP/Oura/Apple Health sync), only fields you haven't edited pick up the
  // new value — your unsaved typing is never overwritten.
  const toForm = (l: DailyLog | undefined): typeof emptyForm => l ? {
    morningWeight: l.morningWeight?.toString() ?? "",
    kcal: l.kcal?.toString() ?? "",
    proteinG: l.proteinG?.toString() ?? "",
    carbG: l.carbG?.toString() ?? "",
    fatG: l.fatG?.toString() ?? "",
    steps: l.steps?.toString() ?? "",
    whoopRecovery: l.whoopRecovery?.toString() ?? "",
    whoopStrain: l.whoopStrain?.toString() ?? "",
    ouraSleepScore: l.ouraSleepScore?.toString() ?? "",
    sleepHours: l.sleepHours?.toString() ?? "",
    rhr: l.rhr?.toString() ?? "",
    hrv: l.hrv?.toString() ?? "",
    energy: l.energy?.toString() ?? "",
    hunger: l.hunger?.toString() ?? "",
    mood: l.mood?.toString() ?? "",
    libido: l.libido?.toString() ?? "",
    caffeineMg: l.caffeineMg?.toString() ?? "",
    rest: !!l.rest,
    notes: l.notes ?? "",
  } : { ...emptyForm, rest: defaultRest };
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<typeof emptyForm>(emptyForm);
  const existingKey = existing ? JSON.stringify(existing) : "none";
  useEffect(() => {
    const next = toForm(existing);
    if (loadedDate !== date) {
      setLoadedDate(date);
      setLoaded(next);
      setForm(next);
      return;
    }
    // Same date, saved entry changed: merge into fields still at their loaded value.
    setForm(f => {
      const merged = { ...f };
      for (const k of Object.keys(next) as (keyof typeof emptyForm)[]) {
        if (f[k] === loaded[k]) (merged as any)[k] = next[k];
      }
      return merged;
    });
    setLoaded(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, existingKey]);

  const buildPayload = () => ({
    date, week, phase: phase?.name ?? null,
    morningWeight: toFloat(form.morningWeight),
    kcal: toInt(form.kcal),
    proteinG: toInt(form.proteinG),
    carbG: toInt(form.carbG),
    fatG: toInt(form.fatG),
    steps: toInt(form.steps),
    whoopRecovery: toInt(form.whoopRecovery),
    whoopStrain: toFloat(form.whoopStrain),
    ouraSleepScore: toInt(form.ouraSleepScore),
    sleepHours: toFloat(form.sleepHours),
    rhr: toInt(form.rhr),
    hrv: toInt(form.hrv),
    energy: toInt(form.energy),
    hunger: toInt(form.hunger),
    mood: toInt(form.mood),
    libido: toInt(form.libido),
    caffeineMg: toInt(form.caffeineMg),
    rest: form.rest,
    notes: form.notes || null,
  });
  // Shown beside the Save button as you type; blank-entry is only raised on Save.
  const problem = dailyLogProblem(buildPayload(), todayStr());
  const isBlank = problem?.startsWith("Enter at least");
  const trySave = () => {
    if (problem) toast({ title: "Not saved", description: problem, variant: "destructive" });
    else save.mutate();
  };
  const save = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/daily-logs", buildPayload());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-logs"] });
      toast({ title: "Saved", description: `Logged ${date}.` });
    },
    onError: () => toast({ title: "Save failed", variant: "destructive" }),
  });

  const del = useMutation({
    mutationFn: async (d: string) => {
      const res = await apiRequest("DELETE", `/api/daily-logs/${d}`);
      return res.json();
    },
    onSuccess: (_data, d) => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-logs"] });
      // If we deleted the entry currently open in the form, reset it.
      if (d === date) setForm({ ...emptyForm, rest: defaultRest });
      toast({ title: "Deleted", description: `Removed log for ${d}.` });
    },
    onError: () => toast({ title: "Delete failed", variant: "destructive" }),
  });
  const confirmDelete = (d: string) => {
    if (window.confirm(`Delete the daily log for ${d}? This cannot be undone.`)) {
      del.mutate(d);
    }
  };

  const update = (k: keyof typeof form, v: any) => setForm(f => ({ ...f, [k]: v }));

  // Autofill calories + macros for this date. Uses the Empirical Plan's
  // guardrail-adjusted intake once enough data exists, else the modelled plan,
  // split by day type (the rest toggle picks rest vs training/refeed).
  const target = dayTarget(allLogs.filter(l => l.date < date), programStart, date, { rest: form.rest });
  const planMacros = target ? { kcal: target.kcal, protein: target.protein, carb: target.carb, fat: target.fat } : undefined;
  const dayLabel = target ? (target.dayType === "refeed" ? "refeed" : target.dayType === "rest" ? "rest" : "training") : (form.rest ? "rest" : "training");
  const sourceLabel = target?.usesObserved ? "your observed TDEE" : "modelled plan";
  const fillFromPlan = () => {
    if (!planMacros) return;
    setForm(f => ({
      ...f,
      kcal: String(planMacros.kcal),
      proteinG: String(planMacros.protein),
      carbG: String(planMacros.carb),
      fatG: String(planMacros.fat),
    }));
    toast({
      title: "Filled from plan",
      description: `${dayLabel[0].toUpperCase() + dayLabel.slice(1)} day · ${planMacros.kcal} kcal / ${planMacros.protein}P / ${planMacros.carb}C / ${planMacros.fat}F (${sourceLabel}). Adjust if your actual intake differed.`,
    });
  };
  const numField = (k: keyof typeof form, label: string, hint?: string, step = "any") => (
    <div className="space-y-1.5">
      <Label htmlFor={`input-${k}`} className="text-xs text-muted-foreground">
        {label}
        {(() => {
          // Tag values a device filled in (and you haven't changed).
          const u = usedBy.get(k as string);
          const v = toFloat(form[k] as string);
          return u && v != null && Math.abs(v - u.value) < 1e-6
            ? <span className="ml-1 text-[10px] text-primary">· {DEVICE_SOURCE[u.source] ?? u.source}</span>
            : null;
        })()}
      </Label>
      <Input
        id={`input-${k}`}
        data-testid={`input-${k}`}
        type="number"
        step={step}
        value={form[k] as string}
        onChange={e => update(k, e.target.value)}
        placeholder={hint}
        className="tabular-nums"
      />
    </div>
  );

  // --- Live TDEE + deficit estimates for the day being edited ---
  const curWeight = toFloat(form.morningWeight) || null;
  const curSteps = toInt(form.steps);
  const curKcal = toInt(form.kcal);
  const fTdee = curWeight ? formulaTdee({ weightLb: curWeight, steps: curSteps, rest: form.rest }) : null;
  // Empirical: include the in-progress entry so today's weight/kcal count.
  const logsForEmpirical = [
    ...allLogs.filter(l => l.date !== date).map(l => ({ date: l.date, kcal: l.kcal, morningWeight: l.morningWeight })),
    { date, kcal: curKcal, morningWeight: curWeight },
  ];
  const emp = empiricalTdee(logsForEmpirical, date, 14);
  const emp7 = empiricalTdee(logsForEmpirical, date, 7);
  const fDeficit = fTdee != null && curKcal != null ? curKcal - fTdee : null;       // − = deficit
  const eDeficit = emp != null && curKcal != null ? curKcal - emp.tdee : null;
  const eDeficit7 = emp7 != null && curKcal != null ? curKcal - emp7.tdee : null;
  const defLabel = (d: number | null) =>
    d == null ? "—" : d < 0 ? `${Math.abs(d)} kcal deficit` : d > 0 ? `${d} kcal surplus` : "maintenance";
  const defClass = (d: number | null) =>
    d == null ? "text-muted-foreground" : d < 0 ? "text-primary" : d > 0 ? "text-chart-2" : "text-muted-foreground";

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Track</div>
        <h1 className="text-xl font-semibold tracking-tight">Daily log</h1>
        <p className="text-sm text-muted-foreground">Log once each morning (post-bathroom, pre-food). Auto-syncs week + phase. A day is complete once it has weight, calories and a weight session; rest days need no session.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center justify-between gap-4 flex-wrap">
            <span>Entry</span>
            <div className="flex items-center gap-2">
              <Label htmlFor="input-date" className="text-xs text-muted-foreground">Date</Label>
              <Input id="input-date" data-testid="input-date" type="date" value={date} max={todayStr()} onChange={e => { if (e.target.value) setDate(e.target.value); }} className="w-40" />
            </div>
          </CardTitle>
          {phase && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {week < 1 ? "Before the program starts" : `Week ${week} · ${phase.name}`} · plan average {phase.kcal ?? phase.tdee} kcal · {phase.protein} g protein
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-6">
          <Section title="Body">
            {numField("morningWeight", "Morning weight (lb)", "210.4", "0.1")}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Rest day</Label>
              <div className="h-10 flex items-center"><Switch data-testid="switch-rest" checked={form.rest} onCheckedChange={v => update("rest", v)} /></div>
            </div>
            <div className="space-y-1.5 col-span-2" data-testid="workout-status">
              <div className="text-xs text-muted-foreground">Weight session</div>
              <div className="min-h-10 flex items-center text-sm">
                {workout ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                    </span>
                    <span className="tabular-nums">
                      {workout.labels.join(", ") || "Session"} logged · {workout.sets} {workout.sets === 1 ? "set" : "sets"}
                    </span>
                  </span>
                ) : form.rest ? (
                  <span className="text-muted-foreground">Rest day, no session needed</span>
                ) : (
                  <span>
                    <span className="text-chart-2">Not logged yet.</span>{" "}
                    <span className="text-muted-foreground">The day stays partly logged until it is.</span>{" "}
                    <Link href="/workout-tracker" className="text-primary hover:underline" data-testid="link-log-workout">Open workout tracker</Link>
                  </span>
                )}
              </div>
            </div>
          </Section>

          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Nutrition</div>
              {planMacros && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="button-fill-from-plan"
                  onClick={fillFromPlan}
                  className="h-7 text-xs"
                >
                  Fill from plan ({dayLabel} day)
                </Button>
              )}
            </div>
            {planMacros && (
              <p className="text-xs text-muted-foreground tabular-nums mb-3">
                Target {dayLabel} day: {planMacros.kcal} kcal · {planMacros.protein} P · {planMacros.carb} C · {planMacros.fat} F
                <span className="ml-1">· from {sourceLabel}{target?.status === "too_fast" ? " (raised: pace too fast)" : target?.status === "too_slow" ? " (lowered: pace too slow)" : ""}</span>
              </p>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {numField("kcal", "Calories", "2550")}
              {numField("proteinG", "Protein (g)", "215")}
              {numField("carbG", "Carbs (g)", "260")}
              {numField("fatG", "Fat (g)", "65")}
            </div>
          </div>

          <Section title="Activity & wearables">
            {numField("steps", "Steps", "12000 (flat, all phases)")}
            {numField("whoopRecovery", "Whoop recovery %", "72")}
            {numField("whoopStrain", "Whoop strain", "14.5", "0.1")}
            {numField("ouraSleepScore", "Oura sleep score", "85")}
            {numField("sleepHours", "Sleep (hr)", "7.5", "0.1")}
            {numField("rhr", "Resting HR", "52")}
            {numField("hrv", "HRV (ms)", "65")}
          </Section>

          <div data-testid="device-data" className="rounded-md border border-border p-3">
            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">From your devices · {date}</div>
            {deviceRows.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing received for this day yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm tabular-nums">
                {deviceRows.map(({ field, values }) => {
                  const u = usedBy.get(field);
                  return (
                    <div key={field} className="flex justify-between gap-3 border-b border-border/50 py-1 last:border-0">
                      <span className="text-muted-foreground">{DEVICE_FIELD[field]}</span>
                      <span className="text-right">
                        {values.map((m, i) => {
                          const isUsed = u?.source === m.source;
                          return (
                            <span key={m.source} className={isUsed ? "font-medium" : "text-muted-foreground"}>
                              {i > 0 && " · "}
                              {fmtVal(m.value)} <span className="text-[11px] opacity-70">{DEVICE_SOURCE[m.source] ?? m.source}</span>
                              {isUsed && <span className="text-primary"> ✓</span>}
                            </span>
                          );
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground mt-2">
              ✓ = the value used in your log. Devices never overwrite a number you typed yourself. Steps and weight follow your choice on the Connections page.
            </p>
          </div>

          <Section title="Subjective (1-10)">
            {numField("energy", "Energy", "7")}
            {numField("hunger", "Hunger", "5")}
            {numField("mood", "Mood", "8")}
            {numField("libido", "Libido", "7")}
          </Section>

          <Section title="Stimulants">
            {numField("caffeineMg", `Caffeine (mg)${caffeineCeilingMg(phase?.name) ? ` · ceiling ${caffeineCeilingMg(phase?.name)}` : ""}`, "0")}
          </Section>

          {/* --- Energy balance estimate --- */}
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-3">Energy balance (estimated)</div>
            {!curWeight ? (
              <p className="text-sm text-muted-foreground">Enter morning weight to estimate TDEE and deficit.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {/* Formula card */}
                <div className="rounded-md border border-border p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Formula estimate</span>
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">same-day</span>
                  </div>
                  <div className="text-2xl font-semibold tabular-nums">{fTdee ?? "—"} <span className="text-sm font-normal text-muted-foreground">kcal TDEE</span></div>
                  <div className={`text-sm tabular-nums ${defClass(fDeficit)}`}>{defLabel(fDeficit)}</div>
                  <p className="text-[11px] text-muted-foreground pt-1 leading-snug">
                    Mifflin BMR × 1.55, adjusted for step deviation from the 12k/day plan target and for rest days. Every 1k steps above 12k adds ~40 kcal burn; every 1k below removes ~40 kcal. Steps are held FLAT at 12,000 in every phase — phase-to-phase TDEE changes come from bodyweight (via BMR), not from a step taper.
                  </p>
                </div>
                {/* Empirical 7-day card */}
                <div className="rounded-md border border-border p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Empirical estimate</span>
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">7-day rolling</span>
                  </div>
                  {emp7 ? (
                    <>
                      <div className="text-2xl font-semibold tabular-nums">
                        {emp7.tdee} <span className="text-sm font-normal text-muted-foreground">kcal TDEE</span>
                        {!emp7.reliable && <span className="ml-1 text-[10px] text-chart-2">(low confidence)</span>}
                      </div>
                      <div className={`text-sm tabular-nums ${defClass(eDeficit7)}`}>{defLabel(eDeficit7)}</div>
                      <p className="text-[11px] text-muted-foreground pt-1 leading-snug tabular-nums">
                        {emp7.daysUsed}-day span · avg {emp7.avgKcal} kcal · {emp7.weightChangeLb > 0 ? "+" : ""}{emp7.weightChangeLb} lb ({emp7.startWeight.toFixed(1)}→{emp7.endWeight.toFixed(1)}). Reacts fast, noisier.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="text-2xl font-semibold text-muted-foreground">—</div>
                      <p className="text-[11px] text-muted-foreground pt-1 leading-snug">
                        Needs ~1 week of weight + calorie logs. Reacts faster than the 14-day but is noisier day to day.
                      </p>
                    </>
                  )}
                </div>
                {/* Empirical 14-day card */}
                <div className="rounded-md border border-border p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Empirical estimate</span>
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">14-day rolling</span>
                  </div>
                  {emp ? (
                    <>
                      <div className="text-2xl font-semibold tabular-nums">
                        {emp.tdee} <span className="text-sm font-normal text-muted-foreground">kcal TDEE</span>
                        {!emp.reliable && <span className="ml-1 text-[10px] text-chart-2">(low confidence)</span>}
                      </div>
                      <div className={`text-sm tabular-nums ${defClass(eDeficit)}`}>{defLabel(eDeficit)}</div>
                      <p className="text-[11px] text-muted-foreground pt-1 leading-snug tabular-nums">
                        {emp.daysUsed}-day span · avg {emp.avgKcal} kcal · {emp.weightChangeLb > 0 ? "+" : ""}{emp.weightChangeLb} lb ({emp.startWeight.toFixed(1)}→{emp.endWeight.toFixed(1)}). Smoother, most reliable.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="text-2xl font-semibold text-muted-foreground">—</div>
                      <p className="text-[11px] text-muted-foreground pt-1 leading-snug">
                        Log morning weight + calories for ~2 weeks. This back-calculates your REAL maintenance from intake vs. weight change — the number to actually trust for tuning intake.
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="input-notes" className="text-xs text-muted-foreground">Notes</Label>
            <Textarea
              id="input-notes"
              data-testid="input-notes"
              value={form.notes}
              onChange={e => update("notes", e.target.value)}
              placeholder="Anything noteworthy — training feel, social meal, illness..."
              rows={3}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <p className="text-xs text-muted-foreground">
              {problem && !isBlank
                ? <span role="alert" data-testid="text-log-problem" className="text-destructive">{problem}</span>
                : existing ? "Updating existing entry" : "New entry"}
            </p>
            <div className="flex items-center gap-2">
              {existing && (
                <Button
                  variant="outline"
                  data-testid="button-delete"
                  onClick={() => confirmDelete(date)}
                  disabled={del.isPending}
                  className="text-destructive hover:text-destructive"
                >
                  {del.isPending ? "Deleting…" : "Delete entry"}
                </Button>
              )}
              <Button
                data-testid="button-save"
                onClick={trySave}
                disabled={save.isPending}
              >
                {save.isPending ? "Saving…" : existing ? "Update entry" : "Save entry"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <LogCalendar
        logs={allLogs}
        workoutDays={workoutDays}
        selected={date}
        today={todayStr()}
        onSelect={d => {
          setDate(d);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted-foreground mb-3">{title}</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">{children}</div>
    </div>
  );
}
