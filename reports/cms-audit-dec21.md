# Neotia Admin CMS — full audit

**Date:** 21 December 2026
**Scope:** `backend/`, `frontend/views/admin/`, `frontend/views/` (public pages the CMS drives), `crm/` (only where the admin touches it), `data/`
**Mode:** read-only. No file in the project was changed except this report. No test lead was submitted. No secret value is printed — settings are named only.
**Excluded by instruction:** `import/`

Live site checked by HTTP only (`GET /`, `/robots.txt`, `/healthz`). Response headers confirm the stack: `x-render-origin-server: Render`, `rndr-id`, behind Cloudflare (`CF-RAY`, `Server: cloudflare`), `strict-transport-security` present (so `NODE_ENV=production` is set), and `robots.txt` serves the public variant (so `PREVIEW_MODE` is **not** set on live).

Finding IDs (`C1`, `H4`, …) are used throughout and collected in the register near the end.

---

## 1. Executive summary — the five things that matter

1. **`C1` — Nothing the CMS saves survives a Render restart or redeploy.** Content lives in `data/database.json` on the container's ephemeral filesystem. That file is git-ignored, so a fresh container never has it, and `backend/database.js:102-112` rebuilds it from `data/database.seed.json`. Every CMS edit the SEO team or the client makes on the live site is silently discarded at the next deploy. Uploaded images are worse: `frontend/public/upload/pages/` and `upload/awards/` are git-ignored too, so the files disappear and the saved paths become 404s.
2. **`C2` — The one-click Publish/Unpublish button in Website Pages wipes that page's SEO.** Proven by running the exact payload through the real `savePage()`: `seoTitle`, `metaDescription`, `canonicalUrl`, `indexing`, `title`, `slug` and `content` all become `undefined`. Two clicks and a page's entire SEO record is gone.
3. **`H1` — The SEO team cannot save a Website Page edit at all.** The Canonical URL field is `<input type="url">` but every stored value is a path (`/experience`). Browser validation refuses to submit the form until the field is emptied or made absolute.
4. **`H2`/`H3`/`H4` — Doctors, Specialities and Blogs have no SEO fields and no hero/media fields in the CMS**, even though the public pages read `seoTitle`, `seoDescription`, `imageAlt`, `heroImage`, `heroImageAlt` and `content.hero` from the data. Those values exist today only because developers wrote them with `tools/roundNN/sync-*.js` scripts.
5. **Security is in good shape where it was designed** (argon2id, lockout, CSP, HSTS, same-origin + CSRF on lead forms, 0 production npm vulnerabilities) **but the admin CMS itself was left out of that work**: no CSRF token on any `/admin` POST, an unrestricted file upload on the page editor, a single shared account, and no audit trail for content changes.

---

## 2. Persistence — where content, settings and images actually live

### 2.1 What the code does

| What | Stored where | File / line |
|---|---|---|
| Pages, doctors, departments, blogs, FAQs, campaigns, awards, siteInfo, admins, categories | One JSON file, `data/database.json`, rewritten whole on every save | `backend/database.js:7`, `124-130` |
| Seed / fallback content | `data/database.seed.json` (committed) | `backend/database.js:8`, `102-112` |
| Page hero uploads | `frontend/public/upload/pages/` on the container disk | `backend/server.js:388-403` |
| Award photos (+ AVIF/WebP/JPEG derivatives) | `frontend/public/upload/awards/` on the container disk | `backend/server.js:407-415`, `backend/lib/award-images.js` |
| Leads (appointments, callbacks, enquiries), audit log, rate limits | **PostgreSQL** (`DATABASE_URL`) | `crm/db/client.js`, `crm/pipeline/lead-store.js` |
| Search query log | `logs/search-queries.log` on the container disk | `backend/lib/search/log.js` |

### 2.2 Proof that a CMS edit does not survive

`backend/database.js:12`
```js
const PREVIEW_MODE = !!process.env.VERCEL || process.env.PREVIEW_MODE === 'true';
```
On Render neither is set — `/robots.txt` returning `Allow: /` confirms it (preview mode returns `Disallow: /`, `backend/server.js:845`). So `save()` runs for real:

`backend/database.js:124-130`
```js
save() {
    this.version = (this.version || 0) + 1;
    if (PREVIEW_MODE) return;
    ...
    fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf8');
}
```

`.gitignore:11` excludes `data/database.json`, so the deployed image does not contain it. On boot `backend/database.js:83` finds no file and falls to:

`backend/database.js:102-112`
```js
if (fs.existsSync(SEED_FILE)) {
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    this.data = { ...this.data, ...seed, appointments: [], enquiries: [], admins: [] };
    console.log('[Database] Created data/database.json from data/database.seed.json');
}
```

Render does not persist the container filesystem across deploys or restarts unless a disk is attached, and there is no disk configuration in this repo (no `render.yaml`, no `/var/data` path anywhere in the code). So:

- **CMS edit → Render redeploy or restart → edit gone**, replaced by whatever is in the committed seed.
- **Uploaded image → redeploy → file gone**, while the saved `heroImage` / `image` path stays in the data and renders as a broken image (the page editor's `onerror` fallbacks hide some of this on the admin side only).
- **Admin password hashing resets every boot.** `ensureAdmin()` (`backend/database.js:54-71`) recreates the account with the legacy SHA-256 hash from `ADMIN_PASSWORD`. The first login upgrades it to argon2id and saves (`backend/lib/admin-auth.js:56-62`) — to the ephemeral file. Next boot it is SHA-256 again. The argon2 work never actually takes effect in production. (`M1`)
- **Leads are safe.** They are in PostgreSQL and unaffected.

### 2.3 The de facto content pipeline today

`tools/round22/sync-content.js:26-48` (and every other `sync-*.js` / `migrate.js`) writes **both** `data/database.json` and `data/database.seed.json`, and the seed is committed. In other words, the real CMS is "a developer runs a script and pushes the seed". The admin UI is, on live, a preview that writes to a file nobody reads again. Everyone using `/admin` today is doing work that will be thrown away. This must be said plainly to the client and the SEO team.

### 2.4 Options

| Option | How | Pros | Cons | Rough cost |
|---|---|---|---|---|
| **A. Content → the existing PostgreSQL; images → object storage** (recommended) | Add a `content` schema with one `content_documents(key, doc jsonb, version, updated_at, updated_by)` row holding the same document `database.js` already manages. `init()` reads that row (falling back to the seed when absent), `save()` writes it. Images move to Cloudflare R2 / S3 behind a public custom domain; the two multer handlers switch to `memoryStorage` + `sharp` + `putObject`. | Uses a database that is already provisioned, paid for, backed up and documented (`reports/database.md`). Version history and "who changed what" come free. Stateless app — Render can scale, restart and deploy with zero downtime. Images are CDN-served and never lost. | Two work items, not one. Needs a write-conflict rule (last-write-wins + a version column is enough at this scale). Image handlers need rewriting and existing `/upload/...` paths need a one-off migration. | Postgres: **₹0 extra** (same instance). R2: 10 GB storage free, then ~$0.015/GB-month with **no egress charge** — this site's images fit in the free tier. S3+CloudFront equivalent: ~$1–3/month at this traffic. |
| **B. Content → PostgreSQL only; images stay on a Render disk** | As A for content; attach a 1–2 GB Render disk mounted where `upload/` lives. | Smallest image-side change — multer keeps writing to a path. | A Render disk **pins the service to one instance and disables zero-downtime deploys** (the disk cannot be attached to two containers). Disk is not in any backup unless you add one. | Disk ~$0.25/GB-month → ~**$0.25–0.50/month** (≈₹22–45). |
| **C. Render persistent disk for everything** (`data/` + `upload/`) | Mount a disk, point `DB_FILE` and the upload dirs at it. | One config change, no code change beyond two paths. Fastest to ship. | Keeps a single 465 KB JSON file as the content store — no revisions, no concurrency safety, a corrupt write loses everything (the code already anticipates this at `backend/database.js:93-98`). Same single-instance/zero-downtime penalty as B. Needs its own backup job. | ~**$0.25–0.50/month**. |
| **D. Keep the current seed-in-git workflow and turn the CMS read-only on live** | Set `PREVIEW_MODE=true` on Render. The admin becomes an honest read-only view; content changes stay a developer task. | Zero cost. Stops the silent data loss immediately. Honest about what the system is. | The client and the SEO team cannot self-serve — which is the opposite of the stated goal. Not a destination, but a legitimate stop-gap for a week. | ₹0 |

**Recommendation: A, reached in two steps.**

- **Step 1 (this week):** content into PostgreSQL (`A`'s first half). It is a contained change to `backend/database.js` — `init()` and `save()` only; all ~40 call sites stay as they are, because the in-memory shape is unchanged. Keep writing the seed as a disaster fallback. Pair it with `C2` and `H1` so the first thing the SEO team can save is not immediately destroyed.
- **Step 2 (next):** images into R2 with a public custom domain, plus a one-off copy of whatever is currently in `upload/` on the live container before the next deploy erases it.
- **Interim, today:** if Step 1 cannot ship before the next deploy, set `PREVIEW_MODE=true` on Render (option D) so nobody wastes more hours typing into a CMS that discards their work, and tell the SEO team that today's edits are gone.

---

## 3. Inventory of every admin section

Nav source: `frontend/views/admin/layout.ejs:148-215`.

| Section | Route(s) | Edits | Fields in the form | Where it shows publicly | Works? |
|---|---|---|---|---|---|
| **Dashboard** | `GET /admin` (`server.js:1411`) | — | — | — | Yes. Lead counts come from PostgreSQL; falls back to the JSON arrays when `DATABASE_URL` is unset (`server.js:1419-1447`). |
| **Website Pages** | `/admin/pages*` (`server.js:1864-2089`) | `pages[]` | title, heading, subheading, content, ctaText, ctaLink, heroImage, heroUpload (file), altText, thumbnail, **seoTitle, metaDescription, canonicalUrl, indexing**, status, category, type, slug, url | `res.locals.title` / `description` / `robots` for any URL that matches (`server.js:592-600`); body only on `/about` (`about.ejs:55`) and generic CMS pages (`service-detail.ejs`) | Partly. Editing is blocked by `H1`; the list's quick publish toggle destroys data (`C2`); ~20 of the 40 rows point at URLs that 301 or 404 (`H6`); trash/restore lands on a 404 (`H5`). |
| **Appointments / Callbacks / Enquiries** | `/admin/appointments`, `/callbacks`, `/enquiries` (`server.js:1494-1496`) | Leads in PostgreSQL (read + status + retry) | filters: from, to, priority, source, status, search | Not public | Yes. Phone masked in lists, unmasked only on the detail page, every view audited (`server.js:1540-1553`). |
| **Delivery issues** | `/admin/leads/dead` (`server.js:1499`) | Dead-letter deliveries | retry per channel | Not public | Yes. |
| **Doctors & Specialists** | `/admin/doctors*` (`server.js:1574-1630`) | `doctors[]` | name, slug, publishedLive (Super Admin only), speciality, designation, qualifications, image, overview | Cards on `/find-a-doctor`, speciality-page doctor blocks, booking dropdowns, search index, footer | Partly. Saves correctly, but 9 of the 20 stored fields are not on the form — see `H2`. The list shows draft doctors with no indication they are hidden (`M6`). |
| **Clinical Services** | `/admin/services*` (`server.js:1633-1675`) | `departments[]` | name, slug, icon, metaDescription, overview, faqs[], testimonials[] | Nav, footer, `/specialities`, booking, find-a-doctor, sitemap, the four speciality pages | Partly. **FAQs work end-to-end** on all four pages (`v5/faq.ejs:11`, `v4/body.ejs:25`). `metaDescription`, `overview` and `icon` are **inert** on all four live pages (`H4`). No SEO, hero, order, group, status or menu-icon fields (`H3`). |
| **Health Articles** | `/admin/blogs*` (`server.js:1678-1720`) | `blogs[]` | title, slug, date, status, image, excerpt, content | `/blog`, `/blog-details/<slug>` | Partly. Publishing works. No `seoTitle`, `seoDescription`, `imageAlt`, `author` fields although the page reads all four (`blog-detail.ejs:2-3,37`) — see `H7`. Short articles get silently padded with hard-coded paediatric copy (`H8`). |
| **Campaigns & Events** | `/admin/campaigns*` (`server.js:1768-1800`) | `campaigns[]` | title, active, subtitle, description, startDate, endDate, location, image, ctaText, ctaLink | Homepage Rainbow Bridge slides 2–3 (`eventSlides()`, `server.js:170-189`) and `/events` | Yes — but `/events` is force-`noindex` (`server.js:803`) and nothing links to it, so this section only feeds the homepage slider. No image upload (paste a path), no alt text. |
| **Awards** | `/admin/awards*` (`server.js:1724-1766`) | `awards[]` | name, active, detail, body, year, imageUpload (file), removeImage, imageAlt, icon | Homepage Awards section (`awardsForDisplay()`, `server.js:162-165`) | Yes — the best-built section: file upload with a real type filter and size cap, generated AVIF/WebP/JPEG at 400w/800w, alt text, show/hide, reorder. Treat it as the pattern for the others. |
| **Hospital Settings** | `/admin/settings` (`server.js:1803-1862`) | `siteInfo` | 2 emergency numbers, appointment, OPD, WhatsApp, diagnostics, hospital name, email, centre, display number, siteUrl, mapEmbedUrl, address, 5 social links, 3 homepage campaign slots | Header, footer, contact page, every `tel:`/WhatsApp link, JSON-LD, canonical base | Yes. `siteInfo.heroImage/heroImageAlt`, `contactCards`, `parentOrg`, `tagline`, `cin`, `addressNote` are stored and rendered but have no field (`M2`). |
| **(none)** | — | `faqs[]` (the `/faq` page), `careJourney`, `homeSlides`, `sharedBlocks` | — | `/faq`, speciality journeys, the homepage care slider, shared speciality blocks | **No admin screen at all** (`M3`). |

---

## 4. SEO inventory

### 4.1 What the public pages render

| Tag | Rendered at | Source |
|---|---|---|
| `<title>` | `partials/header.ejs:7` | the `title` local each view passes |
| `<meta name="description">` | `partials/header.ejs:10` | the `description` local |
| `<meta name="robots">` | `partials/header.ejs:8` | `previewMode`, else `res.locals.robots` ← `pages[].indexing` (`server.js:598`) |
| `<link rel="canonical">` | `partials/header.ejs:15` | `siteUrl` + (`page.canonicalUrl` ‖ `currentPath`) |
| `og:url` | `partials/header.ejs:16` | `siteUrl` + `currentPath` |
| `hreflang` en / hi / x-default | `partials/header.ejs:45-47` | `origin` + `currentPath` + `?lang=` |
| `<meta name="keywords">` | `partials/header.ejs:11` | **hard-coded, identical on every page** |
| `google-site-verification` | `partials/tracking.ejs:43` | hard-coded |
| Sitemap | `server.js:836-852` | static list + visible departments + published blogs + published non-system `pages[]` |
| `robots.txt` | `server.js:843-848` | code |

### 4.2 Per content type

**Static / CMS pages (`pages[]`)** — the only type with a proper SEO tab (`admin/page-editor.ejs:215-270`).

| Field | CMS | Rendered at | Status |
|---|---|---|---|
| seoTitle | yes | `header.ejs:7` via each view's `page.seoTitle` fallback chain | OK (blocked by `H1`) |
| metaDescription | yes | `header.ejs:10` | OK |
| canonicalUrl | yes | `header.ejs:15` | **broken input type (`H1`)** |
| indexing (robots) | yes | `header.ejs:8` + `server.js:598` | OK |
| altText (hero alt) | yes | **nowhere** — no public template reads `page.altText` | **saved, ignored (`M4`)** |
| heroImage / thumbnail | yes | `about.ejs` does not use it; generic pages use `service-detail.ejs` | mostly ignored |
| slug / url | yes | routing | OK |
| og:title / og:description / og:image | **no** | **nowhere** | **missing (`H9`)** |
| twitter:card | **no** | **nowhere** | **missing (`H9`)** |
| schema | no | homepage emits `MedicalOrganization`/`Hospital` (`index.ejs:360`); breadcrumbs via `partials/breadcrumb.ejs:18` | not editable (fine) |
| hreflang | n/a | `header.ejs:45-47`, automatic | OK |
| sitemap inclusion | implicit (`status === 'published' && !isSystem`) | `server.js:850` | all 40 seeded rows are `isSystem: true`, so **none of them is in the sitemap** |

**Specialities (`departments[]`)**

| Field | CMS | Rendered at | Status |
|---|---|---|---|
| seoTitle / seoTitleHi | **no** | `speciality.ejs:31` | **site uses it, CMS cannot edit (`H3`)** |
| seoDescription / seoDescriptionHi | **no** | `speciality.ejs:33` | **site uses it, CMS cannot edit (`H3`)** |
| metaDescription | **yes** | `speciality.ejs:33` — third in the chain, after `seoDescription` | **inert on all 4 live pages (`H4`)** |
| heroImage / Width / Height / Alt | **no** | `v4/hero.ejs:19-21,58` (IVF only) | **CMS cannot edit (`H3`)** |
| `content.hero.image` / `.alt` | **no** | `v5/hero.ejs:23,65` (the other 3 pages) | **CMS cannot edit (`H3`)** |
| faqs[] + FAQPage schema | **yes** | `v5/faq.ejs:11,30`; `v4/body.ejs:25` | **works** |
| testimonials[] | yes | `partials/speciality-extras.ejs` | works (approved only) |
| overview | yes | `sections.ejs:8` and `service-detail.ejs:88` only | **inert on all 4 live pages (`H4`)** |
| icon | yes | fallback only, `partials/find-care.ejs:19` | near-inert (`H4`) |
| menuIcon | **no** | `partials/header.ejs:214`, `find-care.ejs:19` | CMS cannot edit |
| status / order / group | **no** | `visibleDepartments()` `server.js:72-77`; mega-menu grouping `header.ejs:210` | CMS cannot edit (`H3`) |
| canonical | n/a | `header.ejs:15` → `currentPath` | OK |
| schema `MedicalWebPage` | n/a | `speciality.ejs:67` | OK |
| Hindi | **no** | `speciality.ejs:20,31,33` — only for `content.version === 3`; all four live pages are v4/v5, so Hindi falls back to the Google Translate widget | CMS cannot edit |
| sitemap | automatic | `server.js:838` | OK |

**Doctors (`doctors[]`)**

| Field | CMS | Rendered at | Status |
|---|---|---|---|
| seoTitle / seoDescription | **no** | `doctor-detail.ejs:32` — **currently unreachable**, profiles 301 to `/find-a-doctor` (`server.js:745-751`) | stored, unused while profiles are off (`H2`) |
| imageAlt | **no** | `partials/doctor-card.ejs:15` — the card's `alt` | **live and empty-able; CMS cannot edit (`H2`)** |
| image / bannerImage | image only | `doctor-card.ejs:15`; `doctorHeroPhoto()` `server.js:127-133` | partial |
| status (`draft`) | **no** | `db.getDoctors()` `database.js:142` | **6 doctors are hidden and cannot be unhidden from the CMS (`H2`)** |
| publishedLive | yes (Super Admin) | `doctorIsPublic()` `server.js:91-93` | OK |
| departments[] | **no** | which speciality pages the doctor appears on, `database.js:148-156` | **CMS cannot edit (`H2`)** — 3 doctors have an empty list |
| opdSchedule | **no** | `doctor-detail.ejs:114` (hidden) | CMS cannot edit |
| regNo / experience / expertise / awards / doctorType | **no** | `doctor-card.ejs:27-29`, `find-a-doctor.ejs:449-457` | **regNo and experience are live on the cards; CMS cannot edit (`H2`)** |
| Physician / Person schema | — | **nowhere while profiles are off** | missing |
| sitemap | — | commented out (`server.js:839-841`) | correct, since the URLs 301 |

**Blogs (`blogs[]`)**

| Field | CMS | Rendered at | Status |
|---|---|---|---|
| seoTitle | **no** | `blog-detail.ejs:2` | **site uses it, CMS cannot edit (`H7`)** |
| seoDescription | **no** | `blog-detail.ejs:3` | **site uses it, CMS cannot edit (`H7`)** |
| excerpt | yes | `blog-detail.ejs:3` fallback, cards | OK |
| imageAlt | **no** | `blog-detail.ejs:37` | **site uses it, CMS cannot edit (`H7`)** |
| image | yes | `blog-detail.ejs:37` | OK (paste a path; no upload) |
| status | yes | `database.js:250`, `server.js:881-901` | OK |
| canonical | n/a | `header.ejs:15` → `currentPath` | OK |
| `BlogPosting` / `Article` schema | — | **nowhere** | **missing (`M5`)** |
| author | **no** | byline hard-coded "Medical Team, Neotia Bhagirathi" (`blog-detail.ejs:21`) | not editable |
| sitemap | automatic | `server.js:849` | OK |

### 4.3 Saved-but-ignored, and used-but-not-editable

**CMS saves it, the site ignores it**
- `pages[].altText` — no public template reads it (`M4`).
- `departments[].metaDescription` — loses to `seoDescription` on all four live pages (`H4`).
- `departments[].overview` — not read by `v4/body.ejs` or `v5/body.ejs` (`H4`).
- `departments[].icon` — only a fallback behind `menuIcon` (`H4`).
- `pages[].heroImage` / `thumbnail` for the twelve hand-built core pages, which use their own markup.
- All 40 seeded `pages[]` rows are excluded from the sitemap by `!p.isSystem`.

**The site uses it, the CMS cannot edit it** (never mark any of these removable)
- `departments[].seoTitle`, `seoDescription`, `seoTitleHi`, `seoDescriptionHi`, `heroImage*`, `content.hero.*`, `menuIcon`, `status`, `order`, `group`, `tagline`.
- `doctors[].seoTitle`, `seoDescription`, `imageAlt`, `status`, `departments[]`, `opdSchedule`, `regNo`, `experience`, `bannerImage`.
- `blogs[].seoTitle`, `seoDescription`, `imageAlt`.
- `siteInfo.heroImage`, `heroImageAlt`, `contactCards`, `parentOrg`, `tagline`, `cin`, `addressNote`.
- Site-wide `faqs[]`, `careJourney`, `homeSlides`, `sharedBlocks`.

---

## 5. Gap list — "Hero Banner & Media" and "SEO & Meta Tags"

The target is every content type carrying both blocks. Here is exactly what each is missing. (`partials/header.ejs` needs the Open Graph / Twitter tags added once, `H9`, or the per-type OG fields below have nothing to render into.)

### Specialist Doctors & Medical Faculty — `admin/doctor-form.ejs`
- **Hero Banner & Media — missing entirely:** photo upload (today: paste a path), `imageAlt`, `bannerImage` + upload, focal point / crop guidance, OG image.
- **SEO & Meta Tags — missing entirely:** `seoTitle`, `seoDescription`, canonical, robots/noindex, `ogTitle`, `ogDescription`, `ogImage`.
- **Also missing (not SEO, but needed):** `status` (draft/live), `departments[]` multi-select, `opdSchedule` rows, `regNo`, `experience`, `expertise`, `awards`, `designation` is present, `doctorType`.

### Clinical Services & Departments — `admin/service-form.ejs`
- **Hero Banner & Media — missing entirely:** `heroImage` + upload, `heroImageAlt`, `heroImageWidth/Height`, `heroImageSide`, `menuIcon` upload, `media[]` gallery, OG image. For the three v5 pages the hero is read from `content.hero.image/alt/width/height`, so the field must write there, not to `heroImage`, or it will have no effect.
- **SEO & Meta Tags — missing:** `seoTitle`, `seoDescription`, `seoTitleHi`, `seoDescriptionHi`, canonical, robots/noindex, OG title/description/image. `metaDescription` exists but is inert — either promote it to write `seoDescription` or relabel it "card summary".
- **Also missing:** `status` (draft/live — this is how a speciality is hidden), `order`, `group` (woman/child/support), `tagline`.

### Health Articles & Blog Posts — `admin/blog-form.ejs`
- **Hero Banner & Media — missing:** featured-image upload (today: paste a path), `imageAlt`, OG image. `image` field exists.
- **SEO & Meta Tags — missing entirely:** `seoTitle`, `seoDescription`, canonical, robots/noindex, OG/Twitter fields.
- **Also missing:** `author`, category/tag, a real publish date (`date` is free text — `"December 2025"`), `BlogPosting` schema fields.

### Homepage and static pages — `admin/page-editor.ejs`
- **SEO & Meta Tags — present and the best in the CMS:** seoTitle (with a 60-char counter), metaDescription (160-char counter), canonicalUrl, robots, live snippet preview. **Missing:** OG/Twitter fields; and `canonicalUrl` is unusable (`H1`).
- **Hero Banner & Media — present:** heroImage path, file upload, altText, thumbnail. **Missing:** image width/height (so `pages[]` cannot supply CLS-safe dimensions), OG image, and — the real problem — the twelve hand-built core pages (homepage, about, contact, find-a-doctor…) do not read `heroImage`/`altText` at all, so the block is decorative for them (`M4`).
- **Missing per-page:** the homepage's hero slides, care slider and campaign slots live in three different places (`index.ejs`, `homeSlides[]`, `siteInfo.homeCampaigns`) and only the last is editable.

**Suggested shared shape** (so this is built once): a `seo` object — `{ seoTitle, seoDescription, canonical, robots, ogTitle, ogDescription, ogImage, ogImageAlt }` — and a `hero` object — `{ image, imageAlt, width, height, focal }` — reused by all four forms, with one partial per block and one normaliser in `backend/database.js`. `admin/award-form.ejs` + `backend/lib/award-images.js` already demonstrate the upload half correctly; copy that.

---

## 6. Can the client add a 5th speciality today?

**Partly. It will appear and be bookable, but it will not look like the other four, and it will have no SEO.**

What works out of the box after `POST /admin/services/new`:

| Thing | Works? | Why |
|---|---|---|
| Page at `/<slug>` | **Yes** | `server.js:2092-2109` renders `speciality.ejs`; with no `content` object it falls to the legacy renderer `partials/speciality/sections.ejs` |
| `/specialities` listing | **Yes** | `specialities.ejs:168` iterates all visible departments |
| Footer links | **Yes** | `partials/footer.ejs:36` |
| Mobile nav | **Yes** | `partials/header.ejs:187` |
| Booking form dropdowns | **Yes** | `partials/booking-form.ejs:68`, `speciality-booking.ejs:73` |
| Find a Doctor by speciality | **Yes** | `server.js:712-730` |
| Sitemap | **Yes** | `server.js:838` |
| `MedicalWebPage` schema | **Yes** | `speciality.ejs:67` (generic) |
| Search index | **Yes** | `searchData()` `server.js:815-822` |

What breaks or is missing:

1. **Desktop mega-menu: absent.** `partials/header.ejs:210` filters by `d.group === 'woman'|'child'|'support'`, and the form has no group field, so a new speciality is never grouped. (`H3`)
2. **If you do set a group by hand, the menu renders a broken image** — `header.ejs:214` uses `dept.menuIcon` with no fallback, and `menuIcon` is not on the form. (`M7`)
3. **Menu/listing order is arbitrary.** No `order` field; `visibleDepartments()` sorts unset as `999`, so new entries pile up at the end. (`H3`)
4. **No way to keep it hidden while it is written.** `status: "draft"` is the hide switch and there is no field for it, so the page is live the moment it is created. (`H3`)
5. **It will look nothing like the other four.** The three redesigned pages render `v5/body.ejs`, which includes a **hand-written EJS file per slug** (`partials/speciality/v5/sections/<slug>.ejs` — only `gynaecology`, `maternity-and-obstetrics`, `paediatrics-and-neonatology` exist). A fifth speciality cannot be version 5 from the CMS; it gets the older `sections.ejs` layout. This is the single biggest gap for "the client must be able to add more later".
6. **No SEO fields, no hero image, no hero alt** (see §5).
7. **No Hindi.** `content.hi` only exists for `version === 3` pages; a new one falls back to the Google Translate widget.
8. **`FAQPage` schema and FAQs do work** — the one bright spot.

To make it genuinely work: add `status`, `order`, `group`, `menuIcon`, hero and SEO fields to the service form; give `header.ejs:214` a `menuIcon || icon || '/img/plus.png'` fallback; and build **one data-driven v5 section renderer** (the three existing files share most of their structure — conditions grid, tabs, "when to see", facility band) so a new speciality can get the current design from data alone.

---

## 7. Doctors — is the model ready for individual pages later?

**The data model is close; the CMS is not.** The fields the future page needs are already in `doctors[]` and `doctor-detail.ejs` is still intact, so switching profiles back on is genuinely a small code change (`server.js:739-782`: delete the redirect, uncomment the route, restore the sitemap loop at `839-841` and the `View Profile` link at `admin/doctors.ejs:45-51`).

Present in the data: `name, slug, speciality, designation, experience, qualifications, regNo, image, imageAlt, bannerImage, departments[], opdSchedule[], overview, seoTitle, seoDescription, awards, expertise, publishedLive, status, doctorType`.

Current reality in the seed: **11 of 13 doctors have an empty `overview`** and 5 have no `seoTitle`. So the page would render a hero and an empty body.

**Add now, so it can be switched on without another data migration:**
1. **Every field above onto the doctor form** — especially `status`, `departments[]`, `imageAlt`, `opdSchedule`, `seoTitle`, `seoDescription`, `regNo`, `experience`. Without these the SEO team cannot prepare profiles in advance (`H2`).
2. **A photo upload** mirroring `award-form.ejs` (type filter, size cap, generated AVIF/WebP, explicit width/height) rather than a pasted path.
3. **A per-doctor hero block** — `bannerImage` + alt + dimensions — since `doctorHeroPhoto()` (`server.js:127-133`) currently guesses a `-ban` twin off disk.
4. **`Physician`/`Person` JSON-LD** wired to the same fields, plus `MedicalClinic.employee` on the speciality pages. `doctor-detail.ejs:216` already has a block to extend.
5. **A "profile ready" flag distinct from `publishedLive`** — or simply document that `publishedLive: false` + a filled `overview` is the review state. The mechanism exists (`server.js:85-93`) and is well-designed; it just needs a form field and a column in the list.
6. **Languages:** no Hindi fields exist for doctors at all. If profiles ship bilingual, add `overviewHi`, `designationHi`, `seoTitleHi`, `seoDescriptionHi` now.

---

## 8. Bugs

Ordered by severity; full detail in the register (§11).

| ID | Where | What |
|---|---|---|
| `C2` | `admin/pages.ejs:425-440` + `server.js:1947-1986` + `database.js:727-735` | Quick publish/unpublish wipes title, slug, content and **every SEO field** on that page. Verified by executing the real code path. |
| `H1` | `admin/page-editor.ejs:242` | `<input type="url">` holding a path — the Website Page form cannot be submitted. |
| `H5` | `server.js:1990`, `1996` | `res.redirect('back')` was removed in Express 5 (5.3.0 installed). Trash and Restore send the browser to a non-existent path → 404. |
| `H6` | `data/database.seed.json` `pages[]` | ~20 of 40 rows are URLs that 301 (`/paediatrics`, `/fertility-ivf`, `/doctor/*`) or 404 (`/blog-details/<old slugs>`), and there is **no row for any of the four live speciality pages or the three live blog posts**. The SEO team's inventory points at the wrong pages. |
| `H8` | `blog-detail.ejs:43-50` | An article whose `content` is ≤50 characters silently renders hard-coded paediatric clinical copy as if it were the article — on a hospital site, that is a content-integrity problem, not a cosmetic one. |
| `M7` | `partials/header.ejs:214` | `dept.menuIcon` with no fallback → broken `<img src="">` for any speciality without one. |
| `M8` | `admin/services.ejs:28` | `dept.icon.startsWith(...)` throws if `icon` is absent, taking down the whole Clinical Services screen with "Admin rendering error". All 27 seeded rows have one, so this fires only for a department created by a script. |
| `M9` | `server.js:1652`, `1668` | `faqsFromForm` / `testimonialsFromForm` always return an array, so saving a department whose FAQ rows were removed in the browser silently replaces the stored list with `[]`. No confirmation, no revision to recover from. |
| `M10` | `admin/doctors.ejs:56`, `admin/pages.ejs:417,450` | `confirm('… <%= doc.name %> …')` escapes for HTML, not for a JS string literal. A name containing an apostrophe breaks the handler and the button stops working. |
| `M11` | `server.js:496` + Cloudflare in front of Render | `trust proxy` is set to `1` but there are two proxies (Cloudflare → Render). `req.ip` is then likely the Cloudflare edge address, so the per-IP spam limits in `lib/security.js:113-114` bucket **all visitors through one PoP together** — the 30/minute hard block could refuse real bookings. Verify against `leads.rate_limits` key spread before changing; the fix is `trust proxy = 2` or reading `CF-Connecting-IP`. |
| `L1` | `server.js:1032-1035` | Comment states the live instance runs without `NODE_ENV=production`. The live `strict-transport-security` header proves it does. Stale comment that could mislead the next change to `trackingEnabledFor`. |
| `L2` | `server.js:1595-1608` | `/admin/doctors/new` posts straight into `db.saveDoctor(req.body)` with no validation — a blank `name` creates an unnamed doctor whose slug generation then throws. |
| `L3` | `database.js:205`, `266`, `235` | IDs are `Math.max(...) + 1`. Delete the highest-numbered record, add a new one, and it reuses that id. Harmless today, a problem once anything references ids externally. |

---

## 9. Unnecessary items

**Safe to remove** — nothing SEO-related is on this list.

| Item | Why it is safe |
|---|---|
| `frontend/views/admin/appointments.ejs` (121 lines) | No route renders it. `/admin/appointments` renders `leads` (`server.js:1494`). Superseded by the PostgreSQL lead screens. Keep a copy in git history. |
| `frontend/views/admin/enquiries.ejs` (93 lines) | Same — `/admin/enquiries` renders `leads` (`server.js:1496`). |
| `public/` at the repo root | Empty directory. Everything is served from `frontend/public/`. |
| `backend/lib/leads.js` (161 lines) | Not required anywhere; `CLAUDE.md` already records it as retired, replaced by `crm/pipeline/`. |
| `tools/lead-webhook.gs` | Pre-Round-6 Apps Script, replaced by `crm/apps-script/lead-hub.gs`. |
| `data/*.bak`, `data/database.backup-round*.json` (18 files, ~7 MB) | Point-in-time backups from rounds 2–21, all git-ignored. Move them off the working copy rather than delete, then stop adding new ones once content is in PostgreSQL. |

**Do not remove**

| Item | Why |
|---|---|
| `pages[]` rows for redirected URLs (`H6`) | They are the SEO team's historic title/description record for pages that were merged. **Flag them as "redirected — edits have no effect", do not delete.** Deleting would lose the only copy of that copy. |
| `departments[].contentArchive`, `faqsArchiveRound17`, `faqsArchiveRound19`, `seoDescriptionDraft*` | Archived client copy and drafted SEO text. Not rendered, but it is the client's words and SEO drafting. Leave in place. |
| The 23 draft departments and 62 draft blogs | Each carries a full `seoTitle` + `metaDescription` the SEO team wrote, and the drafts are the backlog. Hidden, not dead. |
| `frontend/views/partials/speciality/content.ejs`, `content-v2.ejs`, `content-v3.ejs`, `v4/*`, `sections.ejs` | `content-v3` renders nothing today but `v4/*` renders IVF right now, and `sections.ejs` is the renderer **any new CMS speciality falls back to** (§6). All still load-bearing. |
| `frontend/views/doctor-detail.ejs` + `backend/lib/doctor-profile.js` | Deliberately preserved for when profiles come back (§7). |
| `frontend/views/paediatric-*.ejs`, `cardiac-cath-lab.ejs` (10 files) | Legacy per-speciality views for draft departments. They only render if a department is republished with that slug (`server.js:2103-2107`). Technically removable, but they are the only copy of that page's layout and the brief says more specialities are coming — leave until the data-driven renderer (§6.5) exists. |

---

## 10. Security

**What is already right** — the Round 6 work was done properly, for the lead path:

- argon2id password hashing with sane parameters, legacy SHA-256 migrated on first login, timing-equalised unknown-user path (`backend/lib/admin-auth.js:21-67`).
- Login lockout: 5 failures → 15 minutes, stored in PostgreSQL so it survives restarts, with an in-memory fallback (`lib/security.js:196-226`).
- Session regenerated on login (`server.js:1386-1393`); cookie `httpOnly`, `SameSite=Strict`, `Secure` in production, 12-hour expiry (`server.js:498-505`).
- CSP with `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, nosniff, Referrer-Policy, Permissions-Policy, HSTS — all confirmed present on the live response.
- Lead forms: same-origin check + CSRF double-submit with `timingSafeEqual`, 20 KB body cap, per-IP flood block, soft spam signals that never drop a lead (`lib/security.js:74-192`).
- CSV export is Super Admin only and formula-injection-safe (`server.js:1513-1538`).
- Phone numbers masked everywhere but the audited detail view; `/api/internal/deliver` uses a constant-time bearer comparison (`server.js:1310-1318`).
- Startup refuses to run in production with missing or placeholder secrets (`lib/security.js:237-255`).
- `npm audit --omit=dev`: **0 vulnerabilities**. Full `npm audit`: 4 moderate, all from `cheerio` → `css-what`, a **devDependency used only by the test suite** — not shipped. Five packages are a minor version behind (`argon2`, `dotenv`, `double-metaphone`, `helmet`, `nodemailer`); none has an advisory.

**What is missing — the admin CMS was not included in that work:**

| ID | Issue | Detail |
|---|---|---|
| `H10` | **No CSRF protection on any `/admin` POST** | `security.csrfSeed()` runs for every request (`server.js:507`) and `csrfOk()` exists, but `formGate()` is only attached to the lead endpoints. None of the ~25 admin POSTs checks a token (`server.js:1605-2089`). Partially mitigated by `SameSite=Strict` on the session cookie — a cross-site POST arrives without a session and is bounced to login — so this is defence-in-depth, not an open hole today. Add `csrfOk()` to an admin gate before anything relaxes `SameSite`. |
| `H11` | **Unrestricted file upload on the page editor** | `const pageUpload = multer({ storage: pageStorage })` (`server.js:403`) — **no `fileFilter`, no `limits`**. Any extension and any size is accepted, written under `frontend/public/upload/pages/` and served by `express.static`. An uploaded `.svg` or `.html` is then same-origin content, and `script-src` carries `'unsafe-inline'`, so it executes as the site. Path traversal is **not** possible (`path.basename` + `[^a-z0-9_-]` strip, `server.js:396-400`), and the admin gate runs before multer. Fix: copy `awardUpload` (`server.js:409-415`) — MIME + extension allow-list and a size cap. |
| `H12` | **Stored XSS via rich content** | `blog-detail.ejs:42` (`<%- blog.content %>`), `about.ejs:55` (`<%- page.content %>`), `service-detail.ejs:88` (`<%- department.overview %>`) render admin-supplied HTML raw. With `'unsafe-inline'` in `script-src` (`lib/security.js:38`) an injected `<script>` runs. Admin-only input, so the realistic threat is a compromised or shared admin account and a hostile paste, not an anonymous attacker. Fix: sanitise on save with an allow-list, and/or move to nonce-based CSP (already logged as open item 1 in `reports/security.md`). |
| `M1` | **Password hashing silently reverts to SHA-256 on every boot** | §2.2. `hashPassword()` (`database.js:15-17`) is plain `sha256(password + PASSWORD_SALT)` — fast, one site-wide salt, no per-user salt. It is only ever the migration source, but on Render it is what is actually stored at all times, because the argon2 upgrade is written to the ephemeral file. Fixed automatically by `C1`. |
| `M12` | **One shared account; no user management** | `ensureAdmin()` creates exactly one `SuperAdmin` from `ADMIN_USERNAME`/`ADMIN_PASSWORD` (`database.js:54-71`). There is no screen to add a user, change a password or assign the `Moderator` role, so the SEO team, the client and the agency all share one credential held in Render's environment. The role system itself is sound (`admin-auth.js:69-84`) — a Moderator is correctly limited to leads — but nothing can use it. |
| `M13` | **No audit trail for content changes** | `auditAdmin()` (`server.js:609-615`) writes to `leads.audit_log` for lead views, status changes, exports and logins only. Doctors, Specialities, Blogs, Campaigns, Awards and Settings writes record nothing, and only `pages[]` keeps revisions (20 deep, `database.js:712-724`). After an unwanted change there is no way to see who did it or revert it. |
| `M11` | **Per-IP rate limits probably bucket on the Cloudflare edge** | See §8. |
| `L4` | **CSP `'unsafe-inline'` for scripts and styles** | Known and documented (`reports/security.md` open item 1). It is what turns `H11`/`H12` from nuisances into real XSS. |
| `L5` | **Admin layout loads Bootstrap, Font Awesome and Google Fonts from three CDNs** | `admin/layout.ejs:13-17`. The public site was moved to self-hosted assets in Round 16; the admin was not. Third-party script on the one surface that holds a session. |
| `L6` | **Access control is path-regex based** | `requireAdmin` (`server.js:631-645`) derives the Moderator check from `req.path`. It is correct for every route present, but a new `/admin/...` route is permitted-by-default for Super Admin and denied-by-default for Moderator only if the regex list in `admin-auth.js:76-80` is not accidentally broadened. Prefer per-route role declarations as the surface grows. |

---

## 11. Usability for a non-technical person

| Task | How hard today | What confuses |
|---|---|---|
| **Publish a blog post** | Medium | The form is clear and short, but: "Published Date" is a free-text box that defaults to `December 2025`, so posts are dated wrongly; there is no image upload (you must already know a path like `/upload/fileManager/blog/…`); there is no SEO section at all; and a short draft is silently padded with unrelated clinical copy (`H8`). The Articles list shows all 65 posts with 62 drafts and no filter or search. |
| **Edit a speciality page** | **Very hard — mostly impossible** | The person opens "Clinical Services", sees **27 rows** (23 of them hidden drafts, with no badge saying so), finds Gynaecology, edits "Meta Description" and "Overview Content" — and **neither changes anything on the live page** (`H4`). The actual page copy is in `departments[].content` version 5, which the form does not show and cannot reach. This is the single worst experience in the CMS: it looks like it worked, the page is unchanged, and nothing tells them why. |
| **Change a doctor** | Medium for the 8 visible fields, impossible for the rest | The Doctors list shows all 13 including the 6 hidden ones, with no status column, and there is no status field, so a hidden doctor cannot be brought back. Which speciality pages a doctor appears on is `departments[]`, not the single "Speciality" dropdown on the form — a mismatch that is impossible to guess. The form has no photo upload and no alt text. |
| **Change a phone number or address** | Easy | `/admin/settings` is well labelled and the change propagates everywhere. The best-working screen in the CMS. |
| **Add an award** | Easy | Real upload, alt text, show/hide, reorder. The model for the rest. |
| **Edit homepage SEO** | Easy to find, **impossible to save** | `/admin/pages/edit/1` → SEO tab is genuinely good (character counters, Google snippet preview). Then Save silently refuses because of `H1`. |
| **Anything, on live** | Pointless | Whatever does save is discarded at the next deploy (`C1`). |

**Cheap wins, in order of relief per hour:**
1. Fix `H1` and `C2` — the SEO team can then actually use the one good screen.
2. Add a **Status** column + badge to the Doctors, Clinical Services and Articles lists, and a Status field to the doctor and service forms. Three columns, one field each; removes most of the confusion above.
3. Put a plain banner on the Clinical Services edit form naming which fields are live for that page and which are not, until §5 is built.
4. Add a **"View page"** link beside every Save button (Awards and Services have it; Pages, Doctors and Articles do not), and a visible "Saved" confirmation on the doctor/service/blog forms — they currently redirect with no message.
5. Replace all four "paste a path" image fields with the Awards upload.

---

## 12. Quick wins for the next step

### (a) Third GTM container `GTM-K2MQDSR9`

**Where:** `frontend/views/partials/tracking.ejs` — the single place every ID lives. It is included three times by `partials/header.ejs` (line 4 `head-top`, line 125 `head-end`, line 128 `body-top`) and nowhere else, so one edit covers every public page. It is gated by `trackingEnabled` (`server.js:1043-1046`), which is true only for requests to the `SITE_URL` host, outside preview, off Vercel, and never on `/admin` — exactly the behaviour you want.

**Head snippet** — add inside the `trackingSlot === 'head-top'` branch, after line 33:

```html
<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-K2MQDSR9');</script>
<!-- End Google Tag Manager -->
```

**Body snippet** — add inside the `trackingSlot === 'body-top'` branch (around line 64), so it lands immediately after `<body>` via `header.ejs:128`:

```html
<!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-K2MQDSR9"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->
```

**CSP changes needed: none for the container itself.** `backend/lib/security.js` already allows `https://*.googletagmanager.com` in `script-src` (line 41) and `frame-src` (line 54), `'unsafe-inline'` covers the loader IIFE (line 38), and `img-src https:` covers its beacons (line 48). Two caveats:

1. **Any tag you later add inside the container needs its own CSP entry.** Microsoft Clarity, Hotjar, LinkedIn Insight, a chat widget — each needs its origin added to `script-src` and `connect-src` in `lib/security.js:38-50`. Decide what goes in the container before shipping, or the tags will fire into a CSP wall.
2. **The two existing containers do not use the standard snippet** (`tracking.ejs:27,33` load `gtm.js` with a bare `<script async src>` and no `gtm.start` dataLayer push, and neither has an `ns.html` noscript iframe). They therefore never fire GTM's own "Container Loaded" timing and have no no-JS fallback. Consider converting all three to the standard snippet in the same change — all three share one `dataLayer`, and `gtag()`/`gtag('js', …)` must stay defined exactly once (the comment at `tracking.ejs:12-13` is the rule to preserve).

### (b) Homepage meta title and description

- **Set at:** `data/database.json` / `database.seed.json` → `pages[]` id **1** (`url: "/"`, `slug: "homepage"`, `isSystem: true`), fields `seoTitle` and `metaDescription`.
- **Read at:** `frontend/views/index.ejs:9-10` — `page.seoTitle` / `page.metaDescription` with a hard-coded fallback, passed into `partials/header.ejs:7,10`. The managed-page middleware also sets them at `server.js:592-600`, but the explicit `include` locals win.
- **Current live values** (verified by fetching the page): `Woman and Child Care Centre in Raipur | Neotia Bhagirathi` and `Neotia Bhagirathi Woman and Child Care Centre, Raipur: care for women and children, from pregnancy and childbirth to your child's growth.` Both are **identical to the hard-coded fallbacks**, so they will not visibly change if the data is lost.
- **Can the SEO team edit them in the CMS?** They can find them — `/admin/pages/edit/1` → SEO tab, with a character counter and snippet preview. **They cannot save them**, because of `H1`. And even once that is fixed, the change will not survive the next deploy until `C1` is fixed. Both blockers are in Phase 1 below.

---

## 13. Findings register

### Critical

| ID | File:line | Why it matters | Fix |
|---|---|---|---|
| **C1** | `backend/database.js:12`, `102-112`, `124-130`; `.gitignore:11,19,21` | Every CMS edit and every uploaded image on the live site is destroyed at the next Render restart or redeploy, with no warning to the person who made it. The SEO team is being asked to work in a system that discards their work. | Move the content document into the existing PostgreSQL (`content_documents` jsonb row) and images into object storage — §2.4 option A. Interim: `PREVIEW_MODE=true` on Render so the CMS is honestly read-only. |
| **C2** | `frontend/views/admin/pages.ejs:425-440` → `backend/server.js:1947-1986` → `backend/database.js:727-735` | The list's one-click Publish/Unpublish posts only `id` and `status`. The route then builds every other key as `undefined`, and `{...page, ...pageData}` overwrites the stored values with those `undefined`s. **Verified:** page 3 lost `seoTitle`, `metaDescription`, `canonicalUrl`, `indexing`, `title`, `slug` and `content`. Irrecoverable on live, where revisions do not persist either. | Two independent fixes, apply both: (a) in `savePage`, strip `undefined` before the merge — `Object.fromEntries(Object.entries(pageData).filter(([,v]) => v !== undefined))`; (b) give the toggle its own narrow route (`POST /admin/pages/status/:id`) that only touches `status`. |

### High

| ID | File:line | Why it matters | Fix |
|---|---|---|---|
| **H1** | `frontend/views/admin/page-editor.ejs:242` | `<input type="url">` containing `/experience`. Browser constraint validation refuses the submit, so the SEO team cannot save **any** Website Page edit — including the homepage title and description. | Change to `type="text"` with a `pattern` allowing a path or an absolute URL, and validate server-side in `server.js:1947`. |
| **H2** | `frontend/views/admin/doctor-form.ejs` (whole file) | 9 of 20 stored doctor fields have no form field. `imageAlt`, `regNo` and `experience` are live on the public cards; `status` is how the 6 hidden doctors are hidden; `departments[]` decides which speciality pages a doctor appears on. None is editable. | Add the Hero Banner & Media and SEO & Meta Tags blocks plus `status`, `departments[]` multi-select, `opdSchedule` rows, `regNo`, `experience`, `expertise` — §5. |
| **H3** | `frontend/views/admin/service-form.ejs` (whole file) | No SEO fields, no hero fields, no `status`/`order`/`group`/`menuIcon` for the content type the business is built on. A new speciality cannot be hidden while it is written, ordered, put in the mega-menu, or given a title and description. | Same two blocks plus the four structural fields; hero must write `content.hero.*` for v5 pages and `heroImage*` for v4 — §5, §6. |
| **H4** | `frontend/views/speciality.ejs:33`; `v4/body.ejs`, `v5/body.ejs` vs `admin/service-form.ejs:30,35,25` | The three fields the service form *does* offer — `metaDescription`, `overview`, `icon` — are all inert on the four live speciality pages. Someone edits them, saves, sees no change, and has no way to find out why. | Point the form's description field at `seoDescription` (keeping `metaDescription` as a card summary), relabel `overview` as "legacy pages only" or hide it for v4/v5, and replace `icon` with `menuIcon`. Until then, a banner on the form naming what is live. |
| **H5** | `backend/server.js:1990`, `1996` | `res.redirect('back')` was removed in Express 5 (5.3.0 is installed). Trashing or restoring a page sends the browser to a path that does not exist → the 404 page. The action succeeds; the user sees a 404 and assumes it failed. | `res.redirect(req.get('referer') || '/admin/pages')`, with a same-host check. |
| **H6** | `data/database.seed.json` → `pages[]` ids 13–37 | ~20 of the 40 SEO records describe URLs that 301 (`/paediatrics`, `/obstetrics-gynaecology`, `/fertility-ivf`, `/doctor/*`) or 404 (`/blog-details/<superseded slugs>`), while the four live speciality pages and three live blog posts have **no row at all**. The SEO team's working inventory points at the wrong pages, and edits there do nothing. | Add rows for the four speciality pages and three live posts; mark the redirected rows read-only with a "redirected to X" note in the list. **Never delete them** — they hold copy that exists nowhere else. |
| **H7** | `frontend/views/admin/blog-form.ejs` vs `blog-detail.ejs:2-3,37` | The blog page reads `seoTitle`, `seoDescription` and `imageAlt`; the form offers none of them. The three live posts only have them because a script wrote them. Every new post the client writes ships with no title tag of its own and an image alt that falls back to the headline. | Add the SEO & Meta Tags and Hero Banner & Media blocks, plus `author` and a real date field — §5. |
| **H8** | `frontend/views/blog-detail.ejs:43-50` | An article with `content.length <= 50` renders ~150 words of hard-coded paediatric clinical advice as if it were the article — including "when to seek specialist advice" guidance. On a hospital site that is a clinical-content risk, and nothing in the CMS warns the author. | Delete the fallback; render the excerpt plus a clear empty state, and block publishing an article with no body. |
| **H9** | `frontend/views/partials/header.ejs:13-17` | Only `og:url` exists. No `og:title`, `og:description`, `og:image`, `og:type`, `og:site_name`, no `twitter:card`. Every share of every page — including paid social landing on the speciality pages — renders as a bare link with no image. | Add the full OG/Twitter set to `header.ejs` driven by the existing `title`/`description` locals plus a new `ogImage` local, defaulting to a brand image; then add `ogImage`/`ogImageAlt` to the four forms (§5). |
| **H10** | `backend/server.js:1605-2089` (every admin POST) | No admin write checks a CSRF token, although `csrfSeed`/`csrfOk` already exist. Currently held shut only by `SameSite=Strict` on the session cookie — a single cookie-attribute change would open it. | Add an admin gate that calls `security.csrfOk(req)` and render `csrfToken` as a hidden field in every admin form (`admin/layout.ejs` can emit it once). |
| **H11** | `backend/server.js:403` | `multer({ storage: pageStorage })` with no `fileFilter` and no `limits`: any extension, any size, written into a publicly served directory. An uploaded SVG or HTML file becomes same-origin executable content under a CSP that allows inline script. Also an unbounded-disk-write path. | Copy `awardUpload` (`server.js:409-415`): MIME allow-list `image/(jpeg|png|webp)`, matching extension check, and a size cap. |
| **H12** | `blog-detail.ejs:42`, `about.ejs:55`, `service-detail.ejs:88` | Admin-supplied HTML is rendered raw into pages served under a CSP with `script-src 'unsafe-inline'`. With one shared admin account (`M12`) and no audit trail (`M13`), a hostile or careless paste is both plausible and untraceable. | Sanitise on save with an element/attribute allow-list; longer term move to nonce-based CSP (`reports/security.md` open item 1). |

### Medium

| ID | File:line | Why it matters | Fix |
|---|---|---|---|
| **M1** | `backend/database.js:15-17`, `54-71`; `backend/lib/admin-auth.js:56-62` | The argon2id upgrade is written to the ephemeral file, so production permanently stores `sha256(password + PASSWORD_SALT)` — fast, one site-wide salt. | Resolved by `C1`. Afterwards, verify once that `argon2Hash` is present and `passwordHash` gone. |
| **M2** | `frontend/views/admin/settings.ejs` | `siteInfo.heroImage`, `heroImageAlt`, `contactCards`, `parentOrg`, `tagline`, `cin`, `addressNote` are rendered publicly but have no field. | Add them, or document them as developer-managed. |
| **M3** | no route | Site-wide `faqs[]` (the `/faq` page), `careJourney`, `homeSlides`, `sharedBlocks` have no admin screen at all. | Add a small "Site content" screen, or document them as developer-managed. |
| **M4** | `admin/page-editor.ejs:187` vs the public templates | `pages[].altText` is collected, stored and shown in the SEO preview but **no public template reads it**. The hero image and thumbnail fields are likewise ignored by the twelve hand-built core pages. | Either wire them into the templates or label the block "used by custom pages only". |
| **M5** | `frontend/views/blog-detail.ejs` | No `BlogPosting`/`Article` JSON-LD — only `BreadcrumbList`. Health articles are exactly the content type that benefits most from it. | Add `BlogPosting` with `headline`, `description`, `image`, `datePublished`, `author`, `publisher`, built from the same fields as `H7`. |
| **M6** | `admin/doctors.ejs:17-22`; `admin/services.ejs:16-21`; `admin/blogs.ejs` | The lists show hidden and live records mixed with no status column — 6 of 13 doctors, 23 of 27 departments and 62 of 65 articles are hidden. | Add a Status column and badge to all three lists (the CSS classes `badge-status-draft` / `-published` already exist in `admin/layout.ejs:126-128`), plus a filter. |
| **M7** | `frontend/views/partials/header.ejs:214` | `dept.menuIcon` with no fallback → `<img src="">` in the desktop mega-menu for any speciality without one, which is every speciality the CMS can create. | `dept.menuIcon \|\| dept.icon \|\| '/img/plus.png'`, as `find-care.ejs:19` already does. |
| **M8** | `frontend/views/admin/services.ejs:28` | `dept.icon.startsWith(...)` throws on an absent `icon`, taking down the whole Clinical Services screen. | Guard it the way `service-detail.ejs:48` already does. |
| **M9** | `backend/server.js:1652`, `1668` + `373-383` | Saving a department always replaces `faqs` and `testimonials` with whatever the form posted, so removing rows in the browser silently deletes stored content with no confirmation and no revision to recover from. | Only replace when the form actually carried those row groups (a hidden marker field), and add revisions to departments as `pages[]` has. |
| **M10** | `admin/doctors.ejs:56`; `admin/pages.ejs:417`, `450` | `confirm('… <%= name %> …')` is HTML-escaped but not JS-escaped; an apostrophe in a name breaks the handler and the button silently stops working. | Move the name into a `data-` attribute and read it in JS, or escape with `JSON.stringify`. |
| **M11** | `backend/server.js:496` | `trust proxy = 1` with two proxies (Cloudflare → Render) likely makes `req.ip` the Cloudflare edge address, so the 30/minute hard flood block (`lib/security.js:114`) buckets everyone behind one PoP together and could refuse genuine bookings. | Check the key spread in `leads.rate_limits`, then set `trust proxy = 2` or read `CF-Connecting-IP`. |
| **M12** | `backend/database.js:54-71` | One shared `SuperAdmin` for the agency, the client and the SEO team; no screen to add a user, change a password or assign the existing `Moderator` role. | Add a Users screen on top of `admin-auth.js`, which already supports the roles. |
| **M13** | `backend/server.js:609-615` | Content writes (doctors, services, blogs, campaigns, awards, settings) record nothing. Only `pages[]` keeps revisions, 20 deep. After an unwanted change there is no "who" and no "undo". | Call `auditAdmin()` on every admin write, and extend the `pages[]` revision pattern to doctors, departments and blogs. |

### Low

| ID | File:line | Why it matters | Fix |
|---|---|---|---|
| **L1** | `backend/server.js:1032-1035` | Comment claims live runs without `NODE_ENV=production`; the live HSTS header proves otherwise. Could mislead the next change to tracking. | Correct the comment. |
| **L2** | `backend/server.js:1605-1608` | `db.saveDoctor(req.body)` with no validation; a blank name throws in slug generation. | Validate name/slug server-side. |
| **L3** | `backend/database.js:205`, `235`, `266` | `Math.max(...) + 1` ids are reused after a delete. | Use a monotonic counter once content is in PostgreSQL. |
| **L4** | `backend/lib/security.js:38`, `42` | `'unsafe-inline'` is what makes `H11`/`H12` exploitable. Already documented. | Nonce-based CSP once inline scripts are extracted. |
| **L5** | `frontend/views/admin/layout.ejs:13-17` | The admin — the one surface holding a session — loads scripts and fonts from jsDelivr, cdnjs and Google Fonts, while the public site was self-hosted in Round 16. | Self-host the admin's Bootstrap, Font Awesome and font, as the public site does. |
| **L6** | `backend/server.js:631-645`; `admin-auth.js:76-80` | Role enforcement is a path-regex list rather than a per-route declaration; correct today, fragile as routes are added. | Declare the required role on each route. |
| **L7** | `frontend/views/partials/header.ejs:11` | One hard-coded `<meta name="keywords">` on every page. Ignored by Google, but it is wrong on 90% of pages and looks careless in an audit. | Remove it, or make it per-page. |
| **L8** | `data/*.bak`, `data/database.backup-round*.json` | 18 files, ~7 MB of point-in-time copies in the working tree. | Move off the working copy; stop generating once content is in PostgreSQL. |

---

## 14. Phased implementation plan

### Phase 0 — Stop the bleeding (today, under an hour)
- Tell the SEO team and the client that live CMS edits are currently discarded, and when.
- Copy whatever is in `data/database.json` and `frontend/public/upload/` **on the live container** before the next deploy, if anything there is wanted.
- Either set `PREVIEW_MODE=true` on Render (CMS becomes honestly read-only) **or** freeze deploys until Phase 1 ships. Pick one explicitly.
- **Risk: low.** `PREVIEW_MODE=true` is an already-tested path (`backend/database.js:74-82`, `server.js:531-552`) — but it blocks every admin write, including edits the client may be mid-way through. Confirm with them first.

### Phase 1 — Persistence and the three blocking bugs (1–2 days)
- `C1` content half: `content_documents(key, doc jsonb, version, updated_at, updated_by)` in the existing PostgreSQL; `init()` reads it with a seed fallback, `save()` writes it. No other call site changes. Keep writing the seed as a fallback.
- `C2`: strip `undefined` in `savePage` **and** split the status toggle into its own route.
- `H1`: fix the canonical input type.
- `H5`: replace both `res.redirect('back')`.
- `M1` verifies itself once `C1` lands — confirm the argon2 hash now persists.
- Regression: `npm test`, `npm run test:cms`, `npm run test:seo`, `npm run test:routes` (copy `data/database.json` first — `test:cms` writes to it).
- **Risk: medium.** This touches the read/write path for all site content. Mitigations: keep `data/database.json` writing in parallel for the first week (dual-write, read from PostgreSQL); take a `pg_dump` before and after per `reports/database.md`; deploy outside business hours; have a one-line env flag to fall back to the file.

### Phase 2 — Images out of the container (1–2 days)
- `C1` image half: Cloudflare R2 (free at this volume, no egress charge) behind a custom domain; `pageUpload` and `awardUpload` switch to `memoryStorage` + `sharp` + `putObject`; `backend/lib/award-images.js` writes derivatives to the bucket.
- `H11` at the same time — the new handler gets the type and size limits from the start.
- One-off migration of existing `/upload/...` paths.
- **Risk: medium.** New external dependency and new credentials. Mitigations: keep serving the old `/upload/...` paths from the repo for anything already committed; roll out awards first (lower traffic, already well structured) and pages second; verify `img-src https:` already covers the new origin (it does).

### Phase 3 — Hero Banner & Media + SEO & Meta Tags on every type (3–5 days)
- `H9` first: the OG/Twitter tags in `header.ejs`, so the new fields have somewhere to render.
- Two shared EJS partials (`admin/partials/seo-block.ejs`, `admin/partials/hero-block.ejs`) and one normaliser in `backend/database.js`, wired into the doctor, service, blog and page forms.
- `H2`, `H3`, `H4`, `H7` — including `status`, `order`, `group`, `menuIcon`, `departments[]`, `opdSchedule`.
- `H6`: add the missing `pages[]` rows and mark the redirected ones read-only.
- `M5` (`BlogPosting` schema) and `M7` (menu icon fallback) ride along.
- **Risk: medium-high for content, low for code.** The hero field must write `content.hero.*` on v5 pages and `heroImage*` on v4 — getting that wrong means an editor replaces a live hero with nothing. Mitigations: per-version field mapping covered by a test; `npm run test:seo` and `python tools/checks/round5_checks.py` after; screenshot the four speciality pages before and after.

### Phase 4 — Clean-up and the fifth speciality (2–3 days)
- Remove the six safe items in §9. Leave everything SEO-related.
- `H8` (blog filler), `M8`, `M9`, `M10`, `L1`, `L2`, `L7`.
- The data-driven v5 section renderer (§6.5) so a CMS-created speciality gets the current design.
- **Risk: low for the clean-up, medium for the renderer.** The renderer touches the three highest-value pages on the site. Mitigation: build it beside the existing per-slug files, convert one page, compare rendered HTML, then the other two.

### Phase 5 — Security hardening (2–3 days)
- `H10` (admin CSRF), `H12` (sanitise rich content), `M11` (proxy hops), `M12` (users and roles), `M13` (audit + revisions for all types), `L5` (self-host admin assets), `L6` (per-route roles).
- Dependency refresh: `argon2`, `dotenv`, `double-metaphone`, `helmet`, `nodemailer` minor bumps; `cheerio` is dev-only and can wait for its breaking change.
- **Risk: low-medium.** CSRF and sanitisation can both break working forms and existing stored HTML. Mitigations: add the CSRF check in log-only mode for a day before enforcing; run the sanitiser over existing content in a dry run and diff before applying.

### Phase 6 — Usability (1–2 days)
- The five cheap wins in §11: status columns and filters, a "what is live on this page" banner on the service form, View-page links, Saved confirmations, uploads replacing the pasted-path fields.
- A one-page written guide for the SEO team and the client covering the three jobs they actually do.
- **Risk: low.** Presentation only, no data model change.

---

*Prepared read-only. The only file written by this audit is this report.*
