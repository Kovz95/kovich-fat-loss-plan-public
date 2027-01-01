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

export async function getAlertState(): Promise<AlertState> {
  if (!supported()) return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") { knownOn = false; return "blocked"; }
  const reg = await registerServiceWorker();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  knownOn = Notification.permission === "granted" && !!sub;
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

/** Ask permission and subscribe. Call from a tap: browsers refuse the prompt otherwise. */
export async function turnOnAlerts(): Promise<AlertState> {
  if (!supported()) return getAlertState();
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const reg = await registerServiceWorker();
  if (!reg) return "unsupported";
  await navigator.serviceWorker.ready;
  const { publicKey } = await (await apiRequest("GET", "/api/push/status")).json();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  }
  await sendToServer(sub);
  knownOn = true;
  return "on";
}

export async function turnOffAlerts(): Promise<AlertState> {
  const reg = await registerServiceWorker();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (sub) {
    await apiRequest("POST", "/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  knownOn = false;
  return getAlertState();
}

/**
 * On every start: if this device already has alerts on, hand the server its
 * address again. Costs one small request and repairs a server that lost it.
 */
export async function refreshAlerts(): Promise<void> {
  if (!supported() || Notification.permission !== "granted") return;
  const reg = await registerServiceWorker();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  knownOn = !!sub;
  if (sub) await sendToServer(sub).catch(() => {});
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
