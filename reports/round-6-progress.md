# Round 6 — Lead backend (PostgreSQL + Apps Script lead hub)

Goal: no website lead is ever lost, duplicated or exposed. Save-first to PostgreSQL, then Google Sheet,
then email (both via one signed Apps Script web app), CRM connector built but OFF.

## Log

### 2026-12-01

- **Environment found different from the brief.** The working folder is a fresh clone:
  no `.env`, no `node_modules`, no `data/database.json` (so there are **no existing leads to migrate** —
  the import script is still built and proven idempotent). CLAUDE.md says "this folder is not a git repo"
  but it is one — rules followed: read-only git, no commits.
- `npm install` run (existing dependencies only, so far).
- **No DATABASE_URL / TEST_DATABASE_URL existed anywhere on this machine's copies of the project.**
  Decision (flagged for sign-off): provisioned a **disposable local PostgreSQL 19 instance** so the build
  can be tested end-to-end now — binaries `E:\Database\bin`, data dir `..\.pgdev-round6\data`
  (outside the repo), port **5433**, trust auth on localhost only, not a Windows service.
  Start/stop: `pg_ctl -D "D:\Desktop_App\PlanD Media\Neotia-Raipur\.pgdev-round6\data" -o "-p 5433" start|stop`.
  Databases: `neotia_leads_dev`, `neotia_leads_test`.
  **Before Part C / go-live the real `DATABASE_URL` must replace this one in `.env`.**
- `.env` created from `.env.example` with generated dev secrets (never printed/committed) plus the new
  Round-6 variables (names in `.env.example`; values local only).
- `data/database.json` does not exist yet; it will be created from the seed on first server start.
  Nothing to back up at this point; backups will be taken before any test run that writes.

### 2026-12-01 (later): the real databases appeared

- While building, `.env` was edited externally (by Pratyush) and now carries the real
  `DATABASE_URL` / `TEST_DATABASE_URL` — role `neotia_app`, databases `neotia_raipur_dev` /
  `neotia_raipur_test` on the **running PostgreSQL 19 service, port 5432**. The URLs had a
  literal `PORT` placeholder; filled in `5432` after probing both ports (values never printed).
- The disposable 5433 instance was therefore **retired and deleted** (`.pgdev-round6` removed).
  All work now targets the real dev/test databases.
- `npm run db:migrate` applied `001_leads_schema.sql` to both databases (run twice on dev:
  second run is a no-op — idempotency proven).
- Smoke test through the live server (`/form-sub/enquiry_submit.php`):
  - lead stored as `NBR-20261201-0001`, type callback, priority **High**, phone `+91…` E.164,
    IP stored as hash only, concern "Gynaecology — Smoke test lead";
  - repeat POST with the same idempotency key returned the **same lead id, nothing new created**;
  - POST without the CSRF token → 403;
  - delivery rows: sheet pending, email pending, crm **skipped** (CRM_ENABLED=false).

### 2026-12-02 — verification, test completion, Part B close-out

- Session resumed after an API interruption. State re-verified rather than rebuilt:
  both databases reachable, `001_leads_schema.sql` already applied on dev and test
  (re-ran `npm run db:migrate` on both — no-op, idempotency re-proven). The only lead
  in dev is yesterday's smoke-test lead `NBR-20261201-0001`.
- **All three Round 6 suites pass:** `test:pipeline` 28/28 (save-first, idempotency,
  per-channel failure + recovery, two concurrent workers, dead-letter after 10 attempts
  with alert + retry-now, DB-down fallback to the Sheet with exactly-once import),
  `test:concurrency` 8/8 (200 concurrent submissions: 0 lost, ids sequential without
  gaps, 400 deliveries exactly-once), `test:leads-security` 19/19 (XSS, formula
  injection, bad HMAC/skew, CSRF/origin/413/429, honeypot + rate flags that never drop
  a lead, preview isolation, admin lockout, no PII in errors or audit).
- **Legacy suites rebuilt on the pipeline** — they still posted without the CSRF token
  (every submission 403) and verified leads in `data/database.json`, which Round 6
  replaced with PostgreSQL:
  - `tests/test_booking_flow.js`: 2-step booking (session stash → lead), single-step,
    no-JS fallback POST (302 → thank-you), enquiry; each lead verified in
    `leads.leads` by idempotency key.
  - `tests/test_lead_flow.js`: contact / callback modal / doctor popup; verifies lead
    type, E.164 phone, department, doctor, date, and that sheet+email+crm delivery
    rows are queued (crm `skipped` while CRM is off).
  - Both use `tests/helpers/form-client.js` (CSRF dance + `nbr_key`/`nbr_tts` exactly
    like the real pages), set a real exit code on failure (the old ones printed
    failures but exited 0), and delete their own rows afterwards, so the dev database
    stays tidy. Priority is deliberately not asserted: repeat runs within 10 minutes
    are rightly flagged "Check – possible spam" — still saved.
- `test:pipeline`, `test:concurrency` and `test:leads-security` added to the main
  `npm test` chain (they spawn their own server on 3100 against TEST_DATABASE_URL and
  the mock hub — no running server needed).
- **Full `npm test`: every suite passes** (routes, admin, CMS 10/10, i18n 20/20,
  booking, leads, pipeline 28/28, concurrency 8/8, security 19/19, search 78,
  fuzzy, SEO 287) **except `test:tbc`, which fails by design** in production mode
  until the client confirms the 44 [TBC] gaps (Round 5 guard, `reports/tbc-register.md`).
- `data/database.json` backed up before the run and restored after (the CMS suite had
  left a test rewrite on the `obstetrics-gynaecology` page's SEO fields).
- Docs: wrote `reports/security.md` (was referenced from `backend/lib/security.js`,
  `crm/db/purge-leads.js` and `reports/database.md` but didn't exist), fixed a stale filename
  in `crm/pipeline/attribution.js` (`lead-attribution.js` → `lead-client.js`), and wrote the
  **Part B handover report: `reports/round-6-part-b-handover.md`**.

### 2026-12-02 (later) — project restructure: frontend / backend / crm / tests / reports

- Full project backup first: `..\backup-before-restructure-20261202` (48 MB, without
  node_modules / .git), per the CLAUDE.md bulk-change rule.
- New layout (chosen with Pratyush: crm/ = the whole lead system; reports/ = the docs):
  - **`backend/`** — `server.js` (the Express app), `database.js` (JSON content DB),
    `lib/` (search, security, admin-auth, tbc, doctor-profile, retired leads.js…).
  - **`frontend/`** — `public/` (all served assets) and `views/` (EJS incl. general admin).
  - **`crm/`** — `pipeline/` (lead-pipeline, lead-store, delivery-worker, validate,
    priority, attribution), `channels/` (sheet, email, crm, apps-script-client),
    `db/` (client.js — the PG pool, migrate.js, migrations/, import-leads, purge-leads),
    `apps-script/lead-hub.gs`, `config/` (lead-priority.json, crm-field-map.json —
    moved out of `config/` and `data/`), `views/admin/` (leads, lead-detail, leads-dead).
  - **`reports/`** — everything that was `docs/`.
  - **Root `server.js` is now a thin shim** (`require('./backend/server')`) so
    `npm start`, the test harness (which spawns `server.js` from the root) and the
    Vercel deploy keep working unchanged.
- Express now searches two view roots (`frontend/views`, `crm/views`); the lead admin
  screens are body-only templates wrapped by `renderAdmin`, so no include changes.
- Path fixes that followed: requires in backend/crm/tests (lead modules, PG client,
  migrate), `database.js` data paths, search index/log data paths, dotenv paths in the
  crm/db scripts (now `../../.env`), sheet-formula map + priority config locations,
  `package.json` db:* scripts, `.gitignore` (frontend/public/upload, reports/ images),
  tools/checks + round scripts (`ROOT, 'docs'|'public'|'views'` → new roots; git-history
  readers like `tools/round3/extract_content.py` deliberately keep the OLD paths they
  read from git), CLAUDE.md (new structure table + every path), README (tree + paths),
  and the active Round-6 reports. Historical round logs keep their original paths.
- **Verification: full `npm test` green again** — routes 17/17, speciality, admin 10/10,
  CMS, i18n 20/20, booking, leads, pipeline 28/28, concurrency 8/8, security 19/19,
  search 78, fuzzy (2510 cases, targets met), SEO 287; `npm run check:assets` 14/14;
  `test:tbc` still the designed production-guard failure. `data/database.json` restored
  from the pre-test backup afterwards.
- Note for the host: Vercel's zero-config CDN convention served the root `public/`
  folder; it is `frontend/public/` now, so those files are served by Express instead
  (same URLs, slightly less CDN caching). If that matters, add a `vercel.json` rewrite
  or static build step at deploy time.

### Lead-receiving endpoints found in server.js (rebuilt on the new pipeline, 2026-12-01; now `backend/server.js`)

| Form | Endpoint |
|---|---|
| Speciality hero form step 1 + 2, /book-an-appointment 2-step | `POST /form-sub/book_appointment_submit_step.php` |
| Single-step booking | `POST /form-sub/book_appointment_submit.php` |
| Doctor-page popup form | `POST /form-sub/appointment_submit.php` |
| Callback modal | `POST /form-sub/enquiry_submit.php` |
| Contact form | `POST /form-sub/contact_submit.php`, `POST /contact` |
| No-JS fallback on /book-an-appointment | `POST /book-an-appointment` |
