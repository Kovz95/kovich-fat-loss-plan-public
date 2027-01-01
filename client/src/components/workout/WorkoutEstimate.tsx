import { Hourglass } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { Exercise, SetLog, Settings } from "@shared/schema";
import { estimateWorkout, formatAbout } from "@shared/workoutDuration";
import { effectiveRestSeconds } from "@shared/restTimers";

// ============================================================
// Workout time estimate — "about how long will this take?"
//
//   <WorkoutEstimate exercises={...} />                 day picker, before starting
//   <WorkoutEstimate exercises={...} sets={...} />      open session: adds time left
//
// The arithmetic lives in shared/workoutDuration.ts. This only renders it.
// ============================================================

const BASIS =
  "Estimate from the plan's sets and reps and your rest timers: about 3 s a rep, the Main lifts or " +
  "Accessories rest time (or an exercise's own), supersets back to back, 90 s to change stations, " +
  "and the cardio minutes as written.";

/** Working sets logged per exercise — the same rule the exercise cards use for "3/4". */
function loggedByExercise(sets: SetLog[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const s of sets) {
    if (s.isWarmup || !(s.isWorking ?? true) || s.weightLb == null || s.reps == null) continue;
    out[s.exerciseId] = (out[s.exerciseId] ?? 0) + 1;
  }
  return out;
}

export function WorkoutEstimate({
  exercises, sets, completed = false,
}: {
  exercises: Exercise[];
  /** Sets logged in the open session. Omit on the day picker. */
  sets?: SetLog[];
  completed?: boolean;
}) {
  const inSession = sets != null;
  // Rest between sets is whatever the rest timer will count down for each exercise.
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const timed = exercises.map((e) => ({ ...e, restSeconds: effectiveRestSeconds(e, settings) }));
  const est = estimateWorkout(timed, inSession ? loggedByExercise(sets) : {});
  if (est.totalMin <= 0) return null;

  const parts = [
    est.liftingMin > 0 ? `lifting ${formatAbout(est.liftingMin)}` : null,
    est.cardioMin > 0 ? `cardio ${formatAbout(est.cardioMin)}` : null,
  ].filter(Boolean).join(" + ");

  if (inSession) {
    const left = est.remainingMin;
    // Rounded to 5 min like the total, to the minute for the last stretch. Hidden while it
    // would only repeat the total ("Est. 1h 25m · about 1h 25m left").
    const leftText = left < 20 ? `${Math.max(1, Math.round(left))} min` : formatAbout(left);
    return (
      <span
        data-testid="workout-estimate"
        title={`${parts}. ${BASIS}`}
        className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs tabular-nums text-muted-foreground whitespace-nowrap"
      >
        <Hourglass className="w-3 h-3" />
        Est. {formatAbout(est.totalMin)}
        {!completed && left > 0 && leftText !== formatAbout(est.totalMin) && (
          <span className="text-foreground">· about {leftText} left</span>
        )}
      </span>
    );
  }

  return (
    <div data-testid="workout-estimate" title={BASIS} className="text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 text-foreground">
        <Hourglass className="w-3 h-3" />
        About {formatAbout(est.totalMin)}
      </span>
      <span className="block">
        {est.sets} sets{parts.includes("+") ? ` · ${parts}` : ""}
      </span>
    </div>
  );
}
