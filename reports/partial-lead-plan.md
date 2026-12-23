# Partial lead capture on the 2-step appointment forms — plan

**Status: PLAN ONLY. No code has been written and nothing has been deployed.**
Date: 23 December 2026. Branch at time of writing: `Swayang/cms-hero-seo`.

No test lead was submitted to any live site. The two reference sites were read (public HTML and
JavaScript only, GET requests) — findings in §0.3.

---

## 0. What exists today, and what the reference sites actually do

### 0.1 Every 2-step form on this site

All of them share the same element ids, so they are all driven by the same two JavaScript files
(`frontend/public/js/lead-client.js` + `frontend/public/js/custom_form.js`). That is the single
most important fact in this plan: **almost the whole change is one server route, one JS file and
one migration — not twenty templates.**

| # | Form | Where it renders | Step 1 asks | Step 1 posts today? |
|---|---|---|---|---|
| 1 | `frontend/views/partials/booking-form.ejs` (`#book-appointment-form-step-1/2`) | Speciality page hero (`partials/speciality/v4/hero.ejs`, `v5/hero.ejs`), `/book-an-appointment`, doctor pages (3 variants: card / page / bar) | **Patient Name + Mobile** | Yes — `POST /form-sub/book_appointment_submit_step.php` with `step=1` |
| 2 | `frontend/views/partials/speciality-booking.ejs` (same ids) | `views/service-detail.ejs` — dynamic CMS speciality pages | **Patient Name + Mobile** | Yes, same endpoint |
| 3 | Inline copy in `frontend/views/specialities.ejs` (same ids) | **`/specialities` — live** | **Patient Name + Mobile** | Yes, same endpoint |
| 4 | Inline copies in `cardiac-cath-lab.ejs` + 10 × `paediatric-*.ejs` (same ids) | Only if one of those hidden sub-speciality slugs is republished | Patient Name + Mobile | Yes, same endpoint |
| 5 | `frontend/views/partials/modals.ejs` (`#book-appointment-form-pop-step-1/2`) — the "Book An Appointment" pop-up | **Every page** (included by every template) | **Speciality + Doctor + Date** — name and phone are on step 2 | Yes, same endpoint |
| 6 | `frontend/views/partials/appointment-popup.ejs` (`#popAppointmentFormStep1/2`) — doctor appointment pop-up | Doctor pages | **Name + Mobile + Email** | **No** — its "Next" is pure client-side, nothing is sent until step 2 |

Single-step forms (the speciality "Book a consultation" band, the callback modal, the contact
page form, the Find-a-Doctor modal) are out of scope and unchanged.

> **Forms 5 and 6 cannot capture a partial as they stand.** Form 5 has the steps in the opposite
> order, so there is no name or phone at step 1 to save. Form 6 never contacts the server at step 1.
> Both need a decision — see **Decision 1** and **Decision 2**.

### 0.2 What happens now

`backend/server.js:1254` — `POST /form-sub/book_appointment_submit_step.php`:

* **step 1** → the fields are stashed in the signed session cookie (`req.session.tempAppointment`)
  and `{rettype:'success'}` is returned. **No lead is created, nothing is validated, nothing
  reaches PostgreSQL, the Sheet, the email or the CMS.**
* **step 2** → `leadPipeline.submitLead('appointment', …)` creates the lead in one transaction with
  its three delivery rows (`sheet`, `email`, `crm`), then the worker delivers it.
* Both steps carry the same browser-generated idempotency key `nbr_key`
  (`frontend/public/js/custom_form.js` copies it from the step-1 form onto the step-2 FormData),
  so a retry of either step is already safe.

Relevant plumbing that this plan builds on, all already in place:

| Piece | File |
|---|---|
| Save-first pipeline, preview lock, DB-down fallback | `crm/pipeline/lead-pipeline.js` |
| All SQL, idempotent `createLead`, `claimDueDeliveries` (`FOR UPDATE SKIP LOCKED`), backoff 1m→6h, 10 attempts then dead | `crm/pipeline/lead-store.js` |
| Delivery worker (cron every minute + `POST /api/internal/deliver`) | `crm/pipeline/delivery-worker.js` |
| Sheet row builder — 22 columns, website fills A–P | `crm/channels/sheet.js` |
| Email body builder | `crm/channels/email.js` |
| Signed Apps Script transport (HMAC-SHA256, ±5 min) | `crm/channels/apps-script-client.js` |
| The live Apps Script (`Code.gs` is identical to this file) | `crm/apps-script/lead-hub.gs` |
| CSRF double-submit cookie `nbr_csrf` (**12 h**), origin check, 20 KB cap, spam signals | `backend/lib/security.js` |
| Session cookie `neotia_session` (**12 h**, SameSite=Strict) | `backend/server.js:529` |
| Admin screens | `crm/views/admin/leads.ejs`, `lead-detail.ejs`, `leads-dead.ejs` |
| Google Ads conversion + one-time token | `backend/server.js` (`markConversion` / `conversionField`), `frontend/public/js/conversion.js` |

### 0.3 What the reference sites actually show (verified, read-only)

Read on 23 Dec 2026 with plain GETs; nothing submitted:

* **`newtown.neotiahospital.com/book-an-appointment`** — the legacy PHP site. Its step 1 is
  `fname` + `mobile` and its "Next →" **does** `fetch('form-sub/book_appointment_submit_step.php')`
  with `step=1` (verbatim from `https://newtown.neotiahospital.com/js/custom_form.js`). What that
  PHP endpoint does with the step-1 values is server-side and not visible to us — so the claim
  "the lead is already saved there" is plausible but **not verifiable from outside**. There is no
  token, no lead id and no hidden linking field in the HTML: step 2 is linked to step 1 **by the
  PHP session only**.
* **`raipur.neotiahospital.com`** — the legacy Raipur site. Its booking pop-up is
  step 1 = Speciality / Doctor / Preferred Date, step 2 = Patient Name / Phone / Email / City /
  Query — i.e. **the same reversed order as our form #5**, with no name or mobile at step 1.
* **Neither site shows any consent, privacy or "we may contact you" notice near the form or under
  the Next button.** Searched both pages for *consent*, *by clicking*, *agree to*, *contact you*,
  *privacy polic* — no matches outside the footer links. **There is no notice text to copy.**
* Neither page's HTML carries a Google Ads conversion or a Meta `Lead` event near the form; on our
  own site the Meta `Lead` event is **not in the codebase at all** (only `fbq('init')` and
  `fbq('track','PageView')` in `partials/tracking.ejs`), so it must be configured inside GTM. That
  matters for §H.

**Conclusion: the reference sites are not a specification.** Their linking is session-only (which
breaks after hours), and they have no notice. This plan is deliberately stronger on both points.

---

## a) Data model: partial vs completed

### a.1 Principle

`status` is the **staff workflow** field (New → Contacted → Appointment Booked …) and is also
column O of the Sheet. Partial/complete is a **different axis** — a lead can be partial *and* the
staff can have called it. So partial gets its own column, `stage`, and `status` keeps its present
meaning and values. Nothing existing changes meaning.

### a.2 New columns on `leads.leads`

| Column | Type | Meaning |
|---|---|---|
| `stage` | `text NOT NULL DEFAULT 'complete'` CHECK `('partial','complete')` | `partial` = step 1 only; `complete` = step 2 received |
| `partial_at` | `timestamptz` | when step 1 was saved (equals `created_at` for a lead that began as partial; `NULL` for one-step forms) |
| `completed_at` | `timestamptz` | when step 2 arrived (`NULL` while partial) |
| `completion_token_hash` | `text NOT NULL DEFAULT ''` | SHA-256 of the step-2 token (§b). The token itself is never stored |
| `completion_token_expires_at` | `timestamptz` | token validity, 30 days from step 1 |

Every existing row becomes `stage='complete'`, `partial_at=NULL`, `completed_at=created_at` —
which is historically true: they all arrived complete.

Leads from **single-step** forms (band, callback, contact, doctor pop-up) are written straight as
`stage='complete'`, `partial_at=NULL`, `completed_at=now()`. Nothing about them changes.

### a.3 New column on `leads.lead_deliveries`

| Column | Type | Meaning |
|---|---|---|
| `kind` | `text NOT NULL DEFAULT 'create'` CHECK `('create','update')` | `create` = the step-1 append / first email; `update` = the step-2 update |

and the uniqueness moves from `(lead_uuid, channel)` to `(lead_uuid, channel, kind)`.

Why a column and not extra channels (`sheet_update` …): the channel decides *which* integration
runs; the kind decides *which call* on it. Keeping them separate means the admin's Delivery column,
the dead-letter view, `deliveryStats()` and the "Retry now" button all keep working with no
changes to their channel lists.

### a.4 Migration — `crm/db/migrations/007_partial_leads.sql`

```sql
-- Dec 2026: partial lead capture. A 2-step form now saves the lead at step 1 (name + mobile)
-- and completes it at step 2. Additive and safe to run twice: every existing row becomes
-- stage='complete', which is what it is.

ALTER TABLE leads.leads
    ADD COLUMN IF NOT EXISTS stage                       text NOT NULL DEFAULT 'complete',
    ADD COLUMN IF NOT EXISTS partial_at                  timestamptz,
    ADD COLUMN IF NOT EXISTS completed_at                timestamptz,
    ADD COLUMN IF NOT EXISTS completion_token_hash       text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS completion_token_expires_at timestamptz;

ALTER TABLE leads.leads DROP CONSTRAINT IF EXISTS leads_stage_check;
ALTER TABLE leads.leads ADD CONSTRAINT leads_stage_check CHECK (stage IN ('partial','complete'));

-- rows that existed before this migration were all complete
UPDATE leads.leads SET completed_at = created_at WHERE completed_at IS NULL AND stage = 'complete';

CREATE INDEX IF NOT EXISTS leads_stage_idx ON leads.leads (stage) WHERE stage = 'partial';
CREATE INDEX IF NOT EXISTS leads_token_idx ON leads.leads (completion_token_hash)
    WHERE completion_token_hash <> '';

-- ---------------------------------------------------------------------------
-- Deliveries: a create call and an update call per channel.
-- ---------------------------------------------------------------------------
ALTER TABLE leads.lead_deliveries
    ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'create';

ALTER TABLE leads.lead_deliveries DROP CONSTRAINT IF EXISTS lead_deliveries_kind_check;
ALTER TABLE leads.lead_deliveries ADD CONSTRAINT lead_deliveries_kind_check
    CHECK (kind IN ('create','update'));

-- replace UNIQUE (lead_uuid, channel) with UNIQUE (lead_uuid, channel, kind).
-- The old constraint's generated name is found rather than assumed.
DO $$
DECLARE c text;
BEGIN
    SELECT conname INTO c FROM pg_constraint
     WHERE conrelid = 'leads.lead_deliveries'::regclass
       AND contype = 'u'
       AND array_length(conkey, 1) = 2;
    IF c IS NOT NULL THEN
        EXECUTE format('ALTER TABLE leads.lead_deliveries DROP CONSTRAINT %I', c);
    END IF;
END $$;

ALTER TABLE leads.lead_deliveries DROP CONSTRAINT IF EXISTS lead_deliveries_lead_channel_kind_key;
ALTER TABLE leads.lead_deliveries ADD CONSTRAINT lead_deliveries_lead_channel_kind_key
    UNIQUE (lead_uuid, channel, kind);
```

`npm run db:migrate` applies it; Render's Pre-Deploy command already runs that
(`npm run db:migrate && npm run content:migrate`), so a broken migration aborts the deploy and the
previous build keeps serving.

### a.5 How the admin shows it

| Screen | Change |
|---|---|
| **List** (`crm/views/admin/leads.ejs`) | A **`Partial`** badge (amber, `bg-warning text-dark`) beside the Lead ID for `stage='partial'`; a **Stage** filter next to Priority — *All / Partial only / Completed*. The row otherwise looks exactly as now. Add the Stage parameter to `listLeads()` (`if (filter.stage) add('stage = ?', filter.stage)`) and to the pagination and Export links. |
| **Detail** (`lead-detail.ejs`) | A line under the name: `Partial — name and mobile only, saved 23 Dec 2026, 09:14 PM. Step 2 not received.` or `Completed 23 Dec 2026, 09:21 PM (7 minutes after step 1).` Blank step-2 fields simply do not render (the template already hides empty fields). Delivery table gains a **Call** column showing `create` / `update`. |
| **CSV export** | Three new columns after `status`: `stage`, `partial_at`, `completed_at` (IST, same `bookingDate`/`istTimestamp` formatting as the rest). Same formula-injection prefixing as today. |
| **Dashboard** | `countLeads()` gains `partial` per type; the Appointments card shows `124 total · 9 new · 3 partial`. A partial lead is **counted** in the totals — it is a real lead the hospital should call. |

**The phone stays masked in the list and unmasked only on the audited detail page** — unchanged.

---

## b) Linking step 2 to step 1 — the lead token

### b.1 Design

On a successful step 1 the server mints a **32-byte random token**, returns it once in the JSON,
and stores only its SHA-256 on the lead:

```js
// crm/pipeline/lead-store.js
const raw  = crypto.randomBytes(32).toString('base64url');   // 43 chars, 256 bits
const hash = crypto.createHash('sha256').update(raw).digest('hex');
// stored: completion_token_hash = hash, completion_token_expires_at = now() + interval '30 days'
// returned to the browser: raw  (never logged, never stored in plain text)
```

The response adds one field:

```json
{ "rettype": "success", "retmessage": "Step 1 saved", "leadToken": "<43 chars>" }
```

**Why a random token with its hash in the database, not an HMAC-signed id:** a signed token has to
carry the lead id, so it leaks "this browser's lead is NBR-20261223-0007" to anything that can read
the page, and it cannot be revoked. A random token is opaque, is revocable (blank the hash), and
resolving it is one indexed lookup. It is "server-issued and signed" in the sense that matters: the
server alone can create a value that verifies.

### b.2 Where the browser keeps it

`lead-client.js` writes it to **both**:

1. a hidden `input[name="nbr_lead_token"]` appended to **every** form in `LEAD_FORM_SELECTOR` on
   the page (so the step-2 form has it whichever form on the page ran step 1), and
2. `sessionStorage` under `nbr_lead_token` + `nbr_lead_key`.

`sessionStorage`, not `localStorage`: it is per-tab and is cleared when the tab closes, which is
exactly the "same open tab" the client described, and it never leaves a token lying around on a
shared or family computer. 30 days of a tab left open is well within what sessionStorage survives
(it survives sleep, suspend and tab discard/restore in Chrome, Safari and Firefox).

### b.3 Step 2 resolution order

| Order | Lookup | Result |
|---|---|---|
| 1 | `completion_token_hash = sha256(token)` **AND** `completion_token_expires_at > now()` | fill that lead |
| 2 | no/expired token, but `idempotency_key` matches a lead with `stage='partial'` less than 30 days old | fill that lead (same browser, same form instance — this is already how step 2 is linked today) |
| 3 | neither | **create a new, complete lead** |

**Never match on phone number.** Recommended and deliberate: two people can share a mobile
(a parent booking for two children, a family phone, a clinic or chemist desk phone), and anyone who
knows a patient's number could otherwise attach their own step-2 details to that patient's lead, or
read nothing but still corrupt a hospital record. A duplicate lead is an annoyance the reception
desk resolves in thirty seconds; attaching one patient's appointment details to another patient's
record is a data-protection incident. **Recommendation: path 3, a new lead** — with two cheap
softeners:

* the new lead's `form_location` is suffixed ` (step 2, link expired)` so it is obvious in the
  Sheet and the admin why there are two rows;
* the admin list shows a small `possible duplicate` hint when another lead shares the phone within
  24 hours (one indexed query on the existing `leads_phone_idx`). A hint only — nothing is merged
  automatically.

### b.4 What step 2 may write

Step 2 runs a **field-level fill**, never a row replacement:

```sql
UPDATE leads.leads SET
    email            = CASE WHEN $2 <> '' THEN $2 ELSE email END,
    department       = CASE WHEN $3 <> '' THEN $3 ELSE department END,
    preferred_doctor = CASE WHEN $4 <> '' THEN $4 ELSE preferred_doctor END,
    appointment_date = COALESCE($5::date, appointment_date),
    appointment_time = CASE WHEN $6 <> '' THEN $6 ELSE appointment_time END,
    message          = CASE WHEN $7 <> '' THEN $7 ELSE message END,
    concern          = CASE WHEN $8 <> '' THEN $8 ELSE concern END,
    priority         = $9,
    stage            = 'complete',
    completed_at     = now(),
    completion_token_hash = '',          -- single use: the token dies with the completion
    completion_token_expires_at = NULL
WHERE id = $1 AND stage = 'partial'
RETURNING *;
```

Hard rules, each one enforced by the `WHERE` clause or by simply not being in the `SET` list:

* **`AND stage = 'partial'`** — step 2 can never touch an already-completed lead, so a replayed or
  stolen token is inert after the first use. Zero rows updated → the server treats it as resolution
  path 3 (a new lead), not an error.
* `name` and `phone_e164` are **not in the SET list**. Step 2 of forms 1–4 does not ask for them;
  if a future form does, it must not be able to re-point an existing lead at a different person.
  (Form 5, if reordered — Decision 1 — would then also only ever write step-2 fields.)
* `lead_id`, `created_at`, `partial_at`, `idempotency_key`, `consent_*`, `ip_hash`, `status`,
  `notes`, `imported_from` are never written by step 2. **`status` and `notes` in particular belong
  to the staff** — if reception has already called and set *Contacted*, step 2 must not reset it.
* `priority` **is** recomputed (`priority.priorityFor()`), because an appointment date arriving at
  step 2 is exactly what makes a lead High. A lead that is already `Check – possible spam` keeps
  that label (`spam_reasons` is non-empty, so `priorityFor` returns the spam label again).
* The token is cleared on completion, so it is good for exactly one completion.

Everything runs inside `db.tx()` with the update and the new delivery rows in one transaction, the
same shape as `createLead`.

---

## c) The long-open tab: CSRF and session expiry

Three things expire today and each would break a step 2 sent days later:

| What | Today | Fix |
|---|---|---|
| `nbr_csrf` cookie | 12 h, refreshed only on a page load — a tab left open never reloads, so after 12 h the cookie is gone and `csrfOk()` fails with *"Your session expired. Please reload the page."* | **(1)** extend `maxAge` to 30 days, **(2)** add a refresh endpoint, **(3)** fetch a fresh token immediately before every submit |
| `neotia_session` (holds `tempAppointment`) | 12 h, SameSite=Strict | **No longer needed.** The lead row *is* the stash. Step 2 stops depending on the session |
| The token itself | — | 30 days, §b |

**(1) Cookie lifetime.** `nbr_csrf` is a double-submit *nonce*, not a credential: its whole job is
to prove that the script sending the request can read a cookie for this origin, which a cross-site
attacker cannot. Its value grants nothing on its own, and it is not an authentication token, so a
long lifetime does not weaken anything. Set `maxAge: 30 * 24 * 60 * 60 * 1000` in
`security.csrfSeed()`, keeping `sameSite:'lax'`, `httpOnly:false` (the script must read it) and
`secure: req.secure`.

**(2) Refresh endpoint** — `backend/server.js`:

```js
// A long-open tab fetches a fresh CSRF token just before submitting. It mints nothing else,
// reads nothing, and tells the browser never to cache it.
app.get('/api/form-token', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ csrf: res.locals.csrfToken });       // csrfSeed() has already set/kept the cookie
});
```

This is safe because it only re-sends the visitor's own cookie value back to a same-origin script.
A cross-site page cannot read the JSON (no CORS headers are sent, so the browser blocks the
response), and it cannot read the cookie either. It changes no state and holds no personal data.

**(3) Client.** `lead-client.js` gains one step in `send()`:

```js
function freshCsrf() {
    return fetch('/api/form-token', { headers: { 'Accept': 'application/json' }, cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) { return j && j.csrf ? j.csrf : getCookie('nbr_csrf'); })
        .catch(function () { return getCookie('nbr_csrf'); });   // offline: fall back to the cookie
}
```

`send()` awaits it and sends that value in `X-NBR-CSRF`; the hidden `csrf_token` fields in the
templates stay as the no-JS fallback. **The double-submit check is unchanged** — the server still
requires cookie and header to match in constant time. All we have done is make sure the browser is
holding a current pair at the moment it posts.

**Session.** Step 2 reads `req.session.tempAppointment` today for the department/doctor/date when
the body lacks them. After this change the partial lead carries those values, so step 2 does not
need the session at all. Keep the `tempAppointment` read for one release as a fallback for tabs
that were already open across the deploy, then delete it. The session cookie keeps its 12 h /
SameSite=Strict settings for the admin login — **do not touch it**.

**Also:** the 20 KB body cap, the same-origin check and `formGate()` apply to step 1 and step 2
exactly as today. Nothing in this section removes a check; it adds a refresh for one of them.

---

## d) The main Google Sheet

### d.1 What has to happen

* **Step 1** appends a row with what it has: A Timestamp, B Lead ID, C Priority, D Name, E Phone,
  I Form Location, J/K click ids, L Landing Page, M Referrer, N Device, and **O = `Partial – awaiting details`**.
  F Concern, G Duration, H Preferred Doctor and P Preferred Booking Date are blank.
* **Step 2** finds **that row by Lead ID** and rewrites **A–P only**, with
  **O = `New`**. Columns **Q onwards are never read, never written, never shifted**.

### d.2 Exact changes to `crm/apps-script/lead-hub.gs` (= the live `Code.gs`)

**1. One new action in the `switch` in `doPost`:**

```js
      case 'sheet': return jsonOut(actionSheet(data));
      case 'sheet-update': return jsonOut(actionSheetUpdate(data));      // <-- new line
      case 'email': return jsonOut(actionEmail(data));
```

**2. One new function, next to `actionSheet`:**

```js
// ---------------------------------------------------------------------------
// action=sheet-update — rewrite the WEBSITE columns (A-P) of an existing lead's row.
// Staff columns (Q onwards) are never read and never written. A blank incoming value never
// erases a value already in the sheet: only the Status cell is always written.
// Returns { ok:true, updated:true, row:n }, or { ok:true, missing:true } when the Lead ID is not
// in the sheet yet (the website retries — the append may still be in flight).
// ---------------------------------------------------------------------------
function actionSheetUpdate(data) {
  var leadId = String(data.leadId || (data.row && data.row['Lead ID']) || '');
  var row = data.row || {};
  if (!leadId) return { ok: false, error: 'leadId missing' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = leadsSheet();
    var target = findLeadRow(sheet, leadId);
    if (!target) return { ok: true, missing: true };

    // read ONLY the website block, write back ONLY the website block
    var range = sheet.getRange(target, 1, 1, WEBSITE_COLUMNS);
    var current = range.getValues()[0];
    var values = HEADERS.slice(0, WEBSITE_COLUMNS).map(function (h, i) {
      var incoming = row[h];
      if (h === 'Status') return sanitizeCell(incoming === undefined ? current[i] : incoming);
      if (incoming === undefined || incoming === null || String(incoming) === '') return current[i];
      return sanitizeCell(incoming);
    });
    range.setValues([values]);
    return { ok: true, updated: true, row: target };
  } finally {
    lock.releaseLock();
  }
}
```

**3. One value added to the Status list** (so a future standard sheet's dropdown accepts the
partial label; it has no effect on the live sheet, whose column O is the plain "Notes" column):

```js
var STATUS_OPTIONS = ['New', 'Partial – awaiting details', 'Contacted', 'Appointment Booked',
                      'Not Reachable', 'Not Interested', 'Duplicate', 'Spam'];
```

Nothing else in the file changes. `HEADERS`, `WEBSITE_COLUMNS = 16`, `actionSheet`, `findLeadRow`,
`sanitizeCell`, the email functions, the Fallback tab and `setupSheet` are all untouched.

**Why `findLeadRow` is already correct on the live sheet:** it scans column B from row 2 downward
and compares to the Lead ID. On the live sheet row 2 holds the header text `Lead ID`, which never
equals an `NBR-…` id, so the scan simply skips it and matches real data from row 3 — the same
behaviour the existing duplicate check has relied on since Round 6.

**One thing to confirm on the live sheet before deploying** (30 seconds, see §l step 3): whether
column **O** has a data-validation dropdown. `reports/apps-script-setup.md` records it as the plain
"Notes" column with the staff's own dropdowns on Q onwards, so writing `Partial – awaiting details`
there should be fine — but if O does carry a Status dropdown, either add that value to the list in
the sheet or use **Decision 4**'s alternative wording.

### d.3 Server side

`crm/channels/sheet.js` gains one export; `buildRow()` is reused unchanged except that the Status
value becomes a parameter:

```js
/** The website columns for a lead. `status` is 'Partial – awaiting details' or 'New'. */
function buildRow(lead) { /* … unchanged, except: */ 'Status': statusLabel(lead), /* … */ }
function statusLabel(lead) {
    return lead.stage === 'partial' ? 'Partial – awaiting details' : 'New';
}

/** Deliver the step-2 update for one lead. Throws to retry. */
async function attemptUpdate(lead) {
    const res = await appsScript.call('sheet-update', { leadId: lead.lead_id, row: buildRow(lead) });
    if (res.missing) throw new Error('lead row not in the sheet yet');   // retry with backoff
    return `row ${res.row || '?'} updated`;
}
```

Because the row content is rebuilt from the **current** database row at delivery time, an update
delivery is naturally idempotent: sending it twice writes the same sixteen cells twice.

### d.4 Deploy method

**New version of the existing deployment — never a new deployment, never `setupSheet`.**

1. Open the sheet → Extensions → Apps Script.
2. In **`Code.gs`**, select all, paste the current `crm/apps-script/lead-hub.gs`. **Save.**
3. **Deploy → Manage deployments →** pencil **Edit** on the existing deployment → Version:
   **New version** → **Deploy**.
4. The URL is unchanged, so no `.env` change and no restart.
5. `FinalStatusQuery.gs` is untouched.

The new action is inert until the website calls it, so step 2 of §l deploys the script *before* the
website with no risk.

---

## e) The unit sheet

### e.1 The problem

The unit sheet is a second spreadsheet whose script copies new Lead IDs out of the main sheet,
columns **A–P by position**, once each, and the unit team then works in their own columns to the
right. **That script is not in this repository** — it lives in the unit sheet's own Apps Script
project. So this section gives a complete drop-in function and the exact places it differs from a
"copy new ids only" script; the real diff against their current code can only be produced once
someone pastes that code in (ask the unit sheet's owner to copy `Code.gs` from it — see
**Decision 7**).

Two things must change:

1. It must also visit Lead IDs it has **already** copied and refresh them when the main sheet's
   A–P differ (that is how a completed partial reaches the unit team).
2. It must find the destination row **by Lead ID, not by row number** — the unit team sorts and
   filters their sheet, so positional mapping would eventually write one lead's details onto
   another lead's row.

### e.2 The exact script

Replace the sync function in the unit sheet's project with this. It writes **columns 1–16 only**
and reads the destination's column B to locate rows, so the unit team's columns and their row order
are untouched.

```js
/**
 * Unit sheet sync. Copies the website columns (A-P, 16 columns) from the main lead sheet.
 *  - a Lead ID not here yet  -> appended
 *  - a Lead ID already here  -> its A-P refreshed, but ONLY where the main sheet's value differs
 *                               AND is not blank (so a blank never erases what is here)
 *  - the unit team's own columns (Q onwards) and their row order are never read or written
 * Run on a time trigger (every 5 minutes) exactly as before.
 */
var MAIN_SHEET_ID   = 'PUT-THE-MAIN-SHEET-ID-HERE';   // keep the value already in the script
var MAIN_TAB        = '';                             // keep the value already in the script ('' = first tab)
var UNIT_TAB        = '';                             // keep the value already in the script ('' = first tab)
var WEBSITE_COLUMNS = 16;                             // A-P. NEVER raise this past 16.
var LEAD_ID_COL     = 2;                              // column B in both sheets

function syncLeads() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;                   // a previous run is still going
  try {
    var src = openTab(SpreadsheetApp.openById(MAIN_SHEET_ID), MAIN_TAB);
    var dst = openTab(SpreadsheetApp.getActiveSpreadsheet(), UNIT_TAB);

    var srcLast = src.getLastRow();
    var dstLast = dst.getLastRow();
    if (srcLast < 2) return;

    // where each Lead ID already sits in THIS sheet (by value, never by position)
    var here = {};
    if (dstLast >= 2) {
      var ids = dst.getRange(2, LEAD_ID_COL, dstLast - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        var id = String(ids[i][0]).trim();
        if (id) here[id] = i + 2;                     // sheet row number
      }
    }

    var srcRows = src.getRange(2, 1, srcLast - 1, WEBSITE_COLUMNS).getValues();
    var appended = 0, updated = 0;

    for (var r = 0; r < srcRows.length; r++) {
      var leadId = String(srcRows[r][LEAD_ID_COL - 1]).trim();
      if (!leadId || leadId.indexOf('NBR-') !== 0) continue;   // header rows, banners, blanks

      var destRow = here[leadId];
      if (!destRow) {
        dst.appendRow(srcRows[r]);                    // only 16 values -> Q onwards stay empty
        here[leadId] = dst.getLastRow();
        appended++;
        continue;
      }

      // already here: refresh the website block only where it actually changed
      var range   = dst.getRange(destRow, 1, 1, WEBSITE_COLUMNS);
      var current = range.getValues()[0];
      var merged  = [];
      var changed = false;
      for (var c = 0; c < WEBSITE_COLUMNS; c++) {
        var incoming = srcRows[r][c];
        var keep = (incoming === '' || incoming === null || incoming === undefined);
        merged.push(keep ? current[c] : incoming);
        if (!keep && String(incoming) !== String(current[c])) changed = true;
      }
      if (changed) { range.setValues([merged]); updated++; }
    }

    Logger.log('syncLeads: ' + appended + ' new, ' + updated + ' updated (A-P only)');
  } finally {
    lock.releaseLock();
  }
}

function openTab(ss, name) {
  if (!name) return ss.getSheets()[0];
  var tab = ss.getSheetByName(name);
  if (!tab) throw new Error('tab "' + name + '" not found');
  return tab;
}
```

Three safety properties worth naming to the unit team:

* `WEBSITE_COLUMNS = 16` is the only width used anywhere in the file — there is no code path that
  can reach column 17.
* `appendRow(srcRows[r])` passes exactly 16 values, so a new row leaves Q onwards empty for them.
* `if (changed)` means a sheet where nothing has moved writes nothing at all, so the 5-minute
  trigger stays cheap and the edit history stays readable.

**Before it goes live:** run it once on a **copy** of the unit sheet. If the main sheet and the unit
sheet have drifted apart in the past (a hand-edited name, a corrected phone number), the first run
will overwrite those A–P cells with the main sheet's values — correct behaviour, but the unit team
should be told, and should look at the diff on the copy first.

---

## f) Email

### f.1 The options

| | Behaviour | Cost | Problem |
|---|---|---|---|
| A | One email at step 1, one at step 2 | **2 emails per booking** | The Gmail account's limit is ~100 **recipients** a day and `LEAD_EMAIL_TO` will hold 2–3 addresses, so the ceiling is roughly 30–40 bookings a day. Doubling that is the wrong direction. Reception also gets two mails for every normal booking, two minutes apart, and learns to ignore the first |
| B | One email, sent at completion **or** after a 30-minute grace if the lead is still partial | **1 email for nearly every lead**, 2 only for a genuine late completion | None material |
| C | Partial only | 1 | The staff never get the appointment details by email |

### f.2 Recommendation — B

**One notification per lead.** The email delivery row is created at step 1 with
`next_retry_at = now() + interval '30 minutes'`. Since `claimDueDeliveries()` already filters on
`next_retry_at <= now()`, nothing new is needed to make it wait:

* **completed inside 30 minutes** (the overwhelming majority) → step 2 sets that row's
  `next_retry_at = now()`, the worker picks it up on the next minute's pass, and **one** email goes
  out with the full details, exactly as today.
* **still partial after 30 minutes** → the worker sends it with the subject
  `[Partial] New lead – <Name> – NBR-…` and a one-line banner at the top of the body:
  **"Partial enquiry — we have the name and mobile only. The visitor did not finish choosing a
  speciality, doctor or date."** The rows for the fields we don't have simply do not render — the
  existing `emailRows()` already filters out empty values.
* **completed later** (hours or days) → the partial mail has already gone, so the step-2 `update`
  email row sends one short follow-up: subject `[Completed] NBR-… – <Name>`, body = the same detail
  table plus "This lead was previously notified as partial." The Email-log tab keys this as
  `NBR-…#update`, so a retry can never send it twice.

Net effect: reception gets exactly what they get today for a normal booking, plus one email about
each genuine drop-off half an hour later, and the Gmail quota is essentially unchanged.

**Whatever is decided here, the Sheet row appears within a minute of Next** (§d), so reception can
also see partials immediately in the Sheet and in `/admin/appointments` without waiting 30 minutes.
The grace period only delays the *email*.

The 30 minutes should be one constant, `PARTIAL_EMAIL_GRACE_MINUTES`, in
`crm/config/lead-priority.json` so Plan D can change it without a deploy — see **Decision 5**.

### f.3 Apps Script side

`actionEmail` needs one change: the Email-log de-duplication key becomes
`leadId + (d.kind === 'update' ? '#update' : '')`, so the completion mail is a distinct entry.
Three lines, in the loop that scans the log tab and in the `appendRow`.

---

## g) Delivery worker, ordering, retries

### g.1 The rows

| Moment | Rows written |
|---|---|
| Step 1 (partial created) | `(sheet, create, pending)`, `(email, create, pending, next_retry_at = +30 min)`, `(crm, create, pending|skipped)` |
| Step 2 (completed) | `(sheet, update, pending)`, `(crm, update, pending|skipped)`, and the existing `(email, create)` row re-armed to `next_retry_at = now()` — **or**, if that email already went out, `(email, update, pending)` |
| One-step form | `(sheet, create)`, `(email, create, pending now)`, `(crm, create)` — exactly as today |

Step 2's insert is:

```sql
INSERT INTO leads.lead_deliveries (lead_uuid, channel, kind, status, next_retry_at)
VALUES ($1,'sheet','update',$2, now()), ($1,'crm','update',$3, now())
ON CONFLICT (lead_uuid, channel, kind)
DO UPDATE SET status = EXCLUDED.status, next_retry_at = now(), attempts = 0, last_error = ''
```

so **however many times step 2 is submitted there is at most one update row per channel.** Since
the payload is rebuilt from the live database row at delivery time, that single row always sends
the latest values — this is the core idempotency property of the whole design.

### g.2 Ordering — an update can never overtake its create

One extra predicate in `claimDueDeliveries()`:

```sql
WHERE d.status IN ('pending','failed') AND d.next_retry_at <= now()
  AND (d.kind = 'create' OR EXISTS (
        SELECT 1 FROM leads.lead_deliveries c
         WHERE c.lead_uuid = d.lead_uuid AND c.channel = d.channel
           AND c.kind = 'create' AND c.status = 'delivered'))
  ORDER BY d.next_retry_at
```

An `update` row is therefore **invisible to the worker** until its own channel's `create` row is
`delivered`. The sheet can be down for six hours, the create retries on the 1m→6h backoff, and the
moment it lands the update becomes claimable on the next pass. The row is not lost, not sent early,
and not sent out of order. Belt and braces: `actionSheetUpdate` returns `{missing:true}` if the
Lead ID somehow isn't there, and the channel turns that into a throw, so it retries rather than
silently reporting success.

### g.3 Held and skipped

* If the `create` row went in as `held` (this environment has not opted in to `LIVE_DELIVERY`), the
  `update` row is written `held` too — `isDeliveryAllowed()` is checked at insert exactly as today,
  and `requeueDelivery()` already refuses to re-arm a `held` row. A dev machine still cannot reach
  the client's Sheet or mailbox.
* If `crm` is `skipped` (CRM off), its update row is `skipped`.
* Preview mode / no `DATABASE_URL`: step 1 returns `{leadId:'PREVIEW', preview:true}` and a fake
  token; step 2 returns success; nothing is stored and no live target is called. Both the pipeline's
  preview check and `apps-script-client.js`'s hard lock stay in place.

### g.4 If the Sheet is down

Unchanged from today and that is the point: the lead is **already in PostgreSQL and visible in
`/admin/appointments`** before any channel is tried. The `create` row retries 1m, 2m, 5m, 15m, 1h,
6h, then every 6h, and after 10 attempts becomes `dead` with an alert email and a row in
`/admin/leads/dead`, where **Retry now** re-arms it. The update then follows automatically because
of §g.2. If PostgreSQL itself is down at step 1, the existing fallback path parks the full partial
record in the hidden Fallback tab and the worker imports it later — with `stage`, `partial_at` and
the token hash carried through, so the lead can still be completed.

---

## h) Tracking

### h.1 Unchanged — conversions fire on completion only

* `markConversion(req, 'appointment')` stays in the **step-2** branch only. The step-1 branch must
  never call it and must never mint a `conversion` token (`conversionField` is not used there).
* The Google Ads conversion `AW-18624421511/5n0aCLub1MsdEIe96LBF` keeps firing exactly where it
  does now: on the first view of `/thank-you-for-appointment` after a real save, via the one-time
  session flag + used-id guard in `partials/tracking.ejs`.
* The **Meta Pixel `Lead` event is not in this codebase** — the site only fires `fbq('init')` and
  `fbq('track','PageView')`. It is therefore configured inside GTM (container `GTM-TZ3VGLNS` or
  `GTM-K2MQDSR9`), almost certainly triggered by the thank-you page view. **Nothing in this plan
  touches it**, and the live test in §l must confirm that one completed booking still produces
  exactly one `Lead`.

### h.2 Recommended: one new dataLayer event on Next

```js
// lead-client.js, only when the server confirmed the partial save
window.dataLayer = window.dataLayer || [];
window.dataLayer.push({
    event: 'lead_partial',
    lead_stage: 'partial',
    form_location: '<the form label, e.g. "Booking form – /gynaecology">'
});
```

**Recommendation: yes, push it.** It costs nothing, it gives the paid team a real step-1 completion
rate to optimise landing pages against, and it is the only way to see drop-off between the steps.
Three conditions:

1. **No personal data.** No name, no phone, no email — and **no lead id** either: it is a
   hospital-linked identifier and has no business in an analytics payload.
2. It fires **only after the server's `rettype:'success'`**, never on the click, so a validation
   failure or an offline queue does not count as a step-1 completion.
3. **The client's GTM person must confirm, before the website deploys, that no existing trigger
   fires on a bare custom event**, and in particular that neither the Google Ads conversion tag nor
   the Meta `Lead` tag has an "All Custom Events" or regex-match trigger that `lead_partial` would
   satisfy. If anything looks like it might, push the event *after* the GTM triggers have been
   tightened — see **Decision 6**.

A matching `lead_complete` event is deliberately **not** proposed: completion is already measured
by the existing conversion, and adding a second signal invites double-counting.

---

## i) Spam and abuse

| Control | Today | With partial capture |
|---|---|---|
| **Phone validation** | Step 1 isn't validated at all; `pattern="[0-9]{10}"` on the markup accepts numbers starting 0–5 | Server-side `validate.js` (`^[6-9]\d{9}$` → E.164) now runs **at step 1**, so a bad number is caught before anything is stored. Tighten the markup to `pattern="[6-9][0-9]{9}"` and add a client-side check in `custom_form.js` before the Next POST, with the existing inline message — the visitor is held at step 1 instead of getting a server round-trip |
| **Honeypot** | `website` field injected into every lead form by `lead-client.js` | Now evaluated at step 1 as well. A filled honeypot marks the lead `Check – possible spam` and it is still saved and delivered — never dropped |
| **Time-to-submit** | `nbr_tts < 3 s` marks spam | Applies at step 1. Worth knowing: browser autofill can fill name + mobile in well under 3 s, so this will occasionally mark a real lead. That is acceptable because the signal only labels, never blocks — but do not raise the threshold |
| **Per-IP hard flood block** | ≥30/min → 429 | Unchanged, applies to both steps |
| **Per-IP soft limit** | >5 in 10 min → marked spam | **Must change.** A booking is now two posts, so the effective limit would halve to ~2 bookings. Fix: the soft counter is incremented **only when a lead is created**, not when an existing partial is completed. In the step-2 path, when the lead resolved via token or idempotency key, skip `rateLimitHit('submit:…')` and run only the hard flood check |
| **Duplicate Next clicks** | Button disabled during the request | Unchanged, plus: a repeat Next carries the same `nbr_key` **and** the token now in the form, so the server updates the existing partial instead of creating a second one. The response returns the **same** token (it is only rotated on completion), so the tab never ends up holding a stale one |
| **New: partial flood** | — | Optional: more than 10 partials from one IP hash in 10 minutes adds the reason `many unfinished forms from this IP`. Label only. Recommend adding it — it is four lines in `spamSignals` and it is exactly the shape abuse of this feature would take |

Everything above keeps the Round 6 rule: **spam signals label a lead, they never discard it.**

One consequence to state plainly: **partial capture means a phone number is stored before the
visitor has finished.** That is the whole point of the feature, and it is what §j is about.

---

## j) Consent notice — decision for the client

### j.1 What the reference sites show

**Nothing.** Verified on 23 Dec 2026 (§0.3): neither `newtown.neotiahospital.com/book-an-appointment`
nor `raipur.neotiahospital.com` carries any consent, privacy or "we may contact you" line near the
form or under the Next button. Their only legal text is the footer links (*Disclaimer*,
*Privacy & Policies*). **There is no notice to copy from them.**

### j.2 Why a notice is advisable anyway

The Digital Personal Data Protection Act, 2023 requires a notice **at or before** the point where
personal data is collected, in plain language, saying what is being collected, for what purpose,
and how to withdraw consent or complain. Today, collection happens when the visitor presses *Submit
Request* — a deliberate act at the end of a form. After this change, **collection happens when they
press *Next***, which most visitors read as navigation, not as submission. Health-related enquiries
are also sensitive by nature. So the notice has to move to step 1, and it has to say that the data
is saved at that step.

This is a legal judgement for the hospital's own counsel to sign off; what follows is a drafting
recommendation, not legal advice.

### j.3 Proposed wording

**Recommended — one line, grey, 12–13 px, directly under the Next button:**

> We save your name and mobile at this step so our care team can call you if you do not finish.
> We use them only to contact you about this request. See our [Privacy & Policies](/privacy-and-policies).

**Shorter alternative, if the client wants the form to stay visually clean:**

> Your name and mobile are saved at this step so we can help if you do not finish.
> [Privacy & Policies](/privacy-and-policies)

**Hindi (`lang=hi`), to be confirmed by the client's Hindi reviewer:**

> आप यहाँ "Next" दबाते ही हम आपका नाम और मोबाइल नंबर सुरक्षित कर लेते हैं, ताकि फ़ॉर्म पूरा न होने पर
> हमारी टीम आपसे संपर्क कर सके। इनका उपयोग केवल इसी अनुरोध के लिए किया जाएगा।

**Recommendation: show the notice, as a plain line — not a tick-box.** A required checkbox at step 1
would cut step-1 completion measurably and is not needed: the DPDP Act accepts consent given by a
clear affirmative action, and pressing a button under a visible notice is one. A tick-box also
contradicts what the client asked for, which is that *"the button still says Next and the visitor
still moves to step 2 as now."*

### j.4 The consent record must match what was shown

`crm/pipeline/lead-pipeline.js` stores the exact notice text and a version with every lead, and
`lead-detail.ejs` displays it. The present text says *"No explicit consent checkbox was shown"* and
describes a completed submission — it would be **wrong** for a partial lead. Add:

```js
const CONSENT_PARTIAL = {
    version: 'partial-1',
    text: 'Name and mobile saved at step 1 of the appointment form, under a visible notice stating ' +
          'that they are saved at that step and used only to contact the visitor about this request. ' +
          'No consent checkbox was shown.'
};
```

and keep the existing `r6-implicit-1` for completed one-step submissions. If the client declines the
notice (Decision 4), the text must say so honestly — the record has to describe what actually
happened on screen.

---

## k) Tests — `npm test` only, never against a live site

New suite **`tests/test_partial_leads.js`**, registered as `npm run test:partial` and inserted in
`tests/run-all.js` straight after `pipeline`. It uses the existing harness: `TEST_DATABASE_URL`,
`migrateAndWipeTestDb()`, the local **mock Apps Script**, and a spawned server with
`LIVE_DELIVERY` unset — so it cannot reach Google, the client's Sheet or any mailbox.
`test_delivery_isolation.js` already runs first and proves that.

| # | Case | Assertion |
|---|---|---|
| 1 | **Partial created** | `POST …submit_step.php` with `step=1`, name + mobile → 200, `rettype:'success'`, a 43-char `leadToken`. The row exists with `stage='partial'`, `partial_at` set, `completed_at` null, `lead_id` matching `NBR-\d{8}-\d{4}`, phone in E.164 |
| 2 | **Partial reaches the Sheet** | After one worker pass the mock has exactly one row for that Lead ID with column O = `Partial – awaiting details`, D = the name, E = the pretty phone, and F/G/H/P blank |
| 3 | **Partial is visible in the CMS** | `/admin/appointments` (admin session) shows the Lead ID with the `Partial` badge; `?stage=partial` returns it and `?stage=complete` does not; the detail page shows "Step 2 not received" |
| 4 | **Completed days later updates the SAME lead** | Advance the row's `partial_at`/`created_at` by 3 days in SQL, then post step 2 with the token → `stage='complete'`, `completed_at` set, department/doctor/date filled, **`lead_id` unchanged**, and `SELECT count(*) FROM leads.leads` has not grown |
| 5 | **No duplicate** | Post step 1 twice with the same `nbr_key`, then step 2 twice → exactly **one** lead row, **one** `(sheet,create)` row and **one** `(sheet,update)` row |
| 6 | **Expired token** | Set `completion_token_expires_at` to the past **and** change `nbr_key`, then post step 2 → a **new** lead is created, `stage='complete'`, `form_location` ends with `(step 2, link expired)`, and the original partial is **still** `stage='partial'` and untouched |
| 7 | **A token cannot reach another lead** | Create two partials; post step 2 for lead A carrying lead B's token with A's own fields → only the lead the token belongs to is ever updated; the other row's `updated` fields are unchanged. Also: replay a token after completion → zero rows updated, a new lead instead |
| 8 | **Staff columns untouched** | Write values into the mock's columns Q–V for that row, run the completion update, and assert those six cells are byte-identical afterwards; assert the update wrote exactly 16 cells; assert `state.unknownColumns` is empty |
| 9 | **Blank never erases** | Complete with an empty `email`; the Name and Phone cells in the sheet still hold the step-1 values |
| 10 | **Conversions not fired on Next** | The step-1 response carries **no** `conversion` field and sets no `adsConversion` session flag; `/thank-you-for-appointment` immediately after step 1 renders **no** `gtag('event','conversion'` ; after step 2 it renders exactly one |
| 11 | **Ordering** | With the mock's sheet set to fail, post step 1 then step 2, run a pass → the `(sheet,update)` row is **not** attempted (`attempts = 0`); heal the mock, run passes → create delivers first, then update |
| 12 | **Long-open tab / CSRF** | `GET /api/form-token` returns a token matching the cookie and `Cache-Control: no-store`; a step 2 posted with a **stale** header is refused 403; the same step 2 re-posted with the refreshed token succeeds and updates the same lead |
| 13 | **Rate limit** | Six step-1 posts in the window mark spam as today; a *completion* of an existing partial does **not** increment the soft counter |
| 14 | **Unit-sheet mapping** | The mapping logic is mirrored as a pure function in the test (the way `mock-apps-script.js` mirrors `HEADERS`) and checked for: new id appended with 16 values; existing id located **by Lead ID** when the destination rows are shuffled; blank incoming value keeps the destination value; nothing written past column 16 |

Also extended: **`tests/helpers/mock-apps-script.js`** gains the `sheet-update` action (find by
Lead ID, write cells 1–16, `missing:true` when absent), records `staffCellsBefore/After` per row
for case 8, and keys the email log by `leadId#kind` for the §f.3 change.
**`tests/test_sheet_layout.js`** gains an assertion that `buildRow` still produces exactly the 22
headers and that `statusLabel` returns the two expected values.

Honest limit: **case 14 tests a mirror, not the unit sheet's real script**, because that script runs
inside Google. The real one can only be verified by running it once on a **copy** of the unit sheet
(§e.2, §l step 4).

---

## l) Safe deploy order, and the single live test

Each step is harmless on its own and reversible; the website is deployed **last**, so nothing
changes for a visitor until everything it depends on is already in place.

| # | Step | Why it is safe here |
|---|---|---|
| 0 | **Tell the client's team first.** Reception and the unit team both need to know that rows marked `Partial – awaiting details` will start appearing and that they are real people worth calling. Agree the live-test window | Nothing technical; the most common way a change like this goes wrong |
| 1 | **Back up.** `npm run --silent content:export > backup.json`; `pg_dump` the `leads` schema; **File → Make a copy** of both the main lead sheet and the unit sheet | — |
| 2 | **Confirm column O.** Open the live main sheet, click a cell in column O below the header, and check whether it has a dropdown (Data → Data validation). Report back before step 3 | Decides whether `Partial – awaiting details` can be written there (§d.2) |
| 3 | **Main sheet script.** Paste the updated `crm/apps-script/lead-hub.gs` into `Code.gs`, Save, **Deploy → Manage deployments → Edit → New version → Deploy**. **Never a new deployment. Never `setupSheet`.** | `sheet-update` is a new action nobody calls yet; `actionSheet` is byte-identical, so live behaviour is unchanged |
| 4 | **Unit sheet script.** First run the new `syncLeads()` on the **copy** made in step 1 and review the diff with the unit team. Then paste it into the live unit sheet's project and Save (keep its existing trigger) | Additive: it only starts refreshing rows whose A–P actually differ. It will correct any historical drift on its first run — which is why step 1's copy and the review exist |
| 5 | **Database migration.** Render's Pre-Deploy already runs `npm run db:migrate && npm run content:migrate`, so `007_partial_leads.sql` applies as part of the deploy. A failure aborts the deploy and the previous build keeps serving | Additive columns, `IF NOT EXISTS` throughout, existing rows become `stage='complete'` which is what they are |
| 6 | **Website deploy** — the route, `lead-client.js`, `custom_form.js`, the channel changes, the notice line, the admin changes. Ship with `PARTIAL_LEADS=false` in the environment so step 1 behaves **exactly as today** (session stash, no lead), then flip it to `true` once step 7 passes | The kill switch is the rollback: one environment variable, no redeploy, no database change. **Recommended — see Decision 8** |
| 7 | **The single live test**, in an agreed quiet hour, from a staff phone, with the team watching | See below |
| 8 | **Mark, don't delete, the test row.** Set its admin status to `Spam` (or the agreed test label) so it drops out of the working lists but the audit trail stays intact. Do not delete sheet rows | Deleting a row shifts everything under it and breaks nobody's day quietly |

### The single live test — one booking, start to finish

1. Open a speciality page on a phone. Enter a real staff name and that phone's number. Press **Next**.
2. **Within a minute**, check: a new row in the main sheet with column **O = `Partial – awaiting details`**, name in D, phone in E, F/G/H/P blank, **Q onwards blank**. The lead appears at `/admin/appointments` with the **Partial** badge. **No email yet.** In GTM Preview: `lead_partial` fired, **no** Ads conversion, **no** Meta `Lead`.
3. **Leave the tab open and wait at least 20 minutes** (this is the part worth the patience — it is the only way to prove the long-open-tab path). Then complete step 2 in the same tab and submit.
4. Check: **the same row** in the sheet now reads **O = `New`**, with the speciality in F, the doctor in H and the date in P — **and the same row number, with Q onwards still exactly as they were** (write a marker into Q before step 3 and confirm it survived). **No second row.**
5. Check: `/admin` shows **one** lead, `stage` complete, both timestamps, the Lead ID unchanged. **One** notification email, with the full details.
6. Check: Google Ads shows **one** conversion and Meta **one** `Lead`, both at the completion, not at the Next.
7. Check the **unit sheet** on its next trigger: the same Lead ID appears once, with the completed A–P, and the unit team's own columns untouched.
8. If anything in 2–7 is wrong: set `PARTIAL_LEADS=false`. Step 1 reverts to the session stash immediately, the scripts are already backward-compatible, and the partial rows already in the sheet stay readable.

**Only one live test, and only after step 0.** Everything else is covered by `npm test` against the
test database and the mock Apps Script.

---

## Decisions needed from the client / from you

| # | Decision | Recommendation |
|---|---|---|
| **1** | **The "Book An Appointment" pop-up (`partials/modals.ejs`, on every page) has its steps in the opposite order** — step 1 is Speciality + Doctor + Date, step 2 is Name + Phone. As it stands it can capture no partial. Reorder it so step 1 is Name + Mobile, or leave it out of this feature? | **Reorder it.** It is on every page, so leaving it out means the most-seen form captures nothing. The old Raipur site has the same reversed order, so the client may be used to it — worth showing them the change |
| **2** | **The doctor appointment pop-up (`partials/appointment-popup.ejs`) has the right field order but its "Next" never contacts the server.** Add a step-1 POST to it? | **Yes** — it is the same endpoint and the same JS, so it is a small change, and a doctor-page enquiry is a high-intent lead |
| **3** | **Fallback when the token is missing or expired:** new lead (recommended), or match the same phone within a window? | **New lead, never a phone match.** Shared and family phones make phone-matching a real risk of attaching one patient's details to another patient's record. Mitigated by a "possible duplicate" hint in the admin (§b.3) |
| **4** | **The consent notice:** show it (recommended wording in §j.3), or not? And plain line (recommended) or tick-box? | **Show it, as a plain grey line under Next, no tick-box.** Neither reference site has one, so this is new — and collection now happens at Next, which most visitors read as navigation. The hospital's counsel should approve the final wording, and the Hindi needs the client's reviewer |
| **5** | **The email policy:** one email at completion with a 30-minute partial grace (recommended), two emails, or partial only? And is 30 minutes the right grace? | **One email, 30-minute grace (option B, §f.2).** The Gmail account's ~100-recipients-a-day limit makes doubling the volume a real constraint. The grace goes in `crm/config/lead-priority.json` so it can be changed without a deploy |
| **6** | **The `lead_partial` dataLayer event:** push it on a confirmed Next (recommended), or add nothing? Needs the client's GTM person to confirm no existing trigger would catch it | **Push it**, with no personal data and no lead id, and only after the GTM check in §h.2 |
| **7** | **The unit sheet's current script is not in this repository.** Someone with access needs to copy its `Code.gs` so the change can be given as a diff rather than a replacement | Ask the unit sheet's owner for it. The drop-in in §e.2 works without it, but a diff is safer than a replacement on a script nobody here has read |
| **8** | **Ship behind a `PARTIAL_LEADS` kill switch** so step 1 can revert to today's behaviour with one environment variable and no redeploy? | **Yes.** It is about twenty lines and it turns a bad surprise on a live hospital site into a thirty-second fix |
| **9** | **Column O on the live sheet** — does it have a Status dropdown? (§l step 2) | A 30-second check in the sheet. If it does, either add `Partial – awaiting details` to it, or agree a value already in the list |

### Open question worth naming

Nobody outside the Neotia team can verify that `newtown.neotiahospital.com` really does save the
partial at step 1 — its step-1 POST is visible, but what the PHP does with it is not (§0.3). If the
client is relying on "it already works there" as the specification, it is worth asking **their**
developer what that endpoint stores and what reception sees today, because the answer may change
Decisions 1, 4 and 5. This plan does not depend on it.
