import { useState, useEffect } from "react";
import { Timer } from "lucide-react";

// ============================================================
// Workout timer — elapsed time since session.createdAt. SQLite stores
// CURRENT_TIMESTAMP as UTC 'YYYY-MM-DD HH:MM:SS', so parse as UTC.
// Live-ticks every second while the session is not marked complete.
// ============================================================
function parseSqliteUtc(ts: string | null | undefined): number | null {
  if (!ts) return null;
  // Accept both 'YYYY-MM-DD HH:MM:SS' (sqlite default) and ISO strings.
  const s = ts.includes("T") ? ts : ts.replace(" ", "T") + "Z";
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}
function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}
export function WorkoutTimer({ createdAt, completed }: { createdAt: string | null | undefined; completed: boolean }) {
  const startMs = parseSqliteUtc(createdAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (completed) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [completed]);
  if (startMs == null) return null;
  const elapsed = (completed ? Math.max(now, startMs) : now) - startMs;
  return (
    <span
      data-testid="workout-timer"
      className={`inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs tabular-nums ${completed ? "text-muted-foreground" : "text-foreground"}`}
      title={completed ? "Session marked complete" : "Elapsed session time"}
    >
      <Timer className="w-3 h-3" />
      {formatElapsed(elapsed)}
    </span>
  );
}
