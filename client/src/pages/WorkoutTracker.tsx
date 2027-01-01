import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { ChevronDown, ChevronRight, Trash2, History, Plus, Check, X as XIcon, Library, Search, StickyNote, BookCopy, Save, Wand2, ChevronsDownUp, ChevronsUpDown, Pencil } from "lucide-react";
import type { Exercise, WorkoutSession, SetLog, Settings, WorkoutTemplate } from "@shared/schema";
import { getPhaseForWeek, PROGRAM_START } from "@/lib/planData";
import { rangeProblem } from "@shared/limits";
import { PLAN_VARIANTS, VARIANT_META, ALL_DAY_KEYS, dayKeysFor, dayFocus, dayLabel, isCoachPlan, normalizeVariant, variantLabel } from "@shared/planVariant";
import { PhaseBanner } from "@/components/PhaseBanner";
import { localTodayISO } from "@/lib/progress";
import { lbToKg, displayWeight, otherUnitWeight, parseDisplayWeight, prefillWeight, plateMathFor, convertDraftWeight, repsText, textInUnit, wholeOrNull, weekFromDate, DAY_TEMPLATES, BLANK_OPTION } from "@/components/workout/units";
import { ProgressionCharts } from "@/components/workout/ProgressionCharts";
import { PlateCalculator } from "@/components/workout/PlateCalculator";
import { ExportPanel } from "@/components/workout/ExportPanel";
import { WorkoutTimer } from "@/components/workout/WorkoutTimer";
import { WorkoutEstimate } from "@/components/workout/WorkoutEstimate";
import { RestTimerSettings } from "@/components/workout/RestTimerSettings";
import { CardioBlock } from "@/components/workout/CardioBlock";
import { effectiveRestSeconds, formatRestClock, hasCustomRest, isCardioExercise, restKind, restTimerSeconds } from "@shared/restTimers";

// ============================================================
// Component
// ============================================================
/** Refetch every history, suggestion and progression chart: logged sets changed. */
const refreshExerciseStats = () => queryClient.invalidateQueries({
  predicate: q => /^\/api\/exercises\/\d+\//.test(String(q.queryKey[0])),
});

export default function WorkoutTracker() {
  const { toast } = useToast();
  const { data: exercises = [] } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  const { data: sessions = [], isFetching: sessionsFetching, isSuccess: sessionsLoaded } = useQuery<WorkoutSession[]>({ queryKey: ["/api/workout-sessions"] });
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  // Active plan variant (standard | recovery | coach | coach_recovery). Server-side so it syncs devices.
  const { data: variantInfo } = useQuery<{
    active: string;
    variants: Record<string, { exercises: number; sets: number }>;
  }>({ queryKey: ["/api/plan-variant"] });
  const activeVariant = normalizeVariant(variantInfo?.active);
  const setVariant = useMutation({
    mutationFn: async (variant: string) =>
      apiRequest("POST", "/api/plan-variant", { variant }),
    onSuccess: (_d, variant) => {
      // Switching variants changes which exercises are visible, so every
      // exercise-derived query has to refetch: prescriptions, volume gauges,
      // and the session builder all key off /api/exercises.
      queryClient.invalidateQueries({ queryKey: ["/api/plan-variant"] });
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      queryClient.invalidateQueries({ queryKey: ["/api/volume"] });
      queryClient.invalidateQueries({ queryKey: ["/api/workout-sessions"] });
      toast({
        title: `Switched to ${variantLabel(variant)}`,
        description:
          variant === "recovery"
            ? "Hinge, axial-loaded squat/press, and loaded lumbar flexion work is swapped out. Logged history is preserved."
            : variant === "coach"
              ? "Day 1 to Day 6, sets and reps as your coach wrote them. Logged history is preserved."
              : variant === "coach_recovery"
                ? "Your coach's six days with hinges, bar-loaded squats and loaded lumbar flexion swapped out. Logged history is preserved."
                : "Back to the normal program. Logged history is preserved.",
      });
    },
  });

  const unit: "lb" | "kg" = (settings?.weightUnit as "lb" | "kg") ?? "lb";
  const programStart = settings?.programStartDate ?? PROGRAM_START;

  // ----------------------------------------------------------------
  // Server-driven session selection.
  //
  // We no longer use localStorage to remember which session is open. The
  // "active session" is derived purely from server state: the most recent
  // incomplete workout_session row. This means closing a session on one
  // device closes it everywhere (because Close patches completed=true on
  // the server, and every device polls + refetches on focus).
  //
  // Three states:
  //   1. There is an incomplete session  -> auto-show it (cross-device)
  //   2. User explicitly clicked a completed session row from the table
  //      to view history -> show that one (transient, not persisted)
  //   3. Otherwise -> show no active session card
  //
  // The transient "viewing a completed session" selection lives only in
  // React state. It is intentionally not cross-device because it's a
  // read-only history view, not the active workout.
  // ----------------------------------------------------------------
  const [viewingCompletedId, setViewingCompletedId] = useState<number | null>(null);
  const [newDate, setNewDate] = useState(localTodayISO());
  const [newDayTemplate, setNewDayTemplate] = useState<string>("Mon");
  // The day list belongs to the active plan (weekdays, or Day 1..Day 6 on the
  // coach plan). If the plan changes under the picker, move it to a day that
  // exists in the new plan instead of starting a session with no exercises.
  const dayOptions = dayKeysFor(activeVariant);
  useEffect(() => {
    if (newDayTemplate !== BLANK_OPTION && !dayOptions.includes(newDayTemplate)) {
      setNewDayTemplate(dayOptions[0]);
    }
  }, [dayOptions, newDayTemplate]);

  // Derive the active server-side session: the most recent incomplete one.
  // sessions is ordered newest-first by the API.
  const activeServerSession = useMemo(
    () => sessions.find((s) => !s.completed) ?? null,
    [sessions],
  );

  // The session currently shown in the SessionDetail card. Incomplete
  // always wins (otherwise the user would lose their active workout if
  // they accidentally clicked a history row). Every device renders this
  // identically from server state — no local dismissal layer.
  const selectedSessionId: number | null =
    activeServerSession?.id ?? viewingCompletedId;

  // If the transiently-viewed completed session disappears (deleted on
  // another device), clear the local view.
  useEffect(() => {
    if (
      viewingCompletedId != null &&
      sessionsLoaded && !sessionsFetching &&
      !sessions.some((s) => s.id === viewingCompletedId)
    ) {
      setViewingCompletedId(null);
    }
  }, [sessions, sessionsLoaded, sessionsFetching, viewingCompletedId]);

  // Selecting a session from the history table = view it as a completed
  // record (transient). Closing is global: the Close button PATCHes
  // completed=true server-side, so once the next refetch lands (≤15s, or
  // immediately on focus), every device drops the active card together.
  const setSelectedSessionId = (id: number | null) => {
    setViewingCompletedId(id);
  };
  const closeActiveSession = () => {
    // Nothing to clear locally — the Close button mutation already
    // updates server state, and selectedSessionId derives from that.
    setViewingCompletedId(null);
  };

  const updateUnit = useMutation({
    mutationFn: async (newUnit: "lb" | "kg") => {
      // Sets the unit and clears per-exercise unit pins, so every exercise follows the switch.
      const res = await apiRequest("POST", "/api/settings/weight-unit", { unit: newUnit });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
    },
  });

  const createSession = useMutation({
    mutationFn: async () => {
      const week = Math.max(1, weekFromDate(newDate, programStart));
      const phase = getPhaseForWeek(week);
      const isBlank = newDayTemplate === BLANK_OPTION;
      const res = await apiRequest("POST", "/api/workout-sessions", {
        date: newDate,
        dayTemplate: isBlank ? null : newDayTemplate,
        week,
        phase: phase?.name ?? null,
        completed: false,
        // Blank sessions start with an explicit empty exercise list so the UI doesn't
        // auto-populate from a day template; user picks exercises one at a time.
        exerciseIdsJson: isBlank ? "[]" : null,
      });
      return res.json();
    },
    onSuccess: (data: WorkoutSession) => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-sessions"] });
      setSelectedSessionId(data.id);
      toast({ title: "Session started", description: `${data.dayTemplate ?? "Blank"} · ${data.date}` });
    },
  });

  const deleteSession = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/workout-sessions/${id}`);
      return id;
    },
    // Optimistically drop the session from cache so the auto-select effect
    // doesn't immediately re-pick the just-deleted id while the refetch is in flight.
    onMutate: async (id: number) => {
      await queryClient.cancelQueries({ queryKey: ["/api/workout-sessions"] });
      const prev = queryClient.getQueryData<WorkoutSession[]>(["/api/workout-sessions"]);
      queryClient.setQueryData<WorkoutSession[]>(["/api/workout-sessions"], (old) =>
        (old ?? []).filter((s) => s.id !== id)
      );
      // Clear selection synchronously alongside the cache mutation so the auto-select
      // effect sees the updated (filtered) sessions list on the very next render.
      setSelectedSessionId(null);
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      // Roll back on failure
      if (ctx?.prev) queryClient.setQueryData(["/api/workout-sessions"], ctx.prev);
      toast({ title: "Delete failed", description: "Refresh and try again.", variant: "destructive" });
    },
    onSuccess: () => {
      toast({ title: "Session deleted" });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-sessions"] });
      // Set logs cascade-delete with the session; refresh aggregate analytics too.
      queryClient.invalidateQueries({ queryKey: ["/api/set-logs"] });
      refreshExerciseStats();
    },
  });

  return (
    <div className="space-y-6">
      <header className="space-y-1 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Track</div>
          <h1 className="text-xl font-semibold tracking-tight">Workout tracker</h1>
          <p className="text-sm text-muted-foreground">
            Log every set with weight, reps, RPE. Progression is suspended during deficit phases; suggestions hold your weights in a cut and advance only in build and maintenance phases.
          </p>
        </div>
        <div className="flex flex-col items-start gap-3 md:items-end">
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">LB</span>
            <Switch
              data-testid="switch-unit"
              checked={unit === "kg"}
              onCheckedChange={(v) => updateUnit.mutate(v ? "kg" : "lb")}
            />
            <span className="text-xs text-muted-foreground">KG</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Plan</span>
            <div className="inline-flex flex-wrap rounded-md border p-0.5">
              {PLAN_VARIANTS.map((v) => (
                <button
                  key={v}
                  type="button"
                  data-testid={`button-variant-${v}`}
                  onClick={() => { if (v !== activeVariant) setVariant.mutate(v); }}
                  disabled={setVariant.isPending}
                  title={VARIANT_META[v].description}
                  className={
                    "px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap " +
                    (v === activeVariant
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground")
                  }
                >
                  {VARIANT_META[v].short}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* The two rest timers and the closed-app alert switch */}
      <RestTimerSettings />

      {activeVariant === "recovery" && (
        <div
          data-testid="banner-recovery"
          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
        >
          <div className="font-medium">Lumbar recovery program active</div>
          <p className="mt-1 text-muted-foreground">
            Loaded hip hinges (deadlift, RDL, bent-over row), axially-loaded squats and
            standing presses, deep leg press, and loaded end-range lumbar flexion (hanging
            leg raise) are removed, each replaced by a spine-neutral movement for the same
            muscle. Read each exercise's notes — several carry specific position cues.
            Walking is unchanged.
            <br /><br />
            Baseline is 145 sets/week vs 140 on the standard plan. The extra 5 are isolation
            sets that replace the indirect volume the big compounds used to supply (squat,
            RDL and leg press were contributing ~20 sets of spillover credit, most of it to
            glutes and hamstrings). Every muscle group now sits in the same MEV/MAV band as
            the standard plan, except lower back, which is deliberately at zero. Systemic
            fatigue is still lower here despite the higher set count, because the heavy
            axial compounds are gone.
            <br /><br />
            Switch back to Standard when your clinician clears you.
          </p>
        </div>
      )}

      {isCoachPlan(activeVariant) && (
        <div
          data-testid="banner-coach"
          className={
            "rounded-md border px-4 py-3 text-sm " +
            (activeVariant === "coach_recovery" ? "border-amber-500/40 bg-amber-500/10" : "border-sky-500/40 bg-sky-500/10")
          }
        >
          <div className="font-medium">{VARIANT_META[activeVariant].label} active</div>
          <p className="mt-1 text-muted-foreground">
            Six training days, Day 1 to Day 6, then a rest day. Sets and reps are exactly as
            your coach wrote them and are not trimmed by the training phase. The coach&apos;s
            rep scheme for each lift (for example 12-12-10-10) and any superset pairing are
            in that exercise&apos;s notes. Each day ends with a Cardio line: log its time,
            speed and incline.
            {activeVariant === "coach_recovery" && (
              <>
                <br /><br />
                Recovery version: loaded hinges (bent-over rows, deadlifts, stiff-leg deadlifts),
                bar-loaded squats and lunges, leg press, hack squat, hanging knee raises and
                decline sit-ups are swapped for spine-neutral movements in the same slot, with
                the same sets and reps. The one exception is Day 1&apos;s bent-over barbell row, which
                you chose in place of the chest-supported dumbbell row. Each swapped exercise says in its notes what it replaces,
                and kept exercises that need a set-up change carry a &ldquo;Recovery:&rdquo; note.
                These swaps follow the app&apos;s Recovery rules; your coach did not write them,
                and your clinician&apos;s restrictions come first. Switch back to Coach when you
                are cleared.
              </>
            )}
          </p>
        </div>
      )}

      <PhaseBanner />

      {/* Start new session */}
      <Card>
        <CardHeader><CardTitle className="text-base">Start a session</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Date</Label>
              <Input data-testid="input-new-date" type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Day template</Label>
              <Select value={newDayTemplate} onValueChange={(v) => setNewDayTemplate(v as any)}>
                <SelectTrigger data-testid="select-day-template"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={BLANK_OPTION}>Blank (pick exercises)</SelectItem>
                  {dayOptions.map(d => (
                    <SelectItem key={d} value={d}>
                      {dayLabel(d, activeVariant)}
                      {isCoachPlan(activeVariant) ? ` \u00b7 ${dayFocus(d, activeVariant).split(" \u2014 ")[0]}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="text-xs text-muted-foreground space-y-1">
              <div>
                Wk {Math.max(1, weekFromDate(newDate, programStart))} · {getPhaseForWeek(Math.max(1, weekFromDate(newDate, programStart)))?.name ?? "—"}
              </div>
              {/* How long the picked day should take, before starting it. */}
              {newDayTemplate !== BLANK_OPTION && (
                <WorkoutEstimate exercises={exercises.filter((e) => !e.archived && e.dayTemplate === newDayTemplate)} />
              )}
            </div>
            <div>
              <Button data-testid="button-start-session" onClick={() => createSession.mutate()} disabled={createSession.isPending}>
                <Plus className="w-4 h-4 mr-1" /> Start
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Active session */}
      {selectedSessionId != null && (
        <SessionDetail
          sessionId={selectedSessionId}
          exercises={exercises}
          unit={unit}
          onDelete={() => {
            const s = sessions.find((x) => x.id === selectedSessionId);
            const label = s ? `${s.date} · ${s.dayTemplate ?? "Blank"}` : `session #${selectedSessionId}`;
            if (window.confirm(`Delete ${label}?\n\nThis permanently removes the session and all of its logged sets. This cannot be undone.`)) {
              deleteSession.mutate(selectedSessionId);
            }
          }}
          onCloseLocal={closeActiveSession}
          onDiscardEmpty={() => deleteSession.mutate(selectedSessionId)}
        />
      )}

      {/* Plate calculator + Templates + Export (grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PlateCalculator mainUnit={unit} />
        <ExportPanel />
      </div>
      <TemplatesPanel
        currentSessionId={selectedSessionId}
        onSessionCreated={(id) => setSelectedSessionId(id)}
      />

      {/* Progression charts */}
      <ProgressionCharts exercises={exercises} unit={unit} />

      {/* Exercise library + custom exercises */}
      <ExerciseLibrarySection exercises={exercises} />

      {/* Past sessions */}
      <Card>
        <CardHeader><CardTitle className="text-base">Sessions ({sessions.length})</CardTitle></CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sessions yet. Start one above.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 pr-3">Date</th>
                    <th className="pr-3">Day</th>
                    <th className="pr-3">Wk</th>
                    <th className="pr-3">Phase</th>
                    <th className="pr-3"></th>
                    <th className="pr-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr
                      key={s.id}
                      className={`border-b border-border last:border-0 cursor-pointer hover-elevate ${s.id === selectedSessionId ? "bg-muted/40" : ""}`}
                      onClick={() => setSelectedSessionId(s.id)}
                    >
                      <td className="py-2 pr-3">{s.date}</td>
                      <td className="pr-3">{s.dayTemplate ?? "—"}</td>
                      <td className="pr-3">{s.week ?? "—"}</td>
                      <td className="pr-3">{s.phase ?? "—"}</td>
                      <td className="pr-3 text-xs">{s.completed ? <Badge variant="secondary">done</Badge> : <span className="text-muted-foreground">in progress</span>}</td>
                      <td className="pr-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          data-testid={`button-delete-session-${s.id}`}
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Delete the ${s.dayTemplate ?? "workout"} session from ${s.date}? All logged sets for this session will be permanently removed. This cannot be undone.`)) {
                              deleteSession.mutate(s.id);
                            }
                          }}
                          disabled={deleteSession.isPending}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================
// Add-exercise picker — search bar inside the active session card
// ============================================================
function AddExerciseRow({
  allExercises, currentIds, onAdd, testIdPrefix, addLabel,
}: {
  allExercises: Exercise[];
  currentIds: number[];
  onAdd: (id: number) => void;
  testIdPrefix?: string;
  addLabel?: string;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customMuscle, setCustomMuscle] = useState<string>("none");
  const [customEquip, setCustomEquip] = useState<string>("none");
  const [customSets, setCustomSets] = useState<string>("3");
  const [customRepsLow, setCustomRepsLow] = useState<string>("8");
  const [customRepsHigh, setCustomRepsHigh] = useState<string>("12");
  const currentSet = new Set(currentIds);
  const prefix = testIdPrefix ? `${testIdPrefix}-` : "";
  const label = addLabel ?? "Add exercise to this session";

  // Lazy-load the 500+ catalog only when the picker is open AND the user has typed.
  const { data: globalLibrary = [] } = useQuery<LibraryEx[]>({
    queryKey: ["/api/exercise-library"],
    enabled: open && query.trim().length > 0,
  });

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allExercises
      .filter((e) => !e.archived && !currentSet.has(e.id))
      .filter((e) => !q || e.name.toLowerCase().includes(q) || (e.dayTemplate ?? "").toLowerCase().includes(q) || (e.muscleGroup ?? "").toLowerCase().includes(q))
      .slice(0, 200);
  }, [allExercises, currentIds, query]);

  // Group candidates: Main lifts, then by Day template (canonical order), then Custom, then Other.
  const groupedCandidates = useMemo(() => {
    const dayOrder = ALL_DAY_KEYS;
    const groups: Array<{ key: string; label: string; items: Exercise[] }> = [];
    const used = new Set<number>();

    // 1) Main lifts (regardless of dayTemplate)
    const mains = candidates.filter((e) => e.isMainLift).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
    if (mains.length) {
      groups.push({ key: "main", label: "Main lifts", items: mains });
      mains.forEach((e) => used.add(e.id));
    }

    // 2) Each day template in canonical order
    for (const day of dayOrder) {
      const items = candidates
        .filter((e) => !used.has(e.id) && e.dayTemplate === day)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
      if (items.length) {
        groups.push({ key: `day-${day}`, label: day, items });
        items.forEach((e) => used.add(e.id));
      }
    }

    // 3) Custom (user-created, no day template OR not yet grouped)
    const customs = candidates
      .filter((e) => !used.has(e.id) && e.custom)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (customs.length) {
      groups.push({ key: "custom", label: "Custom", items: customs });
      customs.forEach((e) => used.add(e.id));
    }

    // 4) Other / uncategorized
    const others = candidates
      .filter((e) => !used.has(e.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (others.length) {
      groups.push({ key: "other", label: "Other", items: others });
    }

    return groups;
  }, [candidates]);

  const trimmedQuery = query.trim();
  const nameAlreadyExists = useMemo(() => {
    if (!trimmedQuery) return false;
    const q = trimmedQuery.toLowerCase();
    return allExercises.some((e) => e.name.toLowerCase() === q);
  }, [allExercises, trimmedQuery]);

  // Global-library candidates: catalog rows whose name isn't already in the user's personal exercises.
  const libraryCandidates = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return [] as LibraryEx[];
    const haveNames = new Set(allExercises.map((e) => e.name.toLowerCase()));
    return globalLibrary
      .filter((ex) => !haveNames.has(ex.name.toLowerCase()))
      .filter((ex) => ex.name.toLowerCase().includes(q) || (ex.muscleGroup ?? "").toLowerCase().includes(q) || (ex.equipment ?? "").toLowerCase().includes(q))
      .slice(0, 50);
  }, [globalLibrary, allExercises, trimmedQuery]);

  // Import a single global-library entry into the user's exercises and add it to the session.
  const importFromLibrary = useMutation({
    mutationFn: async (lib: LibraryEx) => {
      const muscleMap: Record<string, string> = {
        biceps: "arms", triceps: "arms", forearms: "arms",
        quads: "legs", hamstrings: "legs", glutes: "legs", hip_flexors: "legs",
        traps: "back", neck: "shoulders",
        full_body: "full_body", cardio: "cardio",
      };
      const mg = muscleMap[lib.muscleGroup] ?? lib.muscleGroup;
      const category = ["compound","isolation","accessory"].includes(lib.category) ? lib.category : "accessory";
      const payload: any = {
        name: lib.name,
        category,
        muscleGroup: mg,
        equipment: lib.equipment,
        dayTemplate: null,
        prescribedSets: 3,
        prescribedRepsLow: 8,
        prescribedRepsHigh: 12,
        prescribedRpeLow: 7,
        prescribedRpeHigh: 8,
        progressionLb: 5,
        startingLoadLb: null,
        restSeconds: 90,
        isMainLift: false,
        notes: null,
        custom: true,
        archived: false,
        sortOrder: 9999,
        preferredUnit: null,
      };
      const res = await apiRequest("POST", "/api/exercises", payload);
      return res.json();
    },
    onSuccess: (created: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      if (created?.id) onAdd(created.id);
      toast({
        title: created?._existed ? "Already in your program" : "Added from library",
        description: created?.name,
      });
      setQuery("");
    },
    onError: (e: any) => toast({ title: "Import failed", description: e?.message, variant: "destructive" }),
  });

  const createCustom = useMutation({
    mutationFn: async () => {
      const repsLow = parseInt(customRepsLow) || 8;
      const repsHighRaw = parseInt(customRepsHigh);
      const repsHigh = Number.isFinite(repsHighRaw) && repsHighRaw >= repsLow ? repsHighRaw : repsLow;
      const sets = Math.max(1, parseInt(customSets) || 3);
      const payload: any = {
        name: trimmedQuery,
        category: "accessory",
        muscleGroup: customMuscle === "none" ? null : customMuscle,
        equipment: customEquip === "none" ? null : customEquip,
        dayTemplate: null,
        prescribedSets: sets,
        prescribedRepsLow: repsLow,
        prescribedRepsHigh: repsHigh,
        prescribedRpeLow: 7,
        prescribedRpeHigh: 8,
        progressionLb: 5,
        startingLoadLb: null,
        restSeconds: 90,
        isMainLift: false,
        notes: null,
        custom: true,
        archived: false,
        sortOrder: 9999,
        preferredUnit: null,
      };
      const res = await apiRequest("POST", "/api/exercises", payload);
      return res.json();
    },
    onSuccess: (created: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      if (created?.id) onAdd(created.id);
      toast({ title: "Custom exercise created", description: created?.name });
      setQuery("");
      setShowAdvanced(false);
      setCustomMuscle("none");
      setCustomEquip("none");
      setCustomSets("3");
      setCustomRepsLow("8");
      setCustomRepsHigh("12");
    },
    onError: (e: any) => toast({ title: "Create failed", description: e.message, variant: "destructive" }),
  });

  if (!open) {
    return (
      <button
        data-testid={`button-show-add-exercise-${prefix}root`}
        onClick={() => setOpen(true)}
        className="w-full text-left p-3 rounded-md border border-dashed border-border text-sm text-muted-foreground hover:text-foreground hover:border-foreground/40 flex items-center gap-2"
      >
        <Plus className="w-4 h-4" /> {label}
      </button>
    );
  }

  return (
    <div className="p-3 rounded-md border border-border bg-muted/20 space-y-2">
      <div className="flex items-center gap-2">
        <Search className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        <Input
          data-testid={`input-add-exercise-search-${prefix}root`}
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search library or type a new exercise name…"
          className="h-8 text-sm"
          onKeyDown={(e) => {
            if (e.key === "Enter" && trimmedQuery && !nameAlreadyExists && candidates.length === 0 && !createCustom.isPending) {
              createCustom.mutate();
            }
          }}
        />
        <button
          data-testid={`button-close-add-exercise-${prefix}root`}
          onClick={() => { setOpen(false); setQuery(""); setShowAdvanced(false); }}
          className="text-muted-foreground hover:text-foreground p-1"
          aria-label="Close"
        >
          <XIcon className="w-4 h-4" />
        </button>
      </div>
      <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1">
        <span data-testid="add-exercise-count">
          {candidates.length} in your program
          {libraryCandidates.length > 0 && <> · +{libraryCandidates.length} in global library</>}
          {(candidates.length + libraryCandidates.length) > 8 ? " · scroll for more" : ""}
        </span>
        <span className="opacity-60">{currentIds.length} already in session</span>
      </div>
      <div className="max-h-[28rem] min-h-[12rem] overflow-y-auto space-y-2 pr-1 border border-border/40 rounded bg-background/30">
        {candidates.length === 0 && libraryCandidates.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2 px-1">
            {trimmedQuery ? "No matches in your program or the global library. Create a custom exercise below." : "Start typing to search…"}
          </p>
        ) : (
          groupedCandidates.map((group) => (
            <div key={group.key} data-testid={`group-${prefix}${group.key}`} className="space-y-0.5">
              <div className="sticky top-0 z-10 bg-muted/20 backdrop-blur-sm flex items-center gap-2 px-1 py-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</span>
                <span className="text-[10px] text-muted-foreground/60">({group.items.length})</span>
                <div className="flex-1 h-px bg-border/40" />
              </div>
              {group.items.map((e) => (
                <button
                  key={e.id}
                  data-testid={`button-add-exercise-${prefix}${e.id}`}
                  onClick={() => { onAdd(e.id); setQuery(""); }}
                  className="w-full text-left px-2 py-1.5 rounded text-sm hover-elevate flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="truncate">{e.name}</span>
                    {e.isMainLift && <Badge variant="secondary" className="text-[10px] h-4">main</Badge>}
                    {e.custom && <Badge variant="outline" className="text-[10px] h-4">custom</Badge>}
                  </span>
                  <span className="text-xs text-muted-foreground flex-shrink-0">
                    {e.muscleGroup ?? "\u2014"} · {e.prescribedSets ?? 3}×{repsText(e.prescribedRepsLow, e.prescribedRepsHigh)}
                    {(e as any).baselinePrescribedSets != null && (e as any).baselinePrescribedSets !== e.prescribedSets && (
                      <span className="text-muted-foreground/60"> (base {(e as any).baselinePrescribedSets})</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ))
        )}
        {libraryCandidates.length > 0 && (
          <div data-testid={`group-${prefix}library`} className="space-y-0.5">
            <div className="sticky top-0 z-10 bg-muted/20 backdrop-blur-sm flex items-center gap-2 px-1 py-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">From global library</span>
              <span className="text-[10px] text-muted-foreground/60">({libraryCandidates.length})</span>
              <div className="flex-1 h-px bg-border/40" />
            </div>
            {libraryCandidates.map((lib) => (
              <button
                key={`lib-${lib.name}`}
                data-testid={`button-add-library-${prefix}${lib.name.replace(/[^a-z0-9]+/gi, "-")}`}
                onClick={() => importFromLibrary.mutate(lib)}
                disabled={importFromLibrary.isPending}
                className="w-full text-left px-2 py-1.5 rounded text-sm hover-elevate flex items-center justify-between gap-2 disabled:opacity-50"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Plus className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                  <span className="truncate">{lib.name}</span>
                  <Badge variant="outline" className="text-[10px] h-4">library</Badge>
                </span>
                <span className="text-xs text-muted-foreground flex-shrink-0">
                  {lib.muscleGroup} · {lib.equipment}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Create custom exercise footer */}
      <div className="pt-2 border-t border-border/50 space-y-2">
        {!trimmedQuery ? (
          <p className="text-[11px] text-muted-foreground italic px-1">Tip: type a name above and create a custom exercise if it's not in the library.</p>
        ) : nameAlreadyExists ? (
          <p className="text-[11px] text-amber-500/90 px-1">"{trimmedQuery}" already exists in the library — pick it from the list above.</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Button
                data-testid={`button-create-custom-exercise-${prefix}root`}
                size="sm"
                className="flex-1"
                onClick={() => createCustom.mutate()}
                disabled={createCustom.isPending}
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                {createCustom.isPending ? "Creating…" : `Create custom exercise: "${trimmedQuery}"`}
              </Button>
              <Button
                data-testid={`button-toggle-custom-advanced-${prefix}root`}
                size="sm"
                variant="ghost"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="text-xs"
              >
                {showAdvanced ? "Hide details" : "Details"}
              </Button>
            </div>
            {showAdvanced && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2 p-2 rounded-md bg-muted/30 border border-border/50">
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Muscle</Label>
                  <Select value={customMuscle} onValueChange={setCustomMuscle}>
                    <SelectTrigger data-testid={`select-custom-muscle-${prefix}root`} className="h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      <SelectItem value="chest">chest</SelectItem>
                      <SelectItem value="back">back</SelectItem>
                      <SelectItem value="legs">legs</SelectItem>
                      <SelectItem value="shoulders">shoulders</SelectItem>
                      <SelectItem value="arms">arms</SelectItem>
                      <SelectItem value="abs">abs</SelectItem>
                      <SelectItem value="calves">calves</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Equipment</Label>
                  <Select value={customEquip} onValueChange={setCustomEquip}>
                    <SelectTrigger data-testid={`select-custom-equipment-${prefix}root`} className="h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      <SelectItem value="barbell">barbell</SelectItem>
                      <SelectItem value="dumbbell">dumbbell</SelectItem>
                      <SelectItem value="cable">cable</SelectItem>
                      <SelectItem value="machine">machine</SelectItem>
                      <SelectItem value="bodyweight">bodyweight</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Sets</Label>
                  <Input data-testid={`input-custom-sets-${prefix}root`} type="number" min={1} value={customSets} onChange={(e) => setCustomSets(e.target.value)} className="h-7 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Reps low</Label>
                  <Input data-testid={`input-custom-reps-low-${prefix}root`} type="number" min={1} value={customRepsLow} onChange={(e) => setCustomRepsLow(e.target.value)} className="h-7 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Reps high</Label>
                  <Input data-testid={`input-custom-reps-high-${prefix}root`} type="number" min={1} value={customRepsHigh} onChange={(e) => setCustomRepsHigh(e.target.value)} className="h-7 text-xs" />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Session detail — list of exercises with set rows
// ============================================================
function SessionDetail({
  sessionId, exercises, unit, onDelete, onCloseLocal, onDiscardEmpty,
}: {
  sessionId: number;
  exercises: Exercise[];
  unit: "lb" | "kg";
  /** Full delete with parent's confirmation dialog (trash icon button). */
  onDelete: () => void;
  /**
   * Local hide only — the Close button's logic decides whether to first PATCH
   * completed=true server-side (so the session syncs as done across all
   * devices) before calling this to clear the local view.
   */
  onCloseLocal: () => void;
  /** Direct delete (no second confirm) — used when the user confirms
   *  discarding an empty session via the Close button. */
  onDiscardEmpty: () => void;
}) {
  const { toast } = useToast();
  const { data: session } = useQuery<WorkoutSession & { sets: SetLog[] }>({
    queryKey: [`/api/workout-sessions/${sessionId}`],
  });

  // Parse the session's pinned exercise list, if any. When present (even if empty),
  // it fully overrides the day-template filter — user has explicitly customized.
  const pinnedExerciseIds = useMemo<number[] | null>(() => {
    if (!session?.exerciseIdsJson) return null;
    try {
      const arr = JSON.parse(session.exerciseIdsJson);
      return Array.isArray(arr) ? arr.filter((x) => typeof x === "number") : null;
    } catch { return null; }
  }, [session]);

  // Parse the session's prescription snapshot (carried over from the template that created it).
  // Shape: { [exerciseId]: { sets: [{ setNumber, weightLb, reps, rpe }], snapshotDate } }
  const prescriptions = useMemo<Record<string, { sets: Array<{ setNumber: number; weightLb: number | null; reps: number | null; rpe: number | null }>; snapshotDate: string | null }>>(() => {
    if (!session?.prescriptionsJson) return {};
    try {
      const obj = JSON.parse(session.prescriptionsJson);
      return obj && typeof obj === "object" ? obj : {};
    } catch { return {}; }
  }, [session]);

  const dayExercises = useMemo(() => {
    if (!session) return [];
    const loggedIds = new Set(session.sets?.map(s => s.exerciseId) ?? []);
    if (pinnedExerciseIds != null) {
      // Use the pinned list verbatim (in order), plus any logged-but-not-pinned exercises
      // as orphan blocks so logs stay visible.
      const byId = new Map(exercises.map(e => [e.id, e]));
      const pinned = pinnedExerciseIds.map(id => byId.get(id)).filter((e): e is Exercise => !!e);
      const pinnedSet = new Set(pinned.map(e => e.id));
      const orphans = exercises.filter(e => loggedIds.has(e.id) && !pinnedSet.has(e.id));
      return [...pinned, ...orphans];
    }
    // Legacy/default behavior: derive from day template + any logged extras
    const dayEx = exercises.filter(e => e.dayTemplate === session.dayTemplate);
    const extras = exercises.filter(e => loggedIds.has(e.id) && e.dayTemplate !== session.dayTemplate);
    return [...dayEx, ...extras].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [exercises, session, pinnedExerciseIds]);

  // Explicit completed-state mutation. The argument is the desired final
  // state (true = mark done, false = re-open as in progress). Previously
  // this read !session.completed inside mutationFn, which races with stale
  // cache during rapid toggle sequences (Mark done -> Undo -> Close could
  // leave the server in the wrong state because the cache hadn't refetched
  // between clicks). Making the target explicit eliminates the race.
  const markCompleted = useMutation({
    mutationFn: async (target: boolean) => {
      const res = await apiRequest("PATCH", `/api/workout-sessions/${sessionId}`, { completed: target });
      return res.json();
    },
    onSuccess: (data) => {
      // Optimistically write the server response into the cache so any
      // immediately-following reads (e.g. the Close button branching on
      // session.completed) see the post-mutation state right away.
      queryClient.setQueryData([`/api/workout-sessions/${sessionId}`], (prev: any) => ({
        ...prev,
        ...data,
      }));
      queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/workout-sessions"] });
    },
  });

  const updateSessionNotes = useMutation({
    mutationFn: async (patch: Partial<WorkoutSession>) => {
      const problem = rangeProblem("session", patch);
      if (problem) throw new Error(problem);
      const res = await apiRequest("PATCH", `/api/workout-sessions/${sessionId}`, patch);
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] }),
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });

  // Snapshot the *current* exercise list (default day-template list or the pinned one)
  // and persist it, then return the new ordered ids array for further mutation.
  const snapshotExerciseIds = (): number[] => dayExercises.map((e) => e.id);

  const setSessionExerciseIds = useMutation({
    mutationFn: async (ids: number[]) => {
      const res = await apiRequest("PATCH", `/api/workout-sessions/${sessionId}`, {
        exerciseIdsJson: JSON.stringify(ids),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] }),
  });

  const addExerciseToSession = (id: number) => {
    const cur = pinnedExerciseIds ?? snapshotExerciseIds();
    if (cur.includes(id)) return;
    setSessionExerciseIds.mutate([...cur, id]);
  };

  const removeExerciseFromSession = async (id: number) => {
    // Delete any set logs for this exercise in this session first, then prune the
    // exercise from the pinned list. Without removing the sets, the orphan rule in
    // dayExercises would silently re-add the exercise on the next render.
    const setsToRemove = (session?.sets ?? []).filter((s) => s.exerciseId === id);
    for (const s of setsToRemove) {
      try { await apiRequest("DELETE", `/api/set-logs/${s.id}`); } catch {
        queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
        toast({ title: "Exercise not removed", description: "Some of its sets could not be deleted. Try again.", variant: "destructive" });
        return;
      }
    }
    if (setsToRemove.length > 0) {
      queryClient.invalidateQueries({ queryKey: ["/api/set-logs"] });
      refreshExerciseStats();
    }
    // Always derive from the currently visible list (dayExercises), which may include
    // orphan blocks (logged-but-not-pinned exercises). Without snapshotting from the
    // visible list, removing an orphan would be a no-op against pinnedExerciseIds.
    const cur = snapshotExerciseIds();
    setSessionExerciseIds.mutate(cur.filter((x) => x !== id), {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
        toast({ title: "Exercise removed", description: setsToRemove.length > 0 ? `Removed ${setsToRemove.length} logged set(s) along with it.` : undefined });
      },
    });
  };

  if (!session) return null;

  return (
    <Card>
      {/* Stacks on a phone: side by side, the five buttons squeezed the title, timer and
          estimate into a column a few characters wide and pushed the page sideways. */}
      <CardHeader className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">
            {session.date} · {session.dayTemplate ?? <span className="italic">Blank</span>}
            {session.phase && <span className="text-muted-foreground font-normal ml-2">· {session.phase}</span>}
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            {dayExercises.length} {dayExercises.length === 1 ? "exercise" : "exercises"}
            {pinnedExerciseIds != null && <span className="ml-1">· customized</span>}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <WorkoutTimer createdAt={session.createdAt} completed={!!session.completed} />
            <WorkoutEstimate exercises={dayExercises} sets={session.sets ?? []} completed={!!session.completed} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-testid="button-collapse-all"
            variant="outline"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("session-set-expanded", { detail: { sessionId, expanded: false } }))}
            title="Collapse all exercises"
          >
            <ChevronsDownUp className="w-4 h-4 mr-1" />
            Collapse all
          </Button>
          <Button
            data-testid="button-expand-all"
            variant="outline"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("session-set-expanded", { detail: { sessionId, expanded: true } }))}
            title="Expand all exercises"
          >
            <ChevronsUpDown className="w-4 h-4 mr-1" />
            Expand all
          </Button>
          <Button
            data-testid="button-toggle-complete"
            variant={session.completed ? "default" : "outline"}
            size="sm"
            onClick={() => markCompleted.mutate(!session.completed)}
          >
            {session.completed ? <><Check className="w-4 h-4 mr-1" />Done</> : "Mark done"}
          </Button>
          <Button
            data-testid="button-close-session"
            variant="outline"
            size="sm"
            disabled={markCompleted.isPending}
            onClick={() => {
              const hasLogs = (session.sets?.length ?? 0) > 0;

              // Already complete — just clear any transient local view state.
              // The server already shows completed=true everywhere.
              if (session.completed) {
                onCloseLocal();
                return;
              }

              // Empty in-progress session — almost always an accidental Start tap.
              // Offer to discard so it doesn't litter the history. Discard is
              // also cross-device: deleteSession.mutate fires server-side.
              if (!hasLogs) {
                const proceed = window.confirm(
                  "This session has no logged sets. Discard it? (Cancel = keep it open.)",
                );
                if (proceed) onDiscardEmpty();
                return;
              }

              // In-progress with logged sets. Close = end this workout
              // EVERYWHERE. Explicit target=true (no cache read), so the
              // result is deterministic regardless of any rapid Done/Undo
              // sequence that preceded this click. Other devices drop the
              // active card on next refetch (≤15s, or immediately on focus).
              if (
                window.confirm(
                  "End this workout and mark it complete on all devices?",
                )
              ) {
                markCompleted.mutate(true, {
                  onSuccess: () => onCloseLocal(),
                });
              }
            }}
            title={session.completed
              ? "Hide the completed session card."
              : "End this workout and mark it complete on every device."}
          >
            <XIcon className="w-4 h-4 mr-1" />
            Close
          </Button>
          <Button data-testid="button-delete-session" variant="ghost" size="sm" onClick={onDelete} title="Delete this session permanently">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {dayExercises.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {pinnedExerciseIds != null
              ? "No exercises in this session yet. Add some below."
              : `No exercises for ${session.dayTemplate}. Check the exercise catalog.`}
          </p>
        )}
        {dayExercises.map((ex) => isCardioExercise(ex) ? (
          // Cardio is time, speed and incline, not sets of weight x reps.
          <CardioBlock
            key={ex.id}
            exercise={ex}
            sessionId={sessionId}
            existingSets={(session.sets ?? []).filter(s => s.exerciseId === ex.id)}
            onRemove={() => removeExerciseFromSession(ex.id)}
            hasLoggedSets={(session.sets ?? []).some(s => s.exerciseId === ex.id)}
            onLogged={refreshExerciseStats}
          />
        ) : (
          <ExerciseBlock
            key={ex.id}
            exercise={ex}
            sessionId={sessionId}
            unit={unit}
            existingSets={(session.sets ?? []).filter(s => s.exerciseId === ex.id)}
            onRemove={() => removeExerciseFromSession(ex.id)}
            hasLoggedSets={(session.sets ?? []).some(s => s.exerciseId === ex.id)}
            prescription={prescriptions[String(ex.id)]}
          />
        ))}

        {/* Add-exercise row */}
        <AddExerciseRow
          allExercises={exercises}
          currentIds={dayExercises.map((e) => e.id)}
          onAdd={addExerciseToSession}
        />

        {/* Session-level fields */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-3 border-t border-border">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Bodyweight ({unit})</Label>
            {(() => {
              const shown = session.bodyweightLb != null ? (unit === "lb" ? session.bodyweightLb : lbToKg(session.bodyweightLb)).toFixed(1) : "";
              return (
                <Input
                  // Re-made when the unit or saved value changes, so the box always shows the
                  // saved weight in the current unit (never old digits under a new label).
                  key={`bw-${unit}-${session.bodyweightLb ?? ""}`}
                  data-testid="input-bw"
                  type="number" step="0.1"
                  defaultValue={shown}
                  onBlur={(e) => {
                    // Untouched box: don't re-save the rounded copy of what is already stored.
                    if (e.target.value === shown) return;
                    const v = parseDisplayWeight(e.target.value, unit);
                    updateSessionNotes.mutate({ bodyweightLb: v });
                  }}
                />
              );
            })()}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Duration (min)</Label>
            <Input
              data-testid="input-duration"
              type="number"
              defaultValue={session.durationMin ?? ""}
              onBlur={(e) => updateSessionNotes.mutate({ durationMin: wholeOrNull(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Caffeine (mg)</Label>
            <Input
              data-testid="input-caffeine"
              type="number"
              defaultValue={session.preworkoutCaffeineMg ?? ""}
              onBlur={(e) => updateSessionNotes.mutate({ preworkoutCaffeineMg: wholeOrNull(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Energy (1-10)</Label>
            <Input
              data-testid="input-energy"
              type="number" min="1" max="10"
              defaultValue={session.energy ?? ""}
              onBlur={(e) => updateSessionNotes.mutate({ energy: wholeOrNull(e.target.value) })}
            />
          </div>
          <div className="md:col-span-4 space-y-1.5">
            <Label className="text-xs text-muted-foreground">Session notes</Label>
            <Input
              data-testid="input-session-notes"
              defaultValue={session.notes ?? ""}
              onBlur={(e) => updateSessionNotes.mutate({ notes: e.target.value })}
              placeholder="Overall feel, sleep, anything unusual..."
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================
// Exercise block — sets table + add set + suggestion
// ============================================================
type Prescription = {
  sets: Array<{ setNumber: number; weightLb: number | null; reps: number | null; rpe: number | null }>;
  snapshotDate: string | null;
};

function ExerciseBlock({
  exercise, sessionId, unit: globalUnit, existingSets, onRemove, hasLoggedSets, prescription,
}: {
  exercise: Exercise;
  sessionId: number;
  unit: "lb" | "kg";
  existingSets: SetLog[];
  onRemove?: () => void;
  hasLoggedSets?: boolean;
  prescription?: Prescription;
}) {
  const [expanded, setExpanded] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const { toast } = useToast();

  // Listen for session-wide collapse/expand-all events from SessionDetail header buttons.
  // The event carries { sessionId, expanded } so each block can react only to its own session.
  useEffect(() => {
    const handler = (e: Event) => {
      const ce = e as CustomEvent<{ sessionId: number; expanded: boolean }>;
      if (ce.detail?.sessionId === sessionId) setExpanded(!!ce.detail.expanded);
    };
    window.addEventListener("session-set-expanded", handler);
    return () => window.removeEventListener("session-set-expanded", handler);
  }, [sessionId]);

  // Per-exercise unit overrides global if set
  const unit: "lb" | "kg" = ((exercise as any).preferredUnit as "lb" | "kg" | null) ?? globalUnit;

  const updateExerciseUnit = useMutation({
    mutationFn: async (newUnit: "lb" | "kg" | null) => {
      const res = await apiRequest("PATCH", `/api/exercises/${exercise.id}`, { preferredUnit: newUnit });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/exercises"] }),
  });

  // Rest after a working set: the tracker's Main lifts or Accessories timer,
  // unless this exercise has its own rest set by hand (shared/restTimers.ts).
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const restSec = effectiveRestSeconds(exercise, settings);
  const ownRest = hasCustomRest(exercise);
  const timerName = restKind(exercise) === "main" ? "Main lifts" : "Accessories";
  const timerSec = restTimerSeconds(restKind(exercise), settings);

  // Give this exercise its own rest (a number of seconds, 0 = no timer), or
  // hand it back to its timer (null). Saved on the exercise, so it applies in every session.
  const updateExerciseRest = useMutation({
    mutationFn: async (newRestSeconds: number | null) => {
      const res = await apiRequest("PATCH", `/api/exercises/${exercise.id}`,
        newRestSeconds == null ? { restCustom: false } : { restSeconds: newRestSeconds, restCustom: true });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      toast({ title: "Rest period updated" });
    },
    onError: (e: any) => toast({ title: "Failed to update rest", description: e.message, variant: "destructive" }),
  });

  // Local draft state for the rest editor (in minutes:seconds string form for the input field).
  const formatRest = (sec: number | null | undefined): string => {
    if (sec === 0) return "0s";
    if (sec == null || sec < 0) return "";
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m === 0) return `${s}s`;
    if (s === 0) return `${m}m`;
    return `${m}m ${s}s`;
  };
  // Parse strings like "3m", "3m 30s", "90s", "180", "2:30" -> seconds (or null if blank/invalid)
  const parseRest = (input: string): number | null => {
    const t = input.trim().toLowerCase();
    if (!t) return null;
    // mm:ss format
    if (/^\d+:\d{1,2}$/.test(t)) {
      const [m, s] = t.split(":").map((x) => parseInt(x, 10));
      return m * 60 + s;
    }
    // bare seconds (treat plain integer as seconds)
    if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t));
    // "3m", "3m 30s", "45s"
    const mMatch = t.match(/(\d+)\s*m/);
    const sMatch = t.match(/(\d+)\s*s/);
    const m = mMatch ? parseInt(mMatch[1], 10) : 0;
    const s = sMatch ? parseInt(sMatch[1], 10) : 0;
    if (m === 0 && s === 0) return null;
    return m * 60 + s;
  };
  const [restDraft, setRestDraft] = useState(formatRest(restSec));
  const [editingRest, setEditingRest] = useState(false);
  // Re-sync the draft when the rest changes from elsewhere (the timers at the top, another device)
  useEffect(() => { setRestDraft(formatRest(restSec)); }, [restSec]);

  const { data: suggestion } = useQuery<{
    suggestedWeightLb: number | null;
    rationale: string;
    action?: "add" | "hold" | "reduce" | "deload";
    lastSessionSummary: {
      date: string;
      topWeight: number;
      sets: Array<{ weight: number; reps: number; rpe: number | null; failed: boolean; e1rm: number }>;
      repsAvg: number;
      repsMin: number;
      rpeAvg: number | null;
      topE1RM: number;
      consecMisses: number;
      prescribedRepRange: [number, number];
      targetRpeRange: [number, number];
      phaseType: string | null;
    } | null;
  }>({
    queryKey: [`/api/exercises/${exercise.id}/suggest?session=${sessionId}`],
    enabled: expanded,
  });

  const { data: history = [] } = useQuery<Array<SetLog & { sessionDate: string }>>({
    queryKey: [`/api/exercises/${exercise.id}/history`],
    enabled: expanded,
  });

  const sets = useMemo(() =>
    [...existingSets].sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0)),
    [existingSets]
  );

  // Determine next set number
  const nextSetNumber = (sets[sets.length - 1]?.setNumber ?? 0) + 1;
  const prescribedSetCount = exercise.prescribedSets ?? 3;
  const remainingPrescribed = Math.max(0, prescribedSetCount - sets.filter(s => !s.isWarmup).length);

  // Add set form state — defaults seeded from suggestion
  const suggestedDisplay = prefillWeight(suggestion?.suggestedWeightLb, unit, exercise.equipment);

  // The weight box. The text is in the exercise's current unit; these remember what
  // it stands for so a unit switch converts it instead of re-reading the same digits
  // in the new unit (135 lb must never turn into 135 kg):
  //   draftSeedLb  — box holds a prefill (prescription / suggestion): re-snap it for the new unit.
  //   draftExactLb — box holds a typed weight converted by a switch: save this, not the rounded text.
  const [draftWeight, setDraftWeightText] = useState("");
  const [draftSeedLb, setDraftSeedLb] = useState<number | null>(null);
  const [draftExactLb, setDraftExactLb] = useState<number | null>(null);
  const [draftUnit, setDraftUnit] = useState(unit);
  const setDraftWeight = (text: string) => {       // the user typing
    setDraftSeedLb(null); setDraftExactLb(null); setDraftWeightText(text);
  };
  // Set just before a "keep the numbers" unit change: a typed weight then stays
  // as typed and is read in the new unit, instead of being converted.
  const keepNumberRef = useRef(false);
  if (draftUnit !== unit) {                         // unit switched (main switch or this exercise's own)
    setDraftUnit(unit);
    const keepNumber = keepNumberRef.current;
    keepNumberRef.current = false;
    if (draftWeight) {
      if (keepNumber && draftSeedLb == null) {
        setDraftExactLb(null);                       // "100" stays "100", now in the new unit
      } else if (draftSeedLb != null) {
        setDraftWeightText(prefillWeight(draftSeedLb, unit, exercise.equipment));
      } else {
        const c = convertDraftWeight(draftWeight, draftUnit, unit, draftExactLb);
        setDraftWeightText(c.text); setDraftExactLb(c.lb);
      }
    }
  }
  // The weight the box stands for, in lb (what gets saved).
  const draftLb = draftExactLb ?? parseDisplayWeight(draftWeight, unit);
  const [draftReps, setDraftReps] = useState("");
  const [draftRpe, setDraftRpe] = useState("");
  const [draftFailed, setDraftFailed] = useState(false);
  const [draftWarmup, setDraftWarmup] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editingNoteValue, setEditingNoteValue] = useState("");

  // Find the matching prescription set for the upcoming set number.
  // Prefer exact setNumber match; otherwise the closest lower-numbered set; otherwise the first.
  const prescribedNext = useMemo(() => {
    if (!prescription || !prescription.sets || prescription.sets.length === 0) return null;
    const sorted = [...prescription.sets].sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0));
    const exact = sorted.find((s) => s.setNumber === nextSetNumber);
    if (exact) return exact;
    const lower = [...sorted].reverse().find((s) => (s.setNumber ?? 0) <= nextSetNumber);
    return lower ?? sorted[sorted.length - 1] ?? sorted[0];
  }, [prescription, nextSetNumber]);

  // Display the prescribed weight for the next set in the user's unit.
  const prescribedWeightDisplay = useMemo(
    () => prefillWeight(prescribedNext?.weightLb, unit, exercise.equipment),
    [prescribedNext, unit, exercise.equipment],
  );

  // Pre-fill draft weight: prescription takes priority over computed suggestion when set.
  // Only seeds when the user hasn't typed anything yet for the current draft.
  useEffect(() => {
    if (draftWeight) return;
    const seedLb = prescribedWeightDisplay ? prescribedNext?.weightLb : suggestedDisplay ? suggestion?.suggestedWeightLb : null;
    if (seedLb == null) return;
    setDraftWeightText(prescribedWeightDisplay || suggestedDisplay);
    setDraftSeedLb(seedLb); setDraftExactLb(null);
  }, [suggestedDisplay, prescribedWeightDisplay]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-fill reps from prescription if user hasn't entered any yet.
  useEffect(() => {
    if (prescribedNext?.reps != null && !draftReps) setDraftReps(String(prescribedNext.reps));
  }, [prescribedNext]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-fill RPE from prescription if user hasn't entered any yet.
  useEffect(() => {
    if (prescribedNext?.rpe != null && !draftRpe) setDraftRpe(String(prescribedNext.rpe));
  }, [prescribedNext]); // eslint-disable-line react-hooks/exhaustive-deps

  const addSet = useMutation({
    mutationFn: async () => {
      const weightLb = draftLb;
      const num = (s: string) => (s.trim() === "" ? null : Number(s));
      const reps = num(draftReps);
      const rpe = num(draftRpe);
      const problem = rangeProblem("set", { weightLb, reps, rpe });
      if (problem) throw new Error(problem);
      const res = await apiRequest("POST", "/api/set-logs", {
        sessionId, exerciseId: exercise.id,
        setNumber: nextSetNumber,
        weightLb, reps, rpe,
        isWarmup: draftWarmup,
        isWorking: !draftWarmup,
        failed: draftFailed,
        notes: draftNote.trim() || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/set-logs"] });
      refreshExerciseStats();
      setDraftReps(""); setDraftRpe(""); setDraftFailed(false); setDraftWarmup(false); setDraftNote("");
      // Start the rest timer after a working set (0 = this exercise's timer is off)
      if (!draftWarmup && restSec > 0) {
        window.dispatchEvent(new CustomEvent("start-rest-timer", { detail: { seconds: restSec, exerciseName: exercise.name } }));
      }
      // Keep weight populated for the next set — most sets at same weight
    },
    onError: (e: any) => toast({ title: "Set not logged", description: e.message, variant: "destructive" }),
  });

  // "I typed these in the other unit": keep every number, change the unit
  // (100 lb becomes 100 kg). This session's sets of this exercise only.
  const otherUnit: "lb" | "kg" = unit === "lb" ? "kg" : "lb";
  const relabelUnit = useMutation({
    mutationFn: async () => {
      keepNumberRef.current = true;
      const res = await apiRequest("POST", `/api/workout-sessions/${sessionId}/relabel-unit`, { exerciseId: exercise.id, from: unit, to: otherUnit });
      return res.json() as Promise<{ sets: number; unit: "lb" | "kg" }>;
    },
    onSuccess: (done) => {
      queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/set-logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      refreshExerciseStats();
      toast({
        title: `${exercise.name} is now in ${done.unit}`,
        description: done.sets > 0 ? `${done.sets} ${done.sets === 1 ? "set" : "sets"} kept the same ${done.sets === 1 ? "number" : "numbers"}, now in ${done.unit}.` : "Numbers you type now are read in that unit.",
      });
    },
    onError: (e: any) => {
      keepNumberRef.current = false;
      toast({ title: "Unit not changed", description: e.message, variant: "destructive" });
    },
  });
  const confirmRelabelUnit = () => {
    const weighted = sets.filter((s) => s.weightLb != null);
    if (weighted.length > 0) {
      const example = displayWeight(weighted[0].weightLb, unit);
      const ok = window.confirm(
        `Change ${weighted.length === 1 ? "the set" : `all ${weighted.length} sets`} of ${exercise.name} in this session from ${unit} to ${otherUnit}, keeping the numbers?\n\n` +
        `${example} ${unit} becomes ${example} ${otherUnit}. Nothing is converted. Earlier sessions are not changed.`,
      );
      if (!ok) return;
    }
    relabelUnit.mutate();
  };

  const deleteSet = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/set-logs/${id}`); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/set-logs"] });
      refreshExerciseStats();
    },
    onError: () => toast({ title: "Set not deleted", description: "Check your connection and try again.", variant: "destructive" }),
  });
  const confirmDeleteSet = (s: SetLog) => {
    const what = [s.weightLb != null ? `${displayWeight(s.weightLb, unit)} ${unit}` : null, s.reps != null ? `${s.reps} reps` : null].filter(Boolean).join(" × ");
    if (window.confirm(`Delete ${s.isWarmup ? "this warm-up set" : `set ${s.setNumber}`}${what ? ` (${what})` : ""}? This cannot be undone.`)) deleteSet.mutate(s.id);
  };

  const updateSetNote = useMutation({
    mutationFn: async ({ id, notes }: { id: number; notes: string | null }) => {
      const res = await apiRequest("PATCH", `/api/set-logs/${id}`, { notes });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/workout-sessions/${sessionId}`] });
      setEditingNoteId(null);
      setEditingNoteValue("");
    },
  });

  const plateMath = (lb: number | null) => {
    if (lb == null || exercise.equipment !== "barbell") return null;
    return plateMathFor(lb, unit, exercise.equipment);
  };

  // Derive "done" purely from server data: count completed working sets vs.
  // prescribed sets. A working set is one that's saved to the server with a
  // weight + reps (not a warmup, not marked failed). This makes the visual
  // state automatic and cross-device — finish your 3rd set on the phone,
  // the laptop's card turns green on next refetch.
  const workingSetsLogged = existingSets.filter(
    (s) => !s.isWarmup && (s.isWorking ?? true) && s.weightLb != null && s.reps != null,
  ).length;
  const prescribedSets = exercise.prescribedSets ?? 0;
  const isComplete = prescribedSets > 0 && workingSetsLogged >= prescribedSets;
  const isInProgress = workingSetsLogged > 0 && !isComplete;

  return (
    <div
      className={
        "rounded-lg border bg-card/50 transition-colors " +
        (isComplete
          ? "border-green-500/60 bg-green-500/5"
          : isInProgress
            ? "border-amber-500/40"
            : "border-border")
      }
      data-exercise-status={isComplete ? "done" : isInProgress ? "in-progress" : "pending"}
    >
      <div className="flex flex-wrap items-center justify-end">
        <button
          type="button"
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 text-left hover-elevate"
          onClick={() => setExpanded(!expanded)}
          data-testid={`button-toggle-${exercise.id}`}
        >
          {expanded ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
          {/* Status indicator: filled green check when done, amber dot when partial, hollow when pending */}
          <span
            className={
              "inline-flex items-center justify-center w-5 h-5 rounded-full flex-shrink-0 " +
              (isComplete
                ? "bg-green-500 text-white"
                : isInProgress
                  ? "border-2 border-amber-500 bg-amber-500/20"
                  : "border-2 border-muted-foreground/40")
            }
            aria-label={isComplete ? "Exercise complete" : isInProgress ? "In progress" : "Not started"}
          >
            {isComplete && <Check className="w-3.5 h-3.5" />}
          </span>
          <span
            className={
              "font-medium text-sm " +
              (isComplete ? "line-through decoration-green-500/60 text-muted-foreground" : "")
            }
          >
            {exercise.name}
          </span>
          {exercise.isMainLift && <Badge variant="default" className="text-[10px] h-4">main</Badge>}
          <span className="text-xs text-muted-foreground">
            <span className={isComplete ? "" : isInProgress ? "text-amber-600 dark:text-amber-400 font-medium" : ""}>
              {workingSetsLogged}/{prescribedSets || "—"}
            </span>
            {(exercise as any).baselinePrescribedSets != null && (exercise as any).baselinePrescribedSets !== prescribedSets && (
              <span className="text-muted-foreground/60"> (base {(exercise as any).baselinePrescribedSets})</span>
            )}
            {" · "}
            {repsText(exercise.prescribedRepsLow, exercise.prescribedRepsHigh)}
            {(exercise.muscleGroup ?? "").toLowerCase() === "cardio" ? " min" : ""}
            {exercise.prescribedRpeLow && ` · RPE ${exercise.prescribedRpeLow}${exercise.prescribedRpeLow !== exercise.prescribedRpeHigh ? `-${exercise.prescribedRpeHigh}` : ""}`}
          </span>
        </button>
        <div className="flex items-center gap-3 px-3 pb-2.5 sm:py-2.5">
          {/* Per-exercise unit selector */}
          <div className="flex items-center gap-0.5 rounded-md border border-border bg-background overflow-hidden text-[10px]">
            {(["auto", "lb", "kg"] as const).map((opt) => {
              const active = opt === "auto"
                ? (exercise as any).preferredUnit == null
                : (exercise as any).preferredUnit === opt;
              return (
                <button
                  type="button"
                  key={opt}
                  data-testid={`button-ex-unit-${exercise.id}-${opt}`}
                  onClick={() => {
                    updateExerciseUnit.mutate(opt === "auto" ? null : opt);
                  }}
                  className={`px-2 py-1 uppercase ${active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
                  title={opt === "auto" ? `Use global (${globalUnit})` : `Force ${opt.toUpperCase()}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {onRemove && (
            <button
                  type="button"
              data-testid={`button-remove-exercise-${exercise.id}`}
              onClick={() => {
                if (hasLoggedSets) {
                  const ok = window.confirm(
                    `Remove "${exercise.name}" from this session?\n\nThis also deletes the ${sets.length === 1 ? "set" : `${sets.length} sets`} you logged for it here. This cannot be undone.`,
                  );
                  if (!ok) return;
                }
                onRemove();
              }}
              className="text-muted-foreground hover:text-destructive p-1 -m-1"
              title="Remove from this session"
              aria-label="Remove exercise from session"
            >
              <XIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-3 pb-3 space-y-3 border-t border-border">
          {/* Suggestion */}
          {suggestion && (
            <div className="mt-3 p-2.5 rounded-md bg-muted/30 border border-border text-xs">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="font-medium">Suggested:</span>
                <span className="tabular-nums font-semibold text-base">
                  {suggestion.suggestedWeightLb != null
                    ? suggestion.suggestedWeightLb === 0 ? "bodyweight" : `${suggestedDisplay} ${unit}`
                    : "—"}
                </span>
                {plateMath(suggestion.suggestedWeightLb) && (
                  <span className="text-muted-foreground tabular-nums">[{plateMath(suggestion.suggestedWeightLb)}]</span>
                )}
              </div>
              {suggestion.action && (
                <span
                  className={`ml-1 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider font-medium ${
                    suggestion.action === "add"
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : suggestion.action === "hold"
                      ? "bg-slate-500/15 text-slate-300 border border-slate-500/30"
                      : suggestion.action === "reduce"
                      ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                      : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                  }`}
                >
                  {suggestion.action === "add"
                    ? "↑ Add"
                    : suggestion.action === "hold"
                    ? "→ Hold"
                    : suggestion.action === "reduce"
                    ? "↓ Reduce"
                    : "↓↓ Deload"}
                </span>
              )}
              <p className="text-muted-foreground mt-1">{textInUnit(suggestion.rationale, unit)}</p>
              {suggestion.lastSessionSummary && (
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    Last: <span className="text-foreground">{displayWeight(suggestion.lastSessionSummary.topWeight, unit)} {unit}</span>
                  </span>
                  <span>
                    Avg reps: <span className="text-foreground">{suggestion.lastSessionSummary.repsAvg}</span>
                    <span className="opacity-60"> of {repsText(suggestion.lastSessionSummary.prescribedRepRange[0], suggestion.lastSessionSummary.prescribedRepRange[1])}</span>
                  </span>
                  {suggestion.lastSessionSummary.rpeAvg != null && (
                    <span>
                      Avg RPE: <span className="text-foreground">{suggestion.lastSessionSummary.rpeAvg}</span>
                      <span className="opacity-60"> tgt {suggestion.lastSessionSummary.targetRpeRange[0]}-{suggestion.lastSessionSummary.targetRpeRange[1]}</span>
                    </span>
                  )}
                  {suggestion.lastSessionSummary.topE1RM > 0 && (
                    <span>
                      e1RM: <span className="text-foreground">{displayWeight(suggestion.lastSessionSummary.topE1RM, unit)} {unit}</span>
                    </span>
                  )}
                </div>
              )}
              {exercise.notes && <p className="text-muted-foreground mt-1 italic">{exercise.notes}</p>}
              {/* Rest period — inline editable. Click to edit; presets for quick swaps. */}
              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                <span className="text-muted-foreground">Rest:</span>
                {editingRest ? (
                  <>
                    <Input
                      data-testid={`input-rest-${exercise.id}`}
                      autoFocus
                      value={restDraft}
                      onChange={(e) => setRestDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          // Blur saves; doing it here as well would save twice.
                          (e.target as HTMLInputElement).blur();
                        }
                        if (e.key === "Escape") {
                          setRestDraft(formatRest(restSec));
                          setEditingRest(false);
                        }
                      }}
                      onBlur={() => {
                        // Blank hands the exercise back to its timer; an unchanged time changes nothing.
                        const parsed = parseRest(restDraft);
                        if (parsed == null ? ownRest : parsed !== restSec) updateExerciseRest.mutate(parsed);
                        setEditingRest(false);
                      }}
                      placeholder="3m, 90s, 2:30"
                      className="h-6 w-28 text-xs tabular-nums"
                    />
                    <span className="text-[10px] text-muted-foreground">Enter to save</span>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid={`button-edit-rest-${exercise.id}`}
                    onClick={() => { setRestDraft(formatRest(restSec)); setEditingRest(true); }}
                    className="font-medium text-foreground underline decoration-dotted decoration-muted-foreground hover:decoration-foreground"
                    title="Set a rest time for this exercise only"
                  >
                    {restSec > 0 ? formatRest(restSec) : "off"}
                  </button>
                )}
                {!editingRest && (ownRest ? (
                  <>
                    <span className="text-muted-foreground" data-testid={`rest-source-${exercise.id}`}>set for this exercise</span>
                    <button
                      type="button"
                      data-testid={`button-rest-use-timer-${exercise.id}`}
                      onClick={() => updateExerciseRest.mutate(null)}
                      className="text-primary hover:underline"
                    >
                      Use {timerName} timer ({formatRestClock(timerSec)})
                    </button>
                  </>
                ) : (
                  <span className="text-muted-foreground" data-testid={`rest-source-${exercise.id}`}>from the {timerName} timer</span>
                ))}
                {/* Preset chips */}
                <div className="flex gap-1 ml-1">
                  {[60, 90, 120, 180, 240, 300].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      data-testid={`button-rest-preset-${exercise.id}-${sec}`}
                      onClick={() => updateExerciseRest.mutate(sec)}
                      className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums border transition-colors ${
                        ownRest && restSec === sec
                          ? "bg-foreground text-background border-foreground"
                          : "border-border text-muted-foreground hover:text-foreground hover:border-foreground/50"
                      }`}
                      title={`Rest ${formatRest(sec)} for this exercise only`}
                    >
                      {formatRest(sec)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Template prescription: per-set scheme snapshotted when this template was saved.
              Pre-fills the Add-set form and displays a small table for reference. */}
          {prescription && prescription.sets && prescription.sets.length > 0 && (
            <div data-testid={`prescription-${exercise.id}`} className="p-2.5 rounded-md bg-primary/5 border border-primary/30 text-xs">
              <div className="flex items-center gap-2 mb-1.5">
                <Badge variant="default" className="text-[9px] h-4 px-1.5">Template</Badge>
                <span className="font-medium">Prescribed sets</span>
                {prescription.snapshotDate && (
                  <span className="text-muted-foreground">· from {prescription.snapshotDate}</span>
                )}
              </div>
              <table className="w-full tabular-nums">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-0.5 pr-2 w-10">Set</th>
                    <th className="pr-2">Weight ({unit})</th>
                    <th className="pr-2">Reps</th>
                    <th className="pr-2">RPE</th>
                  </tr>
                </thead>
                <tbody>
                  {[...prescription.sets].sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0)).map((p) => {
                    const isCurrent = p.setNumber === nextSetNumber;
                    const isDone = (p.setNumber ?? 0) < nextSetNumber;
                    return (
                      <tr key={p.setNumber} className={`border-t border-border/40 ${isCurrent ? "bg-primary/10 font-medium" : isDone ? "text-muted-foreground/60 line-through" : ""}`}>
                        <td className="py-1 pr-2">{p.setNumber}</td>
                        <td className="pr-2">{displayWeight(p.weightLb, unit)}{p.weightLb != null && <span className="ml-1 text-[10px] font-normal text-muted-foreground">{otherUnitWeight(p.weightLb, unit)}</span>}</td>
                        <td className="pr-2">{p.reps ?? "—"}</td>
                        <td className="pr-2 text-muted-foreground">{p.rpe ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Last session: weight/reps/RPE per set from the most recent session containing this exercise */}
          {(() => {
            const priorSets = history.filter((h) => h.sessionId !== sessionId);
            if (priorSets.length === 0) return null;
            const lastDate = priorSets[0].sessionDate;
            const lastSets = priorSets
              .filter((h) => h.sessionDate === lastDate)
              .sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0));
            if (lastSets.length === 0) return null;
            return (
              <div data-testid={`last-session-${exercise.id}`} className="p-2.5 rounded-md bg-muted/20 border border-border/60 text-xs">
                <div className="flex items-center gap-2 mb-1.5">
                  <History className="w-3 h-3 text-muted-foreground" />
                  <span className="font-medium">Last session</span>
                  <span className="text-muted-foreground">· {lastDate}</span>
                </div>
                <table className="w-full tabular-nums">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-0.5 pr-2 w-10">Set</th>
                      <th className="pr-2">Weight ({unit})</th>
                      <th className="pr-2">Reps</th>
                      <th className="pr-2">RPE</th>
                      <th className="pr-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lastSets.map((h) => (
                      <tr key={h.id} className={`border-t border-border/40 ${h.failed ? "text-destructive/80" : ""}`}>
                        <td className="py-1 pr-2 text-muted-foreground">{h.setNumber ?? "—"}</td>
                        <td className="pr-2 font-medium">{displayWeight(h.weightLb, unit)}{h.weightLb != null && <span className="ml-1 text-[10px] font-normal text-muted-foreground">{otherUnitWeight(h.weightLb, unit)}</span>}</td>
                        <td className="pr-2">{h.reps ?? "—"}</td>
                        <td className="pr-2 text-muted-foreground">{h.rpe ?? "—"}</td>
                        <td className="pr-2">{h.failed && <Badge variant="destructive" className="text-[9px] h-4">miss</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* Existing sets */}
          {sets.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-1.5 pr-2 w-10">Set</th>
                    <th className="pr-2">Weight ({unit})</th>
                    <th className="pr-2">Reps</th>
                    <th className="pr-2">RPE</th>
                    <th className="pr-2">Flag</th>
                    <th className="pr-2">Note</th>
                    <th className="pr-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {sets.map((s) => (
                    <tr key={s.id} className={`border-b border-border last:border-0 ${s.failed ? "bg-destructive/5" : ""}`}>
                      <td className="py-1.5 pr-2 text-xs">
                        {s.isWarmup ? <Badge variant="outline" className="text-[10px] h-4">W</Badge> : s.setNumber}
                      </td>
                      <td className="pr-2 font-medium">{displayWeight(s.weightLb, unit)}{s.weightLb != null && <span className="ml-1 text-[10px] font-normal text-muted-foreground">{otherUnitWeight(s.weightLb, unit)}</span>}</td>
                      <td className="pr-2">{s.reps ?? "—"}</td>
                      <td className="pr-2 text-muted-foreground">{s.rpe ?? "—"}</td>
                      <td className="pr-2">
                        {s.failed && <Badge variant="destructive" className="text-[10px] h-4">miss</Badge>}
                      </td>
                      <td className="pr-2 text-xs max-w-[180px]">
                        {editingNoteId === s.id ? (
                          <Input
                            data-testid={`input-edit-note-${s.id}`}
                            autoFocus
                            value={editingNoteValue}
                            onChange={(e) => setEditingNoteValue(e.target.value)}
                            onBlur={() => updateSetNote.mutate({ id: s.id, notes: editingNoteValue.trim() || null })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") updateSetNote.mutate({ id: s.id, notes: editingNoteValue.trim() || null });
                              if (e.key === "Escape") { setEditingNoteId(null); setEditingNoteValue(""); }
                            }}
                            className="h-6 text-xs"
                          />
                        ) : s.notes ? (
                          <button
                            data-testid={`button-edit-note-${s.id}`}
                            type="button"
                            onClick={() => { setEditingNoteId(s.id); setEditingNoteValue(s.notes ?? ""); }}
                            className="text-muted-foreground hover:text-foreground text-left flex items-center gap-1 truncate"
                            title={s.notes}
                          >
                            <StickyNote className="w-3 h-3 flex-shrink-0" />
                            <span className="truncate">{s.notes}</span>
                          </button>
                        ) : (
                          <button
                            data-testid={`button-add-note-${s.id}`}
                            type="button"
                            onClick={() => { setEditingNoteId(s.id); setEditingNoteValue(""); }}
                            className="text-muted-foreground/50 hover:text-foreground text-xs"
                            title="Add note"
                          >
                            + note
                          </button>
                        )}
                      </td>
                      <td className="pr-2 text-right">
                        <button
                          data-testid={`button-delete-set-${s.id}`}
                          type="button"
                          disabled={deleteSet.isPending}
                          onClick={() => confirmDeleteSet(s)}
                          className="text-muted-foreground hover:text-destructive"
                          aria-label="Delete set"
                        >
                          <XIcon className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Typed under the wrong unit: keep the numbers, change the unit */}
          {(sets.some((s) => s.weightLb != null) || draftWeight) && (
            <div className="text-[11px] text-muted-foreground">
              Typed in {otherUnit}?{" "}
              <button
                type="button"
                data-testid={`button-relabel-unit-${exercise.id}`}
                onClick={confirmRelabelUnit}
                disabled={relabelUnit.isPending}
                className="font-medium text-primary hover:underline disabled:opacity-50"
              >
                Change {unit} to {otherUnit}, keep the numbers
              </button>
            </div>
          )}

          {/* Add set form */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Set #</Label>
              <div className="h-9 flex items-center px-2 rounded-md border border-border bg-muted/20 text-sm tabular-nums">
                {nextSetNumber}
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Weight ({unit})</Label>
              <Input
                data-testid={`input-weight-${exercise.id}`}
                type="number" step="0.5" inputMode="decimal"
                value={draftWeight} onChange={(e) => setDraftWeight(e.target.value)}
                className="tabular-nums h-9"
              />
              <div data-testid={`weight-other-unit-${exercise.id}`} className="h-4 text-[11px] text-muted-foreground tabular-nums">
                {draftLb != null && draftLb > 0 ? `≈ ${otherUnitWeight(draftLb, unit)}` : ""}
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Reps</Label>
              <Input
                data-testid={`input-reps-${exercise.id}`}
                type="number" inputMode="numeric"
                value={draftReps} onChange={(e) => setDraftReps(e.target.value)}
                className="tabular-nums h-9"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">RPE</Label>
              <Input
                data-testid={`input-rpe-${exercise.id}`}
                type="number" step="0.5" inputMode="decimal"
                value={draftRpe} onChange={(e) => setDraftRpe(e.target.value)}
                placeholder="opt"
                className="tabular-nums h-9"
              />
            </div>
            <div className="flex flex-col gap-1 text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={draftWarmup} onChange={(e) => setDraftWarmup(e.target.checked)} data-testid={`check-warmup-${exercise.id}`} />
                Warm-up
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={draftFailed} onChange={(e) => setDraftFailed(e.target.checked)} data-testid={`check-failed-${exercise.id}`} />
                Missed
              </label>
            </div>
            <Button
              data-testid={`button-add-set-${exercise.id}`}
              size="sm"
              onClick={() => addSet.mutate()}
              disabled={addSet.isPending || !draftWeight || !draftReps}
            >
              {addSet.isPending ? "…" : "Log set"}
            </Button>
          </div>

          {/* Set note input */}
          <div className="flex items-center gap-2">
            <StickyNote className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
            <Input
              data-testid={`input-set-note-${exercise.id}`}
              value={draftNote}
              onChange={(e) => setDraftNote(e.target.value)}
              placeholder="Optional note for this set (form cue, pain, tempo…)"
              className="h-8 text-xs"
            />
          </div>

          {/* History toggle */}
          <div className="flex justify-between items-center pt-1">
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
              data-testid={`button-history-${exercise.id}`}
            >
              <History className="w-3 h-3" /> {showHistory ? "Hide" : "Show"} history
            </button>
            {remainingPrescribed > 0 && sets.filter(s => !s.isWarmup).length > 0 && (
              <span className="text-[11px] text-muted-foreground">
                {remainingPrescribed} prescribed set{remainingPrescribed === 1 ? "" : "s"} remaining
              </span>
            )}
          </div>

          {showHistory && history.length > 0 && (
            <div className="mt-2 p-2.5 rounded-md bg-muted/20 border border-border max-h-48 overflow-y-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="pr-2">Date</th><th className="pr-2">Set</th><th className="pr-2">Wt</th><th className="pr-2">Reps</th><th>RPE</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h, i) => (
                    <tr key={`${h.id}-${i}`} className={h.failed ? "text-destructive" : ""}>
                      <td className="pr-2">{h.sessionDate}</td>
                      <td className="pr-2">{h.setNumber}</td>
                      <td className="pr-2 font-medium">{displayWeight(h.weightLb, unit)}{h.weightLb != null && <span className="ml-1 text-[10px] font-normal text-muted-foreground">{otherUnitWeight(h.weightLb, unit)}</span>}</td>
                      <td className="pr-2">{h.reps}</td>
                      <td>{h.rpe ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================
// EXERCISE LIBRARY SECTION
// Browse 500+ catalog, search/filter, add to program, manage custom
// ============================================================

interface LibraryEx {
  name: string;
  muscleGroup: string;
  equipment: string;
  category: string;
  mechanic: string;
}

const MUSCLE_GROUPS = [
  "chest","back","shoulders","biceps","triceps","forearms",
  "quads","hamstrings","glutes","calves","abs","traps",
  "hip_flexors","neck","full_body","cardio",
];
const EQUIPMENT_TYPES = [
  "barbell","dumbbell","cable","machine","kettlebell","bodyweight",
  "smith","ez_bar","trap_bar","band","sled","landmine","plate",
  "suspension","medicine_ball","sandbag","bike","rower","ski_erg",
  "treadmill","stairmaster","none",
];
const CATEGORIES = ["compound","isolation","accessory","cardio","plyometric","mobility"];
// Days an exercise can be filed under: the ACTIVE plan's days plus "Custom".
// Listing another plan's days here would let an exercise be parked on a day the
// active plan never shows (e.g. "Day 3" while on Standard).
function useDayTargets(): string[] {
  const { data } = useQuery<{ active: string }>({ queryKey: ["/api/plan-variant"] });
  return [...dayKeysFor(data?.active), "Custom"];
}

function ExerciseLibrarySection({ exercises }: { exercises: Exercise[] }) {
  const { toast } = useToast();
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const DAY_TARGETS = useDayTargets();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"browse"|"custom"|"manage">("browse");
  const { data: library = [] } = useQuery<LibraryEx[]>({
    queryKey: ["/api/exercise-library"],
    enabled: open,
  });

  // Browse / filter state
  const [search, setSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<string>("all");
  const [equipFilter, setEquipFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [importDay, setImportDay] = useState<string>("Custom");

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return library.filter(ex => {
      if (s && !ex.name.toLowerCase().includes(s)) return false;
      if (muscleFilter !== "all" && ex.muscleGroup !== muscleFilter) return false;
      if (equipFilter !== "all" && ex.equipment !== equipFilter) return false;
      if (categoryFilter !== "all" && ex.category !== categoryFilter) return false;
      return true;
    });
  }, [library, search, muscleFilter, equipFilter, categoryFilter]);

  const selectedCount = Object.values(selected).filter(Boolean).length;
  const toggleAll = () => {
    if (selectedCount === filtered.length) {
      setSelected({});
    } else {
      const next: Record<string, boolean> = {};
      filtered.forEach(ex => next[ex.name] = true);
      setSelected(next);
    }
  };

  const importMut = useMutation({
    mutationFn: async () => {
      const items = filtered
        .filter(ex => selected[ex.name])
        .map(ex => ({
          name: ex.name,
          category: ex.category === "cardio" || ex.category === "plyometric" || ex.category === "mobility" ? "accessory" : ex.category,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
          dayTemplate: importDay,
          prescribedSets: 3,
          prescribedRepsLow: 8,
          prescribedRepsHigh: 12,
          prescribedRpeLow: 7,
          prescribedRpeHigh: 8,
          progressionLb: 5,
          restSeconds: 90,
        }));
      const res = await apiRequest("POST", "/api/exercises/import", { items });
      return res.json();
    },
    onSuccess: (data: { count: number; exercises?: any[]; skipped?: any[] }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      setSelected({});
      const existed = (data.exercises || []).filter((e) => e?._existed).length;
      const fresh = data.count - existed;
      const parts: string[] = [];
      if (fresh > 0) parts.push(`${fresh} added to ${importDay}`);
      if (existed > 0) parts.push(`${existed} already in your program`);
      const skippedArr: { name: string; reason: string }[] = data.skipped || [];
      if (skippedArr.length > 0) {
        const detail = skippedArr
          .slice(0, 3)
          .map((s) => `${s.name} (${s.reason})`)
          .join(", ");
        const more = skippedArr.length > 3 ? ` … +${skippedArr.length - 3} more` : "";
        parts.push(`Skipped: ${detail}${more}`);
      }
      toast({
        title:
          fresh > 0
            ? `Imported ${fresh} exercise${fresh === 1 ? "" : "s"}`
            : existed > 0
            ? `Already in your program`
            : `No new exercises added`,
        description: parts.join(" · "),
        variant: fresh === 0 && skippedArr.length > 0 ? "destructive" : undefined,
      });
    },
    onError: (e: any) => toast({ title: "Import failed", description: e?.message, variant: "destructive" }),
  });

  // Custom exercise creation
  const [customName, setCustomName] = useState("");
  const [customMuscle, setCustomMuscle] = useState("chest");
  const [customEquip, setCustomEquip] = useState("barbell");
  const [customCategory, setCustomCategory] = useState("accessory");
  const [customDay, setCustomDay] = useState("Custom");
  const [customSets, setCustomSets] = useState(3);
  const [customRepsLow, setCustomRepsLow] = useState(8);
  const [customRepsHigh, setCustomRepsHigh] = useState(12);
  const [customProgression, setCustomProgression] = useState(5);
  const [customRest, setCustomRest] = useState(90);

  const createCustom = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/exercises", {
        name: customName,
        category: customCategory,
        muscleGroup: customMuscle,
        equipment: customEquip,
        dayTemplate: customDay,
        prescribedSets: customSets,
        prescribedRepsLow: customRepsLow,
        prescribedRepsHigh: customRepsHigh,
        progressionLb: customProgression,
        restSeconds: customRest,
        // The form starts at 90 s; only a changed value is this exercise's own rest.
        restCustom: customRest !== 90,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      setCustomName("");
      toast({ title: "Custom exercise added", description: customName });
    },
    onError: () => toast({ title: "Failed to create", variant: "destructive" }),
  });

  // Manage active program exercises
  const deleteMut = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/exercises/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      toast({ title: "Removed from program" });
    },
  });

  // Edit any program exercise — name, muscle, equipment, day, prescription, rest, etc.
  const [editingId, setEditingId] = useState<number | null>(null);
  const updateMut = useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: Partial<Exercise> }) => {
      const res = await apiRequest("PATCH", `/api/exercises/${id}`, patch);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      setEditingId(null);
      toast({ title: "Exercise updated" });
    },
    onError: (e: any) => toast({ title: "Update failed", description: e?.message, variant: "destructive" }),
  });

  // Active (non-archived) grouped by dayTemplate
  const grouped = useMemo(() => {
    const m: Record<string, Exercise[]> = {};
    exercises.filter((e: any) => !e.archived).forEach(e => {
      const k = e.dayTemplate ?? "Custom";
      if (!m[k]) m[k] = [];
      m[k].push(e);
    });
    Object.values(m).forEach(arr => arr.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
    return m;
  }, [exercises]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <button type="button" data-testid="button-toggle-library" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-2">
              <Library className="w-4 h-4" /> Exercise library
            </button>
            {library.length > 0 && <Badge variant="secondary" className="ml-2 text-[10px]">{library.length} exercises</Badge>}
          </CardTitle>
          <Button variant="ghost" size="sm" aria-label={open ? "Close exercise library" : "Open exercise library"} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </Button>
        </div>
      </CardHeader>
      {open && (
        <CardContent className="space-y-4">
          {/* Tab nav */}
          <div className="flex gap-1 border-b">
            {(["browse","custom","manage"] as const).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-2 text-xs uppercase tracking-wider border-b-2 transition-colors ${
                  tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                data-testid={`tab-${t}`}
              >
                {t === "browse" ? "Browse" : t === "custom" ? "Create custom" : `My program (${exercises.filter((e:any)=>!e.archived).length})`}
              </button>
            ))}
          </div>

          {/* BROWSE TAB */}
          {tab === "browse" && (
            <div className="space-y-3">
              {/* Search + filters */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                <div className="md:col-span-2 relative">
                  <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    data-testid="input-library-search"
                    placeholder="Search exercises..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8"
                  />
                </div>
                <Select value={muscleFilter} onValueChange={setMuscleFilter}>
                  <SelectTrigger data-testid="select-muscle-filter"><SelectValue placeholder="Muscle group" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All muscles</SelectItem>
                    {MUSCLE_GROUPS.map(m => <SelectItem key={m} value={m}>{m.replace("_"," ")}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={equipFilter} onValueChange={setEquipFilter}>
                  <SelectTrigger data-testid="select-equip-filter"><SelectValue placeholder="Equipment" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All equipment</SelectItem>
                    {EQUIPMENT_TYPES.map(e => <SelectItem key={e} value={e}>{e.replace("_"," ")}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger data-testid="select-category-filter"><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs text-muted-foreground">
                <div>{filtered.length} of {library.length} match · {selectedCount} selected</div>
                <div className="flex items-center gap-2">
                  <Button data-testid="button-select-all" variant="outline" size="sm" onClick={toggleAll}>
                    {selectedCount === filtered.length ? "Clear" : "Select all visible"}
                  </Button>
                  <Select value={importDay} onValueChange={setImportDay}>
                    <SelectTrigger className="w-32" data-testid="select-import-day"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DAY_TARGETS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button
                    data-testid="button-import"
                    size="sm"
                    disabled={selectedCount === 0 || importMut.isPending}
                    onClick={() => importMut.mutate()}
                  >
                    <Plus className="w-3 h-3 mr-1" /> Add {selectedCount > 0 ? selectedCount : ""} to program
                  </Button>
                </div>
              </div>

              {/* List */}
              <div className="border rounded-md max-h-[480px] overflow-y-auto">
                {filtered.length === 0 ? (
                  <div className="p-4 text-xs text-muted-foreground text-center">No matches</div>
                ) : (
                  <ul className="divide-y">
                    {filtered.map(ex => (
                      <li
                        key={ex.name}
                        className="flex items-center gap-3 px-3 py-2 hover:bg-accent/40 cursor-pointer"
                        onClick={() => setSelected(s => ({ ...s, [ex.name]: !s[ex.name] }))}
                      >
                        <input
                          type="checkbox"
                          checked={!!selected[ex.name]}
                          onChange={() => {}}
                          className="w-4 h-4"
                          data-testid={`checkbox-${ex.name}`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{ex.name}</div>
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            {ex.muscleGroup.replace("_"," ")} · {ex.equipment.replace("_"," ")} · {ex.category}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* CUSTOM TAB */}
          {tab === "custom" && (
            <div className="space-y-3">
              <div className="text-xs text-muted-foreground">Create a fully custom exercise not in the library.</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs">Name</Label>
                  <Input data-testid="input-custom-name" value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="e.g., Single-arm cable pullover" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Day template</Label>
                  <Select value={customDay} onValueChange={setCustomDay}>
                    <SelectTrigger data-testid="select-custom-day"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DAY_TARGETS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Muscle group</Label>
                  <Select value={customMuscle} onValueChange={setCustomMuscle}>
                    <SelectTrigger data-testid="select-custom-muscle"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {MUSCLE_GROUPS.map(m => <SelectItem key={m} value={m}>{m.replace("_"," ")}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Equipment</Label>
                  <Select value={customEquip} onValueChange={setCustomEquip}>
                    <SelectTrigger data-testid="select-custom-equip"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {EQUIPMENT_TYPES.map(e => <SelectItem key={e} value={e}>{e.replace("_"," ")}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Category</Label>
                  <Select value={customCategory} onValueChange={setCustomCategory}>
                    <SelectTrigger data-testid="select-custom-category"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["main","accessory","isolation"].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Sets</Label>
                  <Input data-testid="input-custom-sets" inputMode="numeric" type="number" value={customSets} onChange={(e) => setCustomSets(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Reps low</Label>
                  <Input data-testid="input-custom-reps-low" inputMode="numeric" type="number" value={customRepsLow} onChange={(e) => setCustomRepsLow(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Reps high</Label>
                  <Input data-testid="input-custom-reps-high" inputMode="numeric" type="number" value={customRepsHigh} onChange={(e) => setCustomRepsHigh(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Progression (lb)</Label>
                  <Input data-testid="input-custom-progression" inputMode="decimal" type="number" step="2.5" value={customProgression} onChange={(e) => setCustomProgression(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Rest (sec)</Label>
                  <Input data-testid="input-custom-rest" inputMode="numeric" type="number" value={customRest} onChange={(e) => setCustomRest(Number(e.target.value))} />
                </div>
              </div>
              <Button
                data-testid="button-create-custom"
                disabled={!customName.trim() || createCustom.isPending}
                onClick={() => createCustom.mutate()}
              >
                <Plus className="w-4 h-4 mr-1" /> Create exercise
              </Button>
            </div>
          )}

          {/* MANAGE TAB */}
          {tab === "manage" && (
            <div className="space-y-4">
              <div className="text-xs text-muted-foreground">
                Edit or remove exercises in your program. Past logs always remain.
              </div>
              {Object.keys(grouped).sort().map(day => (
                <div key={day} className="space-y-1">
                  <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">{day} ({grouped[day].length})</div>
                  <div className="border rounded-md divide-y">
                    {grouped[day].map(ex => (
                      <div key={ex.id}>
                        <div className="flex items-center justify-between px-3 py-2 gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium truncate">{ex.name}</div>
                            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">
                              {ex.muscleGroup ?? "—"} · {ex.equipment ?? "—"} · {isCardioExercise(ex)
                                ? `${ex.prescribedRepsLow ?? ex.prescribedRepsHigh ?? "—"} min`
                                : `${ex.prescribedSets}×${repsText(ex.prescribedRepsLow, ex.prescribedRepsHigh, "–")} · rest ${formatRestClock(effectiveRestSeconds(ex, settings)).toLowerCase()}`}
                              {(ex as any).custom && <span className="ml-1 text-primary">· custom</span>}
                              {ex.isMainLift && <span className="ml-1 text-primary">· main</span>}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingId(editingId === ex.id ? null : ex.id)}
                            data-testid={`button-edit-${ex.id}`}
                            title="Edit exercise"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (confirm(`Remove "${ex.name}" from program?`)) deleteMut.mutate(ex.id);
                            }}
                            data-testid={`button-remove-${ex.id}`}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </div>
                        {editingId === ex.id && (
                          <EditExerciseForm
                            exercise={ex}
                            onCancel={() => setEditingId(null)}
                            onSave={(patch) => updateMut.mutate({ id: ex.id, patch })}
                            saving={updateMut.isPending}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ============================================================
// EDIT EXERCISE — inline editor that opens under a row in the Manage tab.
// Lets the user rename, change muscle/equipment/day-template, prescription,
// rest, progression, mark as main lift, archive/unarchive, etc.
// ============================================================
function EditExerciseForm({
  exercise, onCancel, onSave, saving,
}: {
  exercise: Exercise;
  onCancel: () => void;
  onSave: (patch: Partial<Exercise>) => void;
  saving: boolean;
}) {
  const DAY_TARGETS = useDayTargets();
  const [name, setName] = useState(exercise.name);
  const [muscleGroup, setMuscleGroup] = useState<string>(exercise.muscleGroup ?? "none");
  const [equipment, setEquipment] = useState<string>(exercise.equipment ?? "none");
  const [dayTemplate, setDayTemplate] = useState<string>(exercise.dayTemplate ?? "none");
  // Edit the TRUE baseline set count, never the phase-scaled display value.
  const [sets, setSets] = useState<string>(String((exercise as any).baselinePrescribedSets ?? exercise.prescribedSets ?? 3));
  // No stored rep or RPE target (a "to failure" lift, or a plan that sets no RPE)
  // shows as blank and saves as blank. Filling in 8-12 @ RPE 7-8 here would put
  // numbers on the exercise that nobody prescribed the next time it was edited.
  const noReps = exercise.prescribedRepsLow == null && exercise.prescribedRepsHigh == null;
  const noRpe = exercise.prescribedRpeLow == null && exercise.prescribedRpeHigh == null;
  const [repsLow, setRepsLow] = useState<string>(noReps ? "" : String(exercise.prescribedRepsLow ?? 8));
  const [repsHigh, setRepsHigh] = useState<string>(noReps ? "" : String(exercise.prescribedRepsHigh ?? 12));
  const [rpeLow, setRpeLow] = useState<string>(noRpe ? "" : String(exercise.prescribedRpeLow ?? 7));
  const [rpeHigh, setRpeHigh] = useState<string>(noRpe ? "" : String(exercise.prescribedRpeHigh ?? 8));
  // Blank = follow the tracker's rest timer. Only a rest set by hand on this exercise shows here.
  const [restSeconds, setRestSeconds] = useState<string>(hasCustomRest(exercise) ? String(exercise.restSeconds) : "");
  const [progressionLb, setProgressionLb] = useState<string>(String(exercise.progressionLb ?? 5));
  const [isMainLift, setIsMainLift] = useState<boolean>(!!exercise.isMainLift);
  const [notes, setNotes] = useState<string>(exercise.notes ?? "");

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const repsBlank = !repsLow.trim() && !repsHigh.trim();
    const lo = repsBlank ? null : parseInt(repsLow) || parseInt(repsHigh) || 8;
    const hiParsed = parseInt(repsHigh);
    const hi = lo == null ? null : Number.isFinite(hiParsed) && hiParsed >= lo ? hiParsed : lo;
    const rpeLoNum = parseFloat(rpeLow);
    const rpeHiNum = parseFloat(rpeHigh);
    onSave({
      name: trimmed,
      muscleGroup: muscleGroup === "none" ? null : muscleGroup,
      equipment: equipment === "none" ? null : equipment,
      dayTemplate: dayTemplate === "none" ? null : dayTemplate,
      prescribedSets: Math.max(1, parseInt(sets) || 3),
      prescribedRepsLow: lo,
      prescribedRepsHigh: hi,
      prescribedRpeLow: Number.isFinite(rpeLoNum) ? rpeLoNum : null,
      prescribedRpeHigh: Number.isFinite(rpeHiNum) ? rpeHiNum : null,
      // Blank follows the tracker's rest timer; a number is this exercise's own rest (0 = no timer).
      ...(restSeconds.trim() === ""
        ? { restCustom: false }
        : { restSeconds: Math.max(0, parseInt(restSeconds) || 0), restCustom: true }),
      progressionLb: parseFloat(progressionLb) || 0,
      isMainLift,
      notes: notes.trim() || null,
    } as Partial<Exercise>);
  };

  return (
    <div data-testid={`edit-form-${exercise.id}`} className="px-3 pb-3 pt-1 bg-muted/20 border-t border-border/50 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <div className="space-y-1 md:col-span-2">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Name</Label>
          <Input data-testid={`edit-name-${exercise.id}`} value={name} onChange={(e) => setName(e.target.value)} className="h-8 text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Day</Label>
          <Select value={dayTemplate} onValueChange={setDayTemplate}>
            <SelectTrigger data-testid={`edit-day-${exercise.id}`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">— none</SelectItem>
              {DAY_TARGETS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Muscle</Label>
          <Select value={muscleGroup} onValueChange={setMuscleGroup}>
            <SelectTrigger data-testid={`edit-muscle-${exercise.id}`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">—</SelectItem>
              <SelectItem value="chest">chest</SelectItem>
              <SelectItem value="back">back</SelectItem>
              <SelectItem value="legs">legs</SelectItem>
              <SelectItem value="shoulders">shoulders</SelectItem>
              <SelectItem value="arms">arms</SelectItem>
              <SelectItem value="abs">abs</SelectItem>
              <SelectItem value="calves">calves</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Equipment</Label>
          <Select value={equipment} onValueChange={setEquipment}>
            <SelectTrigger data-testid={`edit-equip-${exercise.id}`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">—</SelectItem>
              {EQUIPMENT_TYPES.map(e => <SelectItem key={e} value={e}>{e.replace("_"," ")}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Sets</Label>
          <Input data-testid={`edit-sets-${exercise.id}`} type="number" min="1" value={sets} onChange={(e) => setSets(e.target.value)} className="h-8 text-sm tabular-nums" />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Reps low–high</Label>
          <div className="flex items-center gap-1">
            <Input data-testid={`edit-reps-low-${exercise.id}`} type="number" min="1" value={repsLow} onChange={(e) => setRepsLow(e.target.value)} className="h-8 text-sm tabular-nums" />
            <span className="text-xs text-muted-foreground">–</span>
            <Input data-testid={`edit-reps-high-${exercise.id}`} type="number" min="1" value={repsHigh} onChange={(e) => setRepsHigh(e.target.value)} className="h-8 text-sm tabular-nums" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">RPE low–high</Label>
          <div className="flex items-center gap-1">
            <Input data-testid={`edit-rpe-low-${exercise.id}`} type="number" step="0.5" value={rpeLow} onChange={(e) => setRpeLow(e.target.value)} className="h-8 text-sm tabular-nums" />
            <span className="text-xs text-muted-foreground">–</span>
            <Input data-testid={`edit-rpe-high-${exercise.id}`} type="number" step="0.5" value={rpeHigh} onChange={(e) => setRpeHigh(e.target.value)} className="h-8 text-sm tabular-nums" />
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Own rest (sec)</Label>
          <Input data-testid={`edit-rest-${exercise.id}`} type="number" min="0" step="15" value={restSeconds} onChange={(e) => setRestSeconds(e.target.value)} placeholder="timer" title="Leave blank to follow the rest timer at the top of the tracker" className="h-8 text-sm tabular-nums" />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Progression (lb/wk)</Label>
          <Input data-testid={`edit-progression-${exercise.id}`} type="number" step="0.5" value={progressionLb} onChange={(e) => setProgressionLb(e.target.value)} className="h-8 text-sm tabular-nums" />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Main lift</Label>
          <div className="h-8 flex items-center gap-2">
            <Switch data-testid={`edit-main-${exercise.id}`} checked={isMainLift} onCheckedChange={setIsMainLift} />
            <span className="text-xs text-muted-foreground">{isMainLift ? "Yes" : "No"}</span>
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Notes</Label>
        <Input data-testid={`edit-notes-${exercise.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Cue, setup, form notes…" className="h-8 text-sm" />
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onCancel} data-testid={`edit-cancel-${exercise.id}`}>Cancel</Button>
        <Button size="sm" onClick={handleSave} disabled={saving || !name.trim()} data-testid={`edit-save-${exercise.id}`}>
          <Save className="w-3.5 h-3.5 mr-1" />
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </div>
  );
}

// ============================================================
// TEMPLATES PANEL — list / save current session / apply to new date
// ============================================================
function TemplatesPanel({
  currentSessionId,
  onSessionCreated,
}: {
  currentSessionId: number | null;
  onSessionCreated: (id: number) => void;
}) {
  const { toast } = useToast();
  const { data: templates = [] } = useQuery<WorkoutTemplate[]>({ queryKey: ["/api/workout-templates"] });
  const { data: allExercises = [] } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  const exerciseById = useMemo(() => {
    const m = new Map<number, Exercise>();
    for (const e of allExercises) m.set(e.id, e);
    return m;
  }, [allExercises]);
  const [saveName, setSaveName] = useState("");
  const [saveDescription, setSaveDescription] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [applyDate, setApplyDate] = useState<Record<number, string>>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const saveAsTemplate = useMutation({
    mutationFn: async () => {
      if (currentSessionId == null) throw new Error("No active session");
      const res = await apiRequest("POST", `/api/workout-templates/from-session/${currentSessionId}`, {
        name: saveName.trim(),
        description: saveDescription.trim() || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-templates"] });
      toast({ title: "Template saved", description: saveName });
      setSaveName("");
      setSaveDescription("");
      setShowSaveForm(false);
    },
    onError: (e: any) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const applyTemplate = useMutation({
    mutationFn: async ({ id, date }: { id: number; date: string }) => {
      const res = await apiRequest("POST", `/api/workout-templates/${id}/apply`, { date });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-sessions"] });
      if (data?.session?.id) onSessionCreated(data.session.id);
      toast({ title: "Template applied", description: `Created session ${data?.session?.date ?? ""}` });
    },
    onError: (e: any) => toast({ title: "Apply failed", description: e.message, variant: "destructive" }),
  });

  const deleteTemplate = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/workout-templates/${id}`); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-templates"] });
      toast({ title: "Template deleted" });
    },
  });

  const updateTemplateExercises = useMutation({
    mutationFn: async ({ id, exerciseIds }: { id: number; exerciseIds: number[] }) => {
      const res = await apiRequest("PATCH", `/api/workout-templates/${id}`, {
        exerciseIdsJson: JSON.stringify(exerciseIds),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-templates"] });
    },
    onError: (e: any) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  return (
    <Card data-testid="card-templates-panel">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookCopy className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Workout templates ({templates.length})</CardTitle>
          </div>
          {currentSessionId != null && (
            <Button
              data-testid="button-show-save-template"
              variant="outline"
              size="sm"
              onClick={() => setShowSaveForm(!showSaveForm)}
            >
              <Save className="w-3.5 h-3.5 mr-1" /> {showSaveForm ? "Cancel" : "Save current session"}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {showSaveForm && currentSessionId != null && (
          <div className="p-3 rounded-md bg-muted/30 border border-border space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Template name</Label>
                <Input
                  data-testid="input-template-name"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="e.g. Mon — main lifts only"
                  className="h-8"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Description (optional)</Label>
                <Input
                  data-testid="input-template-description"
                  value={saveDescription}
                  onChange={(e) => setSaveDescription(e.target.value)}
                  placeholder="What this template is for"
                  className="h-8"
                />
              </div>
            </div>
            <Button
              data-testid="button-save-template"
              size="sm"
              onClick={() => saveAsTemplate.mutate()}
              disabled={saveAsTemplate.isPending || !saveName.trim()}
            >
              {saveAsTemplate.isPending ? "Saving…" : "Save template"}
            </Button>
          </div>
        )}

        {templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">No templates yet. Save a session first.</p>
        ) : (
          <div className="space-y-2">
            {templates.map((t) => {
              const exerciseIds: number[] = (() => {
                try { return JSON.parse(t.exerciseIdsJson ?? "[]"); } catch { return []; }
              })();
              const dateValue = applyDate[t.id] ?? localTodayISO();
              const isExpanded = expandedId === t.id;
              return (
                <div key={t.id} className="rounded-md border border-border bg-card/50">
                  <div className="flex items-center justify-between gap-3 p-2.5">
                    <button
                      type="button"
                      data-testid={`button-toggle-template-${t.id}`}
                      onClick={() => setExpandedId(isExpanded ? null : t.id)}
                      className="min-w-0 flex-1 text-left flex items-start gap-2 hover:opacity-80 transition-opacity"
                    >
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-muted-foreground flex-shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{t.name}</span>
                          {t.dayTemplate && <Badge variant="outline" className="text-[10px] h-4">{t.dayTemplate}</Badge>}
                          <span className="text-xs text-muted-foreground">{exerciseIds.length} {exerciseIds.length === 1 ? "exercise" : "exercises"}</span>
                        </div>
                        {t.description && <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <Input
                        data-testid={`input-apply-date-${t.id}`}
                        type="date"
                        value={dateValue}
                        onChange={(e) => setApplyDate({ ...applyDate, [t.id]: e.target.value })}
                        className="h-8 w-36 text-xs"
                      />
                      <Button
                        data-testid={`button-apply-template-${t.id}`}
                        size="sm"
                        variant="outline"
                        onClick={() => applyTemplate.mutate({ id: t.id, date: dateValue })}
                        disabled={applyTemplate.isPending}
                      >
                        <Wand2 className="w-3.5 h-3.5 mr-1" /> Apply
                      </Button>
                      <Button
                        data-testid={`button-delete-template-${t.id}`}
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          if (window.confirm(`Delete template "${t.name}"? This cannot be undone.`)) {
                            deleteTemplate.mutate(t.id);
                          }
                        }}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="px-2.5 pb-2.5 pt-1 border-t border-border/50 space-y-2">
                      <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Exercises in this template</Label>
                      {exerciseIds.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic">No exercises in this template yet.</p>
                      ) : (
                        <div className="space-y-1">
                          {exerciseIds.map((eid, idx) => {
                            const ex = exerciseById.get(eid);
                            return (
                              <div
                                key={`${eid}-${idx}`}
                                className="flex items-center justify-between gap-2 p-1.5 rounded-md bg-muted/30 border border-border/50"
                                data-testid={`row-template-exercise-${t.id}-${eid}`}
                              >
                                <div className="min-w-0 flex-1 flex items-center gap-2">
                                  <span className="text-xs font-medium truncate">
                                    {ex?.name ?? <em className="text-muted-foreground">Unknown exercise #{eid}</em>}
                                  </span>
                                  {ex?.category && (
                                    <Badge variant="outline" className="text-[9px] h-4">{ex.category}</Badge>
                                  )}
                                  {ex?.prescribedSets != null && (
                                    <span className="text-[10px] text-muted-foreground">
                                      {ex.prescribedSets}×{repsText(ex.prescribedRepsLow, ex.prescribedRepsHigh, "–")}
                                    </span>
                                  )}
                                </div>
                                <Button
                                  data-testid={`button-remove-template-exercise-${t.id}-${eid}`}
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                                  onClick={() => {
                                    const next = exerciseIds.filter((_, i) => i !== idx);
                                    updateTemplateExercises.mutate({ id: t.id, exerciseIds: next });
                                  }}
                                  disabled={updateTemplateExercises.isPending}
                                  title="Remove from template"
                                >
                                  <XIcon className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <AddExerciseRow
                        allExercises={allExercises}
                        currentIds={exerciseIds}
                        onAdd={(id) => {
                          const next = [...exerciseIds, id];
                          updateTemplateExercises.mutate({ id: t.id, exerciseIds: next });
                        }}
                        testIdPrefix={`template-${t.id}`}
                        addLabel="Add exercise to this template"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
