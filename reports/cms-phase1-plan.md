# CMS Phase 1 — implementation plan: content persistence

**Date:** 21 December 2026
**Scope:** make every CMS edit (content, SEO fields, settings, admin account) survive a Render restart or redeploy, using the PostgreSQL instance already provisioned for leads. Fix the three bugs that block the SEO team from using the one good screen.
**Out of scope (Phase 2):** uploaded images. This phase adds **no new dependency on the container's local disk**; it removes one.
**Status:** plan only. No file in the project has been changed by this document except this file.

Finding IDs (`C1`, `H1`, `H5`…) refer to `reports/cms-audit-dec21.md`.

---

## 0. The shape of the problem, in one paragraph

`backend/database.js` is a **singleton created synchronously at require time** (`module.exports = new Database()`, line 952) whose constructor calls `init()`, which reads `data/database.json` with `fs.readFileSync`. All content is one in-memory object, `this.data`. There are **47 distinct synchronous accessor methods** called from `backend/server.js` and the EJS views, and **35 internal `this.save()` calls**. PostgreSQL through `pg` is asynchronous. The entire design of this phase follows from that one mismatch: we change **where the document is loaded from and saved to**, and we change nothing about how it is read during a request.

Measured document size: **333 KB** compact (`JSON.stringify`), 465 KB pretty-printed. Fifteen top-level keys: `doctors, departments, blogs, faqs, appointments, enquiries, siteInfo, pages, categories, admins, campaigns, awards, careJourney, homeSlides, sharedBlocks`.

---

## 1. Storage design

### 1.1 Decision: one JSONB document, not normalised tables

**Recommendation: a single row holding the same object `database.js` already manages.**

| | One JSONB document | Normalised tables (`pages`, `doctors`, `departments`…) |
|---|---|---|
| Code change | `init()` and `save()` only. The other 47 methods and every call site are untouched. | Every accessor becomes `async`; ~200 call sites in `server.js` and the views must be awaited; every EJS template that calls a `db.*` method must be restructured. |
| Risk | Contained to two functions, both covered by new tests. | Touches every route and template on the site at once. |
| Per-request cost | **Zero queries.** Reads come from memory exactly as today. | One or more queries per page render, or a cache layer that reintroduces the same in-memory document anyway. |
| Query power | Poor — you cannot `SELECT … WHERE seo_title IS NULL` without JSONB gymnastics. | Good. |
| Write granularity | Whole document per save (333 KB). | Per row. |
| Honest verdict | Right for this codebase, this size and this phase. | Right destination eventually, wrong change to make this week. |

The document is 333 KB against a 1 GB JSONB limit — three orders of magnitude of headroom. Nobody queries content by SQL today; the search index is built in `backend/lib/search/index.js` from the in-memory object and rebuilds when `db.getVersion()` changes. Normalisation buys query power this application does not use, at the cost of rewriting it.

**Upgrade path, recorded now so it is not a surprise later:** the `key` column exists so the single `'site'` document can be split into `'pages'`, `'doctors'`, `'departments'`… per key later, which narrows write conflicts without changing the read model. Do that if and when two editors genuinely collide, not before.

### 1.2 The migration file

New SQL migration, applied by the **existing** runner (`crm/db/migrate.js`, which is generic: it reads `crm/db/migrations/*.sql` in filename order, each in a transaction, recorded in `leads.schema_migrations`, guarded by `pg_advisory_lock(728391)` so two deploys cannot race).

`crm/db/migrations/003_content_store.sql`

```sql
-- Phase 1: site content moves out of data/database.json into PostgreSQL.
-- Additive only: creates a new schema and three tables. Running it against a live
-- database changes nothing that exists, and old application code ignores it entirely,
-- so it is safe to apply BEFORE the new code is deployed.

CREATE SCHEMA IF NOT EXISTS content;

-- The live document. One row, key = 'site'.
CREATE TABLE IF NOT EXISTS content.documents (
    key         text PRIMARY KEY,
    doc         jsonb  NOT NULL,
    version     bigint NOT NULL DEFAULT 1,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    updated_by  text NOT NULL DEFAULT ''
);

-- Every version ever saved, for history and one-click restore.
CREATE TABLE IF NOT EXISTS content.document_versions (
    id          bigserial PRIMARY KEY,
    key         text   NOT NULL,
    version     bigint NOT NULL,
    doc         jsonb  NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    updated_by  text NOT NULL DEFAULT '',
    note        text NOT NULL DEFAULT '',
    changed     text[] NOT NULL DEFAULT '{}',   -- top-level keys this save touched
    UNIQUE (key, version)
);
CREATE INDEX IF NOT EXISTS document_versions_key_version_idx
    ON content.document_versions (key, version DESC);

-- Ledger for developer CONTENT migrations (section 2). Separate from
-- leads.schema_migrations, which tracks STRUCTURE migrations: different thing,
-- different lifecycle.
CREATE TABLE IF NOT EXISTS content.content_migrations (
    name        text PRIMARY KEY,
    applied_at  timestamptz NOT NULL DEFAULT now(),
    applied_by  text NOT NULL DEFAULT '',
    summary     text NOT NULL DEFAULT ''
);
```

**Naming wart, flagged honestly:** this file lives under `crm/db/migrations/` because that is where the only migration runner is, even though site content is not CRM. `CLAUDE.md` describes `crm/` as "the whole lead system". The alternatives are to duplicate the runner (worse) or move `crm/db/` up to a shared `db/` (a restructure that does not belong in this phase). **Recommendation: accept the wart now, add a comment at the top of the file, and note the move as a Phase 4 tidy.** See decision D4.

### 1.3 How the app reads it

`backend/database.js` gains an async loader and keeps every existing synchronous reader.

```js
// Phase 1: content comes from PostgreSQL when DATABASE_URL is set, otherwise from the file.
const STORE = process.env.CONTENT_STORE || (leadDb.isConfigured() ? 'postgres' : 'file');

async load() {
    if (STORE !== 'postgres') return;            // file path already loaded by init()
    const { rows } = await leadDb.query(
        'SELECT doc, version FROM content.documents WHERE key = $1', ['site']);
    if (rows.length) {
        this.data = rows[0].doc;
        this.dbVersion = Number(rows[0].version);
        console.log(`[Database] Content loaded from PostgreSQL (version ${this.dbVersion}).`);
    } else {
        // First run only: promote the seed into the database, once, loudly.
        console.warn('[Database] No content row found: seeding content.documents from data/database.seed.json');
        await this.flush({ note: 'initial seed', by: 'bootstrap' });
    }
    this.ensureAdmin();
    this.initPages();
    this.initCategories();
    await this.flushIfDirty();
}
```

`load()` is awaited **once, at boot, before `app.listen()`**. `backend/server.js:2188` currently calls `app.listen` at module top level; it becomes:

```js
if (!process.env.VERCEL) {
    db.load()
      .then(() => startListening())
      .catch(err => { console.error('[Database] content load failed:', err.message); process.exit(1); });
}
```

**Failing closed is deliberate.** If the content store is unreachable at boot the process must not start and serve the seed as if it were live content — that is exactly the silent-data-substitution problem this phase exists to end. Render will retry the deploy, and the previous deploy stays live in the meantime.

Everything after boot reads `this.data` from memory, synchronously, unchanged. **No request makes a content query.**

### 1.4 How the app writes it

`save()` keeps its synchronous signature — all 35 internal callers stay as they are. It mutates memory, marks the document dirty, and schedules a serialised flush:

```js
save() {
    this.version = (this.version || 0) + 1;      // in-memory counter the search index watches
    if (PREVIEW_MODE) return;
    if (STORE === 'file') { fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf8'); return; }
    this.dirty = true;
    this.pending = (this.pending || Promise.resolve())
        .then(() => this.flush())
        .catch(e => console.error('[Database] content flush failed:', e.message));
}

/** Resolves when every queued write has committed. */
flush() { return this.pending || Promise.resolve(); }
```

The actual write is a single optimistic-concurrency statement:

```sql
UPDATE content.documents
   SET doc = $1, version = version + 1, updated_at = now(), updated_by = $2
 WHERE key = 'site' AND version = $3
RETURNING version;
```

plus an insert into `content.document_versions`, **both inside one transaction** (`leadDb.tx()`, which already exists).

If the `UPDATE` returns 0 rows another process wrote first. At one Render instance this never fires. When it does, the correct behaviour is **not** last-write-wins on a whole document — that would silently discard the other editor's work. Instead: reload from the database, log it, and surface "someone else changed this page while you were editing; reload and reapply your change". See decision D2.

### 1.5 Making a confirmed save actually durable

A fire-and-forget flush means an edit saved at 10:00:00.0 and a container restart at 10:00:00.1 can still be lost — a small window, but it is the exact failure this phase exists to remove, so it should not be reintroduced.

**Recommendation:** the ~25 admin write routes `await db.flush()` before they redirect, so the browser is only sent to the "Saved" page once the write has committed. In practice this is one line added to a small shared helper the routes already funnel through (every admin write ends in `res.redirect(...)`), plus `await db.flush()` in the `SIGTERM` handler at `server.js:2203` alongside `deliveryWorker.stop()`.

Cost: one database round trip (single-digit milliseconds on the same Render region) added to an admin save. Benefit: "Saved" means saved.

---

## 2. Developer content changes vs CMS changes — the big question

### 2.1 What changes, in plain words

**Today:** a developer edits `data/database.seed.json`, commits it, deploys. Render starts a fresh container, finds no `data/database.json`, and builds one from the seed. The seed therefore *is* production content, and it overwrites everything on every deploy — including anything the SEO team typed.

**After this phase:** the database is the content. `data/database.seed.json` is demoted to **bootstrap only** — it is read on the very first boot against an empty `content.documents` table, and never again. A deploy no longer touches content at all.

That leaves a gap the team must consciously fill: *how does a developer's content change reach production now?* If the answer were "edit the seed", nothing would have improved — it would just be ignored instead of destructive.

### 2.2 The mechanism: versioned content migrations

A content migration is a small JavaScript file that **changes only the fields it means to change** and runs **exactly once**, ever.

```
tools/content-migrations/
  001-add-speciality-hero-images.js
  002-fix-ivf-seo-title.js
  003-...
```

Each file:

```js
module.exports = {
    summary: 'Set the hero image on the four live speciality pages',
    up(doc, ctx) {
        for (const slug of ['gynaecology', 'maternity-and-obstetrics']) {
            const dept = doc.departments.find(d => d.slug === slug);
            if (!dept) { ctx.warn(`no department ${slug}, skipped`); continue; }
            dept.heroImage = `/img/${slug}-hero.webp`;
            dept.heroImageWidth = 620;
            dept.heroImageHeight = 538;
        }
    }
};
```

A runner — `tools/content-migrations/run.js`, exposed as `npm run content:migrate` — loads the document, applies every file not already in `content.content_migrations`, in filename order, inside one transaction per file, records the name, and writes one new version with the note `content migration 001-add-speciality-hero-images`.

It runs **automatically at boot**, after `db.load()` and before `app.listen()`, so a deploy carries its content change with it and the person deploying does not have to remember a manual step. It is a no-op on every subsequent boot because the ledger says so.

### 2.3 Why a deploy can no longer overwrite CMS edits

Three independent reasons, all of which must hold:

1. **The seed is not read.** A document row exists, so the seed branch in `load()` never runs again.
2. **Migrations are field-level.** `dept.heroImage = …` writes one key. A `seoTitle` the SEO team changed in the same object is untouched, because nothing assigns the object.
3. **Migrations run once.** The ledger prevents a redeploy from reapplying a migration over a later CMS edit. This is the one that matters most: without it, migration 001 would reassert its value every boot and silently undo human edits forever.

### 2.4 The rules for writing one (this is the discipline change)

These go in `CLAUDE.md` and as a header comment in `tools/content-migrations/README.md`:

1. **Change fields, never containers.** `dept.seoTitle = '…'` — yes. `doc.departments = [...]` — never. Replacing an array or object destroys every edit inside it.
2. **Decide explicitly whether the developer or the editor wins.** Two forms, pick one and say which in `summary`:
   - *Developer wins:* `dept.heroImage = '/img/x.webp'` — use for things the CMS cannot edit anyway (hero images today, structural fields).
   - *Editor wins:* `if (!dept.seoTitle) dept.seoTitle = '…'` — use for anything the SEO team can reach. Fills gaps, never overwrites.
3. **For a risky overwrite, assert first.** `ctx.expect(dept, 'seoTitle', 'Old value')` — if the stored value is not what the developer was looking at when they wrote the migration, it has been edited since: **skip that field and log a warning** rather than clobber it. The migration still completes; the warning appears in the deploy log and in the version note.
4. **Never touch `admins`, `appointments` or `enquiries`.** Accounts are managed by `ensureAdmin()`; leads live in `leads.*`.
5. **One intent per file.** Easier to read in history, easier to skip if it misfires.
6. **Keep updating the seed too** — but for local development and fresh environments only. A line in `CLAUDE.md` and a note beside the seed must say: *production reads this only on first run; to change production content, write a content migration.*

### 2.5 The alternative I am rejecting, and why

**"Diff the seed against the database on deploy and apply only what changed."** It sounds cheaper and needs no new files. It is wrong, because a difference between seed and database has two indistinguishable causes: a developer deliberately changed the seed, or the SEO team changed the database and the seed is simply stale. A diff cannot tell intent from staleness, so it would either overwrite CMS edits (treating staleness as intent) or ignore real developer changes. Explicit migrations make intent explicit. This is the same reason database schemas use migrations rather than "diff the model against the table".

---

## 3. First switch-over — not losing what is already typed

### 3.1 The trap, stated first

**Deploying anything restarts the container and destroys the live `data/database.json`.** So an admin "Export" endpoint cannot be used to rescue today's data: shipping the endpoint is itself the deploy that erases what you wanted to export.

**Therefore the capture must happen through the Render Shell, before any deploy in this phase.** This is step 1 of everything, and it is the only step with a deadline.

### 3.2 Step 1 — capture, via Render Shell (no deploy)

In the Render dashboard → the web service → **Shell**:

```sh
# confirm there is something to rescue and when it was last written
ls -l data/database.json
node -e "const d=require('./data/database.json');console.log('pages',d.pages.length,'doctors',d.doctors.length,'depts',d.departments.length);console.log('last page edit',d.pages.map(p=>p.lastModified).filter(Boolean).sort().pop());"
```

If `lastModified` on any page is later than the last deploy, the SEO team has typed something that is not in the seed. To get the file out, with no third-party service involved (client content must not be pasted to an external paste site):

```sh
# print it in chunks small enough for the Shell to render, and copy from the terminal
split -b 100000 data/database.json /tmp/chunk- && for f in /tmp/chunk-*; do echo "=== $f ==="; cat "$f"; done
```

Save the reassembled file locally as `reports/switchover/live-database-<date>.json`. **Verify it parses** (`node -e "JSON.parse(require('fs').readFileSync('…','utf8'))"`) before trusting it.

If the Shell is unavailable or the copy is unreliable, the fallback is honest and acceptable: accept the loss, tell the SEO team which edits are gone, and switch over from the seed. Know which one you are doing; do not find out afterwards.

### 3.3 Step 2 — merge with the current seed, with a human looking at it

The captured file is *the seed as it was when that container last booted, plus CMS edits*. If developers have changed the seed since, those changes are in the seed and not in the capture. So neither file is simply correct.

`tools/switchover/merge-live.js` (new, run locally, writes nothing until told to):

1. Load the captured live file and `data/database.seed.json`.
2. Walk both to a flat list of leaf paths. Classify every difference:
   - **in live only / changed in live, `lastModified` present** → almost certainly a CMS edit → **take live**.
   - **changed in seed, live still holding the previous seed value** → a developer change the live container never saw → **take seed**.
   - **changed in both** → genuine conflict → **list it and stop**; a person decides.
3. Force `appointments: []`, `enquiries: []` (leads are in `leads.*`), and drop `admins` (recreated by `ensureAdmin()`; see section 4.5 on the argon2 hash).
4. Write `reports/switchover/merge-diff.md` — every difference, its classification and the chosen value — and `reports/switchover/merged-document.json`.
5. Only with `--apply` does it `INSERT INTO content.documents` as version 1, with `updated_by = 'switchover'`.

**The diff report is reviewed by a person before `--apply`.** For a 333 KB document with perhaps a few dozen differences this is twenty minutes of reading, and it is the only point in this plan where content can be silently lost.

### 3.4 Step 3 — the export endpoint, for next time

Once the switch-over is done, add `GET /admin/export.json` (Super Admin only, `Cache-Control: no-store`, `Content-Disposition: attachment`) that streams the current document. It is read-only, adds no write path, and gives the client a self-service backup they can take before any risky edit. It also becomes the daily-export mechanism in section 4.4.

---

## 4. Safety

### 4.1 Version history — who changed what, when

Every `flush()` inserts into `content.document_versions`:

| Column | Filled from |
|---|---|
| `version` | the new value returned by the `UPDATE` |
| `doc` | the full document as saved |
| `updated_by` | `req.session.adminUser.name`, threaded into `save()` via a per-request value (see below) |
| `note` | the route's own description — "Updated via page editor", "Published", "content migration 001-…" |
| `changed` | top-level keys whose `JSON.stringify` differs from the previous version — computed in `flush()`, cheap, and makes the history list readable at a glance |

**Threading the author through:** `save()` is called from deep inside `database.js` methods that know nothing about the request. Rather than change 35 signatures, set `db.actor = { name, note }` at the start of each admin write route (one line in the same shared helper as `await db.flush()`), and have `flush()` read and clear it. Single-threaded Node with one write at a time makes this safe; a comment must say so, because it is the kind of shortcut that looks wrong without the reason.

### 4.2 Storage arithmetic, so nobody is surprised

333 KB per version, TOAST-compressed by Postgres to roughly 60–100 KB. At a realistic 50 saves a week that is **3–5 MB/week**. Render's smallest paid Postgres is 10 GB; the free tier is 1 GB. Even uncompressed and unpruned, a year of heavy editing is comfortably inside the free tier — but unpruned growth is still untidy.

**Retention:** keep every version for 90 days, plus the first version of each day forever. A weekly prune in the existing `node-cron` scheduler (`crm/pipeline/delivery-worker.js` already runs one) does it in one `DELETE`. Full documents rather than JSON-Patch diffs: restore becomes a single statement, and the storage saving from diffs is not worth the replay complexity at this size.

### 4.3 One-click restore

- `GET /admin/history` — a table of versions for `key = 'site'`: when, who, what changed (`changed` array as badges), the note, and a **Restore** button. Super Admin only.
- `POST /admin/history/restore/:version` — loads that version's `doc`, writes it as a **new** version (note: `restored version N`), reloads `this.data` from it, and rebuilds the search index. **History is never deleted by a restore**, so restoring the wrong version is itself undoable.
- Also `GET /admin/history/:version.json` to download any version, and a diff view against the current one if it is cheap to add.

This supersedes the 20-deep per-page `revisions` array in `savePage()` (`database.js:712-724`), which only ever covered `pages[]` and six of its fields. **Keep that array in place** for this phase — it is in the data and the page editor renders it — and note it as redundant once history is live.

### 4.4 Daily backup

Three independent layers, which is the right number:

1. **Render's automatic PostgreSQL backups** — daily, 7 days retention on Starter. Already covers leads; now covers content too, at no extra cost or effort. Confirm the retention on the current plan (decision D5).
2. **`pg_dump` per `reports/database.md`, "Nightly backup on the future production server"** — the documented procedure already exists; this phase just adds the `content` schema to what it captures (it is a whole-database dump, so nothing changes).
3. **A nightly content export** — the `node-cron` scheduler writes the export payload to `content.document_versions` with note `nightly snapshot` (and, from Phase 2, to the object store). Cheap insurance that survives even a bad migration of the `documents` table.

### 4.5 Rolling the whole thing back

Four levers, in increasing order of severity:

1. **`CONTENT_STORE=file`** — an environment variable on Render. `database.js` behaves exactly as it does today: file read, file write, seed fallback. No code deploy, no migration reversal. This is the panic button, and it is the reason the `STORE` branch exists in section 1.3 rather than a hard switch.
2. **Roll back the Render deploy** — one click to the previous image. The `content` schema is additive, so the old code simply ignores it.
3. **Restore a version** — section 4.3, for "the content is wrong" rather than "the code is wrong".
4. **`pg_restore`** — "Restore (pg_restore)" in `reports/database.md`, for the worst case.

**`M1` resolves itself here:** once the document persists, the argon2id hash written on first login (`backend/lib/admin-auth.js:56-62`) survives, and production stops silently storing `sha256(password + PASSWORD_SALT)` on every boot. Verify once after deploy that the admin row has `argon2Hash` and no `passwordHash`.

---

## 5. Local development and tests

### 5.1 No `DATABASE_URL`, no problem

`crm/db/client.js` already has exactly the right pattern (`isConfigured()`), and the site is designed to run without a database — forms fall back to preview behaviour. Content keeps the same contract:

- **`DATABASE_URL` unset** → `STORE` is `'file'` → `init()` reads `data/database.json`, `save()` writes it, the seed creates it on a fresh clone. **A fresh clone still works with zero setup**, which matters for a project whose `CLAUDE.md` promises `npm start` and nothing else.
- **`DATABASE_URL` set** → `STORE` is `'postgres'`.
- **`CONTENT_STORE` set** → overrides both, either way.

One console line at boot states which store is in use. Ambiguity here is how people lose an afternoon.

### 5.2 Local development

- `npm run content:seed` — load `data/database.seed.json` into the local `content.documents`. Refuses to overwrite an existing row without `--force`, so it cannot casually destroy local edits.
- `npm run content:migrate` — apply pending content migrations against `DATABASE_URL`.
- `npm run content:export > backup.json` — the same payload as the admin endpoint, from the CLI.
- Hand-editing JSON stays possible for the file store; the existing `CLAUDE.md` rule (stop the server first) still applies to it.

### 5.3 Tests

`tests/helpers/test-harness.js` already does the right thing for leads in `migrateAndWipeTestDb()`: migrate `TEST_DATABASE_URL`, then truncate. Extend it:

```js
await db.query('TRUNCATE content.documents, content.document_versions, content.content_migrations');
await seedContentDocument(db);   // from data/database.seed.json, version 1
```

so every suite starts from known content, exactly as it does for leads today.

**This removes a long-standing annoyance.** `test:cms`, `test:booking` and `test:leads` currently write to `data/database.json`, which is why `CLAUDE.md` tells you to copy it first and why every full test run has to back it up and restore it byte-for-byte. Once CMS writes go to the test database, `test:cms` stops touching the working copy at all.

**Keep one suite on the file path** — run it with `DATABASE_URL` unset — so the fallback does not quietly rot. Without that, the zero-setup promise in section 5.1 breaks the first time someone refactors `init()`.

---

## 6. The three blocking bugs

All three ship in this phase, because the point of persistence is that the SEO team can save — and today they cannot.

### 6a. `C2` — Publish/Unpublish wipes a page's SEO

**Cause.** `frontend/views/admin/pages.ejs:424-440` posts only `id` and `status` to `/admin/pages/save`. The route (`backend/server.js:1947-1986`) builds a 20-key object from `req.body`, so eighteen of those keys are `undefined`. `savePage()` then does `{ ...page, ...pageData }` (`database.js:727-735`), and an explicit `undefined` property **wins over the stored value** in a spread. Verified in the audit by executing the real code path: page 3 lost `seoTitle`, `metaDescription`, `canonicalUrl`, `indexing`, `title`, `slug` and `content`.

**Fix — both halves, because either alone leaves a sharp edge.**

1. **In `savePage()`, never let `undefined` overwrite.** Immediately before the merge:
   ```js
   const given = Object.fromEntries(Object.entries(pageData).filter(([, v]) => v !== undefined));
   this.data.pages[idx] = { ...page, ...given, id: page.id, /* … */ };
   ```
   `''` is deliberately **kept** — clearing a field in the editor must still clear it. Only "the form did not mention this field" is ignored. This also protects every other partial post, now and in future.
2. **Give the toggle its own narrow route.** `POST /admin/pages/status/:id` sets `status` and nothing else, and the two forms in `pages.ejs` point at it. The history note becomes "Published" / "Unpublished" rather than "Updated via page editor", which is also what the SEO team wants to see in section 4.3.

### 6b. `H1` — the canonical field cannot be submitted

**Cause.** `frontend/views/admin/page-editor.ejs:242` is `<input type="url">`, every stored value is a path (`/experience`), and browser constraint validation refuses the submit. The SEO team cannot save **any** Website Page edit, including the homepage title and description.

**Fix.**

- Client: `type="text"`, with `pattern="^(/[^\s]*|https?://[^\s]+)?$"` and a `title` explaining it, so the browser still catches obvious junk. Keep the existing `oninput="updateSeoPreview()"`.
- Server: validate in the save route with `zod`, which is already a dependency (`crm/pipeline/validate.js` uses it). Accept empty, a root-relative path, or an absolute `http(s)` URL; reject anything else with a visible message rather than storing it. Trim whitespace. A canonical pointing off-site is a real SEO foot-gun, so the absolute form should warn when its host is not the site host.

### 6c. `H5` — `res.redirect('back')` after Trash and Restore

**Cause.** Express 5 removed the magic `'back'` string. Express **5.3.0** is installed, so `backend/server.js:1990` and `:1996` redirect the browser to the literal path `/back` → the 404 page. The action succeeded; the user sees a 404 and assumes it failed. Confirmed: these are the only two occurrences in the codebase.

**Fix.** A small helper beside the other admin utilities:

```js
// Express 5 removed res.redirect('back'). Same behaviour, but same-host only, so a
// crafted Referer cannot turn an admin action into an open redirect.
function backTo(req, fallback) {
    const ref = req.get('referer');
    if (!ref) return fallback;
    try {
        const u = new URL(ref, `${req.protocol}://${req.get('host')}`);
        return u.host === req.get('host') ? u.pathname + u.search : fallback;
    } catch { return fallback; }
}
```

then `res.redirect(backTo(req, '/admin/pages'))` at both sites. The same-host check is not theatre: `referer` is attacker-influenceable, and this is an authenticated admin surface.

---

## 7. Deploy order on Render

No `render.yaml` and no `Procfile` exist, so build and start commands are set in the Render dashboard. The migration step must therefore be run deliberately, not assumed.

### 7.1 Before the day

- Agree a freeze window with the client and the SEO team.
- Confirm the Render Postgres plan's backup retention (D5).
- Rehearse section 3 end to end against a local database, including `merge-live.js` and its diff report.

### 7.2 The order, which matters

| # | Step | Why this position |
|---|---|---|
| 1 | **Tell the SEO team editing is frozen from time X.** | Anything typed after this is not in the capture. |
| 2 | **Capture live `data/database.json` via Render Shell** (3.2). | **Must precede every deploy.** Any deploy destroys it. |
| 3 | **`pg_dump` the production database.** | A known-good restore point that predates every change. |
| 4 | **Apply `003_content_store.sql`** — `npm run db:migrate` from the Render Shell, or a one-off job. | Additive and ignored by the running code, so it is safe to apply while the current version serves traffic. Doing it *before* the code deploy means the new code never boots against missing tables. |
| 5 | **Verify the tables exist** and are empty. | Thirty seconds that prevent a failed boot. |
| 6 | **Run `merge-live.js`, review `merge-diff.md`, then `--apply`** to insert version 1. | Content must be in the table before code that refuses to boot without it. |
| 7 | **Set `CONTENT_STORE=postgres`** in the Render environment. | Explicit beats inferred for the first deploy. |
| 8 | **Deploy the code.** | Now every precondition holds. |
| 9 | **Run the post-deploy checks** (7.3). | |
| 10 | **Unfreeze; tell the SEO team** (7.4). | |

If step 9 fails: set `CONTENT_STORE=file` (4.5 lever 1) or roll back the deploy. Both are a minute's work and neither touches the data.

### 7.3 What to check after deploy

1. **The boot log** says `[Database] Content loaded from PostgreSQL (version N)` — not `No content row found`. If you see the seeding message, step 6 did not take and the site is serving the seed.
2. `GET /healthz` returns 200.
3. `GET /robots.txt` still returns `Allow: /` (proves `PREVIEW_MODE` is still off).
4. The homepage `<title>` is `Maternity & Child Hospital in Raipur | Neotia Bhagirathi` and the meta description matches — the values set on 21 Dec, proving the switch-over document is the live one.
5. **The real test: make a trivial CMS edit** (change the homepage SEO title by one character), then **Manual Restart** the service from the dashboard, and confirm the edit is still there. This is the one check that proves the whole phase. Then change it back.
6. `SELECT version, updated_at, updated_by, changed FROM content.document_versions ORDER BY version DESC LIMIT 5` shows that edit, with the right author.
7. The admin row has `argon2Hash` and no `passwordHash` after one login (`M1`).
8. Spot-check the three bugs: publish/unpublish a draft page and confirm its SEO survives; save a canonical of `/experience`; trash and restore a page and confirm you land back on the list, not a 404.
9. `npm test` against the live host is **not** appropriate (the suites write records). Run it against a local or staging instance.

### 7.4 What to tell the SEO team

**Before:**
> Please stop editing in the CMS from \<time\>. Anything you save after that may not be carried over. We are moving the CMS onto the real database today — until now, edits on the live site were being lost at every deployment, which is why changes you made have been disappearing. We are sorry; that is a fault in how the site was set up, not anything you did.

**After:**
> The CMS now saves permanently. Your edits survive restarts and new releases. There is a new **History** screen showing every change, who made it and when, with a one-click restore if something goes wrong.
>
> Still not editable from the CMS, and coming in the next phase: SEO fields and hero images for **Doctors**, **Clinical Services** and **Health Articles** (`H2`, `H3`, `H7`), and Open Graph / social-share tags (`H9`). On **Clinical Services**, the Meta Description and Overview boxes still have no effect on the four live speciality pages (`H4`) — please do not rely on them yet; we will label them clearly.
>
> Uploaded images still disappear on a new release (Phase 2, next week). Until then, please do not upload hero images; paste a path to a file we have already shipped, or ask us.

That last paragraph matters. Telling them "it's fixed" without naming what is still broken is how trust in a CMS dies the second time.

---

## 8. Risks and tests

### 8.1 Risks

| # | Risk | Likelihood | Impact | How it is handled |
|---|---|---|---|---|
| R1 | **The switch-over loses something the SEO team typed.** | Medium | High | Section 3: capture before any deploy, machine-classified diff, **human review of `merge-diff.md` before `--apply`**, and the pre-change `pg_dump` and captured file both retained. |
| R2 | **The content store is unreachable at boot and the site serves the seed as if it were live.** | Low | High | `load()` **fails closed** — the process exits rather than serving substituted content, and Render keeps the previous deploy live. |
| R3 | **A content migration overwrites a CMS edit.** | Medium | Medium | Section 2.4 rules; `ctx.expect()` skips rather than clobbers when the stored value is not what the developer expected; every migration writes a version, so 4.3 restores it. |
| R4 | **A migration is re-applied and silently undoes human edits on every boot.** | Low | High | `content.content_migrations` ledger, same pattern as `leads.schema_migrations`, with a test that proves a second run is a no-op. |
| R5 | **An admin save is lost in the window between redirect and commit.** | Low | Medium | Section 1.5: `await db.flush()` before the redirect, and a flush in the `SIGTERM` handler. |
| R6 | **Two editors overwrite each other** (one Render instance today, two tomorrow). | Low now | Medium | Optimistic concurrency on `version`; a stale write is **rejected**, not merged. Per-key documents are the upgrade path (1.1). |
| R7 | **Version history grows without bound.** | Medium | Low | Section 4.2 arithmetic and a weekly prune in the existing cron. |
| R8 | **A fresh clone or a contributor without PostgreSQL cannot run the site.** | Medium | Medium | Section 5.1 file fallback, kept honest by a suite that runs with `DATABASE_URL` unset. |
| R9 | **The `undefined`-stripping fix hides a real "clear this field" action.** | Low | Medium | Only `undefined` is stripped; `''` is preserved. Covered by an explicit test. |
| R10 | **Deploy-order mistake: code before migration, or code before content.** | Medium | High | Section 7.2 table, and `load()` failing closed turns a wrong order into a failed deploy rather than a silently wrong site. |
| R11 | **`CONTENT_STORE` left at `file` after a panic rollback, and forgotten.** | Medium | Medium | The boot log states the store on every start; add it to `/healthz` output and to the post-deploy checklist. |
| R12 | **Phase 1 quietly reintroduces a disk dependency.** | Low | Medium | Explicit scope rule: no new writes to the container filesystem. The file store remains only as the no-database fallback. Image uploads stay as they are until Phase 2 — not made worse, not made better. |

### 8.2 Existing tests that change

| File | Change |
|---|---|
| `tests/helpers/test-harness.js` | Truncate and seed `content.*` in `migrateAndWipeTestDb()`; add `seedContentDocument()`. Keep `backupJsonDb`/`restoreJsonDb` for the file-store suite. |
| `tests/test_cms_pages.js` | Now exercises the PostgreSQL path; stops writing to the working copy of `data/database.json`. Add the `C2` assertion here if it fits the suite's shape. |
| `tests/run-all.js`, `package.json` | Register the three new suites. |
| `CLAUDE.md` | The "Run tests" and "Data and files that must not be committed" sections, plus a new row for content migrations. Document that `data/database.seed.json` is bootstrap-only in production. |
| `reports/database.md` | Add the `content` schema to the operations guide — backup, restore, and the history/restore procedure. |

### 8.3 New tests, mapped to the four things that must be proven

**`tests/test_content_store.js` — "an edit survives a restart"**
1. Start a server against the test database; `POST /admin/pages/save` changing `seoTitle`; **kill the process**; start a new one; `GET /admin/pages/edit/1` and assert the new title is there. *This is the headline test of the phase.*
2. `DATABASE_URL` unset → the file store still loads, saves and reloads (R8).
3. A stale-version write is rejected and does not clobber (R6): load the document, write once out of band, then attempt a write with the old version and assert 0 rows affected and an error surfaced.
4. `flush()` resolves before the redirect: assert the row is committed at the moment the response is sent (R5).
5. Boot with the content table missing → the process exits non-zero and logs the reason (R2).
6. A version row is written with the correct `updated_by`, `note` and `changed` keys (4.1).
7. Restore: save A, save B, restore A → A is live, history has three entries, nothing was deleted (4.3).

**`tests/test_content_migrations.js` — "a deploy doesn't overwrite CMS edits"**
1. Apply a migration; assert the field changed and the ledger has one row.
2. Run the runner again; assert **nothing changes** and no new version is written (R4).
3. **The key one:** apply migration 001; simulate a CMS edit to a *different* field in the same object; run the runner again; assert the CMS edit is intact (R3).
4. `ctx.expect()` mismatch → the field is skipped, a warning is logged, the migration still completes.
5. With a document row present, the seed is **not** read: change the seed on disk, boot, assert the document is unchanged (2.3 reason 1).

**`tests/test_page_seo_fields.js` — "SEO fields are never lost" and the three bugs stay fixed**
1. `C2`: post only `{id, status}` to the status route and to `/admin/pages/save`; assert `seoTitle`, `metaDescription`, `canonicalUrl`, `indexing`, `title`, `slug` and `content` are **all unchanged** — the exact field list the audit proved was destroyed.
2. `C2` inverse (R9): post `seoTitle: ''` from the full editor and assert it **is** cleared.
3. `H1`: `/experience` is accepted and stored verbatim; `https://raipur.neotiahospital.com/experience` is accepted; `javascript:alert(1)` and `not a url` are rejected without being stored.
4. `H5`: `POST /admin/pages/trash/:id` and `/restore/:id` with a same-host `Referer` return **302 to that referer**; with no `Referer`, 302 to `/admin/pages`; with a foreign-host `Referer`, 302 to `/admin/pages` and **not** off-site.
5. A full round trip through the real editor form preserves all four SEO fields (the regression that started this).

Plus the standing suites as a regression gate: `npm test` in full, and `python tools/checks/round5_checks.py` if any speciality content is touched by a migration.

---

## 9. Decisions needed before work starts

| # | Decision | Recommendation |
|---|---|---|
| **D1** | **Is there anything in the live `data/database.json` worth rescuing?** Someone must look (3.2) before any deploy. If the SEO team has typed nothing since the last deploy, the switch-over starts from the seed and sections 3.2–3.3 collapse to nothing. | Check first; it is 10 minutes and it sets the size of the whole switch-over. |
| **D2** | **Behaviour when two saves collide:** reject the second with "reload and try again", or last-write-wins? | **Reject.** Silent loss is the thing we are fixing. One instance today makes this near-theoretical. |
| **D3** | **Does the author of every change need to be a real person?** Today there is one shared `SuperAdmin` (`M12`), so `updated_by` will say "Hospital Administrator" for everyone. Real attribution needs the Users screen, which the audit puts in Phase 5. | Ship history now with the shared name; pull the Users screen forward only if the client wants real accountability sooner. |
| **D4** | **Where the content migration lives:** `crm/db/migrations/` (reuses the runner, odd folder) or move `crm/db/` to a shared `db/` now. | `crm/db/migrations/` with a comment; move it in Phase 4. |
| **D5** | **Render Postgres plan and backup retention** — free tier has no automatic backups; Starter has 7 days. Section 4.4 layer 1 depends on which you are on. | Confirm the plan. If it is free, layer 2 (`pg_dump`) stops being belt-and-braces and becomes the only backup. |
| **D6** | **Freeze window and who tells the client** (7.1, 7.4). | Agency sends the "before" message; pick a low-traffic window. |
| **D7** | **Effort:** this plan is 5–6 days, not the 1–2 the audit estimated for Phase 1, because it includes history, restore, the migration mechanism and the switch-over merge. Trim any of those and say which. | Keep all of it. The storage swap without history and without a reviewed switch-over is how you lose content a second time, with no way back. |

---

*Plan only. The only file written is this one.*
