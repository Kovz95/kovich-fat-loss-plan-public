import { useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { CheckCircle2, AlertTriangle, Link2, RefreshCw, Unplug } from "lucide-react";

type ProviderStatus = {
  label: string; configured: boolean; connected: boolean;
  connectedAt: string | null; lastSyncAt: string | null; lastError: string | null; redirectUri: string | null;
};
type Status = {
  publicUrl: string | null;
  whoop: ProviderStatus; oura: ProviderStatus; withings: ProviderStatus;
  priority: Record<string, string[]>;
  prefs: Prefs;
  weightAllowed: { whoop: boolean; oura: boolean; withings: boolean };
};
type Prefs = { steps: "oura" | "whoop"; weight: "manual" | "withings" | "whoop" | "oura" };
type Metric = { date: string; source: string; field: string; value: number };

const FIELD_LABEL: Record<string, string> = {
  morningWeight: "Weight (lb)", kcal: "Calories", proteinG: "Protein", carbG: "Carbs", fatG: "Fat",
  steps: "Steps", whoopRecovery: "Recovery %", whoopStrain: "Strain", ouraSleepScore: "Oura sleep score",
  sleepHours: "Sleep (h)", rhr: "Resting HR", hrv: "HRV (ms)",
};
const SOURCE_LABEL: Record<string, string> = { whoop: "WHOOP", oura: "Oura", withings: "Withings" };

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};

export default function Connections() {
  const { toast } = useToast();
  const { data } = useQuery<Status>({ queryKey: ["/api/integrations"] });
  const { data: recent = [] } = useQuery<Metric[]>({ queryKey: ["/api/integrations/recent"] });

  // Show the result of an OAuth round-trip (?result=... on the hash route).
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("result");
    if (result) {
      toast({ title: result });
      window.history.replaceState(null, "", "/#/connections");
    }
  }, [toast]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/integrations"] });
    queryClient.invalidateQueries({ queryKey: ["/api/integrations/recent"] });
    queryClient.invalidateQueries({ queryKey: ["/api/daily-logs"] });
    queryClient.invalidateQueries({ queryKey: ["/api/integrations/day"] });
  };
  const sync = useMutation({
    mutationFn: async (p: string) => (await apiRequest("POST", `/api/integrations/${p}/sync`)).json(),
    onSuccess: (r: { days: number }, p) => { refresh(); toast({ title: `${SOURCE_LABEL[p]} synced`, description: `${r.days} day(s) updated.` }); },
    onError: (e: Error, p) => { refresh(); toast({ title: `${SOURCE_LABEL[p]} sync failed`, description: e.message, variant: "destructive" }); },
  });
  const savePrefs = useMutation({
    mutationFn: async (next: Partial<Prefs>) => (await apiRequest("PUT", "/api/integrations/prefs", next)).json(),
    onSuccess: () => { refresh(); toast({ title: "Data source updated", description: "Recent days in your Daily Log have switched over." }); },
    onError: (e: Error) => toast({ title: "Couldn't change the source", description: e.message, variant: "destructive" }),
  });
  const disconnect = useMutation({
    mutationFn: async (p: string) => (await apiRequest("DELETE", `/api/integrations/${p}`)).json(),
    onSuccess: refresh,
  });

  const byDate = new Map<string, Metric[]>();
  for (const m of recent) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Track</div>
        <h1 className="text-xl font-semibold tracking-tight">Connections</h1>
        <p className="text-sm text-muted-foreground max-w-3xl">
          WHOOP and Oura sync automatically every two hours. Choose which device supplies steps and weight below; calories and macros you type in the Daily Log.
          Device numbers only fill <strong className="text-foreground">empty</strong> Daily Log fields, or fields a device filled before —
          anything you type yourself always wins.
        </p>
      </header>

      {data && (
        <Card data-testid="card-sources">
          <CardHeader><CardTitle className="text-base">Data sources</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            {([
              { key: "steps" as const, label: "Steps", options: [["oura", "Oura"], ["whoop", "WHOOP"]] },
              { key: "weight" as const, label: "Weight", options: [["manual", "Type it myself"], ["withings", "Withings scale"], ["whoop", "WHOOP"], ["oura", "Oura"]] },
            ]).map(row => (
              <div key={row.key} className="flex flex-wrap items-center gap-2">
                <span className="w-16 text-muted-foreground">{row.label}</span>
                {row.options.map(([value, text]) => (
                  <Button key={value} size="sm" variant={data.prefs[row.key] === value ? "default" : "outline"}
                    disabled={savePrefs.isPending} data-testid={`button-${row.key}-${value}`}
                    onClick={() => data.prefs[row.key] !== value && savePrefs.mutate({ [row.key]: value } as Partial<Prefs>)}>
                    {text}
                  </Button>
                ))}
              </div>
            ))}
            {data.prefs.weight === "withings" && (
              <div className="text-xs text-muted-foreground space-y-1">
                <p>Your first Withings weigh-in each day becomes that day's weight. Readings more than 10% from your recent weight are ignored.</p>
                {!data.weightAllowed.withings && (
                  <p className="text-destructive flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Connect Withings below.</p>
                )}
              </div>
            )}
            {data.prefs.weight !== "manual" && data.prefs.weight !== "withings" && (() => {
              const p = data.prefs.weight as "whoop" | "oura";
              const name = SOURCE_LABEL[p];
              return (
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>
                    {name} only shares your <strong className="text-foreground">current</strong> profile weight. Whenever it changes —
                    you weigh in through the {name} app, or it picks up your scale — the first new weight that day goes into today's log.
                    If it doesn't change, nothing is filled, so you can still type it.
                  </p>
                  {!data.weightAllowed[p] && (
                    <p className="text-destructive flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Reconnect {name} below to give the tracker permission to read your weight.
                    </p>
                  )}
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}


      {data && !data.publicUrl && (
        <div className="rounded-md border border-chart-5/40 bg-chart-5/10 p-3 text-sm flex gap-2">
          <AlertTriangle className="w-4 h-4 text-chart-5 shrink-0 mt-0.5" />
          <span>Set <code>PUBLIC_URL</code> on the server (your HTTPS address) before connecting WHOOP or Oura — their sign-in sends you back to it. See the README.</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {(["withings", "whoop", "oura"] as const).map(p => {
          const s = data?.[p];
          return (
            <Card key={p} data-testid={`card-${p}`}>
              <CardHeader>
                <CardTitle className="text-base flex items-center justify-between">
                  <span>{SOURCE_LABEL[p]}</span>
                  {s?.connected
                    ? <span className="text-xs font-normal text-primary flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Connected</span>
                    : <span className="text-xs font-normal text-muted-foreground">Not connected</span>}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">
                  {p === "whoop"
                    ? "Recovery %, HRV, resting HR, sleep hours and day strain."
                    : p === "oura"
                      ? "Sleep score, sleep hours, HRV and lowest resting HR. Needs an active Oura Membership."
                      : "Your scale's morning weigh-in. Free — no membership needed."}
                </p>
                {s?.connected && (
                  <div className="text-xs text-muted-foreground">Last sync: {ago(s.lastSyncAt)}</div>
                )}
                {s?.lastError && (
                  <div className="text-xs text-destructive break-words">{s.lastError}</div>
                )}
                {!s?.configured && (
                  <div className="text-xs text-muted-foreground">
                    Not set up yet: add {p === "whoop" ? "WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET" : p === "oura" ? "OURA_CLIENT_ID / OURA_CLIENT_SECRET" : "WITHINGS_CLIENT_ID / WITHINGS_CLIENT_SECRET"} and PUBLIC_URL to the server's .env.
                    {s?.redirectUri && <> Redirect URI to register: <code className="break-all">{s.redirectUri}</code></>}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {s?.configured && (
                    <Button asChild size="sm" variant={s.connected ? "outline" : "default"} data-testid={`button-connect-${p}`}>
                      <a href={`/api/integrations/${p}/connect`}><Link2 className="w-4 h-4 mr-1.5" />{s.connected ? "Reconnect" : "Connect"}</a>
                    </Button>
                  )}
                  {s?.connected && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => sync.mutate(p)} disabled={sync.isPending} data-testid={`button-sync-${p}`}>
                        <RefreshCw className={`w-4 h-4 mr-1.5 ${sync.isPending && sync.variables === p ? "animate-spin" : ""}`} />Sync now
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => disconnect.mutate(p)} data-testid={`button-disconnect-${p}`}>
                        <Unplug className="w-4 h-4 mr-1.5" />Disconnect
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>


      <Card>
        <CardHeader><CardTitle className="text-base">Received in the last 7 days</CardTitle></CardHeader>
        <CardContent>
          {byDate.size === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing yet. Connect a device to see its numbers here.</p>
          ) : (
            <div className="space-y-3">
              {Array.from(byDate.entries()).map(([date, ms]) => (
                <div key={date} className="text-sm">
                  <div className="font-medium tabular-nums">{date}</div>
                  <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 mt-1">
                    {ms.map(m => (
                      <span key={m.source + m.field} className="tabular-nums">
                        {FIELD_LABEL[m.field] ?? m.field}: <span className="text-foreground">{Number.isInteger(m.value) ? m.value : m.value.toFixed(1)}</span> <span className="opacity-70">({SOURCE_LABEL[m.source] ?? m.source})</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-muted-foreground">
                When two devices report the same thing, the Daily Log uses: sleep hours Oura → WHOOP; HRV and resting HR WHOOP → Oura; steps and weight as chosen under Data sources.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
