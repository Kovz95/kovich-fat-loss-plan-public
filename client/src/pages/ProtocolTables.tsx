import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "wouter";
import { PROTOCOL_TABLES } from "@/lib/protocolTables";
import { VERSION, PROTOCOL_VERSION } from "@/lib/planData";
import { cn } from "@/lib/utils";
import { Table2, Info, Layers, TrendingDown } from "lucide-react";

const { tdeeCols, tdeeRows, deficits, versions } = PROTOCOL_TABLES;

// ---- shared cell helpers ---------------------------------------------------
function typeTone(t: string): string {
  if (t === "cut" || t === "deep_cut" || t === "deep cut") return "text-[color:var(--chart-terra,#A84B2F)]";
  if (t === "build") return "text-primary";
  return "text-muted-foreground"; // maintenance / gate
}
function fmtRate(r: number): string {
  if (r === 0) return "—";
  return `${r > 0 ? "+" : ""}${r.toFixed(2)}`;
}
function fmtDeficit(d: number): string {
  if (d === 0) return "0";
  return d > 0 ? `−${d}` : `+${Math.abs(d)}`;
}

export default function ProtocolTables() {
  const [active, setActive] = useState<string>(versions[0].id);
  const v = versions.find((x) => x.id === active) ?? versions[0];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          Plan reference · §3 · spec {VERSION} / protocol {PROTOCOL_VERSION}
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Full protocol tables</h1>
        <p className="text-sm text-muted-foreground">
          Everything the model runs on, in one place: the <strong className="text-foreground">§3.1 phase deficits</strong>, the{" "}
          <strong className="text-foreground">§5 component-model TDEE</strong> (which replaced the old printed lookup table in v3.5), and both{" "}
          <strong className="text-foreground">outcome-forecast scenarios</strong> — v1 realistic and v2 novice-favourable — with all 18 phases each. These
          forecast tables are <strong className="text-foreground">projections, not daily targets</strong>: your actual intake always comes from{" "}
          <Link href="/empirical" className="text-primary hover:underline">Empirical Plan</Link>, which is computed from your{" "}
          <em>measured</em> weight and observed TDEE, never from the forecast weight below.
        </p>
      </header>

      {/* ---- §3.1 phase deficits ------------------------------------------- */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingDown className="h-4 w-4 text-primary" /> §3.1 — Phase deficits
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b">
                  <th className="text-left font-medium py-2 pr-3">Phase</th>
                  <th className="text-left font-medium py-2 px-3">Type</th>
                  <th className="text-right font-medium py-2 pl-3 whitespace-nowrap">Deficit (kcal/day)</th>
                </tr>
              </thead>
              <tbody>
                {deficits.map((d) => (
                  <tr key={d.phase} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-1.5 pr-3 font-medium">{d.phase}</td>
                    <td className={cn("py-1.5 px-3 capitalize", typeTone(d.type))}>{d.type}</td>
                    <td className="py-1.5 pl-3 text-right tabular-nums">{fmtDeficit(d.deficit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3 flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            Deficit is the <strong>design choice</strong>; rate is the derived output. Negative values are surpluses (builds). Deficits are identical
            across both forecast versions — only rate, duration and composition differ.
          </p>
        </CardContent>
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

      {/* ---- version forecast tables (v1 / v2) ----------------------------- */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4 text-primary" /> Outcome forecasts — full 18-phase tables
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* version switcher */}
          <div className="flex flex-wrap gap-2">
            {versions.map((ver) => (
              <button
                key={ver.id}
                onClick={() => setActive(ver.id)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-sm transition-colors",
                  active === ver.id
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background hover:bg-muted/60 text-foreground"
                )}
              >
                <span className="font-semibold uppercase mr-1.5">{ver.id}</span>
                {ver.label}
              </button>
            ))}
          </div>

          {/* endpoint summary for the active version */}
          <div className="rounded-lg border bg-muted/30 p-3 text-sm">
            <span className="font-medium">Endpoint ({v.id}):</span>{" "}
            <span className="tabular-nums">{v.endpoint.lb} lb</span> at{" "}
            <span className="tabular-nums">{v.endpoint.bf}%</span> BF · FFM{" "}
            <span className="tabular-nums">{v.endpoint.ffm} lb</span> · raw FFMI{" "}
            <span className="tabular-nums">{v.endpoint.ffmi}</span> · by Wk{" "}
            <span className="tabular-nums">{v.endpoint.weeks}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b">
                  <th className="text-left font-medium py-2 pr-2 whitespace-nowrap">#</th>
                  <th className="text-left font-medium py-2 px-2 whitespace-nowrap">Phase</th>
                  <th className="text-left font-medium py-2 px-2">Type</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Weeks</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Wk range</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Start lb</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">End lb</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Deficit</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">TDEE</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Intake</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">AT %</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">Rate lb/wk</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">End BF%</th>
                  <th className="text-right font-medium py-2 px-2 whitespace-nowrap">End FFM</th>
                  <th className="text-right font-medium py-2 pl-2 whitespace-nowrap">FFMI</th>
                </tr>
              </thead>
              <tbody>
                {v.phases.map((p) => (
                  <tr key={p.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-1.5 pr-2 tabular-nums text-muted-foreground">{p.id}</td>
                    <td className="py-1.5 px-2 font-medium whitespace-nowrap">{p.name}</td>
                    <td className={cn("py-1.5 px-2 capitalize whitespace-nowrap", typeTone(p.type))}>
                      {p.type.replace("_", " ")}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.weeks}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">{p.startWeek}–{p.endWeek}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.startLb.toFixed(1)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.endLb.toFixed(1)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{fmtDeficit(p.deficit)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.tdee.toLocaleString()}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.intake.toLocaleString()}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.at.toFixed(1)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{fmtRate(p.rate)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.endBf.toFixed(1)}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">{p.endFfm.toFixed(1)}</td>
                    <td className="py-1.5 pl-2 text-right tabular-nums">{p.ffmi.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              <strong>v1 (realistic)</strong> lands at {versions[0].endpoint.lb} lb / {versions[0].endpoint.bf}% BF (FFM {versions[0].endpoint.ffm} lb) by
              Wk {versions[0].endpoint.weeks}; <strong>v2 (novice-favourable)</strong> at {versions[1].endpoint.lb} lb / {versions[1].endpoint.bf}% BF
              (FFM {versions[1].endpoint.ffm} lb) by Wk {versions[1].endpoint.weeks}. Intake here is the modelled forecast intake at each phase&apos;s
              weight — the live app always recomputes intake from your measured weight instead.
            </span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
