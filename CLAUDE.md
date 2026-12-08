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

## Data and files that must not be committed

- `data/database.json` Live data (real appointments, enquiries, admin account). Git-ignored. A fresh clone creates it from `data/database.seed.json` on first start.
- `.env` Secrets. Git-ignored.
- `frontend/public/upload/pages/` Images uploaded through the admin page editor. Git-ignored.
- Update `data/database.seed.json` when site content should ship with the repo, and keep `appointments`, `enquiries` and `admins` empty in it.

## Folders that are not the live site

- `tools/checks/verify_assets.js` Asset check (`npm run check:assets`).
- `brand-assets/` Client logo files and brand manual. Source only, not served.
- `reports/` Brand audit, Raipur localisation, round logs (`round-2-progress.md`, `round-4-progress.md`, `round-5-progress.md`), `tbc-register.md`, Guwahati content notes (superseded), speciality content/layouts, campaign and lead recommendations, `content-restore-check.md`, `claims-to-review.md`, `round-2/` and `round-3/` screenshots.
- `tools/round2/`, `tools/round3/`, `tools/round4/`, `tools/round5/` Content sources and data migrations for the speciality pages (not served). `tools/round5/check_text.py` proves every document fragment (EN + HI) is on the rendered pages.

## Conventions

- Preview mode (`PREVIEW_MODE=true`, always on Vercel) is read-only: `backend/database.js` loads the seed into memory and never saves, forms are logged not stored, admin POSTs are refused in `backend/server.js`. Any new write path must respect `db.isPreview()`.

- Scripts in `tools/`, `tests/` and `crm/db/` build paths with `path.join(__dirname, '..', ...)` so they run from any directory. Keep it that way.
- Tests hit `localhost:3000` (set `PORT=3001` to test another instance), and `test:booking`, `test:leads` and `test:cms` write records to `data/database.json`. Copy it first if it must stay clean.
