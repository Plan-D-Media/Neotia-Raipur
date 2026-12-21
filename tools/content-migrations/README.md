# Content migrations — how a developer changes production content

**Since Phase 1 (21 December 2026), `data/database.seed.json` is NOT production content.**

The live content document lives in PostgreSQL (`content.documents`). The seed is read **once**, on
the very first boot against an empty table, and never again. Editing the seed and deploying no
longer changes anything on the live site — and that is the point: it is what used to overwrite
everything the SEO team typed, on every single deploy.

To change production content as a developer, write a migration here.

## Writing one

Create `NNN-short-description.js` — three digits, then lowercase words separated by hyphens.
Anything else in this folder is ignored by the runner.

```js
module.exports = {
    summary: 'Set the hero image on the two redesigned speciality pages (developer wins)',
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

It runs automatically at boot, after the document is loaded and before the server accepts
requests, so a deploy carries its content change with it. It then never runs again.

## The rules

**1. Change fields, never containers.**

```js
dept.seoTitle = 'Gynaecology in Raipur | Neotia Bhagirathi';   // yes
doc.departments = [ /* … */ ];                                  // NEVER
```

Replacing an array or an object destroys every edit inside it. This is the single most important
rule here: it is the difference between "a deploy changes one field" and "a deploy wipes the
SEO team's week".

**2. Decide explicitly who wins, and say which in `summary`.**

- *Developer wins* — plain assignment. Use for things the CMS cannot edit anyway (hero images,
  structural fields such as `order`, `group`, `status`).
  ```js
  dept.heroImage = '/img/gynaecology-hero.webp';
  ```
- *Editor wins* — fill a gap, never overwrite. Use for anything the SEO team can reach in the
  CMS: `seoTitle`, `metaDescription`, `canonicalUrl`, page copy.
  ```js
  if (!dept.seoTitle) dept.seoTitle = 'Gynaecology in Raipur | Neotia Bhagirathi';
  ```

**3. For a risky overwrite, assert first.**

```js
if (ctx.expect(dept, 'seoTitle', 'The old title I am replacing')) {
    dept.seoTitle = 'The new title';
}
```

If the stored value is not what you were looking at when you wrote the migration, somebody has
edited it since. `ctx.expect` returns `false`, records a warning, and leaves the field alone —
the migration still completes and is still recorded, so it will not retry and will not clobber.
The warning appears in the deploy log and in the note on the content version.

**4. Never touch `admins`, `appointments` or `enquiries`.**
Accounts are managed by `ensureAdmin()`; leads live in the `leads` schema, not here.

**5. One intent per file.** Easier to read in the history, easier to skip if it misfires.

**6. Keep the seed up to date as well** — but only for local development and brand-new
environments. A fresh clone with no database still boots from `data/database.seed.json`, and the
test suites seed from it, so it should stay a fair picture of the content. It is simply no longer
what production reads.

## Running them

| Command | What it does |
|---|---|
| automatic, at boot | `server.js` applies anything pending before it accepts requests |
| `npm run content:migrate` | apply pending migrations against `DATABASE_URL` |
| `npm run content:migrate -- --dry` | list what would run, change nothing |

## What makes this safe

- **Field-level writes** (rule 1) mean a migration cannot touch an edit it did not name.
- **The ledger** — `content.content_migrations` in PostgreSQL, `data/content-migrations.json`
  for the file store — means a redeploy cannot reapply a migration over a later CMS edit.
- **One transaction** per migration: the document write, its version row and the ledger entry
  commit together. The ledger can never be lost while the write survives, which is what would
  make a migration reassert its values on every boot.
- **Every migration writes a version**, so if one does the wrong thing it can be undone from
  `/admin/history` like any other change.
