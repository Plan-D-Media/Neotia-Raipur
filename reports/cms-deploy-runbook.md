# CMS persistence — deploy runbook

**Phase 1, 21 December 2026.** How to put the content store live on Render, how to check it
worked, and how to undo it. Written to be followed by someone who did not build it.

Background: `reports/cms-audit-dec21.md` (finding `C1`), plan: `reports/cms-phase1-plan.md`.

---

## 1. What is changing, in one paragraph

Until now the website's content lived in `data/database.json` on Render's filesystem, which does
not survive a restart or a redeploy. Every edit the SEO team made in the CMS was discarded, often
within hours, with no error and no warning. After this deploy the content lives in PostgreSQL, in
`content.documents`. The app still holds the document in memory and still reads it synchronously,
so nothing about how pages render has changed — only where the document is loaded from and saved
to. Every save also writes a history row, and `/admin/history` can put any earlier version back.

---

## 2. Before you start

- [ ] Tell the team the **CMS freeze is still on**. Edits made between the database migration and
      the code deploy would be written to the old file store and lost.
- [ ] Take a copy of the current live content, so there is something to compare against:
      `npm run --silent content:export > before-deploy.json`
      (`--silent` matters: without it npm's banner lands in the file and it will not parse.)
- [ ] Confirm `DATABASE_URL` is set on the Render service and points at the PostgreSQL instance
      (the paid $6/month plan). Do not print its value.
- [ ] Confirm the service is on **1 instance** — see section 6.

---

## 3. Deploy, in order

The order matters: the SQL migrations are additive and safe to apply while the current code is
still running, so they go first. The code deploy is then the only moment anything changes.

**Step 1 — apply the SQL migrations.** Either run `npm run db:migrate` against the database, or
let the Pre-Deploy command do it in step 3. This creates the `content` schema:

| Migration | What it adds |
|---|---|
| `003_content_store.sql` | `content.documents`, `content.document_versions`, `content.content_migrations` |
| `004_document_version_summary.sql` | `document_versions.summary` — the plain-English history |
| `005_strip_records_from_history.sql` | removes records and credentials from any history row already written |
| `006_instances.sql` | `content.instances`, so a second instance can be detected |

All four are safe to apply before the code deploy: the running app does not read these tables.

**Step 2 — set the Render Pre-Deploy command.** It is currently `npm run db:migrate`. Change it to:

```
npm run db:migrate && npm run content:migrate
```

`db:migrate` applies the SQL above. `content:migrate` applies any pending content migrations from
`tools/content-migrations/` — the only supported way for a developer to change production content
now that the seed file is no longer read. Both exit non-zero on failure and Render aborts a deploy
whose Pre-Deploy command fails, so **a broken migration stops the deploy instead of starting a
broken site**. The server also applies pending content migrations at boot, before it accepts any
request, and exits rather than starting if one fails — belt and braces, since the Pre-Deploy
command is a dashboard setting that somebody could change.

**Step 3 — deploy the code.** On first boot against an empty `content.documents` the app seeds it
once from `data/database.seed.json` and says so loudly in the log. It never seeds again: from then
on the database is the content, and editing the seed file and redeploying changes nothing on the
live site.

**Step 4 — run the post-deploy checks.** `node tools/checks/post-deploy.js` (section 5).

---

## 4. If the content store is unreachable, the site does not start

This is deliberate. If the app cannot load the content document it **exits instead of starting**.
It does not fall back to the seed file, because a site quietly serving the repo's copy of the
content while the team believes they are looking at the live site is the failure this whole phase
exists to remove — and on Render a failed boot means the previous, working deploy stays up.

What you will see in the log, and what it means:

| Log line | Meaning | Do this |
|---|---|---|
| `content schema is missing: run npm run db:migrate` | step 1 was skipped | run the SQL migrations |
| `content load failed, not starting: <message>` | the database is unreachable, or a content migration threw | fix the cause; the previous deploy is still serving |
| `PostgreSQL had no document; seeded version 1 from data/database.seed.json` | first boot, expected **once** | nothing — but if you see it on a later boot, stop and investigate: the document has been lost |
| `Content store: file (data/database.json)` in production | `DATABASE_URL` is missing or `CONTENT_STORE=file` is set | content is NOT being persisted; fix the setting |

---

## 5. Post-deploy checks

Run `node tools/checks/post-deploy.js` against the live site. It checks, and prints a pass/fail
line for each:

1. the site answers and the store really is PostgreSQL, not the file;
2. a known page renders its expected SEO title, so content is being served from the document;
3. the document has a version and a history, and the history is not empty;
4. **no history row contains appointments, enquiries, admin accounts or a password hash**;
5. exactly one instance is heartbeating;
6. no content migration is pending;
7. a snapshot was taken in the last 48 hours (once the nightly schedule has run);
8. partial lead capture (Dec 2026): migration 007 applied, both Hospital Settings switches OFF,
   and with `--url` the partial-lead route mounted and guarded. See
   `reports/partial-lead-deploy-runbook.md`.

Then do this by hand, because it is the only check that proves the point of the whole phase:

- [ ] Change one SEO field in `/admin/pages`. Save.
- [ ] Restart the Render service.
- [ ] Open the page again. **The change must still be there.** If it is not, stop and roll back.
- [ ] Open `/admin/history`. The change should be listed, in plain English, with an IST timestamp.

---

## 6. One instance, and why it is not optional

The content document is loaded once at boot and held in memory; page rendering never queries the
database for content. With more than one instance:

- each instance holds **its own copy**, so a CMS edit appears on one and not the other, and
  reloading a page can flip between the old and new text at random;
- the second instance's saves are rejected by the version guard, so the SEO team is told
  "This page was changed by someone else" when nobody else is editing;
- a restore applies to one instance's view of the world.

So: **keep the Render service at 1 instance and leave autoscaling off.** This is a Render dashboard
setting and nothing in the code can enforce it. What the code does do is notice: each instance
heartbeats into `content.instances`, and a boot that finds another live instance prints a loud
block in the log beginning `WARNING: N instances of this app appear to be running`. Check for it
after any scaling change. Lifting this restriction means moving content reads out of memory, which
is not a small change — raise it as its own piece of work.

---

## 7. Rolling back

**The switch, no deploy needed.** Set `CONTENT_STORE=file` on the Render service and restart. The
app then uses `data/database.json` exactly as it did before Phase 1 — including losing edits on
restart, so this is a way to keep the site up while something is diagnosed, not a place to stay.
Remove the variable and restart to go back.

**Rolling back the code.** Redeploy the previous build. The `content` schema can stay: the old code
does not look at it, and leaving it means no data is lost if you roll forward again.

**Putting back content that was changed by mistake.** Use `/admin/history` — find the version,
click *Restore this version*, type `RESTORE`. It is a Super Admin action, it takes effect
immediately, and it writes a new version so it can itself be undone. A restore never rolls back
appointments, enquiries or admin accounts.

---

## 8. Backups

Two independent copies, plus Render's own database backups:

| Copy | Where | Retention |
|---|---|---|
| Every save | `content.document_versions` | kept indefinitely |
| Nightly snapshot | `SNAPSHOT_DIR`, default `data/snapshots/` | newest 14 (`SNAPSHOT_KEEP`) |
| Render's PostgreSQL backups | Render | per Render's plan |

The snapshot runs at **02:30 IST** (`SNAPSHOT_CRON`, scheduled in `Asia/Kolkata`, not UTC). Take
one by hand before a risky change with `npm run content:snapshot`; list them with
`npm run content:snapshot -- --list`.

**History rows and snapshots contain content keys only.** Appointments, enquiries and admin
accounts are never written to either — the same three keys a restore refuses to roll back. A
password hash or a patient's phone number has no business accumulating in dozens of history rows
and a nightly backup directory. `data/snapshots/` is git-ignored.

One caveat to be honest about: on Render the filesystem is ephemeral, so a snapshot written there
survives only until the next restart — the same weakness that put the content in PostgreSQL in the
first place. Either point `SNAPSHOT_DIR` at a mounted disk, or treat the snapshots as a
convenience for local work and rely on `content.document_versions` and Render's database backups
as the real protection. They are not a substitute for either.

---

## 9. Changing production content as a developer

The seed file is **bootstrap only**. Editing `data/database.seed.json` and deploying does not
change the live site. To change production content, write a content migration in
`tools/content-migrations/` — see its `README.md`. Each one:

- changes only the fields it names (never assign a whole array or object);
- runs exactly once, recorded in `content.content_migrations`;
- commits its document write, history row and ledger entry in one transaction;
- can use `ctx.expect(obj, field, expected)` to skip and warn instead of overwriting a field the
  team has edited since the migration was written.

Keep the seed file current anyway: it is what a fresh clone, a new environment and the test suites
start from.
