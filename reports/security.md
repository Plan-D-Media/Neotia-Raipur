# Security — lead backend and site (Round 6)

What protects the lead pipeline and the admin, where each control lives, and the open
items that are deliberate decisions rather than gaps. Verified by
`npm run test:leads-security` (19 checks) plus the pipeline and concurrency suites.

## Form endpoints (every `/form-sub/*` lead endpoint, `/contact`, `POST /book-an-appointment`)

All of it lives in `backend/lib/security.js` (`formProtection()` / `formGate()`):

- **Same-origin check + CSRF double-submit cookie.** Every page view sets a `nbr_csrf`
  cookie; the browser echoes it back in the `X-NBR-CSRF` header (AJAX, `frontend/public/js/custom_form.js`)
  or the `csrf_token` field (plain form posts). Missing/wrong token or a cross-site
  `Origin` → 403, nothing stored.
- **Body cap 20 KB** → 413 (a lead form never needs more).
- **Hard flood block:** 30+ submissions per minute from one IP (hashed) → 429. The only
  case where a submission is refused outright.
- **Soft spam signals — flag, never drop:** honeypot field filled, submit under 3 seconds
  (`nbr_tts`), more than 5 submissions in 10 minutes per IP. These set priority
  `Check – possible spam` with the reasons stored in `spam_reasons`; the lead is still
  saved and delivered. A human decides, not the filter.
- **Validation** (`crm/pipeline/validate.js`, zod): HTML stripped from every field before storage,
  phone normalised to E.164 `+91…` (and required to be a valid Indian mobile), e-mail
  optional but well-formed, idempotency key `[A-Za-z0-9._:-]{8,100}`.
- **Sheet formula injection:** cell values that start with `=`, `+`, `-`, `@` are prefixed
  with `'` in `crm/channels/sheet.js` before they reach Google.
- `RATE_LIMIT_DISABLED=true` is a test hook for the 200-submission concurrency suite;
  it is never honoured when `NODE_ENV=production`.

## Admin

- **Passwords: argon2id** (`backend/lib/admin-auth.js`). A legacy SHA-256+salt account is verified
  once and transparently re-hashed to argon2id on first successful login.
- **Lockout:** 5 failed logins → 15 minutes locked (per username+IP, stored in
  `leads.rate_limits` so it survives a restart).
- **Roles:** `SuperAdmin` (everything) and `Moderator` (view and update leads only).
- **Audit log** (`leads.audit_log`): who viewed the list / a lead, exported CSV, changed a
  status, retried a delivery. Carries lead ids only — **never names or phone numbers**
  (asserted by the security suite).
- Admin POSTs are refused in preview mode (`server.js`).

## Apps Script lead hub (`crm/channels/apps-script-client.js`, `crm/apps-script/lead-hub.gs`)

- Only the server talks to it; URL + secret live in `.env`, never in browser code.
- Every request is signed: HMAC-SHA256 over the exact JSON payload, plus a timestamp
  (rejected beyond 5 minutes of clock skew) and a nonce. Wrong signature → rejected.
- The script appends nothing when the Lead ID already exists (duplicate-safe retries) and
  keeps a hidden e-mail log so a retry never e-mails twice.

## Privacy / data protection

- **IP addresses are never stored** — only `SHA-256(ip + IP_HASH_PEPPER)` (`ip_hash`).
- Delivery errors (`last_error`) and audit entries are technical only; the security suite
  asserts they contain no phone numbers or names.
- Attribution cookie `nbr_attr` is first-party, SameSite=Lax, 30 days, no personal data.
- **Retention:** `npm run db:purge-leads` deletes leads older than `LEAD_RETENTION_MONTHS`
  (default 24) with their delivery rows; audit entries lose the lead link but stay.
  **Deliberately manual** — run by decision, not on a schedule, until the hospital states
  its retention policy. The script prints what it would delete and requires `--yes`.

## Headers / transport (`applySecurity()` in `backend/lib/security.js`)

helmet with an explicit CSP (self + jsdelivr, cdnjs, Google Fonts, Google maps/recaptcha,
YouTube embeds, Cloudflare Turnstile), `frame-ancestors 'none'`, nosniff,
`strict-origin-when-cross-origin`, Permissions-Policy denying camera/mic/location/payment/USB,
HSTS (1 year, subdomains) in production only.

## Start-up checks (`startupChecks()`)

The server **refuses to start** in production with missing or placeholder secrets
(`SESSION_SECRET`, `APPS_SCRIPT_SECRET`, `DELIVERY_SECRET`, `IP_HASH_PEPPER`, …), and
refuses live delivery targets in preview mode / on Vercel.

## Open items (deliberate, revisit before/after go-live)

1. **CSP keeps `'unsafe-inline'` for scripts and styles** — the legacy templates use inline
   `<script>`/`<style>` throughout. Foreign script origins are still blocked. Removing it
   means moving every inline script into `public/js/` with nonces: worth doing, not in
   Round 6 scope.
2. **Cloudflare Turnstile is built but off** (`TURNSTILE_ENABLED=false`) — keys and a
   decision from the client are pending. The soft spam signals carry the load meanwhile.
3. **CRM connector off** (`CRM_ENABLED=false`) until the hospital's IT confirms the system;
   delivery rows are written as `skipped`, never `failed`.
4. **Retention purge is manual** (above) pending the hospital's retention policy.
