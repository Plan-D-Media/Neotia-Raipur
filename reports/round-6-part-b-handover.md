# Round 6, Part B — handover report

**Date:** 2 December 2026 · **Project:** Neotia Bhagirathi Raipur website · **Scope:** lead backend
**Goal:** no website lead is ever lost, duplicated or exposed.

## What was delivered

Every lead form on the site now runs through one pipeline: **save first to PostgreSQL,
only then respond, then deliver** to the Google Sheet and the notification e-mail through
one signed Apps Script web app ("the lead hub"), with retries until delivered. The CRM
connector is built but switched **off** until the hospital confirms its system.

### The pipeline (`crm/pipeline/lead-pipeline.js`)

1. Validate and clean (`crm/pipeline/validate.js`): HTML stripped, phone to E.164 `+91…`,
   priority from `crm/config/lead-priority.json`, attribution from the first-party
   `nbr_attr` cookie, IP stored only as a salted hash.
2. Lead + its three delivery rows (sheet, email, crm) inserted in **one transaction**
   (`crm/pipeline/lead-store.js`), idempotent on the browser-generated key — a double-click,
   a retry or an offline replay can never create two leads. Human ids `NBR-YYYYMMDD-0001`
   come from an atomic per-IST-day counter: sequential, no gaps, no duplicates.
3. The delivery worker (`crm/pipeline/delivery-worker.js`) drives every row to `delivered`:
   claims with `FOR UPDATE SKIP LOCKED` (two workers never double-send), backs off
   1m → 2m → 5m → 15m → 1h → 6h, and after 10 failures marks the row `dead` and sends an
   alert — never a silent drop. Runs in-process (node-cron, every minute) and via
   `POST /api/internal/deliver` (Bearer `DELIVERY_SECRET`) for hosts without a
   long-running process.
4. **If PostgreSQL itself is down**, the lead goes directly to a fallback tab on the
   Sheet (plus the e-mail), the visitor still sees success, and the next worker run
   imports it back into the database exactly once.

### Endpoints rebuilt on the pipeline (all in `server.js`)

| Form | Endpoint | Lead type |
|---|---|---|
| Speciality hero / booking page, 2-step | `POST /form-sub/book_appointment_submit_step.php` | appointment |
| Single-step booking | `POST /form-sub/book_appointment_submit.php` | appointment |
| Doctor-page popup | `POST /form-sub/appointment_submit.php` | appointment |
| Callback modal | `POST /form-sub/enquiry_submit.php` | callback |
| Contact form | `POST /form-sub/contact_submit.php`, `POST /contact` | enquiry |
| No-JS fallback | `POST /book-an-appointment` (redirect flow) | callback |

Legacy field names (`fname`, `mobile`, `preffered_date`, `department_id` with `##`)
are still accepted, so nothing that posts to the old endpoints breaks.

### Admin (`/admin/leads`)

Lead list with filters and CSV export, lead detail with delivery status per channel and
status/notes, dead-letter view (`/admin/leads-dead`) with **Retry now**. Argon2id
passwords (legacy hashes upgraded transparently on first login), 5-failure/15-minute
lockout, SuperAdmin/Moderator roles, and an audit log that never stores names or phone
numbers. Full detail: `reports/security.md`.

### Google side

`crm/apps-script/lead-hub.gs` — one script bound to the existing lead sheet, verifying
an HMAC-SHA256 signature with a 5-minute clock window on every request; appends are
duplicate-safe by Lead ID, e-mails are logged so retries never e-mail twice. Non-coder
installation steps: `reports/apps-script-setup.md`.

## Proof — test results (2 Dec 2026)

| Suite | Result | What it proves |
|---|---|---|
| `test:pipeline` | **28/28** | Save-first; exactly-once delivery; each channel failing (HTTP 500, connection reset, bad JSON, mail quota) then recovering; dead-letter after 10 attempts with alert and admin retry; DB-down fallback with exactly-once import; offline replay |
| `test:concurrency` | **8/8** | 200 concurrent submissions: 0 lost, unique sequential ids with no gaps, 400 deliveries delivered exactly once |
| `test:leads-security` | **19/19** | XSS stripped, sheet-formula injection escaped, bad HMAC/stale timestamp rejected, CSRF/cross-origin → 403, 20 KB cap → 413, flood → 429, honeypot/rate flags save-not-drop, preview isolation (nothing to DB or Google), admin lockout, no PII in errors or audit log |
| `test:booking`, `test:leads` (rewritten) | **all pass** | Every public form, posted exactly like the real pages (CSRF + idempotency key), lands in PostgreSQL with correct type, E.164 phone, department/doctor, and queued deliveries |
| Full `npm test` | **all suites pass except `test:tbc`** | Routes, admin, CMS, i18n 20/20, search 78, SEO 287 — site behaviour unchanged by Round 6 |

`test:tbc` fails **by design** in production mode: 44 `[TBC: …]` content gaps await the
client's confirmation (Round 5 guard, list in `reports/tbc-register.md`). It passes in
preview. This is unrelated to the lead backend.

The three Round 6 suites are now part of `npm test`. They run against
`TEST_DATABASE_URL` and a mock Apps Script hub — automated tests never touch the dev
database or real Google.

## Operations

- **Migrations:** `npm run db:migrate` (idempotent). Schema: `leads` schema only;
  site content stays in `data/database.json`. Guide incl. backup/restore: `reports/database.md`.
- **Import of old JSON leads:** `npm run db:import-leads` (idempotent; this clone had
  none to import). **Retention purge:** `npm run db:purge-leads` (manual, needs `--yes`).
- **Monitoring:** dead deliveries alert by e-mail and sit in `/admin/leads-dead`;
  the worker stores the mail quota reported by Google for the admin page.

## Decisions needing sign-off

1. **Dev/test databases:** work targets `neotia_raipur_dev` / `neotia_raipur_test` on the
   local PostgreSQL 19 service (role `neotia_app`), set by Pratyush on 1 Dec. The earlier
   disposable port-5433 instance is deleted.
2. **CRM stays off** (`CRM_ENABLED=false`) until the hospital's IT confirms the target
   system; rows are written `skipped`, never `failed`, so nothing queues up wrongly.
3. **Turnstile (anti-bot) built but off** pending keys and a client decision; honeypot,
   timing and rate signals carry the load, flagging but never dropping leads.
4. **Retention purge is manual** pending the hospital's data-retention policy
   (default cut-off 24 months).

## Open for Part C (go-live)

- [ ] Real production `DATABASE_URL` in the host's `.env` + `npm run db:migrate` there.
- [ ] Install the lead hub on the live sheet (`reports/apps-script-setup.md`), set
      `APPS_SCRIPT_URL` / `APPS_SCRIPT_SECRET`, switch `LEAD_EMAIL_TO` to the hospital
      address when the client says go.
- [ ] Production secrets: start-up refuses placeholders for `SESSION_SECRET`,
      `APPS_SCRIPT_SECRET`, `DELIVERY_SECRET`, `IP_HASH_PEPPER`.
- [ ] If the host has no long-running process: schedule `POST /api/internal/deliver`
      (e.g. a cron ping) every minute.
- [ ] Client confirms the 44 [TBC] content gaps so `test:tbc` (and the site) can go to
      production (content, not backend).
- [ ] Decisions 2–4 above.
