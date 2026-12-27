import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";

type WorkoutSession = {
  id: number;
  date: string;
  dayTemplate: string | null;
  completed: boolean;
  createdAt: string | null;
};

/**
 * Cross-device "session in progress" indicator.
 *
 * Session state is entirely server-driven. This banner shows when the
 * server reports a workout_session row with completed=0. Polls every 15s
 * and refetches on window focus (which is also globally enabled). There
 * is no localStorage involved — closing the session on any device hits
 * /api/workout-sessions/{id} with completed=true, and within ~15s every
 * other device drops the banner.
 */
export default function ResumeSessionBanner() {
  const [location, setLocation] = useLocation();

  const { data: sessions } = useQuery<WorkoutSession[]>({
    queryKey: ["/api/workout-sessions"],
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  // Most recent incomplete session (sessions list is newest-first).
  const resumable = (sessions ?? []).find((s) => !s.completed);

  if (!resumable) return null;

  // Don't self-nag while the user is already on the Workout Tracker page;
  // the active session is rendered prominently there.
  if (location === "/workout-tracker") return null;

  const label = resumable.dayTemplate ?? "Blank session";
  const elapsedLabel = (() => {
    if (!resumable.createdAt) return "";
    const ms = Date.now() - Date.parse(resumable.createdAt);
    if (!Number.isFinite(ms) || ms < 0) return "";
    const mins = Math.floor(ms / 60_000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m elapsed`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem === 0 ? `${hrs}h elapsed` : `${hrs}h ${rem}m elapsed`;
  })();

  return (
    <div className="mb-4 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium leading-tight">
          Workout session in progress
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {label} \u00b7 started {resumable.date}
          {elapsedLabel ? ` \u00b7 ${elapsedLabel}` : ""}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setLocation("/workout-tracker")}
        className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 transition"
      >
        <Play className="w-3.5 h-3.5" />
        Resume
      </button>
    </div>
  );
}
