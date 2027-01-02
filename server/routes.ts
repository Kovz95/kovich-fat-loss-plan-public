import type { Express, RequestHandler } from "express";
import type { Server } from 'node:http';
import { storage, sqlite } from "./storage";
import { snapshotToTemp } from "./backup";
import fs from "node:fs";
import { EXERCISE_LIBRARY } from "./exerciseLibrary";
import {
  insertDailyLogSchema, insertDailyTargetSchema, insertWeeklyReviewSchema,
  insertStrengthLogSchema, insertPhaseTransitionSchema, insertSettingsSchema,
  insertExerciseSchema, insertWorkoutSessionSchema, insertSetLogSchema,
  insertWorkoutTemplateSchema, insertTrainingPhaseSchema,
  insertExerciseLibrarySchema,
} from "@shared/schema";
import { computeVolume, attribute, type PhaseType } from "@shared/volumeMap";
import { allocateSets } from "@shared/setAllocation";
import { rewritePhaseNote, setsAsWritten, countsTowardVolume, PLAN_VARIANTS } from "@shared/planVariant";
import ExcelJS from "exceljs";
import { dailyLogProblem, dexaProblem, findOutOfRange, isRealDate, rangeProblem } from "@shared/limits";
import { restTimerProblem } from "@shared/restTimers";
import { isSpeedUnit } from "@shared/units";
import * as push from "./push";

// ----------------- helpers -----------------
// Last date the server accepts: tomorrow in UTC, so a phone in a timezone ahead of
// the server can still log its own today. The forms apply the exact local date.
const latestDate = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
function csvEscape(v: any): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
function toCsv(rows: any[], columns: string[]): string {
  const header = columns.join(",");
  const body = rows.map(r => columns.map(c => csvEscape(r[c])).join(",")).join("\n");
  return header + "\n" + body + "\n";
}

// Answers 404 with a readable message when the row in the address is gone, so a stale
// tab or a second device is told, rather than getting a success that did nothing.
const mustExist = (what: string, find: (id: number) => unknown, param = "id"): RequestHandler<any> => (req, res, next) => {
  const id = Number(req.params[param]);
  if (Number.isInteger(id) && find(id)) return next();
  res.status(404).json({ message: `This ${what} no longer exists. It may have been deleted in another tab or on another device.` });
};

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  const exerciseExists = mustExist("exercise", (id) => storage.getExerciseById(id));
  const sessionExists = mustExist("workout session", (id) => storage.getWorkoutSessionById(id));
  const setExists = mustExist("set", (id) => storage.getSetLogById(id));
  const templateExists = mustExist("template", (id) => storage.getWorkoutTemplateById(id));
  const phaseExists = mustExist("training phase", (id) => storage.getTrainingPhaseById(id));

  // Daily logs
  app.get("/api/daily-logs", (_req, res) => {
    res.json(storage.getDailyLogs());
  });
  app.get("/api/daily-logs/:date", (req, res) => {
    const log = storage.getDailyLogByDate(req.params.date);
    if (!log) return res.status(404).json({ error: "Not found" });
    res.json(log);
  });
  app.post("/api/daily-logs", (req, res) => {
    const parsed = insertDailyLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const problem = dailyLogProblem(parsed.data, latestDate());
    if (problem) return res.status(400).json({ message: problem });
    res.json(storage.upsertDailyLog(parsed.data));
  });
  app.delete("/api/daily-logs/:date", (req, res) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.params.date)) {
      return res.status(400).json({ error: "date must be YYYY-MM-DD" });
    }
    const ok = storage.deleteDailyLog(req.params.date);
    if (!ok) return res.status(404).json({ error: "Not found" });
    res.json({ deleted: true, date: req.params.date });
  });

  // Saved entries outside today's limits, for the Dashboard's review list. Read-only.
  app.get("/api/data-check", (_req, res) => {
    const sessions = storage.getWorkoutSessions();
    const dateOf = new Map(sessions.map((s) => [s.id, s.date]));
    const nameOf = new Map(storage.getAllExercisesIncludingArchived().map((e) => [e.id, e.name]));
    res.json(findOutOfRange({
      dailyLogs: storage.getDailyLogs(),
      dexa: storage.getPhaseTransitions(),
      sessions,
      sets: storage.getAllSetLogs().map((row) => ({
        sessionDate: dateOf.get(row.sessionId) ?? "", exerciseName: nameOf.get(row.exerciseId) ?? "Exercise", row,
      })),
    }, latestDate()));
  });

  // Daily targets (saved rolling §3 intake snapshots)
  app.get("/api/daily-targets", (_req, res) => {
    res.json(storage.getDailyTargets());
  });
  app.get("/api/daily-targets/:date", (req, res) => {
    const t = storage.getDailyTargetByDate(req.params.date);
    if (!t) return res.status(404).json({ error: "Not found" });
    res.json(t);
  });
  app.post("/api/daily-targets", (req, res) => {
    const parsed = insertDailyTargetSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    res.json(storage.upsertDailyTarget(parsed.data));
  });
  app.delete("/api/daily-targets/:date", (req, res) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.params.date)) {
      return res.status(400).json({ error: "date must be YYYY-MM-DD" });
    }
    const ok = storage.deleteDailyTarget(req.params.date);
    if (!ok) return res.status(404).json({ error: "Not found" });
    res.json({ deleted: true, date: req.params.date });
  });

  // Weekly reviews
  app.get("/api/weekly-reviews", (_req, res) => {
    res.json(storage.getWeeklyReviews());
  });
  app.post("/api/weekly-reviews", (req, res) => {
    const parsed = insertWeeklyReviewSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    res.json(storage.upsertWeeklyReview(parsed.data));
  });
  app.delete("/api/weekly-reviews/:week", (req, res) => {
    if (!storage.deleteWeeklyReview(Number(req.params.week))) return res.status(404).json({ error: "Not found" });
    res.json({ deleted: true });
  });

  // Strength
  app.get("/api/strength-logs", (_req, res) => {
    res.json(storage.getStrengthLogs());
  });
  app.post("/api/strength-logs", (req, res) => {
    const parsed = insertStrengthLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    res.json(storage.createStrengthLog(parsed.data));
  });

  // Phase transitions / DEXA
  app.get("/api/phase-transitions", (_req, res) => {
    res.json(storage.getPhaseTransitions());
  });
  app.post("/api/phase-transitions", (req, res) => {
    const parsed = insertPhaseTransitionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const problem = dexaProblem(parsed.data, latestDate());
    if (problem) return res.status(400).json({ message: problem });
    res.json(storage.createPhaseTransition(parsed.data));
  });
  app.patch("/api/phase-transitions/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: "bad id" });
    const parsed = insertPhaseTransitionSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const problem = dexaProblem(parsed.data, latestDate());
    if (problem) return res.status(400).json({ message: problem });
    const updated = storage.updatePhaseTransition(id, parsed.data);
    if (!updated) return res.status(404).json({ error: "not found" });
    res.json(updated);
  });
  app.delete("/api/phase-transitions/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: "bad id" });
    const ok = storage.deletePhaseTransition(id);
    if (!ok) return res.status(404).json({ error: "not found" });
    res.json({ ok: true });
  });

  // Settings
  app.get("/api/settings", (_req, res) => {
    res.json(storage.getSettings());
  });
  app.post("/api/settings", (req, res) => {
    const parsed = insertSettingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    if (!isRealDate(parsed.data.programStartDate)) return res.status(400).json({ message: "The start date is not a real date." });
    res.json(storage.updateSettings(parsed.data));
  });

  // Main LB/KG switch: sets the unit and clears per-exercise unit pins in one step.
  app.post("/api/settings/weight-unit", (req, res) => {
    const unit = req.body?.unit;
    if (unit !== "lb" && unit !== "kg") return res.status(400).json({ error: "unit must be 'lb' or 'kg'" });
    res.json(storage.setWeightUnitForAll(unit));
  });

  // The tracker's two rest timers (seconds, 0 = off). Saved here so every
  // device and every later session uses them.
  app.post("/api/settings/rest-timers", (req, res) => {
    const { restMainSeconds, restAccessorySeconds } = req.body ?? {};
    if (restMainSeconds == null && restAccessorySeconds == null) {
      return res.status(400).json({ message: "Give a rest time to save." });
    }
    for (const v of [restMainSeconds, restAccessorySeconds]) {
      if (v == null) continue;
      const problem = restTimerProblem(v);
      if (problem) return res.status(400).json({ message: problem });
    }
    res.json(storage.setRestTimers({ restMainSeconds, restAccessorySeconds }));
  });

  // The unit a cardio speed is written in, remembered for the next entry.
  app.post("/api/settings/cardio-speed-unit", (req, res) => {
    if (!isSpeedUnit(req.body?.unit)) return res.status(400).json({ message: "Pick mph or km/h." });
    res.json(storage.setCardioSpeedUnit(req.body.unit));
  });

  // ---- Closed-app alerts for the rest timer (server/push.ts) ----
  app.get("/api/push/status", (_req, res) => {
    res.json({ publicKey: push.publicKey(), devices: storage.getPushSubscriptions().length, last: push.recentResults()[0] ?? null });
  });
  // Is this device's alert address the one the server holds?
  app.post("/api/push/known", (req, res) => {
    const endpoint = req.body?.endpoint;
    res.json({ known: typeof endpoint === "string" && storage.getPushSubscriptions().some((s) => s.endpoint === endpoint) });
  });
  app.post("/api/push/subscribe", (req, res) => {
    const sub = req.body?.subscription;
    const p256dh = sub?.keys?.p256dh, auth = sub?.keys?.auth;
    if (!push.isPushEndpoint(sub?.endpoint) || typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) {
      return res.status(400).json({ message: "This device did not give a usable alert address." });
    }
    push.rememberOrigin(req.body?.origin);
    storage.savePushSubscription({ endpoint: sub.endpoint, p256dh, auth });
    res.json({ ok: true, devices: storage.getPushSubscriptions().length });
  });
  app.post("/api/push/unsubscribe", (req, res) => {
    if (typeof req.body?.endpoint === "string") storage.deletePushSubscription(req.body.endpoint);
    res.json({ ok: true, devices: storage.getPushSubscriptions().length });
  });
  // A test alert a few seconds from now, so the app can be closed first.
  app.post("/api/push/test", (req, res) => {
    const delayS = Math.min(60, Math.max(0, Number(req.body?.delaySeconds) || 0));
    if (storage.getPushSubscriptions().length === 0) {
      return res.status(400).json({ message: "No device has alerts turned on yet." });
    }
    // Sound test: the same alert built four ways, numbered, a few seconds apart,
    // so it can be seen which kind the phone plays a sound for.
    push.SOUND_TEST.forEach((variant, i) => {
      setTimeout(() => {
        void push.sendToAll({
          title: `Test ${i + 1} of ${push.SOUND_TEST.length}`,
          body: "Did this one make a sound?",
          tag: `rest-timer-test-${i + 1}`,
        }, "test", variant);
      }, (delayS + i * push.SOUND_TEST_GAP_S) * 1000);
    });
    res.json({ ok: true, inSeconds: delayS, alerts: push.SOUND_TEST.length, gapSeconds: push.SOUND_TEST_GAP_S });
  });
  // The running rest: the tracker reports when it ends, and clears it on
  // pause, dismiss, or when it finishes with the app on screen.
  app.put("/api/rest-timer", (req, res) => {
    if (!push.scheduleRestAlert(req.body?.endsAt, req.body?.exerciseName)) {
      return res.status(400).json({ message: "That rest time is not usable." });
    }
    res.json({ ok: true });
  });
  app.delete("/api/rest-timer", (_req, res) => {
    push.cancelRestAlert();
    res.json({ ok: true });
  });

  // Restart plan — change start date and optionally wipe historical data
  app.post("/api/restart-plan", (req, res) => {
    const { newStartDate, wipe } = req.body ?? {};
    if (!isRealDate(newStartDate)) {
      return res.status(400).json({ error: "newStartDate must be a real date, YYYY-MM-DD" });
    }
    try {
      const result = storage.restartPlan({
        newStartDate,
        wipe: {
          sessions: !!wipe?.sessions,
          dailyLogs: !!wipe?.dailyLogs,
          weeklyReviews: !!wipe?.weeklyReviews,
          strengthLogs: !!wipe?.strengthLogs,
          phaseTransitions: !!wipe?.phaseTransitions,
        },
      });
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "restart failed" });
    }
  });

  // ==================== Workout Tracker ====================
  // Exercises
  // Per-exercise set targets are scaled by the ACTIVE training phase's
  // set multiplier so the tracker matches the phase's prescribed volume
  // (e.g. B3/B4 pump blocks = 70%). Baseline is preserved so the UI can
  // show "scaled / baseline". Rounds to nearest set, floor of 1 so no
  // exercise vanishes. Server-side => syncs across all devices.
  app.get("/api/exercises", (_req, res) => {
    const exs = storage.getExercises();
    const phase = storage.getActiveTrainingPhase();
    // Coach plan: the coach wrote the set counts, so they are served exactly as
    // stored in every phase -- no multiplier, no allocator.
    if (setsAsWritten(storage.getActivePlanVariant())) {
      return res.json(
        exs.map((e) => ({
          ...e,
          baselinePrescribedSets: e.prescribedSets,
          phaseSetMultiplier: 1,
          phaseMainLiftMultiplier: 1,
          phaseName: phase?.name ?? null,
          setsAsWritten: true,
        })),
      );
    }
    const mult = phase?.setMultiplier ?? 1.0;
    const phaseType = (phase?.type as PhaseType | undefined) ?? null;
    // Phase-aware allocation: hits the weekly set target exactly, shields main
    // lifts from the volume cut, and holds every muscle at or above its MV.
    // See shared/setAllocation.ts for why per-exercise rounding was wrong.
    const alloc = allocateSets(exs, { setMultiplier: mult, phaseType });
    res.json(
      exs.map((e, i) => ({
        ...e,
        baselinePrescribedSets: e.prescribedSets,
        prescribedSets: alloc.sets[i],
        phaseSetMultiplier: mult,
        phaseMainLiftMultiplier: alloc.mainMultiplier,
        phaseName: phase?.name ?? null,
      })),
    );
  });
  // Weekly volume per muscle group, computed from active prescribed exercises.
  // Honors the currently-active training phase: set multiplier scales each
  // exercise's prescribed sets, and the MEV/MAV target zones are phase-aware
  // (see landmarksForPhase in volumeMap).
  app.get("/api/volume", (_req, res) => {
    const asWritten = setsAsWritten(storage.getActivePlanVariant());
    // Coach plan: cardio rows are minutes, not sets, so they stay out of every
    // total here. Standard and recovery are left exactly as they were.
    const exs = asWritten ? storage.getExercises().filter(countsTowardVolume) : storage.getExercises();
    const phase = storage.getActiveTrainingPhase();
    const mult = phase?.setMultiplier ?? 1.0;
    const phaseType = (phase?.type as PhaseType | undefined) ?? null;
    // Allocate first, then attribute. Sets are already phase-scaled here, so
    // computeVolume must NOT scale again (setMultiplier: 1).
    // Coach plan: no scaling at all -- every exercise keeps its written sets.
    const writtenTotal = exs.reduce((acc, e) => acc + (e.prescribedSets || 0), 0);
    const alloc = asWritten
      ? {
          sets: exs.map((e) => e.prescribedSets || 0),
          targetTotal: writtenTotal,
          mainMultiplier: 1,
          guardMoves: 0,
          unresolvedBelowMv: [] as string[],
        }
      : allocateSets(exs, { setMultiplier: mult, phaseType });
    const volume = computeVolume(
      exs.map((e, i) => ({
        name: e.name,
        muscleGroup: e.muscleGroup,
        dayTemplate: e.dayTemplate,
        prescribedSets: alloc.sets[i],
        archived: e.archived,
      })),
      { setMultiplier: 1, phaseType },
    );
    const totalSets = alloc.sets.reduce((acc, n) => acc + n, 0);
    const totalSetsBaseline = exs.reduce((acc, e) => acc + (e.prescribedSets || 0), 0);
    const byDay: Record<string, number> = {};
    const byDayBaseline: Record<string, number> = {};
    exs.forEach((e, i) => {
      const k = e.dayTemplate || "(unassigned)";
      byDay[k] = (byDay[k] || 0) + alloc.sets[i];
      byDayBaseline[k] = (byDayBaseline[k] || 0) + (e.prescribedSets || 0);
    });
    res.json({
      volume,
      totalSets,
      totalSetsBaseline,
      totalSetsTarget: alloc.targetTotal,
      mainLiftMultiplier: alloc.mainMultiplier,
      guardMoves: alloc.guardMoves,
      unresolvedBelowMv: alloc.unresolvedBelowMv,
      exerciseCount: exs.length,
      setsByDay: byDay,
      setsByDayBaseline: byDayBaseline,
      setsAsWritten: asWritten,
      // Rewrite the phase note so /api/volume's phase.notes matches whatever
      // /api/training-phases returns; both endpoints back the same UI banners.
      phase: phase
        ? { ...phase, notes: rewritePhaseNote(phase.notes, phase.setMultiplier, totalSetsBaseline, asWritten) }
        : null,
    });
  });

  // Training phases (periodization).
  //
  // The `notes` column on each phase row is authored against the standard 140-set
  // build baseline ("102 weekly sets = 0.7286 x the 140-set build baseline"). The
  // rows themselves are shared across plan variants -- duplicating them per
  // variant would fork the phase-transition history table. Instead, rewrite the
  // baseline-scaled fragment at read time using the ACTIVE plan's baseline (the
  // same reduce that /api/volume returns as totalSetsBaseline). Non-matching
  // notes pass through unchanged, so hand-authored notes are never mangled.
  function withVariantNotes<T extends { notes: string | null; setMultiplier: number }>(
    phases: T[],
  ): T[] {
    const asWritten = setsAsWritten(storage.getActivePlanVariant());
    const baseline = storage
      .getExercises()
      .filter((e) => !asWritten || countsTowardVolume(e))
      .reduce((s, e) => s + (e.prescribedSets || 0), 0);
    return phases.map((p) => ({
      ...p,
      notes: rewritePhaseNote(p.notes, p.setMultiplier, baseline, asWritten),
    }));
  }

  app.get("/api/training-phases", (_req, res) => {
    const phases = withVariantNotes(storage.getTrainingPhases());
    const { active, scheduled, manual, manualUntil } = storage.getPhaseStatus();
    res.json({ phases, activePhaseId: active?.id ?? null, scheduledPhaseId: scheduled?.id ?? null, manual, manualUntil });
  });
  app.post("/api/training-phases", (req, res) => {
    const parsed = insertTrainingPhaseSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    res.json(storage.createTrainingPhase(parsed.data));
  });
  app.patch("/api/training-phases/:id", phaseExists, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: "bad id" });
    res.json(storage.updateTrainingPhase(id, req.body));
  });
  app.delete("/api/training-phases/:id", phaseExists, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: "bad id" });
    storage.deleteTrainingPhase(id);
    res.json({ ok: true });
  });
  app.post("/api/training-phases/:id/activate", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: "bad id" });
    if (!storage.getTrainingPhaseById(id)) return res.status(404).json({ error: "not found" });
    res.json(storage.setActiveTrainingPhase(id));
  });
  app.post("/api/exercises", (req, res) => {
    // New exercises join the program the user is looking at. Without this they
    // defaulted to 'standard' and vanished from view while on Recovery.
    const body = { ...(req.body || {}) };
    if (!body.planVariant) body.planVariant = storage.getActivePlanVariant();
    const parsed = insertExerciseSchema.safeParse(body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    try {
      // If an exercise with this name already exists, return it (and un-archive
      // if it was archived) instead of erroring on the unique-name constraint.
      // This lets the library "Add" button be idempotent: clicking it for an
      // already-imported exercise simply surfaces the existing one.
      // Include archived rows so we un-archive instead of hitting UNIQUE.
      //
      // Dedupe is scoped to (name, planVariant, dayTemplate). The same lift
      // legitimately appears on several days and in both plan variants -- e.g.
      // "Dumbbell incline press" is on Tue and Thu, and exists in both the
      // standard and recovery programs. Matching on name alone would silently
      // return the standard-variant row when seeding the recovery program,
      // leaving the recovery templates half-empty.
      const reqVariant = (parsed.data as any).planVariant || "standard";
      const reqDay = (parsed.data as any).dayTemplate ?? null;
      const existing = storage.getAllExercisesIncludingArchived().find(
        (e) =>
          e.name.toLowerCase() === parsed.data.name.toLowerCase() &&
          ((e as any).planVariant || "standard") === reqVariant &&
          (e.dayTemplate ?? null) === reqDay
      );
      if (existing) {
        const refreshed = existing.archived
          ? storage.updateExercise(existing.id, { archived: false } as any)
          : existing;
        return res.json({ ...refreshed, _existed: true });
      }
      return res.json(storage.createExercise(parsed.data));
    } catch (err: any) {
      const msg = String(err?.message || err);
      // Final safety net: if a race condition still produced a unique-violation,
      // recover by returning the existing row (possibly archived) instead of a 500.
      if (/UNIQUE|unique constraint/i.test(msg)) {
        const reqVariant = (parsed.data as any).planVariant || "standard";
        const reqDay = (parsed.data as any).dayTemplate ?? null;
        const existing = storage.getAllExercisesIncludingArchived().find(
          (e) =>
            e.name.toLowerCase() === parsed.data.name.toLowerCase() &&
            ((e as any).planVariant || "standard") === reqVariant &&
            (e.dayTemplate ?? null) === reqDay
        );
        if (existing) {
          const refreshed = existing.archived
            ? storage.updateExercise(existing.id, { archived: false } as any)
            : existing;
          return res.json({ ...refreshed, _existed: true });
        }
      }
      return res.status(500).json({ error: msg });
    }
  });
  app.patch("/api/exercises/:id", exerciseExists, (req, res) => {
    res.json(storage.updateExercise(parseInt(req.params.id), req.body));
  });
  // ---- Plan variant (standard | recovery | coach) ----
  // Which program is live. Mutually exclusive by design: see the planVariant
  // comment in shared/schema.ts for why both cannot be active at once.
  app.get("/api/plan-variant", (_req, res) => {
    const active = storage.getActivePlanVariant();
    const all = storage.getExercisesAllVariants();
    const counts: Record<string, { exercises: number; sets: number }> = {};
    for (const e of all) {
      const v = (e as any).planVariant || "standard";
      counts[v] = counts[v] || { exercises: 0, sets: 0 };
      if (!countsTowardVolume(e)) continue; // coach cardio lines are minutes, not sets
      counts[v].exercises += 1;
      counts[v].sets += e.prescribedSets || 0;
    }
    res.json({ active, variants: counts });
  });
  app.post("/api/plan-variant", (req, res) => {
    const v = String(req.body?.variant || "");
    if (!(PLAN_VARIANTS as string[]).includes(v)) {
      return res.status(400).json({ error: `variant must be one of: ${PLAN_VARIANTS.join(", ")}` });
    }
    res.json({ active: storage.setActivePlanVariant(v) });
  });
  app.delete("/api/exercises/:id", exerciseExists, (req, res) => {
    storage.deleteExercise(parseInt(req.params.id));
    res.json({ ok: true });
  });
  app.get("/api/exercises/:id/suggest", exerciseExists, (req, res) => {
    const session = parseInt(String(req.query.session ?? ""), 10);
    res.json(storage.suggestNextWeight(parseInt(req.params.id), Number.isFinite(session) ? session : undefined));
  });
  app.get("/api/exercises/:id/progression", exerciseExists, (req, res) => {
    res.json(storage.getExerciseProgression(parseInt(req.params.id)));
  });
  app.get("/api/exercises/:id/history", exerciseExists, (req, res) => {
    const limit = parseInt((req.query.limit as string) || "30");
    res.json(storage.getLastWorkingSetsForExercise(parseInt(req.params.id), limit));
  });

  // ---------------------------------------------------------------------
  // Exercise library — DB-backed CRUD.
  // Seeded from the hardcoded EXERCISE_LIBRARY array on first boot, then
  // becomes the source of truth. Names are unique. Soft-delete via archived.
  // ---------------------------------------------------------------------
  app.get("/api/exercise-library", (req, res) => {
    const includeArchived = req.query.includeArchived === "1" || req.query.includeArchived === "true";
    res.json(storage.getAllExerciseLibrary(includeArchived));
  });

  app.get("/api/exercise-library/:id", (req, res) => {
    const row = storage.getExerciseLibraryById(parseInt(req.params.id));
    if (!row) return res.status(404).json({ error: "not found" });
    res.json(row);
  });

  app.post("/api/exercise-library", (req, res) => {
    const parsed = insertExerciseLibrarySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "invalid payload", details: parsed.error.issues });
    }
    try {
      const created = storage.createExerciseLibrary(parsed.data);
      res.status(201).json(created);
    } catch (e: any) {
      if (String(e?.message || "").includes("UNIQUE")) {
        return res.status(409).json({ error: "name already exists" });
      }
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  app.patch("/api/exercise-library/:id", (req, res) => {
    const id = parseInt(req.params.id);
    if (!storage.getExerciseLibraryById(id)) return res.status(404).json({ error: "not found" });
    try {
      const updated = storage.updateExerciseLibrary(id, req.body);
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  app.delete("/api/exercise-library/:id", (req, res) => {
    const id = parseInt(req.params.id);
    if (!storage.getExerciseLibraryById(id)) return res.status(404).json({ error: "not found" });
    const hard = req.query.hard === "1" || req.query.hard === "true";
    storage.deleteExerciseLibrary(id, hard);
    res.json({ ok: true, hard });
  });

  // ---------------------------------------------------------------------
  // Audit: cross-check the user's program (exercises table) against the
  // exercise library. Reports each program exercise's library presence,
  // metadata match, and any flags (missing from library, mismatched
  // muscle group, missing equipment, etc.). Used by the muscle audit
  // report and the library admin UI.
  // ---------------------------------------------------------------------
  app.get("/api/exercises/audit", (_req, res) => {
    const program = storage.getAllExercisesIncludingArchived();
    const library = storage.getAllExerciseLibrary(true);
    const libByName = new Map(library.map((l) => [l.name.toLowerCase(), l] as const));

    const details = program.map((ex) => {
      const lib = libByName.get(ex.name.toLowerCase());
      const flags: string[] = [];
      let metadataMatch = true;
      if (!lib) {
        flags.push("missing_from_library");
        metadataMatch = false;
      } else {
        if (ex.muscleGroup && lib.muscleGroup && ex.muscleGroup !== lib.muscleGroup) {
          flags.push(`muscle_mismatch:${ex.muscleGroup}!=${lib.muscleGroup}`);
          metadataMatch = false;
        }
        if (ex.equipment && lib.equipment && ex.equipment !== lib.equipment) {
          flags.push(`equipment_mismatch:${ex.equipment}!=${lib.equipment}`);
          metadataMatch = false;
        }
      }
      // Volume attribution sanity — ensure name matches some pattern.
      const attr = attribute(ex.name, ex.muscleGroup ?? null);
      if (!attr.prime) flags.push("no_volume_attribution");

      return {
        id: ex.id, name: ex.name,
        muscleGroup: ex.muscleGroup, equipment: ex.equipment,
        dayTemplate: ex.dayTemplate, archived: !!ex.archived,
        inLibrary: !!lib,
        libraryId: lib?.id ?? null,
        libraryMuscleGroup: lib?.muscleGroup ?? null,
        libraryEquipment: lib?.equipment ?? null,
        attributedPrime: attr.prime,
        attributedSecondaries: attr.sec,
        metadataMatch,
        flags,
      };
    });

    res.json({
      totalExercises: program.length,
      librarySize: library.length,
      inLibrary: details.filter((d) => d.inLibrary).length,
      metadataMatch: details.filter((d) => d.metadataMatch).length,
      flagged: details.filter((d) => d.flags.length > 0).length,
      details,
    });
  });

  // Bulk import from library into program
  app.post("/api/exercises/import", (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items)) return res.status(400).json({ error: "items array required" });
    const created: any[] = [];
    const skipped: { name: string; reason: string }[] = [];
    // Include archived rows — DB UNIQUE constraint is over ALL rows, not just visible ones.
    // Without this, a re-import of a previously-deleted (archived) exercise hits UNIQUE
    // and the race-recovery path also misses it.
    // Dedupe within the active program only: importing a lift on Recovery must
    // never find (and move) the Standard row with the same name, or vice versa.
    const activeVariant = storage.getActivePlanVariant();
    const existingByName = new Map(
      storage.getAllExercisesIncludingArchived()
        .filter((e) => ((e as any).planVariant || "standard") === activeVariant)
        .map((e) => [e.name.toLowerCase(), e] as const)
    );
    // Coerce helpers — library data may have stray types; never reject for that.
    const toInt = (v: any, fallback: number | null): number | null => {
      if (v === null || v === undefined || v === "") return fallback;
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? n : fallback;
    };
    const toNum = (v: any, fallback: number | null): number | null => {
      if (v === null || v === undefined || v === "") return fallback;
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };
    const toStr = (v: any, fallback: string | null): string | null => {
      if (v === null || v === undefined) return fallback;
      const s = String(v).trim();
      return s.length ? s : fallback;
    };
    const toBool = (v: any, fallback: boolean): boolean => {
      if (typeof v === "boolean") return v;
      if (v === 1 || v === "true" || v === "1") return true;
      if (v === 0 || v === "false" || v === "0") return false;
      return fallback;
    };

    for (const it of items) {
      const rawName = toStr(it?.name, null);
      if (!rawName) {
        skipped.push({ name: String(it?.name ?? "(unnamed)"), reason: "missing name" });
        continue;
      }
      const payload = {
        name: rawName,
        category: toStr(it.category, "accessory"),
        muscleGroup: toStr(it.muscleGroup, null),
        equipment: toStr(it.equipment, null),
        dayTemplate: toStr(it.dayTemplate, "Custom"),
        prescribedSets: toInt(it.prescribedSets, 3),
        prescribedRepsLow: toInt(it.prescribedRepsLow, 8),
        prescribedRepsHigh: toInt(it.prescribedRepsHigh, 12),
        prescribedRpeLow: toNum(it.prescribedRpeLow, null),
        prescribedRpeHigh: toNum(it.prescribedRpeHigh, null),
        progressionLb: toNum(it.progressionLb, 5),
        startingLoadLb: toNum(it.startingLoadLb, null),
        restSeconds: toInt(it.restSeconds, 90),
        isMainLift: toBool(it.isMainLift, false),
        notes: toStr(it.notes, null),
        sortOrder: toInt(it.sortOrder, 9999),
        planVariant: toStr(it.planVariant, null) ?? activeVariant,
      };
      const parsed = insertExerciseSchema.safeParse(payload);
      if (!parsed.success) {
        const issue = parsed.error.issues?.[0];
        const reason = issue
          ? `${issue.path.join(".") || "payload"}: ${issue.message}`
          : "validation";
        skipped.push({ name: rawName, reason });
        continue;
      }
      // Duplicate-by-name (case-insensitive): return the existing row, un-archive
      // if needed, and move it to the requested day so the user always sees the
      // exercise where they expect it.
      const existing = existingByName.get(parsed.data.name.toLowerCase());
      if (existing) {
        const updates: any = {};
        if (existing.archived) updates.archived = false;
        if (parsed.data.dayTemplate && existing.dayTemplate !== parsed.data.dayTemplate) {
          updates.dayTemplate = parsed.data.dayTemplate;
        }
        const refreshed = Object.keys(updates).length
          ? storage.updateExercise(existing.id, updates)
          : existing;
        created.push({ ...refreshed, _existed: true });
        continue;
      }
      try {
        const row = storage.createExercise(parsed.data);
        existingByName.set(parsed.data.name.toLowerCase(), row);
        created.push(row);
      } catch (err: any) {
        const msg = String(err?.message || err);
        if (/UNIQUE|unique constraint/i.test(msg)) {
          // Recover: row exists (possibly archived). Find it, un-archive if needed.
          const again = storage
            .getAllExercisesIncludingArchived()
            .find((e) => e.name.toLowerCase() === parsed.data.name.toLowerCase());
          if (again) {
            const updates: any = {};
            if (again.archived) updates.archived = false;
            if (parsed.data.dayTemplate && again.dayTemplate !== parsed.data.dayTemplate) {
              updates.dayTemplate = parsed.data.dayTemplate;
            }
            const refreshed = Object.keys(updates).length
              ? storage.updateExercise(again.id, updates)
              : again;
            created.push({ ...refreshed, _existed: true });
            continue;
          }
        }
        skipped.push({ name: parsed.data.name, reason: msg });
      }
    }
    res.json({ count: created.length, exercises: created, skipped });
  });

  // Reorder exercises (batch)
  app.post("/api/exercises/reorder", (req, res) => {
    const updates = req.body?.updates;
    if (!Array.isArray(updates)) return res.status(400).json({ error: "updates array required" });
    updates.forEach((u: any) => storage.updateExercise(u.id, { sortOrder: u.sortOrder }));
    res.json({ ok: true });
  });

  // Workout sessions
  app.get("/api/workout-sessions", (_req, res) => {
    res.json(storage.getWorkoutSessions());
  });
  // Dates with a logged weight session, for the Daily Log calendar.
  app.get("/api/workout-days", (_req, res) => {
    res.json(storage.getWorkoutDays());
  });
  app.get("/api/workout-sessions/:id", sessionExists, (req, res) => {
    const s = storage.getWorkoutSessionById(parseInt(req.params.id));
    if (!s) return res.status(404).json({ error: "Not found" });
    const sets = storage.getSetLogsBySession(s.id);
    res.json({ ...s, sets });
  });
  app.post("/api/workout-sessions", (req, res) => {
    const parsed = insertWorkoutSessionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const problem = isRealDate(parsed.data.date) ? rangeProblem("session", parsed.data) : "Pick a valid date.";
    if (problem) return res.status(400).json({ message: problem });
    res.json(storage.createWorkoutSession(parsed.data));
  });
  // Sets typed under the wrong unit: keep the numbers, change the unit
  // (100 lb becomes 100 kg), for one exercise in this session.
  app.post("/api/workout-sessions/:id/relabel-unit", sessionExists, (req, res) => {
    const { exerciseId, from, to } = req.body ?? {};
    const isUnit = (u: unknown) => u === "lb" || u === "kg";
    if (!isUnit(from) || !isUnit(to) || from === to) return res.status(400).json({ message: "Pick lb to kg or kg to lb." });
    if (!Number.isInteger(exerciseId) || !storage.getExerciseById(exerciseId)) {
      return res.status(404).json({ message: "This exercise no longer exists." });
    }
    const done = storage.relabelSessionExerciseUnit(parseInt(req.params.id), exerciseId, from, to);
    if (done.problem) return res.status(400).json({ message: done.problem });
    res.json({ ok: true, sets: done.sets, unit: to });
  });
  app.patch("/api/workout-sessions/:id", sessionExists, (req, res) => {
    const problem = "date" in (req.body ?? {}) && !isRealDate(req.body.date) ? "Pick a valid date." : rangeProblem("session", req.body ?? {});
    if (problem) return res.status(400).json({ message: problem });
    res.json(storage.updateWorkoutSession(parseInt(req.params.id), req.body));
  });
  app.delete("/api/workout-sessions/:id", sessionExists, (req, res) => {
    storage.deleteWorkoutSession(parseInt(req.params.id));
    res.json({ ok: true });
  });

  // Set logs
  app.get("/api/set-logs", (_req, res) => {
    // Return ALL set logs across all sessions for aggregate analytics (volume/muscle-group tally).
    res.json(storage.getAllSetLogs());
  });
  app.post("/api/set-logs", (req, res) => {
    const parsed = insertSetLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const problem = rangeProblem("set", parsed.data) ?? (parsed.data.speedUnit != null && !isSpeedUnit(parsed.data.speedUnit) ? "Speed is in mph or km/h." : null);
    if (problem) return res.status(400).json({ message: problem });
    // Validate FK references explicitly so we return a clean 404 instead of a raw SQLite 500.
    // This typically happens when the client posts to a stale sessionId (e.g. session was deleted
    // in another tab) — surface a friendly error so the UI can show a toast and refresh.
    const sess = storage.getWorkoutSessionById(parsed.data.sessionId);
    if (!sess) return res.status(404).json({ message: "This workout session no longer exists. It may have been deleted in another tab or on another device." });
    const ex = storage.getExerciseById(parsed.data.exerciseId);
    if (!ex) return res.status(404).json({ message: "This exercise no longer exists." });
    try {
      res.json(storage.createSetLog(parsed.data));
    } catch (e: any) {
      res.status(400).json({ message: e?.message ?? "Failed to save set" });
    }
  });
  app.patch("/api/set-logs/:id", setExists, (req, res) => {
    const problem = rangeProblem("set", req.body ?? {}) ?? (req.body?.speedUnit != null && !isSpeedUnit(req.body.speedUnit) ? "Speed is in mph or km/h." : null);
    if (problem) return res.status(400).json({ message: problem });
    res.json(storage.updateSetLog(parseInt(req.params.id), req.body));
  });
  app.delete("/api/set-logs/:id", setExists, (req, res) => {
    storage.deleteSetLog(parseInt(req.params.id));
    res.json({ ok: true });
  });

  // ==================== Workout Templates ====================
  app.get("/api/workout-templates", (_req, res) => {
    res.json(storage.getWorkoutTemplates());
  });
  app.get("/api/workout-templates/:id", templateExists, (req, res) => {
    const t = storage.getWorkoutTemplateById(parseInt(req.params.id));
    if (!t) return res.status(404).json({ error: "Not found" });
    res.json(t);
  });
  app.post("/api/workout-templates", (req, res) => {
    const parsed = insertWorkoutTemplateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    res.json(storage.createWorkoutTemplate(parsed.data));
  });
  app.patch("/api/workout-templates/:id", templateExists, (req, res) => {
    res.json(storage.updateWorkoutTemplate(parseInt(req.params.id), req.body));
  });
  app.delete("/api/workout-templates/:id", templateExists, (req, res) => {
    storage.deleteWorkoutTemplate(parseInt(req.params.id));
    res.json({ ok: true });
  });
  // Save an existing session as a new template
  app.post("/api/workout-templates/from-session/:sessionId", mustExist("workout session", (id) => storage.getWorkoutSessionById(id), "sessionId"), (req, res) => {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ error: "name required" });
    try {
      const t = storage.saveSessionAsTemplate(parseInt(req.params.sessionId), name, description);
      res.json(t);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  // Apply a template: create new session for given date+dayTemplate, no sets yet
  app.post("/api/workout-templates/:id/apply", templateExists, (req, res) => {
    const tmpl = storage.getWorkoutTemplateById(parseInt(req.params.id));
    if (!tmpl) return res.status(404).json({ error: "Template not found" });
    const { date } = req.body || {};
    if (!isRealDate(date)) return res.status(400).json({ error: "date required" });
    const session = storage.createWorkoutSession({
      date,
      dayTemplate: tmpl.dayTemplate ?? "Custom",
      completed: false,
      exerciseIdsJson: tmpl.exerciseIdsJson,        // pin the exercise list to this session
      prescriptionsJson: tmpl.prescriptionsJson ?? null, // carry sets/reps/RPE/weight snapshot for pre-fill
    });
    res.json({ session, exerciseIds: JSON.parse(tmpl.exerciseIdsJson) });
  });

  // ==================== Export endpoints ====================
  // CSV: sessions
  // Full database download — a consistent snapshot you can keep off the server.
  app.get("/api/export/data.db", async (_req, res) => {
    try {
      const file = await snapshotToTemp(sqlite);
      const day = new Date().toISOString().slice(0, 10);
      res.download(file, `kovich-data-${day}.db`, () => fs.rm(file, { force: true }, () => {}));
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "export failed" });
    }
  });

  app.get("/api/export/sessions.csv", (_req, res) => {
    const sessions = storage.getWorkoutSessions();
    const csv = toCsv(sessions, [
      "id","date","dayTemplate","week","phase","bodyweightLb",
      "durationMin","preworkoutCaffeineMg","energy","completed","notes","createdAt",
    ]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="sessions_${Date.now()}.csv"`);
    res.send(csv);
  });
  // CSV: exercises
  app.get("/api/export/exercises.csv", (_req, res) => {
    const ex = storage.getExercises();
    const csv = toCsv(ex, [
      "id","name","category","muscleGroup","equipment","dayTemplate",
      "prescribedSets","prescribedRepsLow","prescribedRepsHigh",
      "prescribedRpeLow","prescribedRpeHigh","progressionLb","startingLoadLb",
      "restSeconds","isMainLift","custom","archived","sortOrder","notes",
    ]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="exercises_${Date.now()}.csv"`);
    res.send(csv);
  });
  // CSV: set logs (flat, joined w/ session date + exercise name)
  app.get("/api/export/set-logs.csv", (_req, res) => {
    const sessions = storage.getWorkoutSessions();
    const exMap = new Map(storage.getExercises().map(e => [e.id, e]));
    const rows: any[] = [];
    for (const s of sessions) {
      const sets = storage.getSetLogsBySession(s.id);
      for (const st of sets) {
        const ex = exMap.get(st.exerciseId);
        const e1rm = (st.weightLb && st.reps) ? st.weightLb * (1 + st.reps / 30) : null;
        rows.push({
          sessionId: s.id, date: s.date, dayTemplate: s.dayTemplate, week: s.week, phase: s.phase,
          exerciseId: st.exerciseId, exerciseName: ex?.name ?? "",
          muscleGroup: ex?.muscleGroup ?? "", equipment: ex?.equipment ?? "",
          setNumber: st.setNumber, weightLb: st.weightLb, reps: st.reps, rpe: st.rpe,
          durationMin: st.durationMin, speed: st.speed, speedUnit: st.speedUnit, incline: st.incline,
          e1rm: e1rm ? Math.round(e1rm * 10) / 10 : null,
          volumeLb: (st.weightLb && st.reps) ? Math.round(st.weightLb * st.reps * 10) / 10 : null,
          isWarmup: st.isWarmup ? 1 : 0, isWorking: st.isWorking ? 1 : 0,
          failed: st.failed ? 1 : 0, notes: st.notes ?? "",
        });
      }
    }
    const csv = toCsv(rows, [
      "sessionId","date","dayTemplate","week","phase",
      "exerciseId","exerciseName","muscleGroup","equipment",
      "setNumber","weightLb","reps","rpe","e1rm","volumeLb",
      "isWarmup","isWorking","failed","notes",
      "durationMin","speed","speedUnit","incline",
    ]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="set_logs_${Date.now()}.csv"`);
    res.send(csv);
  });
  // CSV: daily logs
  app.get("/api/export/daily-logs.csv", (_req, res) => {
    const rows = storage.getDailyLogs();
    const csv = toCsv(rows, [
      "date","week","phase","morningWeight","kcal","proteinG","carbG","fatG",
      "steps","whoopRecovery","whoopStrain","ouraSleepScore","sleepHours",
      "rhr","hrv","energy","hunger","mood","libido","caffeineMg","rest","notes",
    ]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="daily_logs_${Date.now()}.csv"`);
    res.send(csv);
  });
  // XLSX: multi-sheet workbook
  app.get("/api/export/workbook.xlsx", async (_req, res) => {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Cut Plan App";
    wb.created = new Date();

    // Sets sheet (denormalized)
    const sessions = storage.getWorkoutSessions();
    const exList = storage.getExercises();
    const exMap = new Map(exList.map(e => [e.id, e]));
    const setsSheet = wb.addWorksheet("Set Logs");
    setsSheet.columns = [
      { header: "Date", key: "date", width: 12 },
      { header: "Day", key: "dayTemplate", width: 12 },
      { header: "Week", key: "week", width: 6 },
      { header: "Phase", key: "phase", width: 10 },
      { header: "Exercise", key: "exerciseName", width: 28 },
      { header: "Muscle", key: "muscleGroup", width: 12 },
      { header: "Equipment", key: "equipment", width: 12 },
      { header: "Set #", key: "setNumber", width: 6 },
      { header: "Weight (lb)", key: "weightLb", width: 12 },
      { header: "Reps", key: "reps", width: 6 },
      { header: "RPE", key: "rpe", width: 6 },
      { header: "e1RM (lb)", key: "e1rm", width: 12 },
      { header: "Volume (lb)", key: "volumeLb", width: 12 },
      { header: "Warmup", key: "isWarmup", width: 8 },
      { header: "Working", key: "isWorking", width: 8 },
      { header: "Failed", key: "failed", width: 8 },
      { header: "Notes", key: "notes", width: 30 },
      { header: "Cardio min", key: "durationMin", width: 10 },
      { header: "Speed", key: "speed", width: 8 },
      { header: "Speed unit", key: "speedUnit", width: 10 },
      { header: "Incline %", key: "incline", width: 10 },
    ];
    for (const s of sessions) {
      const sets = storage.getSetLogsBySession(s.id);
      for (const st of sets) {
        const ex = exMap.get(st.exerciseId);
        const e1rm = (st.weightLb && st.reps) ? st.weightLb * (1 + st.reps / 30) : null;
        setsSheet.addRow({
          date: s.date, dayTemplate: s.dayTemplate, week: s.week, phase: s.phase,
          exerciseName: ex?.name ?? "", muscleGroup: ex?.muscleGroup ?? "", equipment: ex?.equipment ?? "",
          setNumber: st.setNumber, weightLb: st.weightLb, reps: st.reps, rpe: st.rpe,
          durationMin: st.durationMin, speed: st.speed, speedUnit: st.speedUnit, incline: st.incline,
          e1rm: e1rm ? Math.round(e1rm * 10) / 10 : null,
          volumeLb: (st.weightLb && st.reps) ? Math.round(st.weightLb * st.reps * 10) / 10 : null,
          isWarmup: st.isWarmup ? "Y" : "", isWorking: st.isWorking ? "Y" : "",
          failed: st.failed ? "Y" : "", notes: st.notes ?? "",
        });
      }
    }
    setsSheet.getRow(1).font = { bold: true };
    setsSheet.autoFilter = { from: "A1", to: "Q1" };
    setsSheet.views = [{ state: "frozen", ySplit: 1 }];

    // Sessions sheet
    const sessSheet = wb.addWorksheet("Sessions");
    sessSheet.columns = [
      { header: "ID", key: "id", width: 6 },
      { header: "Date", key: "date", width: 12 },
      { header: "Day", key: "dayTemplate", width: 12 },
      { header: "Week", key: "week", width: 6 },
      { header: "Phase", key: "phase", width: 10 },
      { header: "Bodyweight", key: "bodyweightLb", width: 12 },
      { header: "Duration (min)", key: "durationMin", width: 14 },
      { header: "Energy", key: "energy", width: 8 },
      { header: "Completed", key: "completed", width: 10 },
      { header: "Notes", key: "notes", width: 30 },
    ];
    sessions.forEach(s => sessSheet.addRow({ ...s, completed: s.completed ? "Y" : "" }));
    sessSheet.getRow(1).font = { bold: true };
    sessSheet.views = [{ state: "frozen", ySplit: 1 }];

    // Exercises sheet
    const exSheet = wb.addWorksheet("Exercises");
    exSheet.columns = [
      { header: "ID", key: "id", width: 6 },
      { header: "Name", key: "name", width: 28 },
      { header: "Category", key: "category", width: 12 },
      { header: "Muscle", key: "muscleGroup", width: 12 },
      { header: "Equipment", key: "equipment", width: 12 },
      { header: "Day", key: "dayTemplate", width: 12 },
      { header: "Sets", key: "prescribedSets", width: 6 },
      { header: "Reps Low", key: "prescribedRepsLow", width: 8 },
      { header: "Reps High", key: "prescribedRepsHigh", width: 8 },
      { header: "RPE Low", key: "prescribedRpeLow", width: 8 },
      { header: "RPE High", key: "prescribedRpeHigh", width: 8 },
      { header: "Progression (lb)", key: "progressionLb", width: 14 },
      { header: "Starting (lb)", key: "startingLoadLb", width: 12 },
      { header: "Rest (s)", key: "restSeconds", width: 8 },
      { header: "Main", key: "isMainLift", width: 6 },
      { header: "Custom", key: "custom", width: 8 },
      { header: "Archived", key: "archived", width: 8 },
      { header: "Notes", key: "notes", width: 30 },
    ];
    exList.forEach(e => exSheet.addRow({
      ...e,
      isMainLift: e.isMainLift ? "Y" : "",
      custom: (e as any).custom ? "Y" : "",
      archived: (e as any).archived ? "Y" : "",
    }));
    exSheet.getRow(1).font = { bold: true };
    exSheet.views = [{ state: "frozen", ySplit: 1 }];

    // Daily logs sheet
    const daily = storage.getDailyLogs();
    const dailySheet = wb.addWorksheet("Daily Logs");
    dailySheet.columns = [
      { header: "Date", key: "date", width: 12 },
      { header: "Week", key: "week", width: 6 },
      { header: "Phase", key: "phase", width: 10 },
      { header: "AM Weight", key: "morningWeight", width: 12 },
      { header: "kcal", key: "kcal", width: 8 },
      { header: "Protein (g)", key: "proteinG", width: 10 },
      { header: "Carb (g)", key: "carbG", width: 10 },
      { header: "Fat (g)", key: "fatG", width: 8 },
      { header: "Steps", key: "steps", width: 8 },
      { header: "Recovery", key: "whoopRecovery", width: 10 },
      { header: "Strain", key: "whoopStrain", width: 8 },
      { header: "Sleep (h)", key: "sleepHours", width: 10 },
      { header: "RHR", key: "rhr", width: 6 },
      { header: "HRV", key: "hrv", width: 6 },
      { header: "Energy", key: "energy", width: 8 },
      { header: "Hunger", key: "hunger", width: 8 },
      { header: "Mood", key: "mood", width: 8 },
      { header: "Notes", key: "notes", width: 30 },
    ];
    daily.forEach(d => dailySheet.addRow(d));
    dailySheet.getRow(1).font = { bold: true };
    dailySheet.views = [{ state: "frozen", ySplit: 1 }];

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="cut_plan_workbook_${Date.now()}.xlsx"`);
    const buf = await wb.xlsx.writeBuffer();
    res.send(Buffer.from(buf));
  });

  return httpServer;
}
