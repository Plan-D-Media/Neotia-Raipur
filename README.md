# Neotia Bhagirathi Woman and Child Care Centre – Raipur

Website and admin CMS for **Neotia Bhagirathi Woman and Child Care Centre, Raipur**.
Node.js (Express 5) + EJS templates, with a JSON file as the database: no external database server needed.

---

## Quick start (fresh clone)

Prerequisites: Node.js 18+ and npm.

```bash
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

Open `.env` and fill it in (see [Configuration](#configuration)). At minimum set `SESSION_SECRET`, `PASSWORD_SALT` and `ADMIN_PASSWORD`.

```bash
npm start
```

The site runs at **http://localhost:3000** (or the `PORT` in `.env`).

On the first start, `data/database.json` doesn't exist yet, so it is created from **`data/database.seed.json`**. That gives you the Raipur specialities, pages, doctors, blogs and settings, with **no appointments, no enquiries and no accounts**. The first admin account is created from `ADMIN_USERNAME` / `ADMIN_PASSWORD`.

Admin login: **http://localhost:3000/admin/login**, using the `ADMIN_USERNAME` / `ADMIN_PASSWORD` from your `.env`.

> `data/database.json` holds real patient leads and the admin account. It is git-ignored and must never be committed. Back it up separately.

---

## Configuration

All settings live in `.env` (template: `.env.example`).

| Variable | Required | Purpose |
|---|---|---|
| `SESSION_SECRET` | yes in production | Signs the admin session cookie. Use a long random string |
| `PASSWORD_SALT` | yes in production | Salt for admin password hashes. **Keep it fixed**: changing it invalidates existing admin passwords |
| `ADMIN_USERNAME` | no (default `admin`) | Username of the first admin account |
| `ADMIN_PASSWORD` | yes in production | Password of the first admin account. Only used when the database has no admins yet |
| `PORT` | no (default `3000`) | HTTP port |
| `NODE_ENV` | no | `production` makes the app refuse to start if a required variable is missing |
| `SITE_URL` | no | Public domain, e.g. `https://www.example.com`. Enables canonical / og:url tags. Blank = relative links |
| `RECAPTCHA_SITE_KEY` | no | reCAPTCHA v3 site key for the forms |
| `PREVIEW_MODE` | no (default `false`) | `true` = read-only review mode (see below). Always on when running on Vercel |

Generate a random secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Contact details (phones, address, map embed, email, social links, site domain) are edited in **/admin/settings** and stored in `siteInfo` in `data/database.json`.

---

## Deploy to Vercel (review link)

The site can run on Vercel as a **read-only review link** for the client and designers. No `vercel.json` is needed.
Vercel detects `server.js` as an Express app and serves everything in `frontend/public/` from its CDN at the same URLs.

On Vercel, **preview mode is always on** (the platform sets `VERCEL=1`):

- Content comes from `data/database.seed.json`, loaded into memory. Nothing is ever written to disk.
- **Forms** (appointment, enquiry, callback, contact) show the normal thank-you response, but nothing is stored. Each submission is printed to the function logs.
- **Admin:** you can log in and browse. Every change (save, edit, delete, status, settings, uploads) is refused with *"Preview mode: changes aren't saved"*, and a banner marks the admin as read-only.
- **No indexing:** every response carries `X-Robots-Tag: noindex, nofollow`, and every page has `<meta name="robots" content="noindex, nofollow">`.
- **Sessions** are signed cookies (`cookie-session`), so admin login works across Vercel's stateless instances.

Steps:

1. Import the GitHub repository in Vercel (**Add New → Project**). The framework is detected as **Express**; leave the build settings at their defaults.
2. In **Settings → Environment Variables**, add:

   | Variable | Required | Notes |
   |---|---|---|
   | `SESSION_SECRET` | yes | Long random string. Vercel runs with `NODE_ENV=production`, so the app refuses to start without it |
   | `PASSWORD_SALT` | yes | Any random string (the review site has its own in-memory admin) |
   | `ADMIN_USERNAME` | no (default `admin`) | Admin login for reviewers |
   | `ADMIN_PASSWORD` | yes | Admin password for reviewers. Share it only with people who need the admin |
   | `SITE_URL` | no | Leave blank on a review link |
   | `RECAPTCHA_SITE_KEY` | no | Leave blank |

3. Deploy. Content changes reach the review link by updating `data/database.seed.json` and pushing again.

Try preview mode locally with `PREVIEW_MODE=true npm start` (PowerShell: `$env:PREVIEW_MODE="true"; npm start`). Your `data/database.json` is not read or changed while it is on.

---

## Admin CMS

| Section | What it does |
|---|---|
| Dashboard `/admin` | Counters for appointments, enquiries, doctors and specialities |
| Appointments `/admin/appointments` | View, filter by status, add notes |
| Enquiries `/admin/enquiries` | Callback requests from the site's forms |
| Doctors `/admin/doctors` | Add, edit or remove doctor profiles |
| Specialities `/admin/services` | Speciality records (name, slug, description) |
| Pages `/admin/pages` | CMS pages: SEO fields, publish / draft / trash, clone, rewrite |
| Blogs `/admin/blogs` | Health articles |
| Settings `/admin/settings` | Phones, WhatsApp, email, address, map, site URL, social links |

---

## Public routes

| Route | Page |
|---|---|
| `/` | Homepage |
| `/specialities` | All specialities (Woman Care / Child Care / Support); `/specialised-services` 301s here |
| `/about` | About Us |
| `/:slug` | A speciality, e.g. `/obstetrics-gynaecology`. Uses `frontend/views/<slug>.ejs` if it exists, otherwise `frontend/views/service-detail.ejs` |
| `/find-a-doctor`, `/find-a-doctor/:slug` | Doctor finder, optionally filtered by speciality |
| `/doctor/:slug` | Doctor profile |
| `/book-an-appointment`, `/book-an-appointment/:slug` | Booking form, optionally with a speciality pre-selected |
| `/experience`, `/blog`, `/blog-details/:slug`, `/contact`, `/faq` | Content pages |
| `/privacy-and-policies`, `/disclaimer` | Legal pages |
| `/thank-you-for-appointment`, `/thank-you-for-enquiry` | Confirmation pages |

Seven specialities (Obstetrics, Foetal Medicine, Paediatrics, NICU, Paediatric Surgery, Vaccination, Diagnostics) carry their **original page copy** in `departments[].content` (restored in Round 3 from the pre-Round-2 views: `tools/round3/extract_content.py` → `tools/round3/content/*.json` → `node tools/round3/migrate.js`), rendered by `frontend/views/partials/speciality/content.ejs` with the layout plan in `backend/lib/restored-content.js`. Check that nothing is missing with `python tools/round3/check_restore.py` (writes `reports/content-restore-check.md`); claim-type lines are listed by `python tools/round3/list_claims.py` (`reports/claims-to-review.md`). The homepage care slider reads `homeSlides[]` (image, heading, text, ctaText, ctaLink, imageSide).

**Doctor pages** (`/doctor/:slug`) keep the pre-Round-2 structure and text: banner, "Doctor Overview" (the doctor's `overview` HTML split at its own headings, shown as timelines / chips / lists by `backend/lib/doctor-profile.js`), "Quick Appointment" form with the doctor pre-selected, other specialists. `node tools/round3/check_doctor_restore.js` compares three pages with the old template and writes the result to `reports/content-restore-check.md`.

**Homepage Rainbow Bridge slider**: slide 1 is Rainbow Bridge; active / upcoming campaigns add up to two event slides (preview mode shows placeholders). The awards section renders only when `awards[]` has entries.

**Four speciality pages (Round 5, the client's Raipur draft; Round 4 named them after the client meeting of 25 Nov 2026):** `/paediatrics-and-neonatology`, `/gynaecology`, `/maternity-and-obstetrics`, `/ivf-and-reproductive-medicine`, with the client's Guwahati copy localised for Raipur (`reports/guwahati-content-notes.md`, `reports/claims-to-review.md`). The 13 earlier pages are draft and 301 to them. A doctor can belong to several pages (`doctors[].departments`); doctors who fit none are draft. Progress log: `reports/round-4-progress.md`.

**Specialities** come from `departments[]` in the database: `name`, `order`, `group` (`woman` / `child` / `support`), and `status`.

All visible specialities render one shared template (`frontend/views/speciality.ejs` + `frontend/views/partials/speciality/`). Seven of them (Obstetrics, Foetal Medicine, Paediatrics, NICU, Paediatric Surgery, Vaccination, Diagnostics) carry their **original page copy** in `departments[].content`, restored in Round 3 from the pre-Round-2 views (`tools/round3/extract_content.py` → `tools/round3/content/*.json` → `node tools/round3/migrate.js`, server stopped) and rendered by `frontend/views/partials/speciality/content.ejs` with the layout plan in `backend/lib/restored-content.js`. `python tools/round3/check_restore.py` proves nothing is missing (`reports/content-restore-check.md`); `python tools/round3/list_claims.py` lists claim-type lines (`reports/claims-to-review.md`). The other pages use the Round-2 fields (`overview`, `careFor`, `journey`), edited in `tools/round2/content.js`. The homepage care slider reads `homeSlides[]` (image, imageSide, label, heading, text, ctaText, ctaLink).
- `status: "draft"` hides a speciality and makes it return 404. The paediatric sub-specialities are kept this way until the doctor roster is confirmed.
- Renamed speciality URLs redirect with a 301 (`RENAMED_SPECIALITIES` in `backend/server.js`).

**Site search** (`reports/search.md`): every search box (homepage hero, sticky action bar, mobile panel, `/search` page) calls one engine, `backend/lib/search.js`, which indexes the visible specialities, all doctors, active / upcoming events and the main pages. It tolerates misspellings (weighted Damerau-Levenshtein, prefix-aware distance for half-typed words, Jaro-Winkler, trigrams, Double Metaphone and an Indian-English phonetic key, consonant skeletons), corrects queries Google-style ("Showing results for obstetrics"), understands lay terms and Hindi (`data/search-synonyms.json`), and returns an honest "no results" for nonsense. Accuracy is measured by `npm run test:search:fuzzy`.

Form and search endpoints used by the front-end:
- `POST /form-sub/get_doctors.php`
- `POST /form-sub/book_appointment_submit_step.php`
- `POST /form-sub/book_appointment_submit.php`
- `POST /form-sub/enquiry_submit.php`
- `GET /form-sub/search_suggestions.php?keyword=…`

---

## Tests

Start the server in one terminal (`npm start`), then run the tests in another. They read the admin login from `.env`.

```bash
npm test                 # all suites below
npm run test:routes      # public pages, API endpoints, speciality pages, redirects and 404s
npm run test:admin       # admin login and CMS screens
npm run test:cms         # CMS pages: search, filter, clone, rewrite, trash
npm run test:i18n        # English / Hindi switching
npm run test:booking     # 2-step appointment booking
npm run test:leads       # enquiries and appointments reach the database
npm run check:assets     # every image on the homepage exists in frontend/public/
```

To test a server on another port: `PORT=3001 npm test` (PowerShell: `$env:PORT=3001; npm test`).

> `test:booking`, `test:leads`, `test:routes` and `test:cms` write test records to `data/database.json`. Copy it first if it must stay clean.

---

## Project structure

```
neotia-raipur/
├── server.js              Entry shim only — requires backend/server.js (keeps npm start / Vercel working)
├── backend/
│   ├── server.js          Express app: routes, form endpoints, admin
│   ├── database.js        JSON content database layer; seeds data/database.json on first run
│   └── lib/               Search engine, security middleware, admin auth, tbc, doctor-profile…
├── frontend/
│   ├── views/             EJS templates (partials/ = shared header, footer, action bar; admin/ = CMS)
│   └── public/            Served files: css/, js/, img/, upload/ (upload/pages/ = admin uploads, git-ignored)
├── crm/                   The lead system ("no lead is ever lost")
│   ├── pipeline/          lead-pipeline, lead-store, delivery-worker, validate, priority, attribution
│   ├── channels/          sheet, email, crm + the signed Apps Script client
│   ├── db/                PostgreSQL client, migrate.js, migrations/, import-leads, purge-leads
│   ├── apps-script/       lead-hub.gs (installed on the Google Sheet)
│   ├── config/            lead-priority.json, crm-field-map.json
│   └── views/admin/       Lead screens (list, detail, dead-letter)
├── data/
│   ├── database.seed.json Committed starting content (no leads, no accounts)
│   └── database.json      Live data, git-ignored, created on first run
├── package.json
├── .env.example           Settings template (copy to .env)
├── brand-assets/          Client logo files and brand manual (source files, not served)
├── tests/                 Test scripts (npm test)
├── tools/checks/          verify_assets.js (npm run check:assets) + browser/screenshot checks
└── reports/               Client-facing docs: round logs, handover, audits, registers
```

Colours and the web font are defined once in `frontend/public/css/brand-tokens.css`; see `reports/brand-audit.md` and `CLAUDE.md`.
