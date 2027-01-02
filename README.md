# Kovich Fat Loss Plan

> Public copy of the app's code, started fresh on 2026-12-27 with no earlier history. Server addresses and
> logins are not in this repository: they live only in the repository's Actions secrets. Workflow run logs
> here are public, so the workflows that print live data or server details (device sync report, server check,
> HTTPS set-up) are not included.

Personal cut/reverse-diet tracker — v9.7 protocol (34-week cut + 6-week reverse).

## Stack
- **Client**: React + Vite + TypeScript, Tailwind, shadcn/ui, Recharts, TanStack Query, Wouter
- **Server**: Express + TypeScript (esbuild bundle → `dist/index.cjs`)
- **DB**: SQLite via Drizzle ORM + `better-sqlite3` (server-side `data.db` is the source of truth)
- **Hosting**: pm2 on a Vultr server (Ubuntu), behind Nginx
- **CI/CD**: GitHub Actions auto-deploys every push to `main`

## Pages (client, hash-router)
The sidebar has nine pages (`client/src/lib/nav.ts`). Five of them group related pages as tabs; every tab keeps its own route, so links and bookmarks from before the grouping still work.

Track: `/` Dashboard · `/daily-log` Daily Log · `/weekly-review` Weekly Review · **Phases & DEXA** (`/phase-tracker`, `/empirical`, `/dexa`) · **Training** (`/workout-tracker`, `/volume`, `/training`) · `/connections` Connections
Plan reference: **The Plan** (`/plan`, `/tables`, `/loops`) · **Nutrition** (`/coach-meals-2027`, `/macros`) · **Rules & Recovery** (`/triggers`, `/hormones`, `/caffeine`)

`/meals` and `/coach-meals` were removed and redirect to `/coach-meals-2027`. `docs/page-inventory.md` lists every card and table on every page; `script/test-nav.ts` fails if a routed page is not reachable from the navigation.

## Local dev

```bash
# clone
git clone https://github.com/Kovz95/kovich-fat-loss-plan-public.git
cd kovich-fat-loss-plan-public

# install deps (Node 20+ recommended)
npm install

# create a local SQLite DB (the live DB on Vultr is the source of truth —
# this is just for local dev. Pull a snapshot from the server if you want
# realistic data: scp <user>@<server>:/opt/cut-plan-app/data.db ./data.db)
npm run dev        # vite + express, http://localhost:5173
```

## Production build (locally, for testing)

```bash
npm run build      # outputs dist/index.cjs + dist/public/
node dist/index.cjs
# open http://localhost:8092
```

## Deployment (automated)

**Every push to `main` automatically deploys to Vultr via GitHub Actions.**

Flow:
1. Push to `main` triggers `.github/workflows/deploy.yml`
2. Runner installs deps, runs `npm run build`, tarballs `dist/` + `package*.json`
3. SCP to `/opt/cut-plan-app` on the server
4. Atomic swap of `index.cjs` and `dist/public/` (last 5 backups kept on server)
5. `npm ci --omit=dev` if `package-lock.json` changed
6. `pm2 restart cut-plan-app`
7. Post-deploy health check on `/api/health` (5 retries) — auto-rollback to previous backup if it fails

Before step 4 the workflow also snapshots the live `data.db` to `/opt/cut-plan-app/backups/predeploy/` (last 10 kept). The PR and deploy workflows both run `npm run check` (TypeScript) and `npm test`.

**`data.db` is never touched** by the deploy — the live DB on the server stays intact.

Manual trigger (re-deploy without changes): Actions tab → "Deploy to Vultr" → Run workflow.

### Required GitHub Secrets (in repo Settings → Secrets and variables → Actions)
- `VULTR_HOST` — the server's address (kept only as a secret)
- `VULTR_USER` — the server login user (kept only as a secret)
- `VULTR_SSH_PRIVATE_KEY` — the dedicated deploy key (ed25519, generated specifically for GitHub Actions; the matching public key is in the login user's `authorized_keys` on Vultr)

PR validation workflow (`.github/workflows/pr-validate.yml`) runs `npm ci && npm run build` on every PR to `main` — deploys never run for PRs.

## Features shipped
- Dashboard: smoothed trend weight + 14-day rate, today's train/rest/refeed target from the empirical plan, live protocol checks (sleep, recovery, RHR/HRV drift, caffeine ceiling, protein/fat/steps floors, endocrine flags, pace off target)
- Training phase (`shared/activePhase.ts`): follows the calendar. A phase picked with "Switch phase" applies until the next scheduled phase begins. Weight suggestions compare against your last finished session, stay fixed during a workout, and hold the load in deficit phases
- Input limits (`shared/limits.ts`): one set of bounds used by the forms and the server, so typos, impossible dates, future days and blank entries are refused. Entries saved earlier are never altered; any outside the bounds are listed on the Dashboard under "Entries to check"
- Dashboard weight chart (`client/src/components/WeightTrajectory.tsx`, `client/src/lib/trajectory.ts`, drawn with visx): your trend and current pace in color, the plan in gray, on a calendar-date axis, with Now / Cut / Full plan ranges and exact values on hover, tap or arrow keys
- Daily log: weight, macros, sleep, training, mood, notes; "Fill from plan" uses the empirical (observed-TDEE) target once enough data exists
- Daily log calendar (`client/src/components/LogCalendar.tsx`, `client/src/lib/logCalendar.ts`): a month view under the entry form in place of the old "last 7 entries" table. A day is ticked once it has both a morning weight and calories; a day with a row but one of those missing (for example a device-only sync) shows as partly logged. Picking a day opens it in the entry form
- Weekly review: trend lines, adherence, trigger evaluation
- Phase tracker: where you are now, the next phase and scan, and a map of all 154 weeks
- Phase table (`/tables`, `client/src/components/PhaseTable.tsx`): the only table of all 18 phases, with Schedule / Calories / Weight & body fat columns and both forecasts
- Workout tracker: per-exercise sets/reps/RPE/weight, plate calculator (lb/kg), rest-period editor, prescribed-sets pre-fill, custom exercises, set-level notes
- Meal plan (`/coach-meals-2027`, `client/src/lib/coachPlan2027.ts`): the meals from the coach's 2027 sheet (training day ×6, rest day ×1) with the sheet's food lists, as written apart from two user swaps marked on their lines (lean minced beef for "lean protein", jasmine rice for honey). Not rescaled to phase targets; kcal and macros are app estimates. This is the app's only meal plan: the app's own per-phase menus and the coach's older Cut 5 plan were retired on 2026-12-27 and are kept in `archive/retired-meal-plans/`. The per-day-type targets those menus were built to are still in `planData.ts` (`DAY_TYPES`) and are shown on Macros & Diet
- Four switchable plans on the tracker's Plan switch (`shared/planVariant.ts`), one live at a time: **Standard** and **Recovery** (5 weekday sessions, sets scaled by training phase), and **Coach** and **Coach Rec.** (the coach's 2027 six-day split, Day 1 to Day 6, sets and reps exactly as written, never phase-scaled). Coach Rec. is the coach plan with the lumbar-recovery rules applied; those swaps are the app's, not the coach's. Both coach plans are loaded into the live DB by `server/migrations/coach_program_2027_v35.sql` and `coach_recovery_program_2027_v36.sql` via the Apply DB migration workflow
- Volume tracker: weekly direct+indirect set count per muscle, MEV/MAV gauge with status (below_mv / below_mev / in_zone / above_mav)
- Exercise library: ~665 entries, searchable/filterable, importable to active program
- Templates: save session as template, apply template
- Hormones, caffeine, triggers, DEXA: dedicated logging surfaces
- Exports: CSV + xlsx workbook
- Theme: dark by default, light toggle
- Sign out: shown at the foot of the menu when `APP_PASSWORD` is set
- New installs start with all four exercise plans and the 18 training phases (`server/planSeed.json`, built from the migrations by `npx tsx script/build-plan-seed.ts`; rerun it after adding a migration). An existing database is never reseeded

## Source of truth

In priority order:

1. **Live DB on Vultr** (`/opt/cut-plan-app/data.db`) — exercises, training phases, set logs, daily logs. None of this is hardcoded in the repo.
2. **`client/src/lib/planData.ts`** — plan constants and day-type targets. (The meal plan is `client/src/lib/coachPlan2027.ts`.)
3. **`complete-protocol-v3.5.pdf`** — the protocol spec that `client/src/lib/dailyTarget.ts` and `client/src/lib/protocolTables.ts` are transcribed from. Current as of 27 July 2026 and agrees with the app: 18 phases, baseline 205.0 lb / 24.0% BF / 155.8 lb FFM, 156-week horizon (its last phase ends in week 154, which is what the app shows), goal 190 lb @ 10% BF with FFM 171.0 and raw FFMI 21.95.

Any change must leave the live DB, this repo, and the v3.5 protocol document in agreement.

**`cut_plan_complete.pdf` is retired** (2026-08-19) and is no longer part of that parity rule. It described a 52-week fat-loss-only program with 7 phases (Cut 1-4 + Break 1-3) and a different baseline; the live program is a 154-week recomposition with 18 phases. Its phase names no longer resolve against the database. Archived under `archive/retired-docs/` with a full diff and the open FFM-baseline discrepancy documented — see that README before reviving any figure from it.

## Rest timers and closed-app alerts

The workout tracker has two rest timers, set at the top of the page: **Main lifts** (the day's main lift and other
compound lifts) and **Accessories** (isolation and accessory work). They are saved in `settings`, so they apply to every
exercise of that kind, on every device and in every later session. An exercise can still have its own rest time
(`exercises.rest_custom`); cardio lines have no timer. The rules are in `shared/restTimers.ts`.

A web page cannot make a sound once the phone has put it to sleep, so ringing with the app closed is done by the server:
the tracker reports when the running rest ends (`PUT /api/rest-timer`), and `server/push.ts` sends a push notification
at that moment to every device that turned alerts on. `client/public/sw.js` shows it. The signing keys are made on first
use and kept in `data.db` (`app_kv`), so there is nothing to configure. It needs HTTPS, and on iPhone or iPad the app
has to be opened from its Home Screen icon (Share, then Add to Home Screen) on iOS 16.4 or later. The sound is the
phone's own notification sound, so a phone on silent or in a Focus mode stays quiet.

The message is a declarative push (`web_push: 8030`), which iPhone shows without waking the service worker. What the
push service answered to the last few alerts is kept in `app_kv` and shown under the switch; the **Alerts report
(read-only)** workflow prints the same, with the number of registered devices, and no addresses or keys.

**Loud ring** (a per-device switch under the timers) is for phones where that notification arrives without sound. It
plays the rest as one audio track, near-silence for the length of the rest and a ring at the end
(`client/src/lib/ringTrack.ts`, `loudRing.ts`), because audio that is already playing keeps playing when the phone
locks, while a page's timers stop. It sounds on silent, at the media volume, and it pauses music from other apps on the
same phone for as long as a rest runs.

Cardio lines are logged as time, speed and incline (`set_logs.duration_min`, `speed`, `incline`).

## HTTPS

The app is served over HTTPS by the web server already running on the host. The one-off workflow that set this up
is not part of this public copy, because its run log would show the server's hostname. Deploy health checks run on
the server over localhost, so they work either way.

## Server settings without SSH

Add any of these as **repository secrets** (Settings → Secrets and variables → Actions), then Actions →
**Configure server settings** → Run workflow. It writes them into `/opt/cut-plan-app/.env` and restarts the app;
values are never printed. Avoid `#` in values (dotenv treats ` #` as a comment).

| Secret | Purpose |
|---|---|
| `APP_PASSWORD` | Turns on the sign-in page |
| `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET` | WHOOP sync |
| `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET` | Oura sync |

## Device sync (Connections page)

- **WHOOP** — create a free app at developer-dashboard.whoop.com; scopes `read:recovery read:sleep read:cycles offline`;
  redirect URI `<PUBLIC_URL>/api/integrations/whoop/callback`. Pulls recovery %, HRV, resting HR, sleep hours, strain.
- **Oura** — create an app at cloud.ouraring.com/oauth/applications; scope `daily`; redirect URI
  `<PUBLIC_URL>/api/integrations/oura/callback`. Needs an active Oura Membership. Pulls sleep score, sleep hours,
  HRV, lowest resting HR, steps.
- **Apple Health** — an iPhone Shortcut POSTs to `/api/ingest/health` with `Authorization: Bearer <INGEST_TOKEN>`
  (step-by-step on the Connections page; the token is shown there once password protection is on).

Both OAuth providers sync every 2 hours (14-day backfill on connect, "Sync now" on the page). Raw values are kept per
source in `device_metrics`; the Daily Log is filled field by field from the preferred source
(`shared/deviceMapping.ts → FIELD_PRIORITY`), and **only empty fields, or fields a device filled before**, are written —
anything typed by hand always wins. Dates are local to `APP_TIMEZONE` (default `Europe/London`).

## Turning on password protection

On the Vultr server:

```bash
cd /opt/cut-plan-app
echo 'APP_PASSWORD=choose-a-long-password' >> .env   # read by dotenv at start-up
chmod 600 .env
pm2 restart cut-plan-app
```

Every page then asks for the password once per device (session lasts 180 days). `/api/health` stays open for the deploy health check. Changing the password signs every device out. Or set it without SSH via the **Configure server settings** workflow above. Make sure the app is served over HTTPS first so the password isn't sent unencrypted.

## Notes
- Derived set counts: per-phase set prescriptions are computed by `shared/setAllocation.ts`, which is shared by `/api/exercises`, `/api/volume` and the Training page so the three cannot drift. `prescribedSets` from the API is scaled to the **active** phase; `baselinePrescribedSets` is the unscaled build prescription. Any per-phase projection must start from the baseline.
- Volume landmarks (`shared/volumeMap.ts`) are phase-aware: `accumulation` and `maintenance` use the baseline MV/MEV/MAV band, `intensification` narrows the ceiling, `reverse` raises it, `deload` drops to a recovery band. The MV floor never moves with the diet phase — maintenance volume is a property of the muscle.
- The live DB on Vultr (`/opt/cut-plan-app/data.db`) is the source of truth — no exercises, phases, or workout data are hardcoded in the repo.
- **Password protection** is built in but OFF until you set `APP_PASSWORD` on the server (see below). Without it, anyone who can reach the app can read, edit or wipe your data.
- **Backups**: the app snapshots `data.db` into `/opt/cut-plan-app/backups/` a minute after start and every 24 h (newest 14 kept; `BACKUP_KEEP`, `BACKUP_DIR`, `BACKUPS=off` to change). You can also download a full copy any time from `/api/export/data.db`. Restore: stop the app, copy a backup over `data.db`, delete `data.db-wal`/`data.db-shm`, start the app.
- Rollback: SSH to Vultr, `cd /opt/cut-plan-app/dist`, `cp index.cjs.bak.gha.<timestamp> index.cjs`, `pm2 restart cut-plan-app`.
