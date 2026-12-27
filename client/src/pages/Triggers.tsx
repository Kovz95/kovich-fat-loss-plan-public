import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TRIGGERS } from "@/lib/planData";
import { AlertTriangle, AlertCircle } from "lucide-react";

export default function Triggers() {
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Plan reference · §3 & §9</div>
        <h1 className="text-xl font-semibold tracking-tight">Triggers & adjustment rules</h1>
        <p className="text-sm text-muted-foreground">When to bump kcal, when to re-anchor, when to stop and reassess. The ones that can be checked from your logs run automatically on the Dashboard under <em>Protocol checks</em>.</p>
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">Active triggers</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {TRIGGERS.map(t => (
              <div key={t.name} className={`rounded-md border p-4 ${t.severity === "red" ? "border-destructive/40 bg-destructive/5" : "border-chart-5/40 bg-chart-5/5"}`}>
                <div className="flex items-start gap-2">
                  {t.severity === "red" ? <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 text-chart-5 shrink-0 mt-0.5" />}
                  <div className="flex-1">
                    <div className="font-medium text-sm">{t.name}</div>
                    <div className="text-xs text-muted-foreground mt-1">Condition: <span className="text-foreground">{t.condition}</span></div>
                    <div className="text-xs text-muted-foreground mt-0.5">Action: <span className="text-foreground">{t.action}</span></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Adjustment philosophy</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed">
          <p><strong>Don't react to single days.</strong> One bad weight, one bad recovery, one bad lift — irrelevant. The plan is built on 7-day rolling averages and multi-week pace.</p>
          <p><strong>Don't react under-pace.</strong> If you're losing slightly less than target, do nothing. The plan has built-in slack. Reactive cutting drives FFM loss.</p>
          <p><strong>Do react over-pace.</strong> Losing too fast is the threat — it means you're under-eating relative to what your body actually needs, and FFM is being burned along with fat. The §3 and §9 triggers exist for this reason.</p>
          <p><strong>Re-anchor calmly.</strong> A re-anchor isn't a failure — it's the plan working. If a gate DEXA shows FFM more than 5 lb below that phase's modelled end FFM (the <em>FFM loss budget</em> above), don't start the next deficit: audit protein, training volume and sleep first. The DEXA page flags this automatically.</p>
        </CardContent>
      </Card>
    </div>
  );
}
