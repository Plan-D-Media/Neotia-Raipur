# Apps Script lead hub — set-up steps (no coding needed)

The website saves every lead to its own database first, then sends it to the Google Sheet
and the notification email through one small Google script ("the lead hub"). These steps
install that script on the existing sheet **"Neotia Raipur Website - Lead Sheet"** in the
**plandleadtest@gmail.com** account. Allow 15–20 minutes.

> ## ⚠ NEVER run `setupSheet` on the live main lead sheet
>
> The live main lead sheet does not use the standard layout below: it has a **title banner in
> row 1**, its **headers in row 2**, column **O labelled "Notes"**, and its **own ten staff columns**
> (Called?, Call Category, Final Query Status, … Call 4) with their own dropdowns, plus a second
> "unit" sheet that copies A-P by position. `setupSheet` expects headers in row 1 and the six
> standard staff columns. On the live sheet it stops at the banner today — but if it ever got past
> that check it would **clear every dropdown, date check and colour rule on the tab** and put the
> standard ones on the wrong columns. `setupSheet` is only for a **brand-new, empty copy** of the
> standard layout. For the live sheet, only ever re-paste the script and redeploy (section 6).

## 1. Open the script editor

1. Sign in to Google as **plandleadtest@gmail.com**.
2. Open the sheet **"Neotia Raipur Website - Lead Sheet"**.
3. In the menu, click **Extensions → Apps Script**. A new tab opens with a code editor.
4. Delete everything in the editor window (the `function myFunction() {}` stub, or the old
   webhook code if it is there).
5. Open the file `crm/apps-script/lead-hub.gs` from the website project, copy **all** of it,
   and paste it into the editor.
6. Click the floppy-disk **Save** icon (or Ctrl+S).

## 2. Set the Script Properties

1. In the left sidebar click the gear icon **Project Settings**.
2. Scroll down to **Script Properties** → **Add script property**. Add these five,
   one at a time (property names must match exactly):

   | Property | Value |
   |---|---|
   | `APPS_SCRIPT_SECRET` | A long random string — the SAME value that goes into the website's `.env` as `APPS_SCRIPT_SECRET`. Generate one (ask Plan D, or run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Never share it. |
   | `LEADS_TAB` | The name of the tab that holds the leads (leave blank or set the tab name, e.g. `Leads`). Blank = the first tab. |
   | `LEAD_EMAIL_TO` | **Test phase:** `teamplandmedia@gmail.com` only. **Live later:** `leads.raipur@neotiahealthcare.com,teamplandmedia@gmail.com` |
   | `ALERT_EMAIL_TO` | `teamplandmedia@gmail.com` (system alerts: failed deliveries, low email quota) |
   | `ADMIN_BASE_URL` | The website's address, e.g. `https://www.neotiabhagirathiraipur.com` (used by the "View lead in admin" button in the emails). Can be added later. |

3. Click **Save script properties**.

## 3. Run setupSheet once — NEW, EMPTY standard sheet only

**Skip this whole section for the live main lead sheet** (see the warning at the top).

1. Back in the **Editor** (< > icon), in the toolbar dropdown next to "Debug", choose the
   function **setupSheet**.
2. Click **Run**.
3. A permissions window appears the first time: click **Review permissions**, choose the
   plandleadtest account, click **Advanced → Go to … (unsafe)** (it is your own script),
   then **Allow**. It needs access to the spreadsheet and to send email as this account.
4. The run should end without errors. It checks the header row (22 columns), freezes and
   protects it, **clears every existing dropdown, date check and colour rule on the leads tab**,
   then applies them at the current positions — Status (**O**), Called? (**Q**), Outcome (**R**),
   Reminder 1-3 (**T-V**), Priority colours (**C**) — and creates two hidden tabs ("Fallback",
   "Email log"). Clearing first matters: those rules remember the cells they were put on, so after
   the Round 8 column change the old ones would sit on the wrong columns. Only the rules are
   cleared; **no lead data is touched**.
   **If the header row of the sheet doesn't match the expected 22 columns, the run stops and
   lists the differences — nothing is changed in that case.** Fix the headers (or ask Plan D)
   and run it again.

## 4. Deploy as a web app

1. Click the blue **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Fill in:
   - Description: `lead hub v1`
   - **Execute as: Me** (plandleadtest@gmail.com)
   - **Who has access: Anyone** — this is safe: every request must carry a valid signature
     computed with the secret; anything else is rejected.
4. Click **Deploy**, then **Copy** the Web app URL (it ends in `/exec`).

## 5. Connect the website

In the website's `.env` file set (names only shown here — paste the real values):

```
APPS_SCRIPT_URL=   <the web app URL you copied>
APPS_SCRIPT_SECRET=<the same secret you put in Script Properties>
```

Restart the website server. New leads now appear as rows in the sheet and as emails.

## 5b. The sheet's columns (Dec 2026 — 22 columns)

The script writes each new lead **by position**: it appends one row in the order below and never
reads the sheet's own header text. So what matters is the column *position*, not its label.

**Standard layout** (what `lead-hub.gs` and `setupSheet` describe):

| | | | | |
|---|---|---|---|---|
| **A** Timestamp (IST) | **F** Concern | **K** FBCLID | **P** Preferred Booking Date | **U** Reminder 2 *(date)* |
| **B** Lead ID | **G** Duration | **L** Landing Page | **Q** Called? *(dropdown)* | **V** Reminder 3 *(date)* |
| **C** Priority *(colours)* | **H** Preferred Doctor | **M** Referrer | **R** Outcome *(dropdown)* | |
| **D** Name | **I** Form Location | **N** Device | **S** Notes | |
| **E** Phone | **J** GCLID | **O** Status | **T** Reminder 1 *(date)* | |

The website fills **A-P**. **Q onwards** belong to the staff and the script never writes into them
on an existing row (a new row gets blanks there).

**Live main lead sheet** (banner in row 1, headers in row 2, data from row 3):

| Website columns, A-P | Staff columns, Q-Z |
|---|---|
| A Timestamp (IST), B Lead ID, C Priority, D Name, E Phone, F Concern, G Duration, H Preferred Doctor, I Form Location, J GCLID, K FBCLID, L Landing Page, M Referrer, N Device, O Notes *(receives the Status value "New")*, **P Preferred Booking Date** | Q Called?, R Call Category, S Final Query Status, T Final Appointment For Doctor, U Appointment Date, V Remarks, W How did you get to know us, X Call 2, Y Call 3, Z Call 4 |

**Preferred Booking Date** is the preferred date the visitor picked on a booking form (2-step
booking form, speciality-page form, appointment pop-up, doctor appointment pop-up), written like
`05 Dec 2026`. It is blank for callbacks, enquiries and the IVF booking band (which asks Morning /
Evening, not a date). The same date also appears in the notification email as "Preferred date".

`Final Query Status` is filled from `Call Category` by a second script file in the same project,
`crm/apps-script/final-status-query.gs` (an `onEdit` trigger that finds both columns by their
header text, so column moves do not affect it).

**Source, Medium, Campaign, Term / Ad and Content are no longer columns in the sheet.** Nothing is
lost: all five are still stored in full in the database and still shown on the lead page in the
admin. The sheet instead has one plain-English **Referrer** column:

| It says | When |
|---|---|
| Google Ads | a Google click id, or Google with a paid medium |
| Google – organic | an unpaid Google search |
| Bing – organic | an unpaid Bing search |
| Facebook / Instagram Ads | a Facebook click id, or Meta with a paid medium |
| Facebook / Instagram | Facebook or Instagram, unpaid |
| ChatGPT / Perplexity / Gemini | the visitor arrived from that assistant |
| Direct | typed the address or used a bookmark |
| *a domain*, e.g. `practo.com` | any other referring site |

The wording and the rules are in `crm/config/referrer-labels.json` — Plan D can change a label there
without touching any code or re-pasting the script.

## 6. After ANY code change later

Do **not** create a new deployment (that would change the URL). Instead:

1. Open the script, select all, and paste in the current `crm/apps-script/lead-hub.gs`. **Save.**
2. **Deploy → Manage deployments**.
3. Click the pencil **Edit** on the existing deployment.
4. Under "Version" choose **New version**, then **Deploy**.

The URL stays the same, so the website keeps working without any `.env` change.

**The live sheet's project has two script files:** `Code.gs` (= `crm/apps-script/lead-hub.gs`)
and `FinalStatusQuery.gs` (= `crm/apps-script/final-status-query.gs`). Paste each into its own
file. `FinalStatusQuery.gs` is a simple trigger: Save is enough, it needs no redeploy.

### Dec 2026: adding "Preferred Booking Date" as column P (live sheet)

The new column goes **after** the website columns, so A-O never move: the unit sheet's sync by
position keeps working, the old script keeps writing A-O correctly, and no lead ever lands in the
wrong column at any step. **Do not run setupSheet at any point.**

1. **Back up.** File → Make a copy of the main lead sheet.
2. **Deploy the website change first.** It sends the extra "Preferred Booking Date" value; the old
   script simply ignores it, so the sheet keeps getting exactly A-O.
3. **Insert the column** (a quiet hour is best): right-click column **P** → *Insert 1 column left*,
   type `Preferred Booking Date` in **P2**. The staff columns move to Q-Z with their dropdowns.
   Extend the protected range **A-O to A-P** (Data → Protect sheets and ranges): a protected range
   does not grow to take in a column inserted at its edge. Format P as a date (`dd mmm yyyy`).
4. **Update the script.** In `Code.gs`, replace the `HEADERS` list and the `WEBSITE_COLUMNS` line with
   the ones in the current `crm/apps-script/lead-hub.gs` (`'Preferred Booking Date'` after `'Status'`;
   `WEBSITE_COLUMNS = 16`) and add the `['Preferred date', d.preferredDate]` email row — or paste the
   whole file. Save. In `FinalStatusQuery.gs`, paste `crm/apps-script/final-status-query.gs`
   (fixes "Looking for other doctors"). Save.
5. **Redeploy** the existing deployment: Deploy → Manage deployments → Edit → New version → Deploy.
   Never "New deployment" — that changes the URL.
6. **Check** with one real booking that has a date: A-O as before, the date in P, Q onwards blank,
   and the email shows "Preferred date".
7. **Unit sheet:** nothing to do — its A-O sync is still correct. Add P there later only if wanted.

### Round 8 (history — do not repeat on the live sheet)

Round 8 cut the sheet from 26 to 21 columns (Source, Medium, Campaign, Term / Ad and Content
removed, Referrer added); at that time the header row was rewritten and `setupSheet` re-run on the
then-standard sheet. The live sheet has since been given its own banner and staff columns, so
that procedure no longer applies.

| Step | Needed for a script change? |
|---|---|
| Re-paste the changed `.gs` file(s) into the script editor and Save | **Yes** |
| Deploy → Manage deployments → Edit → New version → Deploy | **Yes** (for `Code.gs`) |
| Run `setupSheet` | **Never on the live sheet** |
| Change anything in `.env` | **No** — the URL and the secret are unchanged |
| Change `crm/config/referrer-labels.json` later | **No script work at all** — that file is read by the website |

Nothing is lost while the sheet and script are out of step: every lead is in PostgreSQL first,
and the delivery worker retries, so rows can be re-sent after the sheet is right.

## Notes

- The daily email limit on a personal Gmail account is about **100 recipients per day**, and
  every address on an email counts. The website shows the remaining quota on the admin
  dashboard and sends an alert when it drops below 20.
- The "Fallback" hidden tab only ever gets rows if the website's database is down at the
  moment a visitor submits a form; the website imports and clears them automatically when
  the database is back.
- The "Email log" hidden tab prevents a retried delivery from emailing twice. Leave both
  hidden tabs alone.
