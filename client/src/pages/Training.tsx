import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { weeklySetTargetsFor, ZONE2, STRENGTH_INDEX_RULE, STRENGTH_HALT_RULE, BASELINE, PHASES, TARGET, VERSION, PROTOCOL_VERSION } from "@/lib/planData";
import { PhaseBanner, type TrainingPhase } from "@/components/PhaseBanner";
import type { Exercise } from "@shared/schema";
import { allocateSets } from "@shared/setAllocation";
import type { PhaseType } from "@shared/volumeMap";
import {
  type PlanVariant,
  normalizeVariant,
  dayKeysFor,
  isCoachPlan,
  dayLabel,
  dayFocus,
  trackedLifts,
  countsTowardVolume,
  VARIANT_META,
} from "@shared/planVariant";
import { repsText } from "@/components/workout/units";

// /api/exercises returns `prescribedSets` already scaled to the ACTIVE phase and
// `baselinePrescribedSets` as the unscaled build-phase prescription. Any
// per-phase projection must start from the BASELINE, otherwise it scales an
// already-scaled number (which this table used to do).
function baseSets(e: Exercise): number {
  const b = (e as any).baselinePrescribedSets;
  return Number(b ?? e.prescribedSets ?? 0) || 0;
}

// Guidance keyed by phase TYPE rather than phase name, so adding or renaming a
// phase can never leave a row without a note (the old hardcoded table drifted
// from the DB on both set counts and RPE).
const SATURDAY_NOTE_BY_TYPE: Record<string, string> = {
  accumulation:
    "Full isolation volume. Surplus fuel — push arms, delts, calves and neck hardest here.",
  maintenance:
    "Full isolation volume at maintenance calories. Use it to re-groove technique and chase weak points.",
  intensification:
    "Reduced isolation volume. Main lifts are shielded from the cut, so the trim lands here — keep every muscle at or above maintenance volume and let load carry the stimulus.",
  reverse:
    "Volume climbs back toward and past baseline as calories are added. Ease in over the first two weeks.",
  deload: "Minimum volume. Cut load and stop well short of failure.",
};

type PhaseListResponse = {
  phases: TrainingPhase[];
  activePhaseId: number | null;
};

// Format a single exercise as "Name S×reps" using the prescribed values from the
// live DB. Single-rep prescriptions render as "3×5", ranges as "3×8-10".
function formatPrescription(e: Exercise): string {
  // The coach plan's cardio rows hold minutes in the reps column.
  if (!countsTowardVolume(e)) return `${e.name} ${e.prescribedRepsLow ?? ""} min`.replace("  ", " ");
  const sets = e.prescribedSets ?? 0;
  const noReps = e.prescribedRepsLow == null && e.prescribedRepsHigh == null;
  const reps = repsText(e.prescribedRepsLow, e.prescribedRepsHigh);
  return noReps ? `${e.name} ${sets} sets ${reps}` : `${e.name} ${sets}\u00d7${reps}`;
}

export default function Training() {
  const { data: phaseData } = useQuery<PhaseListResponse>({
    queryKey: ["/api/training-phases"],
  });
  const { data: exercises = [] } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });
  // The day focus text and the strength-index lift list both name specific
  // movements, so they have to follow the active variant rather than being
  // hardcoded to the standard program.
  const { data: variantData } = useQuery<{ active: PlanVariant }>({
    queryKey: ["/api/plan-variant"],
  });
  const variant = normalizeVariant(variantData?.active);
  const isRecovery = variant === "recovery";
  const isCoach = isCoachPlan(variant);
  const lifts = trackedLifts(variant);
  const phases = phaseData?.phases ?? [];
  // Cardio rows (coach plan only) are minutes, not sets: keep them out of set maths.
  const liveExercises = exercises.filter((e) => !e.archived && countsTowardVolume(e));

  // Per-phase set allocation, computed with the SAME shared allocator the server
  // uses for /api/exercises and /api/volume, so this table can never drift from
  // what the tracker actually prescribes. Keyed phase.id -> exercise.id -> sets.
  const allocByPhase: Record<number, Record<number, number>> = {};
  for (const p of phases) {
    const input = liveExercises.map((e) => ({
      id: e.id,
      name: e.name,
      muscleGroup: e.muscleGroup,
      dayTemplate: e.dayTemplate,
      prescribedSets: baseSets(e),
      isMainLift: e.isMainLift,
      archived: false,
    }));
    const r = allocateSets(input, {
      setMultiplier: p.setMultiplier,
      phaseType: (p.type as PhaseType | undefined) ?? null,
    });
    const m: Record<number, number> = {};
    liveExercises.forEach((e, i) => (m[e.id] = r.sets[i]));
    allocByPhase[p.id] = m;
  }

  // Weekly set targets must be derived from the ACTIVE plan's baseline, not the
  // hardcoded standard constants. Same reduce the Total/wk row uses, so the header
  // and the table below it cannot disagree.
  const baselineTotal = liveExercises.reduce((s, e) => s + baseSets(e), 0);
  const setTargets = weeklySetTargetsFor(baselineTotal, isCoach);

  // Group exercises by day for the per-phase set breakdown
  const DAY_ORDER = dayKeysFor(variant);
  const exercisesByDay: Record<string, Exercise[]> = {};
  for (const ex of exercises) {
    if (ex.archived) continue;
    const k = ex.dayTemplate || "(unassigned)";
    (exercisesByDay[k] = exercisesByDay[k] || []).push(ex);
  }
  // Sort each day: main lifts first (by sortOrder), then accessories (by sortOrder).
  for (const k of Object.keys(exercisesByDay)) {
    exercisesByDay[k].sort((a, b) => {
      const am = a.isMainLift ? 0 : 1;
      const bm = b.isMainLift ? 0 : 1;
      if (am !== bm) return am - bm;
      return (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999);
    });
  }

  // Build the weekly-split rows from live DB. Lift days come from exercisesByDay;
  // Wednesday Z2 and Sunday rest are non-lift placeholders that don't live in the
  // exercise catalog, so we render them as static rows.
  type DayRow = {
    day: string;
    focus: string;
    main: string;
    accessories: string[];
  };
  const dayToRow = (dayKey: string, day: string): DayRow => {
    const focus = dayFocus(dayKey, variant);
    const items = exercisesByDay[dayKey] ?? [];
    const mains = items.filter((e) => e.isMainLift);
    const accs = items.filter((e) => !e.isMainLift);
    const mainText =
      mains.length > 0
        ? mains.map(formatPrescription).join(" \u00b7 ")
        : "Isolation only \u2014 no compounds, RPE-capped";
    return {
      day: `${day}${isRecovery ? " (Recovery)" : ""}`,
      focus,
      main: mainText,
      accessories: accs.map(formatPrescription),
    };
  };
  // Coach plan: six numbered days in the coach's own exercise order, then rest.
  const coachRow = (dayKey: string): DayRow => {
    const items = [...(exercisesByDay[dayKey] ?? [])].sort(
      (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999),
    );
    const lifts = items.filter(countsTowardVolume);
    const sets = lifts.reduce((s, e) => s + (e.prescribedSets ?? 0), 0);
    return {
      day: dayLabel(dayKey, variant),
      focus: dayFocus(dayKey, variant),
      main: `${lifts.length} exercises \u00b7 ${sets} sets`,
      accessories: items.map(formatPrescription),
    };
  };
  const weeklySplit: DayRow[] = isCoach ? [
    ...DAY_ORDER.map(coachRow),
    { day: "Rest day", focus: "After Day 6", main: "No training", accessories: [] },
  ] : [
    dayToRow("Mon", "Monday"),
    dayToRow("Tue", "Tuesday"),
    {
      day: "Wednesday",
      focus: "Zone-2 #1",
      main: `Zone-2 cardio ${ZONE2.wednesdayMinutes} min @ HR ${ZONE2.heartRate}`,
      accessories: [
        "Walk, easy bike, or rower at conversational pace",
        "Optional mobility 10-15 min",
      ],
    },
    dayToRow("Thu", "Thursday"),
    dayToRow("Fri", "Friday"),
    dayToRow("Sat", "Saturday"),
    {
      day: "Sunday",
      focus: "FULL REST + optional Z2 #2",
      main: `Recovery (Z2 walk optional, ${ZONE2.sundayMinutes} min)`,
      accessories: ["Meal prep", "Sleep priority", "Mobility / sauna"],
    },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · §5 · spec {VERSION} / protocol {PROTOCOL_VERSION}</div>
        <h1 className="text-xl font-semibold tracking-tight">Training program</h1>
        {isCoach ? (
          <p className="text-sm text-muted-foreground">{VARIANT_META[variant].label}: six lifting days, Day 1 to Day 6, then a rest day. <strong className="text-foreground">{baselineTotal} sets</strong> across the six days in every phase: your coach&apos;s sheet as written, plus anything you have added to it.</p>
        ) : (
        <p className="text-sm text-muted-foreground">{BASELINE.sessionsPerWeek} lifting days a week at ~{BASELINE.sessionMinutes} min (Mon / Tue / Thu / Fri compounds + Sat isolation), Wed conditioning, Sun full rest. Weekly set target scales with phase type: <strong className="text-foreground">{setTargets.build} build</strong> / {setTargets.cut} cut / {setTargets.deepCut} deep cut / {setTargets.deload} deload.</p>
        )}
      </header>

      <PhaseBanner />

      {isCoach && (
        <div data-testid="banner-coach-training" className="rounded-md border border-sky-500/40 bg-sky-500/5 p-4 text-sm">
          <div className="font-medium">Showing the {VARIANT_META[variant].label}</div>
          <p className="mt-1 text-muted-foreground">
            The weekly split below is your coach&apos;s six-day plan{variant === "coach_recovery" ? ", in its lumbar-recovery version (the app\u2019s swaps, not your coach\u2019s)" : ""}. Its sets, reps and cardio are the
            coach&apos;s and are not adjusted by the training phase, so the per-phase set tables are
            hidden. The progression rules further down describe the Standard protocol (Wednesday
            Zone 2, Saturday pull-back, phase volume cuts) and do not apply while this plan is
            active. Switch plans from the Workout Tracker.
          </p>
        </div>
      )}

      {isRecovery && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          <div className="font-medium">
            Showing the {VARIANT_META.recovery.label.toLowerCase()}
          </div>
          <p className="mt-1 text-muted-foreground">
            Every table on this page reflects the <strong>Recovery</strong> variant, not the
            standard program. Loaded hip hinges, axially-loaded squats and standing presses,
            deep leg press, and loaded end-range lumbar flexion are removed and replaced with
            spine-neutral movements for the same muscles. Baseline is 145 sets/week vs 140
            standard — the extra 5 isolation sets replace indirect volume the removed compounds
            used to supply. Switch variants from the Workout Tracker.
          </p>
        </div>
      )}

      {phases.length > 0 && !isCoach && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sets per day by training block</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-xs text-muted-foreground">
              Allocated set counts per phase. Weekly totals land exactly on each phase's set target; main lifts are shielded from the cut and every muscle is held at or above its maintenance volume. Baseline (100%) is your build-phase prescription.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-3">Day</th>
                    {phases.map((p) => (
                      <th key={p.id} className="py-2 pr-3">
                        {p.name}
                        <div className="text-[10px] normal-case font-normal">
                          {Math.round(p.setMultiplier * 100)}% · RPE {p.rpeTarget}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DAY_ORDER.filter((d) => exercisesByDay[d]?.length).map((day) => {
                    const dayExs = exercisesByDay[day] || [];
                    const baseline = dayExs.reduce((s, e) => s + baseSets(e), 0);
                    return (
                      <tr key={day} className="border-b border-border/50">
                        <td className="py-2 pr-3 font-medium">{dayLabel(day, variant)}</td>
                        {phases.map((p) => {
                          const alloc = allocByPhase[p.id];
                          const effective = dayExs.reduce(
                            (s, e) => s + (alloc?.[e.id] ?? 0),
                            0,
                          );
                          const delta = effective - baseline;
                          return (
                            <td key={p.id} className="py-2 pr-3 tabular-nums">
                              <span className="font-medium">{effective}</span>{" "}
                              <span className="text-xs text-muted-foreground">
                                ({delta >= 0 ? "+" : ""}
                                {delta})
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3">Total / wk</td>
                    {phases.map((p) => {
                      const alloc = allocByPhase[p.id];
                      const total = liveExercises.reduce(
                        (s, e) => s + (alloc?.[e.id] ?? 0),
                        0,
                      );
                      return (
                        <td key={p.id} className="py-2 pr-3 tabular-nums">
                          {total}
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="text-xs text-muted-foreground">
                    <td className="py-2 pr-3">Main-lift sets</td>
                    {phases.map((p) => {
                      const alloc = allocByPhase[p.id];
                      const mainSets = liveExercises
                        .filter((e) => e.isMainLift)
                        .reduce((s, e) => s + (alloc?.[e.id] ?? 0), 0);
                      return (
                        <td key={p.id} className="py-2 pr-3 tabular-nums">
                          {mainSets}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Weekly split</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">
            Reflects your live exercise catalog (sets × reps). Edit prescriptions in the workout tracker — this view stays in sync automatically.
          </p>
          <div className="grid gap-3">
            {weeklySplit.map((d) => (
              <div key={d.day} className="rounded-md border border-border p-4">
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <div className="font-medium">{d.day}</div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">
                    {d.focus}
                  </div>
                </div>
                <div className="mt-2 text-sm font-medium text-primary">{d.main}</div>
                {d.accessories.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-sm text-muted-foreground">
                    {d.accessories.map((a) => (
                      <li key={a}>· {a}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {!isCoach && <Card>
        <CardHeader><CardTitle className="text-base">Saturday volume by phase</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3">Phase</th>
                  <th className="py-2 pr-3">Sets</th>
                  <th className="py-2 pr-3">RPE</th>
                  <th className="py-2">Notes</th>
                </tr>
              </thead>
              <tbody>
                {phases.map(p => {
                  const alloc = allocByPhase[p.id];
                  const satSets = (exercisesByDay["Sat"] || []).reduce(
                    (s, e) => s + (alloc?.[e.id] ?? 0),
                    0,
                  );
                  return (
                    <tr key={p.id} className="border-b border-border/50">
                      <td className="py-2 pr-3 font-medium">{p.name}</td>
                      <td className="py-2 pr-3 tabular-nums">{satSets} sets</td>
                      <td className="py-2 pr-3">{p.rpeTarget ?? "—"}</td>
                      <td className="py-2 text-muted-foreground">{SATURDAY_NOTE_BY_TYPE[p.type] ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground leading-relaxed">Saturday is isolation only — no compounds, no overlap with Mon/Tue/Thu/Fri CNS demand. Sets and RPE are read live from the active phase table and the shared allocator, not from a hardcoded list, so this can't drift from what the tracker prescribes.</p>
        </CardContent>
      </Card>}

      <Card>
        <CardHeader><CardTitle className="text-base">Progression rules</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed">
          <p><strong>Top sets:</strong> the tracker auto-suggests the next weight using RPE + e1RM. <span className="text-emerald-600 dark:text-emerald-400 font-medium">Add</span> when top of range is cleared and RPE is in/under target (jump scales with how much RPE was below target). <span className="text-slate-600 dark:text-slate-400 font-medium">Hold</span> on a 1-rep miss or top-of-range RPE. <span className="text-amber-600 dark:text-amber-400 font-medium">Reduce</span> when RPE blows past target. <span className="text-rose-600 dark:text-rose-400 font-medium">Deload</span> after 2 consecutive missed sessions at the same weight (10% accessories, 15% on heavy CNS lifts).</p>
          <p><strong>Volume:</strong> accessories use straight sets; treat the prescribed rep range as the target, not the cap. RPE 7-8 on accessories.</p>
          <p><strong>Cardio:</strong> Wednesday Zone 2 (HR {ZONE2.heartRate}) for {ZONE2.wednesdayMinutes} min. Sunday optional Z2 walk {ZONE2.sundayMinutes} min if recovery allows (Whoop &gt;65, sleep &gt;7 h). VO2 intervals are NOT programmed in this cut — added cost vs. zone-2 isn't worth it during a deficit on a 322 ng/dL T baseline.</p>
          <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3"><strong>Steps: hold {BASELINE.stepsPerDay.toLocaleString()}/day.</strong> Every phase in this protocol carries the same {BASELINE.stepsPerDay.toLocaleString()}-step target, and that figure is already inside every modelled TDEE — so eating to plan keeps each phase's deficit or surplus at its intended size. Adaptive thermogenesis is modelled separately (entry {(BASELINE.entryAT * 100).toFixed(0)}%, accruing in deficits, unwinding at maintenance, capped at 12%) and applies to BMR plus spontaneous NEAT, not to your deliberate step target. Log steps daily: if your real average drifts well below {BASELINE.stepsPerDay.toLocaleString()}, your true burn is lower than the model and the deficit is smaller than the table claims — which is the far more common failure mode than the reverse.</p>
          <p><strong>M0 discovery (Wk 1-4):</strong> four weeks at maintenance with full build volume. The job of this block is measurement, not loss — you are establishing your real maintenance TDEE from paired intake and weight-trend data before any deficit starts. DEXA + full lab panel at the end.</p>
          <p><strong>Maintenance gates:</strong> every maintenance phase ({PHASES.filter(p => p.type === "maintenance").map(p => p.name).join(", ")}) returns intake to TDEE and restores full {setTargets.build}-set volume. Each ends in a DEXA plus a full lab panel, a re-measured maintenance TDEE, and an explicit go/no-go on the next phase. Cut phases handle their own fatigue management by trimming volume to {setTargets.cut} sets (or {setTargets.deepCut} in the deep cut) and pushing load instead of adding calendar deloads.</p>
          <p><strong>Strength index — the halt criterion.</strong> Six lifts are tracked: {lifts.join(", ")}. Index = {STRENGTH_INDEX_RULE} <strong>Halt rule: {STRENGTH_HALT_RULE}</strong> In a deficit the strength index, not the scale, is what stops the phase — if strength is holding, the cut is working even on a flat week.</p>
          {isRecovery && (
            <p className="text-amber-600 dark:text-amber-500">
              <strong>Recovery variant caveat.</strong> Four of the six standard index lifts
              (back squat, bent-over row, standing overhead press, Romanian deadlift) are not
              in this variant, so the list above substitutes the machine and supported lifts
              that replaced them. The index is normalised to phase start, so it still answers
              &ldquo;am I holding strength?&rdquo; within this variant — but it is{" "}
              <em>not</em> numerically comparable to a standard-plan index, and switching
              variants re-baselines it. Do not read a drop at the switch as strength loss.
            </p>
          )}
          <p><strong>Saturday pull-back trigger:</strong> if Saturday session RPE runs &gt;8 for 2 consecutive weeks, OR Monday e1RM drifts down &gt;5%, cut Saturday volume in half. Persistent fatigue = drop Saturday entirely for that phase. Mon/Tue/Thu/Fri compound work is the priority — Saturday is additive only when recovery supports it.</p>
        </CardContent>
      </Card>
    </div>
  );
}
