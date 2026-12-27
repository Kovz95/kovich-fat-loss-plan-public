// Device sync: WHOOP + Oura (OAuth, pulled on a schedule) and Apple Health
// (pushed by an iPhone Shortcut). Each source's raw numbers are stored in
// device_metrics; mergeDate() then fills the daily log, field by field:
//   - pick the value from the highest-priority source that has one;
//   - write it only if the log field is empty, or still holds the value a
//     device wrote earlier (so anything you typed yourself always wins).

import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import { sqlite, storage } from "./storage";
import { PHASE_SCHEDULE } from "@shared/phaseSchedule";
import { mapWithings, SOURCE_CAPABLE, priorityFor, profileWeightLb, weightRejectReason, DEFAULT_PREFS, type SourcePrefs,
  FIELD_COLUMNS, FIELD_PRIORITY, roundField, pickValue, shouldFill,
  mapWhoop, mapOura, localDateFor,
  type DeviceField, type Source, type DayValues,
} from "@shared/deviceMapping";

sqlite.exec(`
CREATE TABLE IF NOT EXISTS integrations (
  provider TEXT PRIMARY KEY,
  access_token TEXT, refresh_token TEXT, expires_at INTEGER, scope TEXT,
  connected_at TEXT, last_sync_at TEXT, last_error TEXT
);
CREATE TABLE IF NOT EXISTS device_metrics (
  date TEXT NOT NULL, source TEXT NOT NULL, field TEXT NOT NULL,
  value REAL NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (date, source, field)
);
CREATE TABLE IF NOT EXISTS auto_filled (
  date TEXT NOT NULL, field TEXT NOT NULL, value REAL NOT NULL, source TEXT NOT NULL,
  PRIMARY KEY (date, field)
);
`);

const TZ = process.env.APP_TIMEZONE || "Europe/London";
const nowIso = () => new Date().toISOString();
const today = () => localDateFor(nowIso(), null, TZ);

// ------------------------------------------------------------------ storage

type IntegrationRow = {
  provider: string; access_token: string | null; refresh_token: string | null;
  expires_at: number | null; scope: string | null; connected_at: string | null;
  last_sync_at: string | null; last_error: string | null;
};

function getIntegration(provider: string): IntegrationRow | undefined {
  return sqlite.prepare("SELECT * FROM integrations WHERE provider = ?").get(provider) as IntegrationRow | undefined;
}

function saveIntegration(provider: string, patch: Partial<IntegrationRow>) {
  const cur = getIntegration(provider) ?? {
    provider, access_token: null, refresh_token: null, expires_at: null, scope: null,
    connected_at: null, last_sync_at: null, last_error: null,
  };
  const next = { ...cur, ...patch };
  sqlite.prepare(`INSERT INTO integrations (provider, access_token, refresh_token, expires_at, scope, connected_at, last_sync_at, last_error)
    VALUES (@provider, @access_token, @refresh_token, @expires_at, @scope, @connected_at, @last_sync_at, @last_error)
    ON CONFLICT(provider) DO UPDATE SET access_token=@access_token, refresh_token=@refresh_token, expires_at=@expires_at,
      scope=@scope, connected_at=@connected_at, last_sync_at=@last_sync_at, last_error=@last_error`).run(next);
}

function weekAndPhase(date: string): { week: number; phase: string | null } {
  const start = storage.getSettings()?.programStartDate;
  if (!start) return { week: 0, phase: null };
  const toDay = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };
  const week = Math.floor((toDay(date) - toDay(start)) / 7) + 1;
  return { week, phase: PHASE_SCHEDULE.find(p => week >= p.weekStart && week <= p.weekEnd)?.name ?? null };
}

// ------------------------------------------------------------------ source preferences
sqlite.exec("CREATE TABLE IF NOT EXISTS device_prefs (key TEXT PRIMARY KEY, value TEXT)");
const getPref = (k: string) => (sqlite.prepare("SELECT value FROM device_prefs WHERE key = ?").get(k) as { value: string } | undefined)?.value;
const setPref = (k: string, v: string) => sqlite.prepare("INSERT INTO device_prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, v);
export function getPrefs(): SourcePrefs {
  const steps = getPref("steps"), weight = getPref("weight");
  return {
    steps: steps === "whoop" || steps === "oura" ? steps : DEFAULT_PREFS.steps,
    weight: weight === "whoop" || weight === "oura" || weight === "manual" || weight === "withings" ? weight : DEFAULT_PREFS.weight,
  };
}

/** Store one source's values for some dates, then merge each date into the daily log. */
export function recordMetrics(source: Source, byDate: Record<string, DayValues>) {
  const up = sqlite.prepare(`INSERT INTO device_metrics (date, source, field, value, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(date, source, field) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);
  const t = today();
  const dates = Object.keys(byDate).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= t);
  sqlite.transaction(() => {
    for (const date of dates) {
      for (const [field, value] of Object.entries(byDate[date])) {
        if (!(field in FIELD_COLUMNS) || typeof value !== "number" || !Number.isFinite(value)) continue;
        // Store only what a source can supply; your Connections choice decides which is used.
        if (!(SOURCE_CAPABLE[field as DeviceField] as string[]).includes(source)) continue;
        up.run(date, source, field, value, nowIso());
      }
    }
  })();
  for (const date of dates) mergeDate(date);
  return dates.length;
}

export function mergeDate(date: string) {
  const rows = sqlite.prepare("SELECT source, field, value FROM device_metrics WHERE date = ?").all(date) as { source: Source; field: DeviceField; value: number }[];
  if (rows.length === 0 && !sqlite.prepare("SELECT 1 FROM auto_filled WHERE date = ?").get(date)) return;
  const bySource: Partial<Record<Source, DayValues>> = {};
  for (const r of rows) (bySource[r.source] ??= {})[r.field] = r.value;

  let log = sqlite.prepare("SELECT * FROM daily_logs WHERE date = ?").get(date) as Record<string, unknown> | undefined;
  const autoRows = sqlite.prepare("SELECT field, value, source FROM auto_filled WHERE date = ?").all(date) as { field: string; value: number; source: string }[];
  const autos = new Map(autoRows.map(a => [a.field, a.value]));
  const prefs = getPrefs();

  // A value a device auto-filled earlier, from a source that's no longer allowed
  // for that field (e.g. Oura steps), is cleared — unless you've edited it.
  const clears: string[] = [];
  for (const a of autoRows) {
    const field = a.field as DeviceField;
    if (!(field in FIELD_PRIORITY) || (priorityFor(field, prefs) as string[]).includes(a.source)) continue;
    // A field no device feeds any more (weight, food): keep the value — it's a
    // real reading — and treat it as yours from now on.
    if (priorityFor(field, prefs).length === 0) {
      sqlite.prepare("DELETE FROM auto_filled WHERE date = ? AND field = ?").run(date, field);
      autos.delete(field);
      continue;
    }
    if (pickValue(bySource, field, prefs)) continue; // an allowed source will overwrite it below
    const current = log ? (log[FIELD_COLUMNS[field]] as number | null) : null;
    if (current != null && Math.abs(current - a.value) < 1e-9) clears.push(field);
  }
  if (clears.length && log) {
    sqlite.transaction(() => {
      for (const f of clears) {
        sqlite.prepare(`UPDATE daily_logs SET ${FIELD_COLUMNS[f as DeviceField]} = NULL WHERE date = ?`).run(date);
        sqlite.prepare("DELETE FROM auto_filled WHERE date = ? AND field = ?").run(date, f);
        autos.delete(f);
      }
    })();
    log = sqlite.prepare("SELECT * FROM daily_logs WHERE date = ?").get(date) as Record<string, unknown> | undefined;
  }

  const updates: Record<string, number> = {};
  const autoWrites: { field: string; value: number; source: string }[] = [];
  for (const field of Object.keys(FIELD_PRIORITY) as DeviceField[]) {
    const picked = pickValue(bySource, field, prefs);
    if (!picked) continue;
    const value = roundField(field, picked.value);
    const col = FIELD_COLUMNS[field];
    const current = log ? (log[col] as number | null) : null;
    if (shouldFill(current, autos.get(field) ?? null, value)) {
      updates[col] = value;
      autoWrites.push({ field, value, source: picked.source });
    }
  }
  if (Object.keys(updates).length === 0) return;

  sqlite.transaction(() => {
    if (!log) {
      const { week, phase } = weekAndPhase(date);
      sqlite.prepare("INSERT INTO daily_logs (date, week, phase, rest) VALUES (?, ?, ?, 0)").run(date, week, phase);
    }
    const sets = Object.keys(updates).map(c => `${c} = @${c}`).join(", ");
    sqlite.prepare(`UPDATE daily_logs SET ${sets} WHERE date = @date`).run({ ...updates, date });
    const au = sqlite.prepare(`INSERT INTO auto_filled (date, field, value, source) VALUES (?, ?, ?, ?)
      ON CONFLICT(date, field) DO UPDATE SET value = excluded.value, source = excluded.source`);
    for (const a of autoWrites) au.run(date, a.field, a.value, a.source);
  })();
}

// ------------------------------------------------------------------ OAuth

type Provider = "whoop" | "oura" | "withings";
const PROVIDERS: Record<Provider, { authUrl: string; tokenUrl: string; scope: string; idEnv: string; secretEnv: string; label: string }> = {
  whoop: {
    label: "WHOOP",
    authUrl: "https://api.prod.whoop.com/oauth/oauth2/auth",
    tokenUrl: "https://api.prod.whoop.com/oauth/oauth2/token",
    scope: "offline read:recovery read:sleep read:cycles read:body_measurement",
    idEnv: "WHOOP_CLIENT_ID", secretEnv: "WHOOP_CLIENT_SECRET",
  },
  oura: {
    label: "Oura",
    authUrl: "https://cloud.ouraring.com/oauth/authorize",
    tokenUrl: "https://api.ouraring.com/oauth/token",
    scope: "daily personal",
    idEnv: "OURA_CLIENT_ID", secretEnv: "OURA_CLIENT_SECRET",
  },
  withings: {
    label: "Withings",
    authUrl: "https://account.withings.com/oauth2_user/authorize2",
    tokenUrl: "https://wbsapi.withings.net/v2/oauth2",
    scope: "user.metrics",
    idEnv: "WITHINGS_CLIENT_ID", secretEnv: "WITHINGS_CLIENT_SECRET",
  },
};

const publicUrl = () => (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
const redirectUri = (p: Provider) => `${publicUrl()}/api/integrations/${p}/callback`;
const creds = (p: Provider) => ({ id: process.env[PROVIDERS[p].idEnv] || "", secret: process.env[PROVIDERS[p].secretEnv] || "" });
const configured = (p: Provider) => { const c = creds(p); return !!(c.id && c.secret && publicUrl()); };

const pendingStates = new Map<string, { provider: Provider; expires: number }>();

async function tokenRequest(p: Provider, params: Record<string, string>) {
  const c = creds(p);
  const body = new URLSearchParams({ ...(p === "withings" ? { action: "requesttoken" } : {}), ...params, client_id: c.id, client_secret: c.secret });
  const res = await fetch(PROVIDERS[p].tokenUrl, {
    signal: AbortSignal.timeout(20_000),
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${PROVIDERS[p].label} token error ${res.status}: ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  if (p === "withings") {
    // Withings answers HTTP 200 with its own status; 0 = OK. Refresh tokens rotate.
    if (json?.status !== 0 || !json.body?.access_token) throw new Error(`Withings token error ${json?.status}: ${String(json?.error ?? "").slice(0, 160)}`);
    return json.body as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
  }
  return json as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
}

function storeTokens(p: Provider, t: { access_token: string; refresh_token?: string; expires_in?: number; scope?: string }, connecting = false) {
  const cur = getIntegration(p);
  saveIntegration(p, {
    access_token: t.access_token,
    // Oura refresh tokens are single-use: always keep the newest one.
    refresh_token: t.refresh_token ?? cur?.refresh_token ?? null,
    expires_at: t.expires_in ? Date.now() + t.expires_in * 1000 : null,
    // A fresh connect replaces the old permission list; if the token response
    // doesn't list scopes, assume what we asked for (the API call proves it).
    scope: t.scope ?? (connecting ? PROVIDERS[p].scope : cur?.scope ?? null),
    connected_at: connecting ? nowIso() : cur?.connected_at ?? nowIso(),
    last_error: null,
  });
}

// One refresh at a time per provider: refresh tokens are single-use, so two
// overlapping syncs refreshing together can burn the token and log you out.
const refreshing = new Map<Provider, Promise<string>>();

async function accessToken(p: Provider): Promise<string> {
  const inflight = refreshing.get(p);
  if (inflight) return inflight;
  const row = getIntegration(p);
  if (!row?.access_token) throw new Error(`${PROVIDERS[p].label} is not connected`);
  const fresh = row.expires_at == null || row.expires_at - Date.now() > 5 * 60_000;
  if (fresh) return row.access_token;
  if (!row.refresh_token) throw new Error(`${PROVIDERS[p].label} session expired — reconnect it`);
  const extra: Record<string, string> = p === "whoop" ? { scope: "offline" } : {};
  const job = (async () => {
    const t = await tokenRequest(p, { grant_type: "refresh_token", refresh_token: row.refresh_token!, ...extra });
    storeTokens(p, t);
    console.log(`[sync] ${new Date().toISOString()} ${p} token refreshed`);
    return t.access_token;
  })().finally(() => refreshing.delete(p));
  refreshing.set(p, job);
  return job;
}

async function apiGet(p: Provider, url: string): Promise<any> {
  let token = await accessToken(p);
  let res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) {
    // Token revoked early: force one refresh and retry.
    saveIntegration(p, { expires_at: 0 });
    token = await accessToken(p);
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  }
  if (!res.ok) throw new Error(`${PROVIDERS[p].label} API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// ------------------------------------------------------------------ sync

async function whoopCollection(path: string, startIso: string): Promise<any[]> {
  const out: any[] = [];
  let next: string | undefined;
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ start: startIso, limit: "25", ...(next ? { nextToken: next } : {}) });
    const json = await apiGet("whoop", `https://api.prod.whoop.com/developer/v2/${path}?${q}`);
    out.push(...(json.records ?? []));
    next = json.next_token ?? undefined;
    if (!next) break;
  }
  return out;
}

async function ouraCollection(path: string, startDate: string, endDate: string): Promise<any[]> {
  const out: any[] = [];
  let next: string | undefined;
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ start_date: startDate, end_date: endDate, ...(next ? { next_token: next } : {}) });
    const json = await apiGet("oura", `https://api.ouraring.com/v2/usercollection/${path}?${q}`);
    out.push(...(json.data ?? []));
    next = json.next_token ?? undefined;
    if (!next) break;
  }
  return out;
}

const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

/**
 * WHOOP and Oura only expose your *current* profile weight, not a history. When
 * it changes (you weighed in through their app), the first change of the day
 * becomes today's weight. The first reading after switching is just a baseline.
 * Returns a note for the Connections page if something needs your attention.
 */
/** Withings scale readings since `startUnix`, all pages. Status 343 = token expired. */
async function withingsMeasures(startUnix: number): Promise<any[]> {
  const out: any[] = [];
  let offset: number | undefined;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ action: "getmeas", meastypes: "1", category: "1", startdate: String(startUnix), enddate: String(Math.floor(Date.now() / 1000) + 3600) });
    if (offset) params.set("offset", String(offset));
    let json: any;
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await accessToken("withings");
      const res = await fetch("https://wbsapi.withings.net/measure", {
        method: "POST", signal: AbortSignal.timeout(20_000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" }, body: params,
      });
      json = await res.json().catch(() => ({ status: res.status }));
      if (json?.status === 401 || json?.status === 343) { saveIntegration("withings", { expires_at: 0 }); continue; }
      break;
    }
    if (json?.status !== 0) throw new Error(`Withings API status ${json?.status}: ${String(json?.error ?? "").slice(0, 160)}`);
    out.push(...(json.body?.measuregrps ?? []));
    if (json.body?.more && json.body?.offset) offset = json.body.offset; else break;
  }
  return out;
}

async function syncProfileWeight(p: Provider, byDate: Record<string, DayValues>): Promise<string | null> {
  const permission = p === "whoop" ? "read:body_measurement" : "personal";
  let lb: number | null = null;
  try {
    const json = p === "whoop"
      ? await apiGet("whoop", "https://api.prod.whoop.com/developer/v2/user/measurement/body")
      : await apiGet("oura", "https://api.ouraring.com/v2/usercollection/personal_info");
    lb = profileWeightLb(p === "whoop" ? json?.weight_kilogram : json?.weight);
  } catch (e) {
    const msg = (e as Error).message;
    console.log(`[sync] ${new Date().toISOString()} ${p} weight: ${msg.slice(0, 200)}`);
    setPref(`weightOk_${p}`, "0");
    if (/\b401\b/.test(msg)) return `Reconnect ${PROVIDERS[p].label} to allow weight`;
    if (/\b403\b/.test(msg)) return `${PROVIDERS[p].label} refused weight access: tick "${permission}" in your ${PROVIDERS[p].label} developer app, then reconnect`;
    return `Weight: ${msg.slice(0, 120)}`;
  }
  setPref(`weightOk_${p}`, "1");
  if (lb == null) return `${PROVIDERS[p].label} has no weight in your profile yet — link it to Apple Health (or enter it in the ${PROVIDERS[p].label} app)`;
  const key = `lastWeight_${p}`;
  const last = Number(getPref(key));
  setPref(key, String(lb));
  if (!Number.isFinite(last) || Math.abs(lb - last) < 0.05) return null; // baseline, or no new weigh-in
  const t = today();
  const already = sqlite.prepare("SELECT 1 FROM device_metrics WHERE date = ? AND source = ? AND field = 'morningWeight'").get(t, p);
  if (already) return null; // keep the first weigh-in of the day
  const prev = sqlite.prepare("SELECT morning_weight w FROM daily_logs WHERE date < ? AND date >= ? AND morning_weight IS NOT NULL ORDER BY date DESC LIMIT 1")
    .get(t, addDays(t, -30)) as { w: number } | undefined;
  const reason = weightRejectReason(lb, prev?.w);
  if (reason) return reason;
  (byDate[t] ??= {}).morningWeight = lb;
  return null;
}

export async function syncProvider(p: Provider, days = 3): Promise<number> {
  try {
    let byDate: Record<string, DayValues>;
    if (p === "whoop") {
      const startIso = new Date(Date.now() - days * 86_400_000).toISOString();
      const [sleeps, recoveries, cycles] = await Promise.all([
        whoopCollection("activity/sleep", startIso),
        whoopCollection("recovery", startIso),
        whoopCollection("cycle", startIso),
      ]);
      byDate = mapWhoop({ sleeps, recoveries, cycles }, TZ);
      console.log(`[sync] ${new Date().toISOString()} whoop: ${sleeps.length} sleeps (${sleeps.filter((x: any) => x?.score_state === "SCORED").length} scored), ${recoveries.length} recoveries, ${cycles.length} cycles -> ${Object.keys(byDate).length} days`);
    } else if (p === "withings") {
      const groups = await withingsMeasures(Math.floor(Date.now() / 1000) - (days + 1) * 86_400);
      byDate = mapWithings(groups, TZ);
      // Same safety check as before: ignore a weigh-in >10% from your most recent
      // logged weight (someone else on the scale, or a bad reading).
      const rejected: string[] = [];
      for (const [date, v] of Object.entries(byDate)) {
        const prev = sqlite.prepare("SELECT morning_weight w FROM daily_logs WHERE date < ? AND date >= ? AND morning_weight IS NOT NULL ORDER BY date DESC LIMIT 1")
          .get(date, addDays(date, -30)) as { w: number } | undefined;
        const reason = v.morningWeight != null ? weightRejectReason(v.morningWeight, prev?.w) : null;
        if (reason) { rejected.push(`${date}: ${reason}`); delete byDate[date]; }
      }
      console.log(`[sync] ${new Date().toISOString()} withings: ${groups.length} readings -> ${Object.keys(byDate).length} days${rejected.length ? "; " + rejected.join("; ") : ""}`);
      const n = recordMetrics(p, byDate);
      saveIntegration(p, { last_sync_at: nowIso(), last_error: rejected.length ? rejected.join("; ").slice(0, 300) : null });
      return n;
    } else {
      const t = today();
      const start = addDays(t, -days);
      const end = addDays(t, 1); // Oura's detailed sleep endpoint treats end_date as exclusive
      const [dailySleep, sleep, activity] = await Promise.all([
        ouraCollection("daily_sleep", start, end),
        ouraCollection("sleep", start, end),
        ouraCollection("daily_activity", start, end),
      ]);
      byDate = mapOura({ dailySleep, sleep, activity });
      console.log(`[sync] ${new Date().toISOString()} oura: ${dailySleep.length} sleep scores (${dailySleep.map((x: any) => x?.day).join(",")}), ${sleep.length} sleep periods, ${activity.length} activity days -> ${Object.keys(byDate).length} days`);
    }
    const weightNote = getPrefs().weight === p ? await syncProfileWeight(p, byDate) : null;
    const n = recordMetrics(p, byDate);
    saveIntegration(p, { last_sync_at: nowIso(), last_error: weightNote });
    return n;
  } catch (e: any) {
    saveIntegration(p, { last_error: String(e?.message ?? e).slice(0, 300) });
    throw e;
  }
}

function scheduleSync() {
  const run = async () => {
    // Providers run independently so a slow or failing one never blocks the other.
    await Promise.allSettled((Object.keys(PROVIDERS) as Provider[])
      .filter(p => getIntegration(p)?.access_token)
      .map(p => syncProvider(p, 3).catch(e => console.error(`[sync] ${new Date().toISOString()} ${p} failed:`, (e as Error).message))));
  };
  setTimeout(run, 2 * 60_000).unref();
  setInterval(run, 2 * 60 * 60_000).unref(); // every 2 hours
}

// ------------------------------------------------------------------ routes

export function registerIntegrationRoutes(app: Express) {
  app.get("/api/integrations", (_req, res) => {
    const status = (p: Provider) => {
      const row = getIntegration(p);
      return {
        label: PROVIDERS[p].label, configured: configured(p), connected: !!row?.access_token,
        connectedAt: row?.connected_at ?? null, lastSyncAt: row?.last_sync_at ?? null, lastError: row?.last_error ?? null,
        redirectUri: publicUrl() ? redirectUri(p) : null,
      };
    };
    res.json({
      publicUrl: publicUrl() || null,
      whoop: status("whoop"),
      oura: status("oura"),
      withings: status("withings"),
      priority: FIELD_PRIORITY,
      prefs: getPrefs(),
      weightAllowed: {
        // From the last actual weight request (unknown yet = allowed until it fails).
        whoop: getPref("weightOk_whoop") !== "0",
        oura: getPref("weightOk_oura") !== "0",
        withings: !!getIntegration("withings")?.access_token,
      },
    });
  });

  // Choose the device for steps and weight. Re-merges recent days so the log
  // switches over straight away (values you typed are never touched).
  app.put("/api/integrations/prefs", async (req: Request, res: Response) => {
    const cur = getPrefs();
    const steps = req.body?.steps ?? cur.steps, weight = req.body?.weight ?? cur.weight;
    if (!["oura", "whoop"].includes(steps) || !["manual", "withings", "whoop", "oura"].includes(weight)) return res.status(400).json({ error: "Invalid choice" });
    setPref("steps", steps); setPref("weight", weight);
    const since = addDays(today(), -31);
    const dates = sqlite.prepare("SELECT DISTINCT date FROM device_metrics WHERE date >= ? UNION SELECT DISTINCT date FROM auto_filled WHERE date >= ?").all(since, since) as { date: string }[];
    for (const d of dates) mergeDate(d.date);
    // Pull fresh data from the newly chosen device(s) in the background.
    for (const p of Array.from(new Set([steps, weight].filter((x: string) => x !== "manual"))) as Provider[]) {
      if (getIntegration(p)?.access_token) syncProvider(p, 14).catch(() => {});
    }
    res.json({ ok: true, prefs: getPrefs() });
  });

  // Everything the devices sent for one day, and which value the Daily Log used for each field.
  app.get("/api/integrations/day/:date", (req: Request, res: Response) => {
    const date = String(req.params.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "Bad date" });
    const metrics = sqlite.prepare("SELECT source, field, value FROM device_metrics WHERE date = ? ORDER BY field, source").all(date);
    const used = sqlite.prepare("SELECT field, value, source FROM auto_filled WHERE date = ?").all(date);
    res.json({ metrics, used });
  });

  app.get("/api/integrations/recent", (_req, res) => {
    const since = addDays(today(), -7);
    const rows = sqlite.prepare("SELECT date, source, field, value FROM device_metrics WHERE date >= ? ORDER BY date DESC, source, field").all(since);
    res.json(rows);
  });

  app.get("/api/integrations/:provider/connect", (req: Request, res: Response) => {
    const p = req.params.provider as Provider;
    if (!(p in PROVIDERS)) return res.status(404).send("Unknown provider");
    if (!configured(p)) return res.status(400).send(`${PROVIDERS[p].label} is not configured — set ${PROVIDERS[p].idEnv}, ${PROVIDERS[p].secretEnv} and PUBLIC_URL in .env`);
    const state = crypto.randomBytes(16).toString("hex");
    pendingStates.set(state, { provider: p, expires: Date.now() + 10 * 60_000 });
    const q = new URLSearchParams({
      response_type: "code", client_id: creds(p).id, redirect_uri: redirectUri(p),
      scope: PROVIDERS[p].scope, state,
    });
    res.redirect(`${PROVIDERS[p].authUrl}?${q}`);
  });

  app.get("/api/integrations/:provider/callback", async (req: Request, res: Response) => {
    const p = req.params.provider as Provider;
    // Result goes in the real query string (the hash holds the client route).
    const back = (msg: string) => res.redirect(`/?${new URLSearchParams({ result: msg })}#/connections`);
    const st = pendingStates.get(String(req.query.state ?? ""));
    pendingStates.delete(String(req.query.state ?? ""));
    if (!(p in PROVIDERS) || !st || st.provider !== p || st.expires < Date.now()) return back(`${p}: sign-in expired, try again`);
    if (req.query.error) return back(`${PROVIDERS[p].label}: ${String(req.query.error)}`);
    try {
      const t = await tokenRequest(p, { grant_type: "authorization_code", code: String(req.query.code ?? ""), redirect_uri: redirectUri(p) });
      if (p === "withings" && getPrefs().weight === "manual") setPref("weight", "withings");
      storeTokens(p, t, true);
      syncProvider(p, 14).catch(() => {}); // backfill two weeks in the background
      back(`${PROVIDERS[p].label} connected`);
    } catch (e: any) {
      back(`${PROVIDERS[p].label}: ${String(e?.message ?? e).slice(0, 120)}`);
    }
  });

  app.post("/api/integrations/:provider/sync", async (req: Request, res: Response) => {
    const p = req.params.provider as Provider;
    if (!(p in PROVIDERS)) return res.status(404).json({ error: "Unknown provider" });
    try {
      const days = await syncProvider(p, 14);
      res.json({ ok: true, days });
    } catch (e: any) {
      res.status(502).json({ error: String(e?.message ?? e) });
    }
  });

  app.delete("/api/integrations/:provider", (req: Request, res: Response) => {
    const p = req.params.provider as Provider;
    if (!(p in PROVIDERS)) return res.status(404).json({ error: "Unknown provider" });
    sqlite.prepare("DELETE FROM integrations WHERE provider = ?").run(p);
    res.json({ ok: true });
  });

  // Apple Health sync was retired: weight and food are typed in the Daily Log,
  // steps come from Oura. Old Shortcuts get a clear answer instead of an error.
  app.post("/api/ingest/health", (_req: Request, res: Response) => {
    res.status(410).json({ error: "Apple Health sync is turned off. Type your weight in the Daily Log; steps come from Oura. You can delete this Shortcut." });
  });

  // Drop stored values from sources no longer used for that field.
  try {
    // First: values auto-filled into fields no device feeds any more (weight,
    // food) stay in your log as your own entries.
    const manualOnly = (Object.entries(SOURCE_CAPABLE) as [string, string[]][]).filter(([, s]) => s.length === 0).map(([f]) => f);
    if (manualOnly.length) {
      const r = sqlite.prepare(`DELETE FROM auto_filled WHERE field IN (${manualOnly.map(() => "?").join(",")})`).run(...manualOnly);
      if (r.changes) console.log(`[sync] kept ${r.changes} earlier weight/food values as your own`);
    }
    for (const [field, sources] of Object.entries(SOURCE_CAPABLE) as [string, string[]][]) {
      const r = sources.length
        ? sqlite.prepare(`DELETE FROM device_metrics WHERE field = ? AND source NOT IN (${sources.map(() => "?").join(",")})`).run(field, ...sources)
        : sqlite.prepare("DELETE FROM device_metrics WHERE field = ?").run(field);
      if (r.changes) console.log(`[sync] removed ${r.changes} unused ${field} values`);
    }
    sqlite.prepare("DELETE FROM integrations WHERE provider = 'apple'").run();
  } catch (e) { console.error("[sync] cleanup failed:", (e as Error).message); }
  // Re-apply the merge rules to recent days at startup, so a rule change (e.g.
  // steps now Apple-only) takes effect without waiting for the next sync.
  try {
    const since = addDays(today(), -31);
    const dates = sqlite.prepare("SELECT DISTINCT date FROM device_metrics WHERE date >= ?").all(since) as { date: string }[];
    for (const d of dates) mergeDate(d.date);
  } catch (e) { console.error("[sync] startup re-merge failed:", (e as Error).message); }
  scheduleSync();
}
