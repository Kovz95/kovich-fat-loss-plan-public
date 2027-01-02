import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { X as XIcon, Timer, Pause, Play } from "lucide-react";
import { LOUD_RING_CHANGED, loudRingOn, ringTrackFor, startRingTrack, stopRingTrack, unlockLoudRing } from "@/lib/loudRing";
import { ALERTS_CHANGED, alertsKnownOn, clearShownAlerts, getAlertState, reportRestToServer, turnOnAlerts, type AlertState } from "@/lib/push";

// ============================================================
// REST TIMER — floating countdown, started by the "start-rest-timer" event.
// Mounted once in Layout, so it keeps counting (and rings) on every page.
//
// Persistent across page refreshes via localStorage: it stores
// { endsAt, exerciseName, pausedRemainingSeconds | null } and computes the
// remaining seconds from wall-clock time, so a reload picks up where it left off.
//
// Ringing with the app closed: a page cannot make a sound once the phone has
// put it to sleep, so every change to the running rest is reported to the
// server, which sends a notification when the rest ends (lib/push.ts). When
// the rest ends with the app on screen, the page beeps and tells the server
// not to bother.
// ============================================================
const REST_STORAGE_KEY = "cut-plan:rest-timer:v1";

// ---- Shared AudioContext for the rest-timer beep ----------------------
// Browsers require an AudioContext to be created/resumed during a user gesture.
// We lazily create it on the first user interaction (timer start, button click,
// pointer/keypress anywhere on the page), then keep it warm so the beep fires
// reliably when the timer reaches 0 — even though that moment is not itself
// a user gesture.
let sharedAudioCtx: AudioContext | null = null;
let audioPrimed = false;

function primeAudio(): AudioContext | null {
  try {
    if (!sharedAudioCtx) {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      sharedAudioCtx = new AC();
    }
    if (sharedAudioCtx && sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    audioPrimed = true;
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

// Attach a one-shot listener on first mount so any user gesture primes audio.
if (typeof window !== "undefined" && !(window as any).__restAudioPrimerInstalled) {
  (window as any).__restAudioPrimerInstalled = true;
  const prime = () => primeAudio();
  window.addEventListener("pointerdown", prime, { capture: true, passive: true });
  window.addEventListener("keydown", prime, { capture: true, passive: true });
  window.addEventListener("touchstart", prime, { capture: true, passive: true });
}

// Play a 3-beep alert pattern using the shared, primed AudioContext.
function playRestCompleteBeep() {
  const ctx = primeAudio();
  if (!ctx) return;
  // If still suspended (Safari can be picky), try once more.
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  const startBeep = (offsetSec: number, freq: number, durSec: number) => {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + offsetSec;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
      osc.start(t0);
      osc.stop(t0 + durSec + 0.02);
    } catch {}
  };
  // Three-beep alert pattern: 880 Hz, 880 Hz, 1175 Hz
  startBeep(0.00, 880, 0.18);
  startBeep(0.25, 880, 0.18);
  startBeep(0.55, 1175, 0.35);
}
type RestState = { endsAt: number | null; exerciseName: string; pausedRemainingSeconds: number | null; dismissedAt: number | null };
const REST_DEFAULT: RestState = { endsAt: null, exerciseName: "", pausedRemainingSeconds: null, dismissedAt: null };
/** A finished rest stays on screen this long, then clears itself. */
const FINISHED_CARD_MS = 10 * 60 * 1000;
/** A beep later than this after the rest ended means the page was asleep. */
const LATE_MS = 3000;
function isStale(s: RestState, now: number): boolean {
  return s.endsAt != null && s.pausedRemainingSeconds == null && now - s.endsAt > FINISHED_CARD_MS;
}
function readRestState(): RestState {
  try {
    const raw = localStorage.getItem(REST_STORAGE_KEY);
    if (!raw) return REST_DEFAULT;
    const parsed = { ...REST_DEFAULT, ...JSON.parse(raw) } as RestState;
    // Yesterday's "Rest complete" should not greet the next session.
    return isStale(parsed, Date.now()) ? REST_DEFAULT : parsed;
  } catch { return REST_DEFAULT; }
}
const isRunning = (s: RestState) => s.endsAt != null && s.pausedRemainingSeconds == null && s.endsAt > Date.now();

/** Keep the server's alert in step with the timer on screen. */
function reportToServer(s: RestState) {
  const running = s.endsAt != null && s.pausedRemainingSeconds == null && s.endsAt > Date.now();
  reportRestToServer(running ? { endsAt: s.endsAt as number, exerciseName: s.exerciseName } : null);
}
function writeRestState(s: RestState) {
  try { localStorage.setItem(REST_STORAGE_KEY, JSON.stringify(s)); } catch {}
}

export function RestTimer() {
  const [state, setState] = useState<RestState>(() => readRestState());
  const [now, setNow] = useState(() => Date.now());
  const beepedRef = useRef<boolean>(false);

  // Whether this device will ring with the app closed. While it won't, the
  // card says so and offers the switch, since a rest is when it matters.
  const [alerts, setAlerts] = useState<AlertState | null>(null);
  const [alertProblem, setAlertProblem] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { void getAlertState().then(setAlerts); };
    read();
    window.addEventListener(ALERTS_CHANGED, read);
    return () => window.removeEventListener(ALERTS_CHANGED, read);
  }, []);
  // Loud ring: the rest as an audio track that ends in a ring (lib/loudRing.ts).
  // `ringBlocked` is the phone refusing to start audio until the screen is tapped.
  const [ringBlocked, setRingBlocked] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const syncRing = (s: RestState) => {
    if (!loudRingOn() || !isRunning(s)) {
      // A rest that just ran out is still playing its ring: leave that alone.
      const ringing = s.endsAt != null && s.pausedRemainingSeconds == null && ringTrackFor() === s.endsAt;
      if (!ringing || !loudRingOn()) stopRingTrack();
      setRingBlocked(false);
      return;
    }
    if (ringTrackFor() === s.endsAt) return;
    void startRingTrack(s.endsAt as number, s.exerciseName).then((ok) => setRingBlocked(!ok && isRunning(stateRef.current)));
  };
  useEffect(() => {
    // Any tap: let the phone play audio from this page later, and pick a
    // running rest back up (after a reload, or when the phone refused earlier).
    const onTap = () => {
      if (!loudRingOn()) return;
      if (isRunning(stateRef.current)) syncRing(stateRef.current);   // starting the track in a tap also unlocks
      else unlockLoudRing();
    };
    const onSwitch = () => syncRing(stateRef.current);
    window.addEventListener("pointerdown", onTap);
    window.addEventListener(LOUD_RING_CHANGED, onSwitch);
    return () => { window.removeEventListener("pointerdown", onTap); window.removeEventListener(LOUD_RING_CHANGED, onSwitch); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const turnOn = async () => {
    setAlertProblem(null);
    try {
      const next = await turnOnAlerts();
      setAlerts(next);
      // A rest is already counting down: tell the server about it now.
      if (next === "on") reportToServer(readRestState());
    } catch (e: any) { setAlertProblem(e?.message ?? "Could not turn alerts on."); }
  };

  // Listen for new rest-timer starts dispatched by ExerciseBlock.
  useEffect(() => {
    const handler = (e: any) => {
      // The start event originates from a user gesture (Log button click) —
      // prime the audio context now so it's running when the beep fires later.
      primeAudio();
      const sec = e.detail?.seconds ?? 90;
      const next: RestState = {
        endsAt: Date.now() + sec * 1000,
        exerciseName: e.detail?.exerciseName ?? "",
        pausedRemainingSeconds: null,
        dismissedAt: null,
      };
      beepedRef.current = false;
      writeRestState(next);
      setState(next);
      reportToServer(next); syncRing(next);
    };
    window.addEventListener("start-rest-timer", handler as any);
    return () => window.removeEventListener("start-rest-timer", handler as any);
  }, []);

  // Tick once a second to update displayed remaining.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Cross-tab sync: another tab updates storage, mirror locally.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === REST_STORAGE_KEY) setState(readRestState());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Compute remaining seconds (running or paused).
  const running = state.endsAt != null && state.pausedRemainingSeconds == null;
  const remainingMs = state.pausedRemainingSeconds != null
    ? state.pausedRemainingSeconds * 1000
    : (state.endsAt != null ? Math.max(0, state.endsAt - now) : 0);
  const seconds = Math.ceil(remainingMs / 1000);
  const finished = running && remainingMs <= 0;

  // Beep + vibrate once when the timer hits zero.
  useEffect(() => {
    if (!finished || beepedRef.current) return;
    beepedRef.current = true;
    const late = Date.now() - (state.endsAt ?? 0) > LATE_MS;
    const onScreen = document.visibilityState === "visible";
    // On screen and on time: this beep is the alert, so call the server's off.
    // Hidden: leave the server's alert alone, it is the one that will be heard.
    if (onScreen && !late) reportRestToServer(null);
    // Back after the page was asleep: the notification already rang on a
    // device with alerts on, so don't ring again minutes later.
    if (late && alertsKnownOn()) return;
    // The loud ring's own track ends in the ring for this rest: don't beep over it.
    if (ringTrackFor() === state.endsAt) return;
    if ("vibrate" in navigator) try { (navigator as any).vibrate([200, 100, 200, 100, 200]); } catch {}
    playRestCompleteBeep();
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear a finished rest after a while, and the lock-screen notification as
  // soon as the app is looked at again.
  useEffect(() => {
    if (isStale(state, now)) { writeRestState(REST_DEFAULT); setState(REST_DEFAULT); }
  }, [state, now]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") { setNow(Date.now()); void clearShownAlerts(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  if (state.endsAt == null && state.pausedRemainingSeconds == null) return null;

  const mm = Math.floor(seconds / 60);
  const ss = seconds % 60;
  const showAlert = finished;

  const pause = () => {
    const remain = Math.ceil(Math.max(0, (state.endsAt ?? now) - now) / 1000);
    const next: RestState = { ...state, pausedRemainingSeconds: remain };
    writeRestState(next); setState(next); reportToServer(next); syncRing(next);
  };
  const resume = () => {
    if (state.pausedRemainingSeconds == null) return;
    const next: RestState = { ...state, endsAt: Date.now() + state.pausedRemainingSeconds * 1000, pausedRemainingSeconds: null, dismissedAt: null };
    beepedRef.current = false;
    primeAudio();
    writeRestState(next); setState(next); reportToServer(next); syncRing(next);
  };
  const bump = (delta: number) => {
    if (state.pausedRemainingSeconds != null) {
      const next: RestState = { ...state, pausedRemainingSeconds: Math.max(0, state.pausedRemainingSeconds + delta) };
      writeRestState(next); setState(next);
    } else if (state.endsAt != null) {
      // If the timer has already expired, +15s should restart from now (not extend a stale
      // past timestamp, which would leave the display stuck at 0:00).
      const base = Math.max(state.endsAt, Date.now());
      const newEndsAt = Math.max(Date.now(), base + delta * 1000);
      const next: RestState = { ...state, endsAt: newEndsAt };
      if (delta > 0) beepedRef.current = false;
      writeRestState(next); setState(next); reportToServer(next); syncRing(next);
    }
  };
  const dismiss = () => {
    const next: RestState = REST_DEFAULT;
    writeRestState(next); setState(next); reportToServer(next); syncRing(next);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-72 max-w-[calc(100vw-2rem)]">
      <div className={`rounded-lg border shadow-lg p-3 ${showAlert ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border"}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Timer className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider opacity-75">{showAlert ? "Rest complete" : state.pausedRemainingSeconds != null ? "Paused" : "Resting"}</div>
              {state.exerciseName && <div className="text-xs truncate">{state.exerciseName}</div>}
            </div>
          </div>
          <div className="text-2xl font-mono tabular-nums" data-testid="rest-timer-display">
            {mm}:{ss.toString().padStart(2, "0")}
          </div>
        </div>
        <div className="flex items-center gap-1 mt-2">
          {running && !finished ? (
            <Button variant="ghost" size="sm" onClick={pause} data-testid="button-pause-timer">
              <Pause className="w-3 h-3 mr-1" /> Pause
            </Button>
          ) : state.pausedRemainingSeconds != null && state.pausedRemainingSeconds > 0 ? (
            <Button variant="ghost" size="sm" onClick={resume} data-testid="button-resume-timer">
              <Play className="w-3 h-3 mr-1" /> Resume
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => bump(15)} data-testid="button-add-15">+15s</Button>
          <Button variant="ghost" size="sm" onClick={() => bump(-15)} data-testid="button-sub-15">-15s</Button>
          <Button variant="ghost" size="sm" onClick={dismiss} data-testid="button-close-timer">
            <XIcon className="w-3 h-3" />
          </Button>
        </div>
        {(alerts === "off" || alerts === "blocked") && !showAlert && (
          <div className="mt-2 border-t border-border pt-2 text-[11px] leading-snug text-muted-foreground" data-testid="rest-timer-alert-hint">
            {alerts === "off" ? (
              <>
                Won&apos;t ring if you close the app.{" "}
                <button type="button" onClick={turnOn} className="font-medium text-primary hover:underline" data-testid="button-timer-alerts-on">
                  Turn on alerts
                </button>
              </>
            ) : "Won't ring if you close the app: notifications are blocked for it in your phone's settings."}
            {alertProblem && <span role="alert" className="mt-1 block text-destructive">{alertProblem}</span>}
          </div>
        )}
        {ringBlocked && !showAlert && (
          <div className="mt-2 border-t border-border pt-2 text-[11px] leading-snug text-chart-2" data-testid="rest-timer-ring-blocked">
            The loud ring has not started. Tap anywhere on the screen to start it.
          </div>
        )}
      </div>
    </div>
  );
}
