// ============================================================
// Closed-app alerts for the rest timer.
//
// A web page cannot ring once the phone has put it to sleep, so the server
// does it: the tracker tells the server when the current rest ends, and at
// that moment the server sends a push notification to every device that
// turned alerts on. The device's own notification sound is the "ring".
//
// - Keys: one VAPID key pair, made on first use and kept in data.db (app_kv),
//   so nothing has to be configured on the server.
// - One rest timer at a time (the tracker shows one), held in memory. A server
//   restart mid-rest loses that one alert; the in-app timer is unaffected.
// - The tracker cancels the alert when the rest finishes while the app is on
//   screen, so an open app beeps once and does not also notify.
// ============================================================
import webpush from "web-push";
import { storage, type PushSub } from "./storage";

const KV_PUBLIC = "vapid_public_key";
const KV_PRIVATE = "vapid_private_key";
const KV_SUBJECT = "vapid_subject";
const FALLBACK_SUBJECT = "mailto:alerts@kovich-fat-loss.invalid";

/** Push services a subscription may point at. The server only ever posts to these. */
const PUSH_HOSTS = [
  /(^|\.)push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
];
export function isPushEndpoint(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2000) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch { return false; }
}

function keys(): { publicKey: string; privateKey: string } {
  let publicKey = storage.getKv(KV_PUBLIC);
  let privateKey = storage.getKv(KV_PRIVATE);
  if (!publicKey || !privateKey) {
    const made = webpush.generateVAPIDKeys();
    publicKey = made.publicKey; privateKey = made.privateKey;
    storage.setKv(KV_PUBLIC, publicKey);
    storage.setKv(KV_PRIVATE, privateKey);
  }
  return { publicKey, privateKey };
}
export function publicKey(): string { return keys().publicKey; }

/** The site's own https address identifies the sender to the push service. */
export function rememberOrigin(origin: unknown): void {
  if (typeof origin !== "string") return;
  try {
    const u = new URL(origin);
    if (u.protocol === "https:" && u.hostname !== "localhost") storage.setKv(KV_SUBJECT, u.origin);
  } catch { /* not a URL */ }
}

export type Alert = { title: string; body: string; tag: string };
/**
 * How an alert is built.
 *  - declarative:      shown by the phone itself, with tag and silent:false (what rest alerts use)
 *  - declarative-bare: shown by the phone itself, title and body only
 *  - worker:           shown by the service worker with its full options
 *  - worker-bare:      shown by the service worker, title and body only
 */
export type Variant = "declarative" | "declarative-bare" | "worker" | "worker-bare";
export const SOUND_TEST: readonly Variant[] = ["declarative", "declarative-bare", "worker", "worker-bare"];
/** Seconds between the sound test's alerts: far enough apart that the phone treats each as its own. */
export const SOUND_TEST_GAP_S = 12;
type Sender = (sub: PushSub, payload: string) => Promise<void>;

/**
 * The message as sent. Where the site's address is known it is a "declarative"
 * push (Push API, web_push: 8030): iPhone and Mac then show the notification
 * themselves, without having to wake the app's service worker, which is the
 * step that most often fails on iOS. Browsers that don't know the format hand
 * the same JSON to the service worker, which reads title / body / tag from it.
 */
export function buildPayload(alert: Alert, origin: string | undefined, variant: Variant = "declarative"): string {
  // The sound test sends the same alert built four ways, to find which kind
  // an iPhone plays a sound for.
  if (variant === "worker") return JSON.stringify(alert);
  if (variant === "worker-bare") return JSON.stringify({ title: alert.title, body: alert.body, mode: "bare" });
  if (!origin) return JSON.stringify(alert);
  if (variant === "declarative-bare") {
    return JSON.stringify({ web_push: 8030, notification: { title: alert.title, body: alert.body, navigate: `${origin}/#/workout-tracker` } });
  }
  return JSON.stringify({
    web_push: 8030,
    notification: {
      title: alert.title,
      body: alert.body,
      tag: alert.tag,
      navigate: `${origin}/#/workout-tracker`,
      silent: false,
    },
    ...alert,
  });
}

// ---- What happened to the last few alerts ---------------------------------
// Kept in data.db so the tracker can say "accepted by Apple" or show the
// refusal, instead of an alert silently not arriving.
export type SendResult = {
  at: string;                 // ISO time
  kind: "rest" | "test";
  variant?: Variant;
  devices: number;            // devices it was sent to
  accepted: number;           // the push service said yes
  errors: { host: string; status: number | null; reason: string }[];
};
const KV_RESULTS = "push_last_results";
const KEEP_RESULTS = 10;
export function recentResults(): SendResult[] {
  try { return JSON.parse(storage.getKv(KV_RESULTS) ?? "[]"); } catch { return []; }
}
function record(r: SendResult): void {
  storage.setKv(KV_RESULTS, JSON.stringify([r, ...recentResults()].slice(0, KEEP_RESULTS)));
  console.log(`[push] ${r.kind}${r.variant ? ` (${r.variant})` : ""}: ${r.devices} device(s), ${r.accepted} accepted` +
    r.errors.map((e) => `, ${e.host} ${e.status ? `refused ${e.status}` : "not reached"}: ${e.reason}`).join(""));
}
const hostOf = (endpoint: string) => { try { return new URL(endpoint).hostname; } catch { return "?"; } };

const realSender: Sender = async (sub, payload) => {
  const k = keys();
  await webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    payload,
    {
      vapidDetails: { subject: storage.getKv(KV_SUBJECT) ?? FALLBACK_SUBJECT, publicKey: k.publicKey, privateKey: k.privateKey },
      TTL: 120,            // a rest alert that arrives minutes late is noise
      urgency: "high",     // deliver now even on a dozing phone
    },
  );
};
let sender: Sender = realSender;
/** Tests swap the network call out. */
export function setSenderForTests(s: Sender | null): void { sender = s ?? realSender; }

/** Send one alert to every device, and record what the push services answered. */
export async function sendToAll(alert: Alert, kind: SendResult["kind"] = "rest", variant: Variant = "declarative"): Promise<{ sent: number; failed: number }> {
  const payload = buildPayload(alert, storage.getKv(KV_SUBJECT), variant);
  const subs = storage.getPushSubscriptions();
  const result: SendResult = { at: new Date().toISOString(), kind, variant, devices: subs.length, accepted: 0, errors: [] };
  for (const sub of subs) {
    try { await sender(sub, payload); result.accepted++; }
    catch (e: any) {
      const status = typeof e?.statusCode === "number" ? e.statusCode : null;
      result.errors.push({ host: hostOf(sub.endpoint), status, reason: String(e?.body || e?.message || e).slice(0, 200) });
      // 404 / 410: the device dropped this subscription (app removed, alerts turned off).
      if (status === 404 || status === 410) storage.deletePushSubscription(sub.endpoint);
    }
  }
  record(result);
  return { sent: result.accepted, failed: result.errors.length };
}

// ---- The one pending rest alert ------------------------------------------
const MAX_REST_MS = 60 * 60 * 1000;
/** Sent this long after the rest ends, so an open app can cancel it first. */
export const GRACE_MS = 1500;
let pending: { timer: ReturnType<typeof setTimeout>; endsAt: number; exerciseName: string } | null = null;

export function cancelRestAlert(): void {
  if (pending) clearTimeout(pending.timer);
  pending = null;
}

/** Replace the pending alert. Returns false when the time given makes no sense. */
export function scheduleRestAlert(endsAt: unknown, exerciseName: unknown, now = Date.now()): boolean {
  if (typeof endsAt !== "number" || !Number.isFinite(endsAt)) return false;
  const wait = endsAt - now;
  if (wait < -5000 || wait > MAX_REST_MS) return false;
  cancelRestAlert();
  const name = typeof exerciseName === "string" ? exerciseName.slice(0, 80) : "";
  const timer = setTimeout(() => {
    pending = null;
    void sendToAll({
      title: "Rest complete",
      body: name ? `Next set: ${name}` : "Time for your next set.",
      tag: "rest-timer",
    });
  }, Math.max(0, wait) + GRACE_MS);
  timer.unref?.();
  pending = { timer, endsAt, exerciseName: name };
  return true;
}

export function pendingRestAlert(): { endsAt: number; exerciseName: string } | null {
  return pending ? { endsAt: pending.endsAt, exerciseName: pending.exerciseName } : null;
}
