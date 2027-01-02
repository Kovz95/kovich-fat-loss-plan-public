import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BellRing, Timer, Volume2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { LOUD_RING_CHANGED, loudRingOn, setLoudRing, startRingTrack } from "@/lib/loudRing";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Settings } from "@shared/schema";
import { REST_TIMER_CHOICES, formatRestClock, restTimerSeconds } from "@shared/restTimers";
import { ALERTS_CHANGED, getAlertState, serverAlertStatus, turnOffAlerts, turnOnAlerts, type AlertState, type ServerAlertStatus } from "@/lib/push";

// ============================================================
// The tracker's two rest timers, and the switch for ringing when the app is
// closed. Both timers are saved on the server (settings), so they apply to
// every exercise of that kind, on every device, in every later session.
// ============================================================

const TEST_DELAY_S = 10;
const RING_TEST_DELAY_S = 8;

const serviceName = (host: string) =>
  /push\.apple\.com$/.test(host) ? "Apple" : /googleapis\.com$/.test(host) ? "Google" : /mozilla\.com$/.test(host) ? "Mozilla" : host;
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** One line on what the push service said to the most recent alert. */
function lastAlertLine(last: NonNullable<ServerAlertStatus["last"]>): { text: string; bad: boolean } {
  const what = `Last ${last.kind === "test" ? "test alert" : "rest alert"} (${clock(last.at)})`;
  if (last.devices === 0) return { text: `${what}: not sent, no phone was registered.`, bad: true };
  if (last.errors.length > 0) {
    const e = last.errors[0];
    // No status code means the request never got an answer (network), not a refusal.
    return {
      text: e.status
        ? `${what}: refused by ${serviceName(e.host)} (${e.status}): ${e.reason}`
        : `${what}: the server could not reach ${serviceName(e.host)}: ${e.reason}`,
      bad: true,
    };
  }
  return {
    text: `${what}: sent and accepted. If nothing appeared on the phone, check its Settings, Notifications, for this app, and any Focus mode.`,
    bad: false,
  };
}

function TimerPicker({
  label, hint, value, testId, disabled, onChange,
}: {
  label: string; hint: string; value: number; testId: string; disabled: boolean;
  onChange: (seconds: number) => void;
}) {
  // A value saved outside the list (an older setting) still has to show.
  const choices = (REST_TIMER_CHOICES as readonly number[]).includes(value)
    ? [...REST_TIMER_CHOICES]
    : [...REST_TIMER_CHOICES, value].sort((a, b) => a - b);
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium">{label}</div>
      <Select value={String(value)} onValueChange={(v) => onChange(Number(v))} disabled={disabled}>
        <SelectTrigger data-testid={testId} aria-label={`${label} rest time`} className="h-9 w-full tabular-nums">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((sec) => (
            <SelectItem key={sec} value={String(sec)} className="tabular-nums">{formatRestClock(sec)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="text-[11px] leading-snug text-muted-foreground">{hint}</div>
    </div>
  );
}

export function RestTimerSettings() {
  const { toast } = useToast();
  const { data: settings } = useQuery<Settings>({ queryKey: ["/api/settings"] });
  const mainSec = restTimerSeconds("main", settings);
  const accessorySec = restTimerSeconds("accessory", settings);

  const save = useMutation({
    mutationFn: async (patch: { restMainSeconds?: number; restAccessorySeconds?: number }) => {
      const res = await apiRequest("POST", "/api/settings/rest-timers", patch);
      return res.json() as Promise<Settings>;
    },
    // Show the new time at once; the exercise cards read the same cached settings.
    onMutate: (patch) => {
      const before = queryClient.getQueryData<Settings>(["/api/settings"]);
      if (before) queryClient.setQueryData<Settings>(["/api/settings"], { ...before, ...patch });
      return { before };
    },
    onSuccess: (saved) => queryClient.setQueryData(["/api/settings"], saved),
    onError: (e: any, _patch, ctx) => {
      if (ctx?.before) queryClient.setQueryData(["/api/settings"], ctx.before);
      toast({ title: "Rest time not saved", description: e?.message, variant: "destructive" });
    },
  });

  const [alerts, setAlerts] = useState<AlertState | null>(null);
  const [busy, setBusy] = useState(false);
  // Why turning on failed. Stays on screen (a toast is gone before it can be read out).
  const [problem, setProblem] = useState<string | null>(null);
  const [server, setServer] = useState<ServerAlertStatus | null>(null);
  const reload = () => {
    void getAlertState().then((s) => { setAlerts(s); if (s === "on") setProblem(null); });
    void serverAlertStatus().then(setServer);
  };
  useEffect(() => {
    reload();
    // Coming back to the app after a test: show what the push service answered.
    const onVisible = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(ALERTS_CHANGED, reload);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(ALERTS_CHANGED, reload);
    };
  }, []);

  const enable = async () => {
    setBusy(true); setProblem(null);
    try {
      const next = await turnOnAlerts();
      setAlerts(next);
      if (next === "on") toast({ title: "Alerts on for this device", description: "The rest timer will now ring with the app closed. Use Test to hear it." });
    } catch (e: any) {
      setProblem(e?.message ?? "Something went wrong.");
    } finally { setBusy(false); reload(); }
  };
  const disable = async () => {
    setBusy(true); setProblem(null);
    try { setAlerts(await turnOffAlerts()); } finally { setBusy(false); reload(); }
  };
  const test = async () => {
    try {
      await apiRequest("POST", "/api/push/test", { delaySeconds: TEST_DELAY_S });
      toast({ title: `Test alert in ${TEST_DELAY_S} seconds`, description: "Close the app or lock your phone now to check that it rings." });
      // If the app stays open, still show the outcome once the alert has gone out.
      setTimeout(reload, (TEST_DELAY_S + 4) * 1000);
    } catch (e: any) {
      toast({ title: "Test not sent", description: e?.message, variant: "destructive" });
    }
  };
  // Loud ring: the rest as an audio track that ends in a ring (lib/loudRing.ts).
  const [loud, setLoud] = useState(loudRingOn());
  useEffect(() => {
    const read = () => setLoud(loudRingOn());
    window.addEventListener(LOUD_RING_CHANGED, read);
    return () => window.removeEventListener(LOUD_RING_CHANGED, read);
  }, []);
  const testRing = async () => {
    // Started inside this tap, which is what lets the phone play it.
    const ok = await startRingTrack(Date.now() + RING_TEST_DELAY_S * 1000, "Test");
    if (ok) toast({ title: `Rings in ${RING_TEST_DELAY_S} seconds`, description: "Lock your phone now. Turn the volume up with the side buttons if it is quiet." });
    else toast({ title: "The phone would not play it", description: "Tap the button again. If it still fails, this phone's browser blocks audio here.", variant: "destructive" });
  };

  // "On" here but the server holds no phone: the registration was lost on the way.
  const unregistered = alerts === "on" && server != null && server.devices === 0;
  const last = alerts === "on" && server?.last ? lastAlertLine(server.last) : null;

  return (
    <div className="rounded-lg border border-border bg-card/50 p-3 space-y-3" data-testid="rest-timer-settings">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Timer className="h-4 w-4" aria-hidden="true" /> Rest timers
      </div>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <TimerPicker
          label="Main lifts" hint="The day's main lift and other compound lifts"
          value={mainSec} testId="select-rest-main" disabled={!settings}
          onChange={(sec) => save.mutate({ restMainSeconds: sec })}
        />
        <TimerPicker
          label="Accessories" hint="Isolation and accessory work"
          value={accessorySec} testId="select-rest-accessory" disabled={!settings}
          onChange={(sec) => save.mutate({ restAccessorySeconds: sec })}
        />
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        The timer starts after each logged set and is saved for every later session. An exercise with its own
        rest time keeps it; change that on the exercise itself.
      </p>

      <div className="border-t border-border pt-3 text-xs" data-testid="rest-alerts" data-alert-state={alerts ?? "loading"}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" /> Ring when the app is closed
          </span>
          {alerts === "on" && (
            <>
              <span className={unregistered ? "text-chart-2" : "text-primary"} data-testid="text-alerts-on">
                {unregistered ? "On here, but not registered" : "On for this device"}
              </span>
              {unregistered && (
                <Button type="button" size="sm" className="h-7 text-xs" onClick={enable} disabled={busy} data-testid="button-alerts-fix">
                  {busy ? "Registering…" : "Register again"}
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={test} data-testid="button-test-alert">
                Test in {TEST_DELAY_S} s
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={disable} disabled={busy} data-testid="button-alerts-off">
                Turn off
              </Button>
            </>
          )}
          {alerts === "off" && (
            <Button type="button" size="sm" className="h-7 text-xs" onClick={enable} disabled={busy} data-testid="button-alerts-on">
              {busy ? "Turning on…" : "Turn on"}
            </Button>
          )}
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
          {alerts === "on" && "When a rest ends and the app is closed or the phone is locked, you get a notification with your phone's notification sound. A phone on silent or in a Focus mode stays quiet."}
          {alerts === "off" && "Sends a notification when a rest ends, so you hear it with the app closed or the phone locked. Your phone will ask for permission."}
          {alerts === "blocked" && "Notifications are blocked for this app. Allow them in your phone's settings for this app, then reopen it."}
          {alerts === "needs-install" && "On iPhone this only works from the Home Screen app: in Safari tap Share, then Add to Home Screen, open the app from that icon and turn this on there."}
          {alerts === "unsupported" && "This browser cannot send alerts. While the app is open and on screen, the timer still beeps."}
        </p>
        {problem && (
          <p role="alert" data-testid="text-alert-problem" className="mt-1.5 text-[11px] leading-snug text-destructive">
            Not turned on. {problem}
          </p>
        )}
        {last && (
          <p data-testid="text-alert-last" className={`mt-1.5 text-[11px] leading-snug ${last.bad ? "text-destructive" : "text-muted-foreground"}`}>
            {last.text}
          </p>
        )}
      </div>

      <div className="border-t border-border pt-3 text-xs" data-testid="loud-ring">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label className="inline-flex items-center gap-1.5 font-medium" htmlFor="switch-loud-ring">
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" /> Loud ring
          </label>
          <Switch id="switch-loud-ring" data-testid="switch-loud-ring" checked={loud} onCheckedChange={(on) => setLoudRing(on)} />
          {loud && (
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={testRing} data-testid="button-test-ring">
              Test in {RING_TEST_DELAY_S} s
            </Button>
          )}
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
          Plays the ring as audio, so it sounds with the phone locked or on silent, at the volume set with the side
          buttons. While a rest counts down it pauses music playing from other apps on this phone, and if you start
          that music again the ring for that rest is lost. This device only.
        </p>
      </div>
    </div>
  );
}
