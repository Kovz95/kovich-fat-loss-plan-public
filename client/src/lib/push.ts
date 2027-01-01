// Closed-app alerts: this device's side of server/push.ts.
//
// A page cannot ring once the phone has put it to sleep, so the rest timer
// asks the server to send a notification when the rest ends. That needs the
// small service worker in client/public/sw.js and the user's permission.
//
// iPhone and iPad only allow this for an app opened from its Home Screen icon
// (Share, then Add to Home Screen), not for a Safari tab.

import { apiRequest } from "@/lib/queryClient";

export type AlertState =
  | "unsupported"     // this browser cannot do it at all
  | "needs-install"   // iPhone/iPad in a Safari tab: add to Home Screen first
  | "off"             // possible, not turned on
  | "blocked"         // the user refused notifications for this app
  | "on";

const ALERT_TAG = "rest-timer";

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
}
function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;
/** Register the service worker once. Safe to call on every start. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return Promise.resolve(null);
  registration ??= navigator.serviceWorker.register("/sw.js").catch(() => null);
  return registration;
}

// Whether this device will get the server's alert, remembered so the rest
// timer can decide without waiting (it only uses it to avoid ringing twice).
let knownOn = false;
export function alertsKnownOn(): boolean { return knownOn; }

// "This device turned alerts on", kept on the device. The browser's own answer
// is not enough on iPhone: after the app is reopened, getSubscription() can
// come back empty for a device that is still subscribed, which would show the
// switch as off again.
const ON_FLAG = "kfl:alerts-on";
function flag(): boolean { try { return localStorage.getItem(ON_FLAG) === "1"; } catch { return false; } }
function setFlag(on: boolean) { try { on ? localStorage.setItem(ON_FLAG, "1") : localStorage.removeItem(ON_FLAG); } catch { /* private mode */ } }

/** Other parts of the page (the switch, the timer card) listen for this to re-read the state. */
export const ALERTS_CHANGED = "alerts-changed";
const announce = () => window.dispatchEvent(new Event(ALERTS_CHANGED));

/** A step that must not hang the button forever. */
function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(what)), ms))]);
}
const say = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * This device's subscription, made if it is missing. Needs notification
 * permission already granted (then the phone asks nothing). Each failure says
 * which step failed, because "it didn't turn on" cannot be fixed from afar.
 */
async function subscription(): Promise<PushSubscription> {
  const reg = await registerServiceWorker();
  if (!reg) throw new Error("The app's background worker could not be installed.");
  await within(navigator.serviceWorker.ready, 10000, "The app's background worker did not start. Close the app fully, reopen it and try again.");
  let sub = await reg.pushManager.getSubscription().catch(() => null);
  if (sub) return sub;
  let publicKey: string;
  try { publicKey = (await (await apiRequest("GET", "/api/push/status")).json()).publicKey; }
  catch (e) { throw new Error(`Could not reach the server: ${say(e)}`); }
  try {
    sub = await within(
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }),
      20000, "The phone did not answer the request to register for alerts.",
    );
  } catch (e) { throw new Error(`The phone refused to register for alerts: ${say(e)}`); }
  return sub;
}

export async function getAlertState(): Promise<AlertState> {
  if (!supported()) return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") { knownOn = false; setFlag(false); return "blocked"; }
  if (Notification.permission !== "granted") { knownOn = false; return "off"; }
  const reg = await registerServiceWorker();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  knownOn = !!sub || flag();
  return knownOn ? "on" : "off";
}

function keyBytes(base64url: string): Uint8Array {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function sendToServer(sub: PushSubscription): Promise<void> {
  await apiRequest("POST", "/api/push/subscribe", { subscription: sub.toJSON(), origin: window.location.origin });
}

/**
 * Ask permission and subscribe. Call from a tap: browsers refuse the prompt
 * otherwise. Resolves "on", or throws an Error whose message says what stopped it.
 */
export async function turnOnAlerts(): Promise<AlertState> {
  if (!supported()) return getAlertState();
  // First thing in the tap, before any waiting: iPhone only shows its prompt then.
  let permission: NotificationPermission;
  try { permission = await within(Notification.requestPermission(), 120000, "The permission prompt never answered."); }
  catch (e) { throw new Error(`The phone would not ask for notification permission: ${say(e)}`); }
  if (permission === "denied") { setFlag(false); return "blocked"; }
  if (permission !== "granted") throw new Error("The permission prompt was closed without choosing Allow.");
  const sub = await subscription();
  try { await sendToServer(sub); }
  catch (e) { throw new Error(`The server did not accept this phone: ${say(e)}`); }
  setFlag(true);
  knownOn = true;
  announce();
  return "on";
}

export async function turnOffAlerts(): Promise<AlertState> {
  const reg = await registerServiceWorker();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (sub) {
    await apiRequest("POST", "/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  setFlag(false);
  knownOn = false;
  announce();
  return supported() && Notification.permission === "granted" ? "off" : getAlertState();
}

/**
 * On every start, for a device that has alerts on: make sure it still has a
 * subscription (iPhone can lose sight of it between launches) and hand the
 * server its address again. Quiet on failure; the switch shows the state.
 */
export async function refreshAlerts(): Promise<void> {
  if (!supported() || Notification.permission !== "granted") return;
  const reg = await registerServiceWorker();
  const existing = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!existing && !flag()) return;          // never turned on here
  try {
    const sub = existing ?? await subscription();
    await sendToServer(sub);
    setFlag(true);
    knownOn = true;
  } catch { /* offline, or the phone refused: leave things as they are */ }
}

/** What the server knows: devices registered, and what happened to the last alert. */
export type ServerAlertStatus = {
  devices: number;
  last: null | {
    at: string; kind: "rest" | "test"; devices: number; accepted: number;
    errors: { host: string; status: number | null; reason: string }[];
  };
};
export async function serverAlertStatus(): Promise<ServerAlertStatus | null> {
  try {
    const r = await (await apiRequest("GET", "/api/push/status")).json();
    return { devices: r.devices ?? 0, last: r.last ?? null };
  } catch { return null; }
}

/** Back in the app: clear a "Rest complete" notification still sitting on the lock screen. */
export async function clearShownAlerts(): Promise<void> {
  const reg = await registerServiceWorker();
  const shown = reg ? await reg.getNotifications({ tag: ALERT_TAG }).catch(() => []) : [];
  shown.forEach((n) => n.close());
}

/** Tell the server when the running rest ends, or that there is none. Never throws. */
export function reportRestToServer(rest: { endsAt: number; exerciseName: string } | null): void {
  const init: RequestInit = rest
    ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rest), keepalive: true }
    : { method: "DELETE", keepalive: true };
  fetch("/api/rest-timer", init).catch(() => {});
}
