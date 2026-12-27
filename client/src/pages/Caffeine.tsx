import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CAFFEINE_PROTOCOL, DEXA_MILESTONES, VERSION } from "@/lib/planData";
import { AlertTriangle, Coffee } from "lucide-react";

export default function Caffeine() {
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · §4.2</div>
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2"><Coffee className="w-5 h-5 text-primary" /> Caffeine protocol</h1>
        <p className="text-sm text-muted-foreground">Caffeine works — use it on training days, protect sleep, and step down at maintenance gates so adenosine sensitivity doesn't blunt. Spec {VERSION} caps the ceiling at 200 mg/day in cut phases and steps it down to 150 mg at every maintenance gate.</p>
      </header>

      <Card className="border-destructive/40 bg-destructive/5">
        <CardContent className="pt-6 flex gap-3 items-start">
          <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-medium">Critical rule</div>
            <p className="text-muted-foreground mt-1">Skip caffeine entirely on DEXA mornings (<span className="tabular-nums">Wk {DEXA_MILESTONES.map(m => m.week).join(", ")}</span>). Caffeine acutely shifts body water and can move BIA-adjacent measurements. Track your real composition, not your hydration state.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">By phase</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Phase</th>
                  <th className="pr-3">Daily ceiling</th>
                  <th className="pr-3">Pre-workout</th>
                  <th className="pr-3">Cutoff</th>
                  <th className="pr-3">Free days</th>
                </tr>
              </thead>
              <tbody>
                {CAFFEINE_PROTOCOL.map(p => (
                  <tr key={p.phase} className={`border-b border-border last:border-0 ${p.phase.includes("DELOAD") ? "bg-accent/40" : ""}`}>
                    <td className="py-2 pr-3 font-medium">{p.phase}</td>
                    <td className="pr-3">{p.ceiling}</td>
                    <td className="pr-3">{p.preWorkout}</td>
                    <td className="pr-3">{p.cutoff}</td>
                    <td className="pr-3 text-muted-foreground">{p.freeDay}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Phase notes</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed">
          {CAFFEINE_PROTOCOL.map(p => (
            <div key={p.phase} className={`border-l-2 pl-4 ${p.phase.includes("DELOAD") ? "border-destructive" : "border-primary/40"}`}>
              <div className="font-medium">{p.phase}</div>
              <p className="text-muted-foreground mt-1">{p.notes}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Wearable cross-check</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Signal</th><th className="pr-3">Threshold</th><th className="pr-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Whoop sleep need vs. actual", "Deficit &gt;1 hr for 3 days", "Cut caffeine by 50% next 5 days"],
                  ["Whoop recovery", "&lt;50 for 3-day rolling avg", "Pause caffeine entirely"],
                  ["Oura sleep latency", "&gt;25 min for 3 nights", "Move cutoff to 10 AM, cut PM caffeine"],
                  ["RHR", "+5 bpm over 7-day avg", "Drop one dose for 5 days"],
                  ["HRV", "-15% off 30-day baseline", "Force a free day, reassess"],
                ].map(([s, t, a]) => (
                  <tr key={s} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3 font-medium">{s}</td>
                    <td className="pr-3 text-muted-foreground" dangerouslySetInnerHTML={{ __html: t }} />
                    <td className="pr-3">{a}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
