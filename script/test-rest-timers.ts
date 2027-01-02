/**
 * Guards for the tracker's rest timers (shared/restTimers.ts) and the
 * closed-app alert scheduler (server/push.ts).
 * Run: npm test
 *
 * Every exercise follows the Main lifts or the Accessories timer unless it has
 * a rest set by hand. The coach plan stores no rest at all, which used to mean
 * its exercises never started a timer.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  restKind, effectiveRestSeconds, restTimerSeconds, hasCustomRest, formatRestClock, restTimerProblem,
  isCardioExercise, DEFAULT_REST_MAIN_S, DEFAULT_REST_ACCESSORY_S, REST_TIMER_CHOICES,
} from "../shared/restTimers";
import { rangeProblem } from "../shared/limits";
import { buildRingTrack, ringSamples, RING_SAMPLE_RATE, RING_SECONDS } from "../client/src/lib/ringTrack";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

console.log("Which timer an exercise follows");
check("the day's main lift is main", restKind({ category: "accessory", isMainLift: true }) === "main");
check("category main is main", restKind({ category: "main" }) === "main");
check("other compounds are main", restKind({ category: "compound", isMainLift: false }) === "main");
check("isolation is accessory", restKind({ category: "isolation" }) === "accessory");
check("accessory is accessory", restKind({ category: "accessory" }) === "accessory");
check("no category is accessory", restKind({}) === "accessory");
check("cardio is neither", restKind({ category: "cardio", muscleGroup: "cardio" }) === "cardio");
check("cardio is told by muscle group", isCardioExercise({ muscleGroup: "Cardio" }) && !isCardioExercise({ muscleGroup: "back" }));

console.log("Rest for a set");
const set = { restMainSeconds: 180, restAccessorySeconds: 60 };
check("coach-plan compound (no stored rest) gets the main timer",
  effectiveRestSeconds({ category: "compound", restSeconds: null }, set) === 180);
check("coach-plan isolation (no stored rest) gets the accessory timer",
  effectiveRestSeconds({ category: "isolation", restSeconds: null }, set) === 60);
check("a seeded rest that was not set by hand follows the timer",
  effectiveRestSeconds({ category: "main", isMainLift: true, restSeconds: 300, restCustom: false }, set) === 180);
check("a rest set by hand wins", effectiveRestSeconds({ category: "main", restSeconds: 300, restCustom: true }, set) === 300);
check("a hand-set 0 turns that exercise's timer off", effectiveRestSeconds({ category: "main", restSeconds: 0, restCustom: true }, set) === 0);
check("custom flag with no number falls back to the timer",
  !hasCustomRest({ restCustom: true, restSeconds: null }) && effectiveRestSeconds({ category: "isolation", restCustom: true, restSeconds: null }, set) === 60);
check("timer set to 0 means off", effectiveRestSeconds({ category: "isolation" }, { restAccessorySeconds: 0 }) === 0);
check("cardio never starts a timer", effectiveRestSeconds({ muscleGroup: "cardio", category: "cardio" }, set) === 0);
check("defaults before settings load", restTimerSeconds("main", undefined) === DEFAULT_REST_MAIN_S && restTimerSeconds("accessory", null) === DEFAULT_REST_ACCESSORY_S);
check("defaults for a settings row saved before the timers existed",
  restTimerSeconds("main", { restMainSeconds: null }) === DEFAULT_REST_MAIN_S);
check("both defaults are offered in the pickers",
  (REST_TIMER_CHOICES as readonly number[]).includes(DEFAULT_REST_MAIN_S) && (REST_TIMER_CHOICES as readonly number[]).includes(DEFAULT_REST_ACCESSORY_S));

console.log("Display and limits");
check("90 s reads 1:30", formatRestClock(90) === "1:30");
check("120 s reads 2:00", formatRestClock(120) === "2:00");
check("0 reads Off", formatRestClock(0) === "Off");
check("a whole number in range is fine", restTimerProblem(150) === null && restTimerProblem(0) === null);
check("fractions refused", restTimerProblem(90.5) !== null);
check("negative refused", restTimerProblem(-1) !== null);
check("over 15 minutes refused", restTimerProblem(901) !== null);
check("text refused", restTimerProblem("90") !== null);
check("cardio entry in range is fine", rangeProblem("set", { durationMin: 32.5, speed: 6.2, incline: 10, weightLb: 0, reps: 33 }) === null);
check("cardio time over 10 hours refused", rangeProblem("set", { durationMin: 601 }) !== null);
check("impossible incline refused", rangeProblem("set", { incline: 80 }) !== null);
check("negative speed refused", rangeProblem("set", { speed: -1 }) !== null);

console.log("Loud ring track");
{
  const wav = buildRingTrack(90);
  const v = new DataView(wav.buffer);
  const tag = (at: number) => String.fromCharCode(wav[at], wav[at + 1], wav[at + 2], wav[at + 3]);
  const samples = (wav.length - 44) / 2;
  const at = (sec: number) => v.getInt16(44 + Math.round(sec * RING_SAMPLE_RATE) * 2, true);
  const peak = (from: number, to: number) => { let p = 0; for (let t = Math.round(from * RING_SAMPLE_RATE); t < Math.round(to * RING_SAMPLE_RATE); t++) p = Math.max(p, Math.abs(v.getInt16(44 + t * 2, true))); return p; };
  check("it is a WAV file", tag(0) === "RIFF" && tag(8) === "WAVE" && tag(36) === "data");
  check("mono, 16-bit, at the stated sample rate", v.getUint16(22, true) === 1 && v.getUint16(34, true) === 16 && v.getUint32(24, true) === RING_SAMPLE_RATE);
  check("the sizes in the header match the file", v.getUint32(40, true) === samples * 2 && v.getUint32(4, true) === wav.length - 8);
  check("it lasts the rest plus the ring", Math.abs(samples / RING_SAMPLE_RATE - (90 + RING_SECONDS + 0.3)) < 0.01, String(samples / RING_SAMPLE_RATE));
  check("the rest itself is inaudible (at most one step)", peak(0, 89.9) <= 1);
  check("but it is not digital silence", (() => { let nz = 0; for (let t = 0; t < 8000; t++) if (at(t / RING_SAMPLE_RATE) !== 0) nz++; return nz > 1000; })());
  check("the ring starts when the rest ends, and it is loud", peak(90, 90.1) > 20000, String(peak(90, 90.1)));
  check("nothing rings early", peak(89, 89.99) <= 1);
  check("the ring has gaps between bursts", peak(90.5, 90.8) <= 1, String(peak(90.5, 90.8)));
  check("the ring runs about three seconds", RING_SECONDS > 2.5 && RING_SECONDS < 4, String(RING_SECONDS));
  check("no sample clips", ringSamples().every((x) => Math.abs(x) <= 1));
  const blip = buildRingTrack(0.25, undefined, false);
  check("the unlock blip has no ring in it", (blip.length - 44) / 2 === 2000 && (() => { const b = new DataView(blip.buffer); for (let i = 44; i < blip.length; i += 2) if (Math.abs(b.getInt16(i, true)) > 1) return false; return true; })());
  check("a 15-minute rest builds", buildRingTrack(900).length === 44 + Math.round((900 + 0.3) * RING_SAMPLE_RATE + ringSamples().length) * 2);
}

async function alerts() {
  // server/storage opens data.db in the working folder: give it an empty one.
  process.chdir(mkdtempSync(join(tmpdir(), "rest-timer-test-")));
  const push = await import("../server/push");
  const { storage } = await import("../server/storage");

  console.log("Alert addresses");
  check("Apple's push service is accepted", push.isPushEndpoint("https://web.push.apple.com/QGx1"));
  check("Chrome's push service is accepted", push.isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"));
  check("Firefox's push service is accepted", push.isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"));
  check("any other host is refused", !push.isPushEndpoint("https://example.com/push"));
  check("a look-alike host is refused", !push.isPushEndpoint("https://push.apple.com.example.com/x"));
  check("plain http is refused", !push.isPushEndpoint("http://web.push.apple.com/x"));
  check("an internal address is refused", !push.isPushEndpoint("https://127.0.0.1/x") && !push.isPushEndpoint("not a url"));
  const k1 = push.publicKey();
  check("the key pair is made once and kept", k1.length > 80 && push.publicKey() === k1 && storage.getKv("vapid_public_key") === k1);

  console.log("Alert scheduling");
  const sent: { endpoint: string; payload: any }[] = [];
  push.setSenderForTests(async (sub, payload) => {
    if (sub.endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
    sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  });
  storage.savePushSubscription({ endpoint: "https://web.push.apple.com/phone", p256dh: "p", auth: "a" });
  storage.savePushSubscription({ endpoint: "https://web.push.apple.com/gone", p256dh: "p", auth: "a" });
  storage.savePushSubscription({ endpoint: "https://web.push.apple.com/phone", p256dh: "p2", auth: "a2" });
  check("saving the same device twice keeps one row", storage.getPushSubscriptions().length === 2);

  check("a rest ending soon is accepted", push.scheduleRestAlert(Date.now() + 300, "Pull-up"));
  check("it is pending, not sent yet", push.pendingRestAlert()?.exerciseName === "Pull-up" && sent.length === 0);
  await sleep(300 + push.GRACE_MS + 400);
  check("the alert goes out after the rest ends", sent.length === 1 && sent[0].payload.title === "Rest complete", JSON.stringify(sent));
  check("it names the exercise", /Pull-up/.test(sent[0]?.payload.body ?? ""));
  check("nothing is left pending", push.pendingRestAlert() === null);
  check("a device that dropped its subscription is forgotten", storage.getPushSubscriptions().length === 1);

  sent.length = 0;
  push.scheduleRestAlert(Date.now() + 200, "A");
  push.cancelRestAlert();
  await sleep(200 + push.GRACE_MS + 300);
  check("a cancelled rest (pause, dismiss, finished on screen) sends nothing", sent.length === 0);

  push.scheduleRestAlert(Date.now() + 200, "First");
  push.scheduleRestAlert(Date.now() + 400, "Second");
  await sleep(400 + push.GRACE_MS + 400);
  check("a new rest replaces the old one: one alert, for the new exercise",
    sent.length === 1 && /Second/.test(sent[0].payload.body), JSON.stringify(sent));

  check("a time that is not a number is refused", !push.scheduleRestAlert("soon", "x") && !push.scheduleRestAlert(NaN, "x"));
  check("a rest over an hour away is refused", !push.scheduleRestAlert(Date.now() + 2 * 60 * 60 * 1000, "x"));
  check("a rest that ended long ago is refused", !push.scheduleRestAlert(Date.now() - 60_000, "x"));
  check("refused times leave nothing pending", push.pendingRestAlert() === null);

  console.log("What is sent, and what is remembered about it");
  const plain = JSON.parse(push.buildPayload({ title: "T", body: "B", tag: "rest-timer" }, undefined));
  check("without the site's address: a plain message the service worker shows", plain.title === "T" && plain.web_push === undefined);
  const decl = JSON.parse(push.buildPayload({ title: "T", body: "B", tag: "rest-timer" }, "https://fat.example.com"));
  check("with it: a declarative message iPhone shows by itself",
    decl.web_push === 8030 && decl.notification.title === "T" && decl.notification.body === "B" && decl.notification.silent === false);
  check("tapping it opens the tracker", decl.notification.navigate === "https://fat.example.com/#/workout-tracker");
  check("the service worker can still read it", decl.title === "T" && decl.body === "B" && decl.tag === "rest-timer");
  push.rememberOrigin("http://fat.example.com");
  check("a plain-http address is not remembered", storage.getKv("vapid_subject") === undefined);
  push.rememberOrigin("https://fat.example.com/some/page");
  check("an https address is, as its origin only", storage.getKv("vapid_subject") === "https://fat.example.com");

  const newest = push.recentResults()[0];
  check("the last alert is on record: sent to 1 device and accepted",
    newest?.kind === "rest" && newest.devices === 1 && newest.accepted === 1 && newest.errors.length === 0, JSON.stringify(newest));
  push.setSenderForTests(async () => { throw Object.assign(new Error("Forbidden"), { statusCode: 403, body: '{"reason":"BadJwtToken"}' }); });
  await push.sendToAll({ title: "Test alert", body: "x", tag: "rest-timer" }, "test");
  const refused = push.recentResults()[0];
  check("a refusal is on record with the service, the code and its reason",
    refused.kind === "test" && refused.accepted === 0 && refused.errors[0]?.host === "web.push.apple.com" &&
    refused.errors[0]?.status === 403 && /BadJwtToken/.test(refused.errors[0]?.reason), JSON.stringify(refused));
  check("a refused device is kept (only 404 / 410 removes it)", storage.getPushSubscriptions().length === 1);
  storage.deletePushSubscription("https://web.push.apple.com/phone");
  await push.sendToAll({ title: "Test alert", body: "x", tag: "rest-timer" }, "test");
  check("an alert with no device registered is on record as such", push.recentResults()[0].devices === 0);
  for (let i = 0; i < 15; i++) await push.sendToAll({ title: "t", body: "x", tag: "rest-timer" }, "test");
  check("only the last 10 results are kept", push.recentResults().length === 10);

  console.log("Settings and stored fields");
  const before = storage.getSettings();
  check("new installs start at the default timers",
    before.restMainSeconds === DEFAULT_REST_MAIN_S && before.restAccessorySeconds === DEFAULT_REST_ACCESSORY_S,
    `${before.restMainSeconds}/${before.restAccessorySeconds}`);
  storage.setRestTimers({ restMainSeconds: 180 });
  check("saving one timer leaves the other", storage.getSettings().restMainSeconds === 180 && storage.getSettings().restAccessorySeconds === DEFAULT_REST_ACCESSORY_S);
  storage.setRestTimers({ restAccessorySeconds: 0 });
  check("a timer can be saved as off", storage.getSettings().restAccessorySeconds === 0 && storage.getSettings().restMainSeconds === 180);

  const lift = storage.getExercises().find((e) => !isCardioExercise(e))!;
  const session = storage.createWorkoutSession({ date: "2027-01-02", dayTemplate: lift.dayTemplate, completed: false } as any);
  const cardio = storage.createExercise({ name: "Cardio", category: "cardio", muscleGroup: "cardio", dayTemplate: lift.dayTemplate, prescribedSets: 1, prescribedRepsLow: 30, prescribedRepsHigh: 30 } as any);
  const entry = storage.createSetLog({ sessionId: session.id, exerciseId: cardio.id, setNumber: 1, weightLb: 0, reps: 33, durationMin: 32.5, speed: 6.2, incline: 10 } as any);
  check("a cardio entry keeps its time, speed and incline", entry.durationMin === 32.5 && entry.speed === 6.2 && entry.incline === 10);
  check("history returns them too", (() => {
    const h = storage.getLastWorkingSetsForExercise(cardio.id, 5)[0] as any;
    return h?.durationMin === 32.5 && h?.speed === 6.2 && h?.incline === 10;
  })());
  check("an entry from before the unit choice has no speed unit", entry.speedUnit == null);
  const kmh = storage.createSetLog({ sessionId: session.id, exerciseId: cardio.id, setNumber: 2, weightLb: 0, reps: 10, durationMin: 10, speed: 9.5, speedUnit: "kmh", incline: 1 } as any);
  check("a cardio entry keeps the unit its speed was written in", kmh.speedUnit === "kmh" && kmh.speed === 9.5);
  check("history returns the unit too", (storage.getLastWorkingSetsForExercise(cardio.id, 5) as any[]).some((h) => h.speedUnit === "kmh"));
  check("no speed unit is remembered until one is picked", storage.getSettings().cardioSpeedUnit == null);
  check("the picked unit is remembered", storage.setCardioSpeedUnit("mph").cardioSpeedUnit === "mph" && storage.getSettings().cardioSpeedUnit === "mph");
  check("cardio alone is not a weight session for the Daily Log", storage.getWorkoutDays().length === 0);
  storage.createSetLog({ sessionId: session.id, exerciseId: lift.id, setNumber: 1, weightLb: 100, reps: 8 } as any);
  const days = storage.getWorkoutDays();
  check("a lifting set makes it one, and cardio is not counted in its sets", days.length === 1 && days[0].sets === 1, JSON.stringify(days));
  const own = storage.updateExercise(lift.id, { restSeconds: 240, restCustom: true } as any);
  check("an exercise's own rest is stored with its flag", own.restSeconds === 240 && own.restCustom === true);

  console.log("Keep the numbers, change the unit (one exercise, one session)");
  const s2 = storage.createWorkoutSession({ date: "2027-01-03", dayTemplate: lift.dayTemplate, completed: false } as any);
  const other = storage.getExercises().find((e) => !isCardioExercise(e) && e.id !== lift.id)!;
  const a = storage.createSetLog({ sessionId: s2.id, exerciseId: lift.id, setNumber: 1, weightLb: 100, reps: 8 } as any);
  const b2 = storage.createSetLog({ sessionId: s2.id, exerciseId: lift.id, setNumber: 2, weightLb: 102.5, reps: 6 } as any);
  const bw = storage.createSetLog({ sessionId: s2.id, exerciseId: lift.id, setNumber: 3, weightLb: null, reps: 6 } as any);
  const elsewhere = storage.createSetLog({ sessionId: s2.id, exerciseId: other.id, setNumber: 1, weightLb: 100, reps: 8 } as any);
  const earlier = storage.getSetLogsBySession(session.id).find((x) => x.exerciseId === lift.id)!;
  const done = storage.relabelSessionExerciseUnit(s2.id, lift.id, "lb", "kg");
  const kg = 2.20462262185;
  const near = (x: number | null | undefined, y: number) => x != null && Math.abs(x - y) < 1e-6;
  check("both weighted sets are relabelled", done.sets === 2 && !done.problem);
  check("100 lb is now 100 kg", near(storage.getSetLogById(a.id)!.weightLb, 100 * kg));
  check("102.5 lb is now 102.5 kg", near(storage.getSetLogById(b2.id)!.weightLb, 102.5 * kg));
  check("a set with no weight is left alone", storage.getSetLogById(bw.id)!.weightLb === null);
  check("another exercise in the session is untouched", storage.getSetLogById(elsewhere.id)!.weightLb === 100);
  check("the same exercise in an earlier session is untouched", storage.getSetLogById(earlier.id)!.weightLb === 100);
  check("the exercise now shows in kg", (storage.getExerciseById(lift.id) as any).preferredUnit === "kg");
  storage.relabelSessionExerciseUnit(s2.id, lift.id, "kg", "lb");
  check("changing back restores the weights", near(storage.getSetLogById(a.id)!.weightLb, 100) && near(storage.getSetLogById(b2.id)!.weightLb, 102.5));
  const heavy = storage.createSetLog({ sessionId: s2.id, exerciseId: other.id, setNumber: 2, weightLb: 1500, reps: 1 } as any);
  const refusedUnit = storage.relabelSessionExerciseUnit(s2.id, other.id, "lb", "kg");
  check("a weight that would pass the limit is refused, and nothing changes",
    !!refusedUnit.problem && storage.getSetLogById(heavy.id)!.weightLb === 1500 && storage.getSetLogById(elsewhere.id)!.weightLb === 100, JSON.stringify(refusedUnit));

  push.setSenderForTests(null);
}

alerts().then(() => {
  if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nAll rest timer checks passed");
  process.exit(0);
});
