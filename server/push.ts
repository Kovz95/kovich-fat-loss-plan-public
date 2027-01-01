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
type Sender = (sub: PushSub, payload: string) => Promise<void>;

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

/** Send one alert to every device. Returns how many accepted it. */
export async function sendToAll(alert: Alert): Promise<{ sent: number; failed: number }> {
  const payload = JSON.stringify(alert);
  let sent = 0, failed = 0;
  for (const sub of storage.getPushSubscriptions()) {
    try { await sender(sub, payload); sent++; }
    catch (e: any) {
      failed++;
      // 404 / 410: the device dropped this subscription (app removed, alerts turned off).
      if (e?.statusCode === 404 || e?.statusCode === 410) storage.deletePushSubscription(sub.endpoint);
      else console.error("[push] send failed:", e?.statusCode ?? "", e?.body || e?.message || e);
    }
  }
  return { sent, failed };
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
