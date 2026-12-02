# Appointments and leads: how they should be stored and delivered

Client minutes, 4 November: all appointment and enquiry data must be stored in a usable database; options discussed were an admin panel with roles, a CMS, a Google Sheet or email delivery. This is our recommendation.

## In one paragraph

Store every lead in a proper database (Supabase Postgres), keep the website's own admin as the place where staff work on leads (two roles: Super Admin and Moderator), and from day one also deliver every lead by email and into a Google Sheet so nothing waits on a login. Connect the client's CRM as soon as its details are shared. All of this runs through one pipeline that is already built; only the database swap and the roles are still to do.

## What is already in place (round 2)

Every appointment, enquiry and callback from any form on the site passes through one function (`lib/leads.js`) with four channels. Each channel is switched on by a setting in `.env` and skipped when it is not configured. One failing channel never blocks the others or the thank-you page; failures are logged.

| Channel | Status | Setting |
|---|---|---|
| Database (the website's JSON store today) | on | always |
| Email to the hospital's inbox(es) | ready, needs SMTP details | `LEAD_EMAIL_TO`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` |
| Google Sheet (a row per lead) | ready, needs a Sheet | `LEAD_SHEET_WEBHOOK_URL`, `LEAD_SHEET_SECRET` (script: `tools/lead-webhook.gs`) |
| CRM webhook | ready, needs the CRM details | `CRM_WEBHOOK_URL`, `CRM_API_KEY`, field map in `data/crm-field-map.json` |

On the review link (preview mode) nothing is stored, but email, Sheet and CRM still work if configured, so the Sheet can be tested there.

## Recommendation

1. **Database: Supabase Postgres.** A managed Postgres database with daily backups, row-level security, an audit trail and an export button. The website's store sits behind a small interface (save appointment, save enquiry), so the swap from the JSON file to Postgres is one adapter; the forms and the admin do not change. Patient data stays in one accountable place rather than in a file on a server.
2. **Admin with roles.** Keep the website's own admin as the working screen for leads, with two roles:
   - **Super Admin**: everything (content, doctors, campaigns, settings, leads, users).
   - **Moderator**: view and update leads only (status, notes, follow-up), no content or settings.
   Logins per person, not a shared account, so changes can be traced.
3. **Email plus Google Sheet from day one.** Email reaches the duty desk immediately; the Sheet gives the team a shared, filterable list they already know how to use, and a simple daily count. Both are already built and only need the addresses and the Sheet.
4. **CRM connection when the client is ready.** The pipeline already posts to a CRM webhook with a field map that can be pointed at any CRM (lead name, phone, speciality, doctor, date, source page). Once the client shares the CRM's endpoint and key, it is a settings change plus a field-mapping check.

Not recommended as the primary store: a Google Sheet alone (no access control per person, easy to edit by mistake, no audit trail) or email alone (nothing to filter or report on).

## What we need from the client

- **Lead email IDs**: one or more addresses that should receive every lead, and whether appointments and enquiries go to different inboxes.
- **SMTP details** for sending (host, port, user, password, from address), or permission to send through a transactional email service.
- **Google Sheet access emails**: who should own and who should view the Sheet.
- **CRM details**: product name, the inbound webhook or API endpoint, the API key, and the list of fields it expects.
- **Who gets which role** in the admin (names and emails for Super Admins and Moderators).

## Not built yet (on purpose)

The Supabase migration and the role system are not built in this round; the brief asked for the recommendation first. When approved, the work is: a Postgres adapter for the store interface, a one-time import of existing leads, per-user logins with the two roles, and the admin lead screens filtered by role.
