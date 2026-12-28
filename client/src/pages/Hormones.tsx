import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PHASES, TARGET } from "@/lib/planData";

// Gate phases = every maintenance phase; each one pairs a DEXA with a full lab panel.
const GATE_WEEKS = PHASES.filter(p => p.type === "maintenance").map(p => p.weekEnd);

export default function Hormones() {
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · §4.1</div>
        <h1 className="text-xl font-semibold tracking-tight">Hormonal protection</h1>
        <p className="text-sm text-muted-foreground">A {TARGET.horizonWeeks}-week protocol with {PHASES.filter(p => p.type !== "maintenance").length} deficit and build phases demands active protection of testosterone, thyroid, and sleep. Every maintenance phase is a gate: labs plus DEXA, and an explicit go/no-go on the next phase. A bad panel stops the next block — that is the point of the gate.</p>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">Non-negotiable floors</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3">Variable</th><th className="pr-3">Floor</th><th className="pr-3">Why</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Fat intake", "0.40 g/lb BW (and ≥25% of intake in a deficit)", "Cholesterol substrate for steroidogenesis. Below this = testosterone dive. Same floor as Macros & Diet."],
                  ["Sleep", "7 hours actual", "In a small study of young men, a week of 5-hour nights lowered daytime testosterone 10–15%."],
                  ["Steps", "8,000/day", "Sub-EAT minimum for insulin sensitivity and mood."],
                  ["Whoop recovery", "≥50 for 3-day rolling avg", "Sustained <50 = nervous-system overdraft. Pause caffeine, add rest day."],
                  ["RHR drift", "+5 bpm over 7-day avg", "Early signal of allostatic load."],
                  ["HRV drift", "-15% off 30-day baseline", "Confirms RHR signal — adjust before bigger problems."],
                ].map(([k, v, w]) => (
                  <tr key={k} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3 font-medium">{k}</td>
                    <td className="pr-3">{v}</td>
                    <td className="pr-3 text-muted-foreground">{w}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Bloodwork cadence</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Function Health panels at every gate phase — <span className="tabular-nums">Wk {GATE_WEEKS.join(", ")}</span> — plus a 12-week post-program follow-up to confirm endocrine recovery. Watch for:</p>
          <ul className="space-y-1 text-muted-foreground ml-4">
            <li>· Total / free testosterone — &gt;30% drop from baseline = re-anchor next phase higher</li>
            <li>· TSH / free T3 — T3 will move first when leptin drops</li>
            <li>· Cortisol AM — sustained &gt;20 µg/dL = recovery problem</li>
            <li>· SHBG — rises with prolonged caloric restriction; rising fast = under-eating fat</li>
            <li>· LDL / ApoB — typically improves; if it doesn't, examine carb composition</li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Recovery essentials</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm leading-relaxed">
          <p><strong>Sleep hygiene:</strong> hard light cutoff 1 hr before bed. Room ≤66 °F. No caffeine past noon, and tighten the cutoff further in the deep cut — the lowest-fuel phase. Whoop sleep coach is honest — defer to it.</p>
          <p><strong>Sauna:</strong> 2-3× per week, 15-20 min at 170-190 °F. Augments growth hormone, supports sleep.</p>
          <p><strong>Stress management:</strong> non-negotiable. Busy stretches at work will spike cortisol — short walks between blocks, no caffeine when stress is already elevated.</p>
        </CardContent>
      </Card>
    </div>
  );
}
