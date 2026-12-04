# Apps Script lead hub — set-up steps (no coding needed)

The website saves every lead to its own database first, then sends it to the Google Sheet
and the notification email through one small Google script ("the lead hub"). These steps
install that script on the existing sheet **"Neotia Raipur Website - Lead Sheet"** in the
**plandleadtest@gmail.com** account. Allow 15–20 minutes.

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

## 3. Run setupSheet once

1. Back in the **Editor** (< > icon), in the toolbar dropdown next to "Debug", choose the
   function **setupSheet**.
2. Click **Run**.
3. A permissions window appears the first time: click **Review permissions**, choose the
   plandleadtest account, click **Advanced → Go to … (unsafe)** (it is your own script),
   then **Allow**. It needs access to the spreadsheet and to send email as this account.
4. The run should end without errors. It checks the header row (21 columns), freezes and
   protects it, **clears every existing dropdown, date check and colour rule on the leads tab**,
   then applies them at the current positions — Status (**O**), Called? (**P**), Outcome (**Q**),
   Reminder 1-3 (**S-U**), Priority colours (**C**) — and creates two hidden tabs ("Fallback",
   "Email log"). Clearing first matters: those rules remember the cells they were put on, so after
   the Round 8 column change the old ones would sit on the wrong columns. Only the rules are
   cleared; **no lead data is touched**.
   **If the header row of the sheet doesn't match the expected 21 columns, the run stops and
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

## 5b. The sheet's columns (Round 8 — 21 columns)

| | | | | |
|---|---|---|---|---|
| **A** Timestamp (IST) | **F** Concern | **K** FBCLID | **P** Called? *(dropdown)* | **U** Reminder 3 *(date)* |
| **B** Lead ID | **G** Duration | **L** Landing Page | **Q** Outcome *(dropdown)* | |
| **C** Priority *(colours)* | **H** Preferred Doctor | **M** Referrer | **R** Notes | |
| **D** Name | **I** Form Location | **N** Device | **S** Reminder 1 *(date)* | |
| **E** Phone | **J** GCLID | **O** Status *(dropdown)* | **T** Reminder 2 *(date)* | |

The website fills **A-O**. **P-U** belong to the staff and the script never writes into them.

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

### When you must re-paste and redeploy

Re-pasting is only needed when `crm/apps-script/lead-hub.gs` itself changes. It changed in
**Round 8**, so this one is due:

| Step | Needed now? |
|---|---|
| Re-paste `lead-hub.gs` into the script editor and Save | **Yes** — the header row, the column count and the e-mail recipient handling all changed |
| Fix the sheet's header row to the 21 columns above | **Yes, and do it before running setupSheet** — see below |
| Run `setupSheet` again | **Yes** — it clears the old dropdowns and colours off the old columns and reapplies them to O, P, Q, S-U and C |
| Deploy → Manage deployments → Edit → New version → Deploy | **Yes** |
| Change anything in `.env` | **No** — the URL and the secret are unchanged |
| Change `crm/config/referrer-labels.json` later | **No script work at all** — that file is read by the website |

**Order matters.** Do it on the live sheet like this:

1. Make a copy of the sheet first (File → Make a copy), so the old rows are safe.
2. Edit row 1 so it reads exactly the 21 headers above, in that order. Delete the old **Source**,
   **Medium**, **Campaign**, **Term / Ad** and **Content** columns. Existing rows keep their data
   in whatever columns it currently sits in, so if you have real leads already, move the values
   across before deleting — or start a fresh tab and keep the old one as history.
3. Paste the new `lead-hub.gs`, Save.
4. Run **setupSheet**. It will stop and list the differences if row 1 is not exactly right.
5. Deploy → Manage deployments → Edit → New version → Deploy.

Until steps 1-5 are done the website keeps sending the new 15-column payload to a script that
expects the old 26, so **leads would land in the wrong columns** — do the whole sequence in one
sitting. Nothing is lost in the meantime: every lead is in PostgreSQL first, and the delivery
worker retries, so rows can be re-sent after the sheet is right.

## Notes

- The daily email limit on a personal Gmail account is about **100 recipients per day**, and
  every address on an email counts. The website shows the remaining quota on the admin
  dashboard and sends an alert when it drops below 20.
- The "Fallback" hidden tab only ever gets rows if the website's database is down at the
  moment a visitor submits a form; the website imports and clears them automatically when
  the database is back.
- The "Email log" hidden tab prevents a retried delivery from emailing twice. Leave both
  hidden tabs alone.
