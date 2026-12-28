import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "wouter";
import { PROTOCOL_TABLES } from "@/lib/protocolTables";
import { PHASES, VERSION, PROTOCOL_VERSION } from "@/lib/planData";
import PhaseTable from "@/components/PhaseTable";
import { Table2, Info, Layers } from "lucide-react";

const { tdeeCols, tdeeRows } = PROTOCOL_TABLES;

export default function ProtocolTables() {
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          Plan reference · §3 · spec {VERSION} / protocol {PROTOCOL_VERSION}
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Phase table</h1>
        <p className="text-sm text-muted-foreground">
          Every phase of the plan in one table, then the model its calorie numbers come from. These are{" "}
          <strong className="text-foreground">projections, not daily targets</strong>: what you eat always comes from the{" "}
          <Link href="/empirical" className="text-primary hover:underline">Empirical Plan</Link>, worked out from your{" "}
          <em>measured</em> weight and observed TDEE.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4 text-primary" /> All {PHASES.length} phases
          </CardTitle>
        </CardHeader>
        <CardContent><PhaseTable /></CardContent>
      </Card>

      {/* ---- §5 component-model TDEE (replaces the old §3.1 lookup table) --- */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Table2 className="h-4 w-4 text-primary" /> §5 — Component-model TDEE
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            v3.5 <strong className="text-foreground">dropped the printed weight × weeks-in-deficit lookup table</strong> and derives
            maintenance TDEE from a transparent component model instead. TDEE is built up from BMR, activity thermogenesis, and the
            energy cost of steps and lifting, then adjusted for adaptive thermogenesis:
          </p>
          <div className="rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed space-y-1 tabular-nums overflow-x-auto">
            <div>BMR      = 10·kg + 6.25·187.96 − 5·age + 5&nbsp;&nbsp;<span className="text-muted-foreground">(Mifflin–St Jeor, height fixed)</span></div>
            <div>subtotal = (BMR + 0.10·BMR)·(1 − AT) + walk_net + lift_net</div>
            <div>TDEE     = (subtotal + 0.10·intake) / 0.90&nbsp;&nbsp;<span className="text-muted-foreground">(TEF on intake, solved jointly)</span></div>
          </div>
          <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-5">
            <li>
              <strong className="text-foreground">AT (adaptive thermogenesis):</strong> starts 0.09, +0.0055 per deficit week,
              −0.0150 per maintenance week, capped 0.12 — applied to BMR + spontaneous NEAT only.
            </li>
            <li>
              <strong className="text-foreground">Protein:</strong> FFM<sub>avg</sub> (lb) × 0.4536 × g/kg, where g/kg = 2.4 build/maintenance,
              2.8 cut, 3.1 deep cut (sub-12% BF).
            </li>
            <li>
              <strong className="text-foreground">Fat:</strong> in a deficit, max(intake·0.25/9, weight·0.40); otherwise weight·0.40.{" "}
              <strong className="text-foreground">Carbs:</strong> the remainder. <strong className="text-foreground">Rest-day floor:</strong> BMR.
            </li>
            <li>Model carries a <strong className="text-foreground">±225 kcal</strong> band, biased toward overstatement.</li>
          </ul>
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
            <span className="font-medium text-foreground">Empirical override (§5):</span>{" "}
            after <strong>4 weeks</strong> of paired data, the model is replaced by{" "}
            <span className="font-mono text-xs">observed_TDEE = mean intake + (trend × kcal_per_lb / 7)</span>. This works{" "}
            <em>during</em> a deficit — no separate maintenance phase is required to re-baseline.
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer hover:text-foreground">
              Internal fallback grid (weight × weeks-in-deficit) — used only for the day-0 estimate before your own data exists
            </summary>
            <p className="mt-2 mb-2 flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              This grid is a fast approximation of the component model above at 12,000 steps and 5 sessions/week. It is no longer
              printed in the protocol; the app keeps it only to seed the Empirical Plan before ~4 weeks of paired data exist. The full
              0→12% AT spread is ~263–283 kcal, inside the ±225 band already on TDEE.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b">
                    <th className="text-left font-medium py-1.5 pr-3 whitespace-nowrap">Weight (lb)</th>
                    {tdeeCols.map((c) => (
                      <th key={c.weeks} className="text-right font-medium py-1.5 px-3 whitespace-nowrap">
                        <div>{c.weeks}</div>
                        <div className="text-[10px] font-normal text-muted-foreground">AT {c.at}%</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tdeeRows.map((r) => (
                    <tr key={r.wt} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-1 pr-3 font-medium tabular-nums">{r.wt}</td>
                      {r.vals.map((val, i) => (
                        <td key={i} className="py-1 px-3 text-right tabular-nums">{val.toLocaleString()}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </CardContent>
      </Card>

    </div>
  );
}
