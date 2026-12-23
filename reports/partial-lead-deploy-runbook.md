# Partial lead capture: deploy runbook

**Checkpoint C, 23 December 2026.** How to put partial lead capture live, what to check after each
step, how to undo each step, and the one live test. Written to be followed by someone who did not
build it. The design and the decisions are in `reports/partial-lead-plan.md`; how deploys and
content migrations work since Phase 1 is in `reports/cms-deploy-runbook.md`.

What the visitor sees does not change. On the 2-step appointment forms, pressing **Next** now saves
the name and mobile as a lead straight away, silently, as on newtown.neotiahospital.com. Finishing
step 2 completes **that same lead**. Both Hospital Settings switches (the notice under Next and the
`lead_partial` GTM event) ship **OFF**. Google Ads and Meta conversions still fire only on
completion. Each lead gets one email: at completion, or after 30 minutes if it is still partial.

---

## 0. Before anything

- [ ] **Tell the client's team first:** reception, whoever reads the main lead sheet, and the unit
      team. Rows reading `New – form not completed` in column O will start to appear. They are real
      people who pressed Next and are worth calling. If the visitor finishes the form, the same row
      fills in and column O becomes `New`. Agree a quiet hour for the live test in §6.
- [ ] **Back up**, without printing any secret:
  - [ ] `npm run --silent content:export > before-partial-leads.json`
  - [ ] a `pg_dump` of the `leads` schema (Render dashboard → the database → Backups, or `pg_dump --schema=leads`)
  - [ ] in Google Sheets: **File → Make a copy** of the main lead sheet and of the unit sheet
  - [ ] in each Apps Script project, copy the current `Code.gs` into a text file kept outside the
        project. Do not paste it into a second `.gs` file: two `syncNewLeads` functions in one
        project conflict.
- [ ] Confirm the Render service is on **1 instance** with autoscaling off (`reports/cms-deploy-runbook.md` §6).

## 1. Order, at a glance

| # | Step | Visitor-facing change | Rollback |
|---|---|---|---|
| 1 | Website deploy, with `PARTIAL_LEADS=false` | none: Next behaves exactly as before | redeploy the previous build |
| 2 | Main sheet Apps Script: **new version of the existing deployment** | none: the new `sheet-update` action is not called yet | Manage deployments → pick the previous version |
| 3 | Unit sheet script | none | paste the saved old `Code.gs` back |
| 4 | Switch on: remove `PARTIAL_LEADS` (or set it to `true`) | Next now saves the lead | `PARTIAL_LEADS=false` |
| 5 | Post-deploy checks | — | — |
| 6 | The single live test, only after step 0 | — | `PARTIAL_LEADS=false` |

The website goes first because its database migration is additive and its code is
backward-compatible. It ships with the feature **switched off**, so no partial lead exists until
both sheet scripts can handle one. If it were switched on first, a completed partial would call a
`sheet-update` action that the old main-sheet script answers with "unknown action". That delivery
would keep retrying (1m, 2m, 5m, 15m, 1h, then every 6h) and turn `dead` after 10 attempts. The lead
itself is always safe in PostgreSQL, but there is no reason to go through that.

---

## 2. Step 1: website deploy (switched off)

1. On the Render service, add the environment variable **`PARTIAL_LEADS=false`** and save it
   **before** the deploy.
2. Check the Pre-Deploy command is still exactly `npm run db:migrate && npm run content:migrate`.
3. Deploy the branch. Pre-Deploy applies:
   - `crm/db/migrations/007_partial_leads.sql`: adds `stage`, `partial_at`, `completed_at`, the
     token hash and expiry to `leads.leads`, and `kind` to `leads.lead_deliveries` with the
     (lead, channel, kind) key. It is additive and safe to run twice, and every existing lead
     becomes `stage = 'complete'`, which it is.
   - `tools/content-migrations/001-lead-capture-settings.js`: adds the two Hospital Settings
     switches, both **off**, plus the default notice wording. The editor wins: it fills only
     missing values.

   If either migration fails, Render aborts the deploy and the previous build keeps serving.

**Check after step 1:**
- [ ] `npm run check:post-deploy -- --url https://<the live site>`. Every line must PASS, including
      the new *Partial lead capture* block: migration 007 applied, its columns present, content
      migration 001 applied, both switches OFF, `/api/form-token` answering with `no-store`, the
      step route refusing a token-less post with 403, and no consent notice under Next. The probe
      is an empty POST with no cookie and no fields, which the CSRF gate refuses before the handler
      runs, so it never creates a lead. The *homepage title* line no longer reports a false FAIL
      for `&amp;`.
- [ ] `/admin/settings` shows *Appointment forms: partial lead capture* with both boxes unticked.
- [ ] `/admin/appointments` loads; the *Form* filter (*All / Not completed / Completed*) is there.
- [ ] The Render log shows no `content load failed` and no `WARNING: N instances` block.

**Rollback:** redeploy the previous build. The new columns and settings can stay: the old code
ignores them, and nothing is lost if you roll forward again.

## 3. Step 2: main sheet Apps Script (new version, same URL)

**Never create a new deployment. Never run `setupSheet`.** A new deployment gets a new URL, which
would mean changing `.env` and restarting. `setupSheet` rewrites the header layout of the live
sheet, which has its own banner row, headers in row 2, and staff columns from Q onwards.

1. Open the main lead sheet → **Extensions → Apps Script**.
2. In `Code.gs`, select all and paste the current `crm/apps-script/lead-hub.gs`. **Save.**
   `FinalStatusQuery.gs` is not touched.
3. **Deploy → Manage deployments →** pencil (**Edit**) on the existing web-app deployment →
   Version: **New version** → **Deploy**.
4. Confirm the web-app URL shown is unchanged. No `.env` change, no restart.

What changed in the script: one new action, `sheet-update`. It finds the lead's row by Lead ID and
writes only Priority, Concern, Duration, Preferred Doctor and Preferred Booking Date. It changes
Status (column O) to `New` only while the cell still holds `New – form not completed`. It never
touches column Q onwards. If the row is missing, it appends the full row. The status list also
gains `New – form not completed`. `actionSheet` (today's append) is unchanged, so live behaviour is
unchanged until the website calls the new action.

**Check after step 2:**
- [ ] Apps Script → **Executions**: no new errors since the deploy.
- [ ] The next real lead from any form still appears in the main sheet as before (column O `New`).
- [ ] If the Render log shows a delivery failing with `Apps Script HTTP` or `unknown action`, stop.
      Step 4 has not been done, so no partial exists yet. Check you edited the existing deployment
      rather than creating a new one.

**Rollback:** Deploy → Manage deployments → Edit → Version: the **previous** version → Deploy.
The URL stays the same. Or paste the saved old `Code.gs` and deploy a new version.

## 4. Step 3: unit sheet script

Background and the exact diff: `reports/partial-lead-unit-sheet.md`.

1. **Try it on the copy first.** Open the copy of the unit sheet made in step 0 → Extensions →
   Apps Script. The copy has its own script, which reads the real main sheet and writes only into
   the copy. Paste `crm/apps-script/unit-sync.gs` into `Code.gs`, then put the live
   `SOURCE_SHEET_URL` back on line 1, copied from the old script before pasting. Save. Run
   `syncNewLeads` once by hand. Expected: nothing changes, because no partial lead exists yet. The
   new leads since the copy was made are appended as before.
2. Then do the same in the **live** unit sheet's project: copy line 1 aside, paste
   `crm/apps-script/unit-sync.gs`, put line 1 back, **Save**. Keep the existing time-driven
   trigger. The function is still called `syncNewLeads`, so the trigger needs no change.
3. `FinalStatusQueries.gs` is not touched.

**Check after step 3:**
- [ ] Apps Script → **Executions**: the next triggered run of `syncNewLeads` completes. If it fails
      with *Put the live SOURCE_SHEET_URL back on line 1*, line 1 still has the placeholder: fix it
      and save. That error means nothing was written.
- [ ] A new lead still arrives in the unit sheet as before, and the unit team's columns are as they
      left them.
- [ ] The hidden `SyncLog` tab still lists Lead IDs in column A. Column B stays blank until a
      partial lead arrives.

**Rollback:** paste the saved old `Code.gs` back (keeping line 1) and save. The old script reads only
`SyncLog` column A, so the new column B does it no harm.

## 5. Step 4: switch it on

1. On Render, **remove `PARTIAL_LEADS`**, or set it to `true`. Render restarts the service when the
   environment changes; no rebuild or code change is needed.
2. Run `npm run check:post-deploy -- --url https://<the live site>` again. Every line must still PASS.

The Hospital Settings switches stay **off**. The consent notice and the `lead_partial` event are
separate decisions for the hospital, and the post-deploy check FAILs if either is on, so turning
one on is never an accident.

**Rollback (the kill switch):** set **`PARTIAL_LEADS=false`** and let Render restart.
- Step 1 immediately goes back to the pre-December session stash, so Next saves nothing.
- Partial leads already saved stay in `/admin/appointments` and in the sheets, readable and
  callable.
- A tab opened before the switch that then finishes step 2 creates a complete lead as before.
- No database or script change is needed, and the scripts can stay: with no partials, their new
  code paths are idle.

The switch reverts how step 1 saves. It does **not** undo the reordered site-wide pop-up, which
asks for Patient Name + Phone at step 1 in both modes; with the switch off, those values travel in
the session to step 2 as before.

## 6. Step 5: the single live test

**Only after step 0, only in the agreed quiet hour, from a staff phone, with the team watching.**
This is the only time a form is submitted on the live site; everything else is covered by
`npm test`.

1. Open a speciality page, e.g. `/gynaecology`. Enter a real staff name and that phone's number.
   Press **Next**.
2. **Within a minute, check:**
   - [ ] the main sheet has a new row with column O = `New – form not completed`, the name in D and
         the phone in E, with F, G, H, P blank and Q onwards blank;
   - [ ] `/admin/appointments` shows the lead with the **Partial** badge, and its detail page opens with
         "The patient did not finish the form.";
   - [ ] **no email yet**;
   - [ ] no notice appeared under Next and, in GTM Preview, no `lead_partial`, no Google Ads
         conversion and no Meta `Lead`.
3. **Type a marker into column Q** of that row in the main sheet (e.g. `TEST`). Within one trigger
   run, check the unit sheet has the row, and type a marker into its first unit-team column as well.
4. **Leave the tab open for 20–25 minutes.** This proves the long-open tab path. Do not wait 30 or
   more: at 30 the partial email goes out first, which is correct behaviour but not what this test
   is checking. Then finish step 2 in **the same tab** and submit.
5. **Check:**
   - [ ] the **same row** in the main sheet (same row number, no second row) now has the speciality
         in F, the doctor in H, the date in P and column O = `New`, and the marker in Q is still there;
   - [ ] `/admin/appointments` shows **one** lead, completed, with both timestamps and an unchanged
         Lead ID;
   - [ ] **one** notification email, with the full details;
   - [ ] Google Ads shows **one** conversion and Meta **one** `Lead`, both at completion, not at Next;
   - [ ] after the unit sheet's next trigger run, the same Lead ID appears once there, with F, H, P
         and O filled in, and the unit team's marker untouched.
6. **Mark, don't delete.** In `/admin/appointments` set the test lead's status to `Spam` (or the
   agreed test label). Clear the two markers. Do not delete sheet rows: deleting shifts the rows
   below and the unit team's work with them.

If anything in steps 2–5 is wrong: set `PARTIAL_LEADS=false` (§5), note what you saw, and stop.

## 7. Afterwards

- Release after next: delete the `req.session.tempAppointment` fallback read in the step-2 route
  (`backend/server.js`), which exists only for tabs open across this deploy. Keep the
  `PARTIAL_LEADS=false` path itself.
- Check `/admin/leads/dead` a day after go-live. A sheet update row there (Delivery issues) means the main-sheet
  script was not updated (§3).
