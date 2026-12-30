# Client audit, 30 December 2026 — deploy notes (points 1–11)

Everything here is already in the repo and uncommitted. Nothing is committed, pushed or deployed.

## What has to run, and in what order

The Render **Pre-Deploy command is already right** and does not change:

```
npm run db:migrate && npm run content:migrate
```

Both exit non-zero on failure, so a broken migration aborts the deploy and the previous build keeps
serving. The server also applies pending content migrations at boot and exits rather than starting
if one fails, so there is no window where half the change is live.

### 1. SQL migration

| File | What it adds |
|---|---|
| `crm/db/migrations/008_lead_consent.sql` | `leads.leads.consent_given boolean NOT NULL DEFAULT false`, a comment on it, and a partial index on the rows where it is true |

`consent_at` and `consent_text` already existed from Round 6, so 008 adds only the one column.
It is `ADD COLUMN IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`, so it is safe to re-run.

Every existing lead gets `consent_given = false`, which is correct: no checkbox existed when those
leads were captured, and their `consent_text` already says so in words.

### 2. Content migrations

They run once each, in order, and are recorded in `content.content_migrations`.

| File | Point | What it changes |
|---|---|---|
| `002-about-book-links.js` | 1 | the About page's two `/book` buttons → `/book-an-appointment` |
| `003-callback-hours-wording.js` | 4 | the callback confirmation page's "within 15 minutes" |
| `004-speciality-titles-and-h1.js` | 5 | `seoTitle` and `content.h1` on Gynaecology, Maternity, Paediatrics |
| `005-maternity-blog-vs-page.js` | 6 | the maternity blog's title, H1 and one in-body link |
| `006-maternity-claim-wording.js` | 9 | three claims in the maternity opening |
| `007-lead-consent-checkbox.js` | 3 | turns the consent checkbox **on** and sets its labels and privacy link |

Every field-level write is guarded by `ctx.expect` against the value the live site was serving on
30 December 2026. **A mismatch warns and skips that one field; it does not fail the migration and
does not block the deploy** — which is what should happen, because a mismatch means the SEO team has
edited that field in the CMS since, and their edit wins. The warnings appear in the deploy log and
on the content version row, so read the log afterwards.

All six applied cleanly against the development database with **no warnings** on 30 December 2026.

### 3. After the deploy

```
npm run check:post-deploy -- --url https://raipur.neotiahospital.com
```

It now also checks, read-only and with GETs only: the `/book` 301, one Call button per page, the
consent checkbox on every page, no 15-minute promise, the OPD-hours line, the seven agreed titles
and H1s, `<lastmod>` on every sitemap URL, the three doctor-list URLs being in it, one
`<main id="main-content">` and one H1 per page, no skipped heading level, no meta keywords tag, and
the Hospital JSON-LD (one block, open 24/7, published doctors only, `@BNWCCC` unchanged).

**One existing check was reversed on purpose.** `post-deploy.js` used to require
`siteInfo.leadCapture.consentNoticeEnabled` to be **off**, because that switch controlled a silent
passive notice. It now drives the consent checkbox the client asked for, so the check requires it to
be **on**, with a label and a privacy URL.

## Nothing here touches

Google Sheets, the Apps Script files' deployed behaviour, the sheet column layout (A–P website,
Q–Z staff), the unit-sheet sync, Render settings, either GTM container, the `gtag()` shim, the
Google Ads conversion, `conversion.js`, the Meta Pixel, the site-verification tags, the canonical
tags, the Open Graph / Twitter tags, the partial-lead logic beyond adding consent to it, or the
homepage hero heading.

Consent is deliberately **not** added to the Google Sheet payload, the Apps Script columns or the
notification email. It lives in the database, on the admin lead page and in the CSV export.

## Rolling back

| What | How |
|---|---|
| the consent checkbox | turn it off at `/admin/settings` → "Appointment forms: patient consent". No deploy. |
| any content migration | `/admin/history` → restore the version before it. A restore writes a new version, so it can itself be undone. |
| migration 008 | nothing to roll back: a column with a default that no older code reads. |
| everything in code | the previous build. The changes are a redirect, a link, markup and CSS. |
