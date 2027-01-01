import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CircleDashed, Dumbbell } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { DailyLog, WorkoutDay } from "@shared/schema";
import { parseLocalISO } from "@/lib/progress";
import {
  WEEKDAY_LABELS, monthGrid, monthKeyOf, monthLabel, shiftMonth,
  statusByDate, currentStreak, monthSummary, missingParts, isRestDay,
  type LogStatus, type MissingPart,
} from "@/lib/logCalendar";

const MISSING_TEXT: Record<MissingPart, string> = {
  weight: "weight",
  calories: "calories",
  workout: "weight session",
};
/** "weight", "weight and calories", "weight, calories and weight session" */
function missingText(parts: MissingPart[]): string {
  const words = parts.map(p => MISSING_TEXT[p]);
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
function statusText(s: LogStatus, missing: MissingPart[]): string {
  if (s === "logged") return "complete";
  if (s === "partial") return `partly logged, missing ${missingText(missing)}`;
  return "not logged";
}

/**
 * Month view of the daily log. A day gets a tick once it has a morning
 * weight, calories and a weight training session; a rest day needs no
 * session. Pick any day to open it in the entry form.
 */
export function LogCalendar({
  logs, workoutDays, selected, today, onSelect,
}: {
  logs: DailyLog[];
  /** Dates with a logged weight session. */
  workoutDays: WorkoutDay[];
  /** The date currently open in the entry form. */
  selected: string;
  today: string;
  onSelect: (dateISO: string) => void;
}) {
  const [month, setMonth] = useState(monthKeyOf(selected));
  // Follow the entry form: picking a date in another month (date field, or a
  // day here) brings that month into view.
  useEffect(() => { setMonth(monthKeyOf(selected)); }, [selected]);

  const workoutByDate = useMemo(() => new Map(workoutDays.map(w => [w.date, w])), [workoutDays]);
  const trainedDates = useMemo(() => new Set(workoutDays.map(w => w.date)), [workoutDays]);
  const status = useMemo(() => statusByDate(logs, trainedDates), [logs, trainedDates]);
  const byDate = useMemo(() => new Map(logs.map(l => [l.date, l])), [logs]);
  const rows = monthGrid(month);
  const summary = monthSummary(status, month, today);
  const streak = currentStreak(status, today);
  const thisMonth = monthKeyOf(today);

  return (
    <Card data-testid="log-calendar">
      <CardHeader className="space-y-2">
        <CardTitle className="text-base flex items-center justify-between gap-3 flex-wrap">
          <span>Log calendar</span>
          <div className="flex items-center gap-1">
            {month !== thisMonth && (
              <Button
                type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs"
                data-testid="button-cal-today"
                onClick={() => setMonth(thisMonth)}
              >
                This month
              </Button>
            )}
            <Button
              type="button" variant="outline" size="icon" className="h-8 w-8"
              aria-label="Previous month" data-testid="button-cal-prev"
              onClick={() => setMonth(m => shiftMonth(m, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span
              className="min-w-[8.5rem] text-center text-sm font-medium tabular-nums"
              data-testid="text-cal-month" aria-live="polite"
            >
              {monthLabel(month)}
            </span>
            <Button
              type="button" variant="outline" size="icon" className="h-8 w-8"
              aria-label="Next month" data-testid="button-cal-next"
              onClick={() => setMonth(m => shiftMonth(m, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardTitle>
        <p className="text-xs text-muted-foreground tabular-nums" data-testid="text-cal-summary">
          {summary.elapsed > 0
            ? `${summary.logged} of ${summary.elapsed} ${summary.elapsed === 1 ? "day" : "days"} complete${month === thisMonth ? " so far this month" : ""}`
            : month > thisMonth ? "Nothing to log yet" : "No entries this month"}
          {summary.partial > 0 && ` · ${summary.partial} partly logged`}
          {streak > 0 && ` · ${streak}-day streak`}
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label={monthLabel(month)}>
          {WEEKDAY_LABELS.map(w => (
            <div key={w} role="columnheader" className="pb-1 text-center text-[11px] uppercase tracking-wider text-muted-foreground">
              {w}
            </div>
          ))}
          {rows.flat().map((d, i) => {
            if (!d) return <div key={`blank-${i}`} aria-hidden="true" />;
            const s = status.get(d) ?? "none";
            const log = byDate.get(d);
            const workout = workoutByDate.get(d);
            const missing = missingParts(log, d, !!workout);
            // Only say "rest" where the day was actually logged as one.
            const restShown = !workout && !!log && isRestDay(log, d);
            const isFuture = d > today && !log && !workout; // a future day with an entry stays open so it can be deleted
            const isToday = d === today;
            const isSelected = d === selected;
            const dayNum = Number(d.slice(8));
            const longDate = parseLocalISO(d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
            return (
              <button
                key={d}
                type="button"
                role="gridcell"
                data-testid={`cal-day-${d}`}
                data-status={s}
                disabled={isFuture}
                aria-label={`${longDate}${isToday ? ", today" : ""}, ${isFuture ? "not yet" : statusText(s, missing)}`}
                aria-pressed={isSelected}
                onClick={() => onSelect(d)}
                className={
                  "relative flex min-h-[3.5rem] flex-col rounded-md border p-1.5 text-left transition-colors sm:min-h-[4.25rem] sm:p-2 " +
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background " +
                  (isFuture
                    ? "cursor-default border-transparent text-muted-foreground/40 "
                    : s === "logged"
                      ? "border-primary/40 bg-primary/10 hover:bg-primary/20 "
                      : s === "partial"
                        ? "border-dashed border-chart-2/50 hover:bg-muted "
                        : "border-border hover:bg-muted ") +
                  (isSelected ? "ring-2 ring-primary ring-offset-1 ring-offset-background " : "")
                }
              >
                <span className="flex flex-col items-start gap-0.5 sm:flex-row sm:justify-between sm:gap-1">
                  <span
                    className={
                      "text-xs tabular-nums leading-5 " +
                      (isToday
                        ? "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 font-semibold text-background"
                        : s === "none" && !isFuture ? "text-muted-foreground" : "font-medium")
                    }
                  >
                    {dayNum}
                  </span>
                  {s === "logged" && (
                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground sm:h-5 sm:w-5">
                      <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" strokeWidth={3} aria-hidden="true" />
                    </span>
                  )}
                  {s === "partial" && <CircleDashed className="h-4 w-4 shrink-0 text-chart-2 sm:h-5 sm:w-5" aria-hidden="true" />}
                </span>
                {(workout || restShown || (log && (log.morningWeight != null || log.kcal != null))) && (
                  <span className="mt-auto hidden text-[11px] leading-tight tabular-nums text-muted-foreground sm:block">
                    {log?.morningWeight != null && <span className="block text-foreground">{log.morningWeight.toFixed(1)} lb</span>}
                    {log?.kcal != null && <span className="block">{log.kcal.toLocaleString()} kcal</span>}
                    {workout && (
                      <span className="flex items-center gap-1" data-testid={`cal-workout-${d}`}>
                        <Dumbbell className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{workout.labels.join(", ") || "Session"}</span>
                      </span>
                    )}
                    {restShown && <span className="block" data-testid={`cal-rest-${d}`}>Rest day</span>}
                  </span>
                )}
                {workout && (
                  <Dumbbell className="mt-auto h-3 w-3 shrink-0 text-muted-foreground sm:hidden" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
            </span>
            Complete (weight, calories and a weight session; rest days need no session)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CircleDashed className="h-4 w-4 shrink-0 text-chart-2" aria-hidden="true" />
            Partly logged (something missing)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Dumbbell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Weight session logged
          </span>
          <span>Pick a day to open it in the entry above.</span>
        </div>
      </CardContent>
    </Card>
  );
}
