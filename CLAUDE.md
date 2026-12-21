# Neotia Bhagirathi Raipur website

Express + EJS site with a JSON database and an admin CMS. `npm start` serves it on http://localhost:3000 (admin: `/admin`, login from `ADMIN_USERNAME` / `ADMIN_PASSWORD` in `.env`).
Settings and secrets live in `.env` (template `.env.example`); never hard-code them.
This folder is not a git repo. Back up before bulk changes.

## Project structure (Round 6 restructure)

| Folder | What lives there |
|---|---|
| `server.js` (root) | Thin entry shim only — the app is `backend/server.js`. `npm start` and the test harness run it from the root |
| `backend/` | The Express app: `server.js` (routes), `database.js` (JSON content DB), `lib/` (search, security, admin-auth, tbc, doctor-profile…) |
| `frontend/` | Everything served to the browser: `public/` (css, js, img, uploads) and `views/` (EJS templates incl. the general admin) |
| `crm/` | The whole lead system: `pipeline/` (lead-pipeline, lead-store, delivery-worker, validate, priority, attribution), `channels/` (sheet, email, crm + apps-script-client), `db/` (PostgreSQL client, migrate, migrations, import, purge), `apps-script/lead-hub.gs`, `config/` (lead-priority.json, crm-field-map.json), `views/admin/` (lead screens) |
| `tests/` | All test suites + `helpers/` |
| `reports/` | Client-facing docs: round logs, Part B handover, audits, registers, screenshot sets |
| `data/` | Runtime/content data: database.json (+seed), search synonyms, name variants, seo keywords |
| `tools/` | Check scripts and one-off content migrations (round2–5) |

Express uses two view roots: `frontend/views` and `crm/views`.

## Which folder for which job

| Job | Where |
|---|---|
| Change doctor info | `/admin/doctors` in the CMS, or `data/database.json` (`doctors`). `departments: [slug...]` puts a doctor on one or more speciality pages; `status: "draft"` hides a doctor from the public site; `opdSchedule: [{ days, time, type }]` renders the OPD table in the doctor-page hero (the only place timings appear) |
| Change department / service data | `/admin/services`, or `data/database.json` (`departments`) |
| Change the speciality list (names, order, groups, show/hide) | `data/database.json` `departments[]`: `name`, `order`, `group` (woman / child / support), `status` (`draft` hides it and returns 404), `menuIcon`, `tagline`. Nav, footer, homepage tabs, /specialities, booking and find-a-doctor all render from it. Renamed slugs 301 via `RENAMED_SPECIALITIES` in `backend/server.js` |
| Change speciality page copy | The site has 4 speciality pages (Round 5): Paediatrics & Neonatology `/paediatrics-and-neonatology`, Gynaecology `/gynaecology`, Maternity & Obstetrics `/maternity-and-obstetrics`, IVF & Reproductive Medicine `/ivf-and-reproductive-medicine`. Their copy is the client's own Raipur draft, word for word, English + Hindi: `brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx` -> `python tools/round5/extract_docx.py` (writes `tools/round5/content/*.json` + `reports/tbc-register.md`) -> `node tools/round5/migrate.js` (server stopped; writes both data files + synonyms) -> `departments[].content` (version 3, `content.hi` mirrors it) + `faqs[].hi`, `nameHi`, `taglineHi`, `seoTitleHi`, `seoDescriptionHi`; rendered by `frontend/views/partials/speciality/content-v3.ejs` + `sections.ejs` in document order; Hindi renders server-side when `lang=hi` (no translate fallback). `[TBC: …]` gaps stay gaps: `backend/lib/tbc.js` renders a "To be confirmed" chip, `npm run test:tbc` passes in preview and fails in production until the client confirms them (start-up warns too); list: `reports/tbc-register.md`. Round-4 Guwahati content is archived in `departments[].contentArchive` (not rendered; renderer `content-v2.ejs` kept). Old slugs (13 Round-1..3 + `/paediatric`, `/maternity-and-obstetric`) 301 via `RENAMED_SPECIALITIES` in `backend/server.js`, no chains; redirect table `reports/round-5/redirects.md`. Log: `reports/round-5-progress.md` |
| Change the homepage hero or the care slider (Mother Care / Child Care) | Hero markup in `frontend/views/index.ejs`: since Round 21 (7 Dec 2026) the Woman Care / Child Care image slides + overlay (client assets in `frontend/public/img/hero_img/`; regenerate the served WebP/JPEG pairs with `node tools/round21/make-hero-images.js`; the two slides glide horizontally via the page's Bootstrap carousel, wired by the inline script in `index.ejs`; slide styles in `frontend/public/css/style.css` under "Round 21"). Slider data `homeSlides[]` (seeded by `tools/round3/migrate.js`), behaviour `frontend/public/js/round2.js`, styles `frontend/public/css/brand.css` §10 |
| Change a speciality hero image | `departments[].heroImage` / `heroImageWidth` / `heroImageHeight` / `heroImageAlt`, rendered by `frontend/views/partials/speciality/v4/hero.ejs`. Cut-outs are composed into the 620x538 frame with AVIF/WebP twins by `node tools/round21/make-speciality-hero-images.js` (IVF: `brand-assets/reference/ivf-hero-cutout-trimmed.png` -> `/img/ivf-hero.png`, data set by `tools/round21/sync-ivf-hero.js`) |
| Change the booking form at the top of every speciality page (H1 + 2-step form) | `frontend/views/partials/speciality-booking.ejs` (styles: `frontend/public/css/style.css` "Speciality page booking form"; submit: `frontend/public/js/custom_form.js`) |
| Change header, nav, favicon links | `frontend/views/partials/header.ejs` (white header styles: `frontend/public/css/brand.css` §3) |
| Change the sticky search / Book / Callback bar | `frontend/views/partials/action-bar.ejs`, `frontend/public/js/action-bar.js`, `frontend/public/css/brand.css` §4 |
| Change footer | `frontend/views/partials/footer.ejs` |
| Change About Us copy | `frontend/views/about.ejs` (word-for-word from the brand manual; don't add claims) |
| Change a speciality's FAQs or testimonials | `/admin/services` edit, or `departments[].faqs` / `departments[].testimonials` in the data. Rendered by `frontend/views/partials/speciality-extras.ejs`, behaviour in `frontend/public/js/speciality-extras.js`, Hindi for the drafted FAQs in `frontend/public/js/i18n-faqs.js`. Only `approved: true` testimonials render; preview mode shows placeholders when none exist. Draft list for the client: `reports/speciality-faqs.md` |
| Unpublish a blog post | `status: "draft"` on the post, or the Status field at `/admin/blogs`. Drafts 404 and leave every public list |
| Change phone numbers, address, map, site domain, socials | `/admin/settings` (stored in `data/database.json` `siteInfo`; views read them through `contact` in `backend/server.js`, and each element renders only when its value is set). Round 5 set the hospital phone 0771 6515000 (`appointmentNumber`, never labelled Emergency) and the address Mandi Gate, Devendra Nagar, Raipur (pin code TBC); emergency numbers stay blank until the client confirms them. Rest: `reports/raipur-localisation.md` |
| Change colours or the font | `frontend/public/css/brand-tokens.css` only: one `:root` block of brand tokens. Everywhere else use `var(--token)`, never a hex value (Brand Manual: logo on white only, Zen Maru Gothic 400/700) |
| Change styles | `frontend/public/css/style.css` (mobile: `frontend/public/css/responsive.css`, languages: `frontend/public/css/i18n.css`, brand layer loaded last: `frontend/public/css/brand.css`). |
| Change front-end behaviour | `frontend/public/js/` |
| Add or replace images | `frontend/public/img/` (uploads land in `frontend/public/upload/`) |
| Logos and favicon | Served: `frontend/public/img/neotia-raipur-logo.svg` (4-colour, the only logo; there is no white version), `favicon.svg`. Client originals and the brand manual: `brand-assets/`. Brand audit: `reports/brand-audit.md` |
| Add or change a route / form endpoint | `backend/server.js` |
| Change how data is read or saved | `backend/database.js` |
| Change the booking form (any page) | `frontend/views/partials/booking-form.ejs` (variants card / page / bar); submit `frontend/public/js/custom_form.js`; Back, pre-selection and Quick Booking `frontend/public/js/round2.js` |
| Change doctor cards or the doctor profile | `frontend/views/partials/doctor-card.ejs` (type sizes: `frontend/public/css/brand.css` 11.1), `frontend/views/doctor-detail.ejs`: Round-4 blue first fold (`brand.css` 11.2: photo 360 px, OPD table, note) and, below it, the pre-Round-2 structure and text. The page shows `doctors[].overview` split at its own `<h4>` headings by `backend/lib/doctor-profile.js` (text never reworded). Prove the body is unchanged: `node tools/round4/check_doctor_hero.js`; original-text check `node tools/round3/check_doctor_restore.js` |
| Add or schedule a campaign / event (/events) | `/admin/campaigns`, or `campaigns[]` in the data. Active / upcoming campaigns also become slides 2–3 of the homepage Rainbow Bridge slider (`eventSlides()` in `backend/server.js`; placeholders in preview, none → Rainbow Bridge alone). Awards section on the homepage (below Rainbow Bridge): `/admin/awards`, or `awards[]` (`name`, `detail`, `body`, `year`, `icon`, `active`, optional `image`/`imageWidth`/`imageHeight`/`imageAlt`; array order = display order; hidden when none is active, no placeholders in any mode). A photo shows in a 4:3 frame on the card (else the icon): upload it at `/admin/awards` (AVIF/WebP/JPEG 400w + 800w built by `backend/lib/award-images.js` into `frontend/public/upload/awards/`, git-ignored); the shipped photos come from `tools/round21/sync-award-images.js` (Times x2) and `tools/round21/sync-joyee-2026.js` (JOYEE 2026, which replaced JOYEE 2023 in place) into `frontend/public/img/awards/`. Only use a photo that clearly shows that award. The three brand-level awards use the wording of neotiahospital.com/awards (`tools/round21/sync-awards.js`; no unit name, no "Raipur" in the section) |
| Change search behaviour or synonyms | One engine for every search box and `/search`: `backend/lib/search.js` (thresholds) + `backend/lib/search/{normalize,score,index,correct,log}.js`; lay terms and abbreviations `data/search-synonyms.json` (`aliases` 0.95, `specialities` 0.9), name spelling variants `data/name-variants.json` (Bimla/Vimla, Mukherjee/Mukhopadhyay…; both files reload when edited); client `frontend/public/js/site_search.js`; design, weights and accuracy table `reports/search.md`. Tests `tests/test_search.js`, `tests/test_search_fuzzy.js` (accuracy targets), UI + screenshots `python tools/checks/search_checks.py`. Zero-result / corrected queries: `logs/search-queries.log` |
| Change lead delivery (email / Sheet / CRM) | Round 6 pipeline: `crm/pipeline/lead-pipeline.js` (save-first), `crm/channels/{sheet,email,crm}.js`, `crm/pipeline/delivery-worker.js` (retries, dead-letter), `crm/apps-script/lead-hub.gs` + `reports/apps-script-setup.md`, `.env` (`APPS_SCRIPT_*`, `CRM_*`, `DELIVERY_SECRET`), `crm/config/crm-field-map.json`. Leads live in PostgreSQL (`DATABASE_URL`; guide `reports/database.md`, security `reports/security.md`); admin at `/admin/leads`. Pre-Round-6 `backend/lib/leads.js` / `tools/lead-webhook.gs` are retired, no longer wired in |
| Change SEO titles / descriptions | Static pages: `pages[]` in the data (`/admin/pages`); specialities: `departments[].seoTitle/seoDescription`; doctors: `doctors[].seoTitle/seoDescription` or the pattern in `frontend/views/doctor-detail.ejs`. Keyword lists for the SEO team: `data/seo-keywords.json` |
| Change spacing | `--space-section` / `--space-block` / `--space-heading` in `frontend/public/css/brand-tokens.css` |
| Make WebP twins of large images | `python tools/round2/make-webp.py` (served through `webpFor()` in `backend/server.js` where a `.webp` exists) |
| Take the screenshot sets / browser checks | `python tools/checks/round5_checks.py` (redirects incl. no-chain check, crawl, forbidden words, Hindi server-side, [TBC] chips, contrast, search, EN + HI screenshots in `reports/round-5/`; the Round-4 set `round4_checks.py` is kept for history), `python tools/checks/browser_checks.py`, `python tools/checks/search_checks.py`, older sets `tools/checks/screenshots.py`, `screenshots_r3.py` (all need a preview instance on 3001) |
| Run tests | `npm test` or `npm run test:<name>` with the server running (see `package.json`) |
| Check images referenced on pages exist | `npm run check:assets` (server running) |

## Where site content lives (Phase 1, 21 Dec 2026)

**With a database configured, the live content is PostgreSQL, not `data/database.json`.** Render's filesystem does not survive a restart or redeploy, so every CMS edit used to be discarded (audit finding `C1`, `reports/cms-audit-dec21.md`). `backend/lib/content-store.js` keeps the document in `content.documents`; `backend/database.js` loads it once at boot (`db.load()`, awaited before `app.listen()`) and writes it on `save()`. The in-memory document and all ~47 synchronous readers are unchanged — only where it is loaded from and saved to moved. Plan: `reports/cms-phase1-plan.md`.

| Situation | Store |
|---|---|
| `DATABASE_URL` set | PostgreSQL. A fresh boot that finds no document seeds it from `data/database.seed.json` once, loudly. |
| `DATABASE_URL` unset | `data/database.json`, exactly as before, so a fresh clone still runs with `npm start` and nothing else. |
| `CONTENT_STORE=file` | Forces the file store even with a database. The rollback switch: no deploy needed. |
| `PREVIEW_MODE=true` / Vercel | Seed in memory, read-only, as before. |

If the content store is unreachable or unmigrated the server **exits instead of starting** — serving the seed as though it were live content is the failure this replaced. Every save writes a row to `content.document_versions` (who, when, note, which top-level keys changed).

**`data/database.seed.json` is bootstrap only in production.** It is read on the very first boot against an empty table and never again, so editing it and deploying no longer changes the live site. Keep it current for local development, fresh environments and the test suites.

**To change production content as a developer, write a content migration** in `tools/content-migrations/` — see its `README.md`. Each one changes only the fields it names, runs exactly once (ledger `content.content_migrations`), and commits its document write, version row and ledger entry in one transaction. Never assign a whole array or object: `dept.seoTitle = '…'` yes, `doc.departments = [...]` never. `npm run content:migrate` applies pending ones; the server also does it at boot, before it accepts requests.

**Content History (`/admin/history`, Super Admin only).** Every save is listed in plain English ("Page \"Homepage\": SEO title changed"), with times in IST, and any version can be put back with one click plus a typed `RESTORE` confirmation. The wording and the IST formatting come from `backend/lib/content-diff.js`; the summary is computed at write time and stored in `content.document_versions.summary` (migration `004`), because describing a save needs the version before it and rendering that on demand would mean loading ~21 documents per page view. **A restore never rolls back `appointments`, `enquiries` or `admins`** (`RESTORE_PROTECTED` in `content-store.js`): those are real submissions and the password hash, so the document is rebuilt — content from the chosen version, those three always from the live document. Restoring writes a NEW version, so history only ever moves forward and a restore can itself be undone.

| Command | What it does |
|---|---|
| `npm run db:migrate` | SQL migrations, including `crm/db/migrations/003_content_store.sql` and `004_document_version_summary.sql` |
| `npm run content:seed` | load the seed into an empty `content.documents` (`--force` to replace) |
| `npm run content:migrate` | apply pending content migrations (`-- --dry` to list them) |
| `npm run --silent content:export > backup.json` | the live document as JSON (`--silent`, or npm's banner corrupts the file) |
| `npm run content:snapshot` | write tonight's snapshot now (`-- --list` to list them) |
| `npm run check:post-deploy` | the post-deploy checks (`-- --url https://…` to include the live site) |

**Deploy.** Runbook: `reports/cms-deploy-runbook.md`. The Render **Pre-Deploy command must be `npm run db:migrate && npm run content:migrate`**; both exit non-zero on failure, so a broken migration aborts the deploy and the previous build keeps serving. The server also applies pending content migrations at boot and exits rather than starting if one fails.

**The Render service must stay at 1 instance, with autoscaling off.** The content document is loaded once at boot and held in memory, so two instances serve different content and reject each other's saves as conflicts. Nothing in the code can enforce it; each instance heartbeats into `content.instances` and a boot that sees another prints a `WARNING: N instances…` block (`backend/lib/instance-guard.js`).

**History rows and snapshots hold content keys only.** `contentOnly()` in `content-store.js` strips `appointments`, `enquiries` and `admins` — the same three keys a restore refuses to roll back — so no password hash or patient detail is copied into history or a backup. Migration `005` cleaned the rows written before this. Nightly snapshot at 02:30 IST into `SNAPSHOT_DIR` (default `data/snapshots/`, git-ignored, newest `SNAPSHOT_KEEP`=14): `backend/lib/content-snapshot.js`.

## Data and files that must not be committed

- `data/database.json` Live data for the FILE store only (real appointments, enquiries, admin account). Git-ignored. A fresh clone creates it from `data/database.seed.json` on first start. Not used when `DATABASE_URL` is set.
- `data/content-migrations.json` The file store's content-migration ledger. Git-ignored.
- `data/snapshots/` Nightly content snapshots. Content keys only, but still a full copy of the site content. Git-ignored.
- `.env` Secrets. Git-ignored.
- `frontend/public/upload/pages/` Images uploaded through the admin page editor. Git-ignored.
- Update `data/database.seed.json` when site content should ship with the repo, and keep `appointments`, `enquiries` and `admins` empty in it. Remember it is bootstrap only in production (above).

## Folders that are not the live site

- `tools/checks/verify_assets.js` Asset check (`npm run check:assets`).
- `brand-assets/` Client logo files and brand manual. Source only, not served.
- `reports/` Brand audit, Raipur localisation, round logs (`round-2-progress.md`, `round-4-progress.md`, `round-5-progress.md`), `tbc-register.md`, Guwahati content notes (superseded), speciality content/layouts, campaign and lead recommendations, `content-restore-check.md`, `claims-to-review.md`, `round-2/` and `round-3/` screenshots.
- `tools/round2/`, `tools/round3/`, `tools/round4/`, `tools/round5/` Content sources and data migrations for the speciality pages (not served). `tools/round5/check_text.py` proves every document fragment (EN + HI) is on the rendered pages.

## Conventions

- Preview mode (`PREVIEW_MODE=true`, always on Vercel) is read-only: `backend/database.js` loads the seed into memory and never saves, forms are logged not stored, admin POSTs are refused in `backend/server.js`. Any new write path must respect `db.isPreview()`.

- Scripts in `tools/`, `tests/` and `crm/db/` build paths with `path.join(__dirname, '..', ...)` so they run from any directory. Keep it that way.
- Tests hit `localhost:3000` (set `PORT=3001` to test another instance). `test:booking`, `test:leads` and `test:cms` write records — to the PostgreSQL content document when `DATABASE_URL` is set, otherwise to `data/database.json`. Take a copy first if it must stay clean (`npm run --silent content:export > backup.json`).
- A test that needs the content store to look unmigrated must **rename** the schema (`ALTER SCHEMA content RENAME TO …`), never drop it: the migration runner only replays files the ledger does not list, so a rebuild silently omits every later `ALTER` (see `tests/test_content_store.js` section 6).
- The suites that spawn their own server use `TEST_DATABASE_URL`, and `migrateAndWipeTestDb()` seeds `content.documents` from the seed file so every one starts from known content. A suite that deliberately breaks `DATABASE_URL` must also pass `CONTENT_STORE: 'file'`, or the child will refuse to boot (see `tests/test_lead_pipeline.js` section 6).
