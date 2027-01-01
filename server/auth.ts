// Optional single-user password gate.
//
// OFF unless APP_PASSWORD is set (in the server's environment or in
// /opt/cut-plan-app/.env). When on, every page and API route needs a valid
// session cookie, except /api/health (used by the deploy health check) and the
// login endpoints. Changing APP_PASSWORD signs everyone out.

import crypto from "node:crypto";
import type { Express, Request, Response, NextFunction } from "express";

const COOKIE = "kfl_session";
const MAX_AGE_S = 60 * 60 * 24 * 180; // 180 days
// /api/ingest/health is open only to answer old iPhone Shortcuts that Apple Health sync is off.
const OPEN_PATHS = new Set(["/api/health", "/api/login", "/api/logout", "/login", "/api/ingest/health",
  // Home-screen app icon and manifest: iOS may fetch these without the session cookie.
  "/sw.js", "/manifest.webmanifest", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/favicon.png"]);

// Brute-force brake: 10 failed attempts per IP per 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const fails = new Map<string, { count: number; since: number }>();

function secretFor(password: string): Buffer {
  return crypto.createHash("sha256").update(`kfl:${password}`).digest();
}

function sign(issuedAt: number, secret: Buffer): string {
  const mac = crypto.createHmac("sha256", secret).update(String(issuedAt)).digest("base64url");
  return `${issuedAt}.${mac}`;
}

function verify(token: string | undefined, secret: Buffer): boolean {
  if (!token) return false;
  const [ts, mac] = token.split(".");
  const issuedAt = Number(ts);
  if (!Number.isFinite(issuedAt) || !mac) return false;
  if (Date.now() / 1000 - issuedAt > MAX_AGE_S) return false;
  const expected = sign(issuedAt, secret).split(".")[1];
  const a = Buffer.from(mac), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

function passwordMatches(given: string, actual: string): boolean {
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(actual).digest();
  return crypto.timingSafeEqual(a, b);
}

const LOGIN_PAGE = `<!doctype html>
<html lang="en" class="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
       font-family:system-ui,-apple-system,sans-serif;background:#0f1115;color:#e6e6e6}
  form{width:min(320px,90vw);display:flex;flex-direction:column;gap:12px}
  h1{font-size:18px;font-weight:600;margin:0 0 4px}
  input,button{font:inherit;padding:10px 12px;border-radius:6px;border:1px solid #2a2f3a}
  input{background:#171a21;color:inherit}
  button{background:#3b82f6;border-color:#3b82f6;color:#fff;cursor:pointer}
  .err{color:#f87171;font-size:13px;min-height:18px}
</style></head><body>
<form id="f"><h1>Recomposition tracker</h1>
<input id="p" type="password" placeholder="Password" autocomplete="current-password" autofocus required>
<button type="submit">Sign in</button><div class="err" id="e"></div></form>
<script>
document.getElementById('f').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const r = await fetch('/api/login', {method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({password: document.getElementById('p').value})});
  if (r.ok) { location.href = '/'; return; }
  const j = await r.json().catch(() => ({}));
  document.getElementById('e').textContent = j.error || 'Sign-in failed';
});
</script></body></html>`;

/** Register auth routes + middleware. Must run before all other routes. */
export function setupAuth(app: Express) {
  // Unauthenticated liveness probe for the deploy workflow.
  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  const password = process.env.APP_PASSWORD;
  if (!password) {
    console.warn("[auth] APP_PASSWORD is not set — the app is open to anyone who can reach it.");
    app.get("/api/auth", (_req, res) => { res.json({ passwordOn: false }); });
    return;
  }
  const secret = secretFor(password);
  const secureCookie = process.env.COOKIE_SECURE === "true"; // set when served over HTTPS

  const setSession = (res: Response, value: string, maxAge: number) => {
    res.setHeader("Set-Cookie",
      `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie ? "; Secure" : ""}`);
  };

  app.post("/api/login", (req, res) => {
    const ip = req.ip ?? "unknown";
    const now = Date.now();
    const rec = fails.get(ip);
    if (rec && now - rec.since < WINDOW_MS && rec.count >= MAX_FAILS) {
      return res.status(429).json({ error: "Too many attempts — try again in 15 minutes." });
    }
    const given = typeof req.body?.password === "string" ? req.body.password : "";
    if (!passwordMatches(given, password)) {
      const r = rec && now - rec.since < WINDOW_MS ? rec : { count: 0, since: now };
      r.count += 1;
      fails.set(ip, r);
      return res.status(401).json({ error: "Wrong password" });
    }
    fails.delete(ip);
    setSession(res, sign(Math.floor(now / 1000), secret), MAX_AGE_S);
    res.json({ ok: true });
  });

  app.post("/api/logout", (_req, res) => {
    setSession(res, "", 0);
    res.json({ ok: true });
  });

  app.get("/login", (_req, res) => res.type("html").send(LOGIN_PAGE));

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (OPEN_PATHS.has(req.path)) return next();
    if (verify(readCookie(req, COOKIE), secret)) return next();
    if (req.path.startsWith("/api")) return res.status(401).json({ error: "Not signed in" });
    if (req.method === "GET") return res.type("html").send(LOGIN_PAGE);
    return res.status(401).end();
  });

  // Behind the gate: tells the menu to show "Sign out".
  app.get("/api/auth", (_req, res) => { res.json({ passwordOn: true }); });

  console.log("[auth] Password protection is ON.");
}
