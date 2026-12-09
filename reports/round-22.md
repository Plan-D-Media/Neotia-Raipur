# Round 22 — Approved redesign of the 4 speciality pages and About Us

Status: **Phase 0 complete (inventory and plan). No page code changed yet.**
Branch: `round-11-audit` · Nothing committed · Date: 10 December 2026

---

## Phase 0.1 — Design sources: found, inventoried, moved

All five design folders and `DESIGN_SYSTEM.md` were at the repository root. Nothing was missing.

### Where they were, and where they are now

| Design | Was (repo root) | Now |
|---|---|---|
| Gynaecology | `Gynaecology page/` | `import/redesign/gynaecology/` |
| Maternity & Obstetrics | `Maternity & Obstetrics page/` | `import/redesign/maternity-and-obstetrics/` |
| Paediatrics & Neonatology | `Paediatrics & Neonatology page/` | `import/redesign/paediatrics-and-neonatology/` |
| IVF & Reproductive Medicine | `IVF and reporductive medicine/` (sic) | `import/redesign/ivf-and-reproductive-medicine/` |
| About Us | `About Us page/` | `import/redesign/about/` |
| Design system | `DESIGN_SYSTEM.md` | `docs/DESIGN_SYSTEM.md` |

`import/` is git-ignored (`.gitignore:60`), verified with `git check-ignore`: the design sources
can never be committed or served. `docs/` is **not** ignored, so `docs/DESIGN_SYSTEM.md` is the
tracked reference copy, exactly as the brief asks. It is kept in one place only, not duplicated
into `import/redesign/`, so there can be no drift between two copies.

`git status` after the move shows one new path: `?? docs/DESIGN_SYSTEM.md`.

### HTML sources

| Page | File | Size | Kind |
|---|---|---|---|
| Gynaecology | `Gynaecology.dc.html` | 48,490 B | Design Component export (readable markup + `<helmet><style>`) |
| Maternity | `Maternity.dc.html` | 53,330 B | Design Component export |
| Paediatrics | `Paediatrics.dc.html` | 52,708 B | Design Component export |
| About Us | `About.dc.html` | 33,560 B | Design Component export |
| IVF | `IVF & Reproductive Medicine – Neotia Bhagirathi Guwahati.html` | 561,074 B | **Different kind:** a JS-bundled single-file export; the markup is double-escaped (`\"`, `\u002F`) inside a JS string |

Four folders also carry `README.md`, `support.js` and `vendor/` (react, react-dom,
open-from-disk). The READMEs state these are "what the page needs to run in a browser; not part of
the design". They are **kept** in `import/redesign/` because Phase 5.1 has to serve the design HTML
in a real browser to screenshot it beside the new page. Gynaecology and Maternity also shipped a
`.zip` of themselves; kept, unused.

A readable, unescaped copy of the IVF markup was produced for section mapping. It is a working
file in the session scratchpad, not in the repo.

### Images: every file, pixel size, file size, and its role

Roles were resolved from each design's own `<img>` tags (the hero carries `class="photo"`), then
checked against `DESIGN_SYSTEM.md` §7.

| Design-system name | File as delivered | Pixels | Alpha | Size | Role |
|---|---|---|---|---|---|
| `gyn-hero` | `gynaecology/assets/38a82de996e28e683490c4d9946f5c5e.webp` | 1303×1207 | no | 131.5 KB | Gynaecology hero |
| `gyn-intro` | `gynaecology/assets/f6b121d63900263dee1bafc7a2d97d40.webp` | 1402×1122 | no | 164.3 KB | Gynaecology intro (5:4) |
| `mat-hero` | `maternity-and-obstetrics/assets/66c915b2c91d8334953fb9dd322f4887.webp` | 1254×1254 | no | 75.6 KB | Maternity hero |
| `mat-intro` | `maternity-and-obstetrics/assets/cdedd1bd80a602c5e28c3dda680e373a.webp` | 1335×1178 | no | 104.8 KB | Maternity intro (9:8) |
| `mat-painless` | `maternity-and-obstetrics/assets/d26a5f33342bd27ff4e25fc46d5082d5.webp` | 1400×1002 | no | 44.2 KB | Painless Delivery (4:3) |
| `care-hand` | `maternity-and-obstetrics/assets/72fc636f1cd789604100a575e5938c32.webp` | 128×128 | **yes** | 4.6 KB | Hand-and-heart icon |
| `care-hand` | `paediatrics-and-neonatology/assets/72fc636f1cd789604100a575e5938c32.webp` | 128×128 | **yes** | 4.6 KB | Same file, same hash — one asset, shipped twice |
| `paed-hero` | `paediatrics-and-neonatology/assets/bae2168b0345589ab84c21b335a639c6.webp` | 1081×1455 | no | 86.2 KB | Paediatrics hero (**portrait**) |
| `paed-intro` | `paediatrics-and-neonatology/assets/932f95b2637b46e76e901543b486174e.webp` | 1400×1002 | no | 133.8 KB | Paediatrics intro (7:5) |
| `about-building` | `about/assets/45f6141306af9bb8104f7aea93e19c9d.webp` | 1267×1090 | **yes** | 191.2 KB | About hero cut-out |
| `about-mother` | `about/assets/0d26aafe0adaa6e34d5ebfa5a1a61877.webp` | 1800×961 | no | 73.3 KB | About promise band |
| `ivf-hero` | `ivf-and-reproductive-medicine/ivf-hero.avif` | 620×538 | **yes** | 21.7 KB | IVF hero — already live as `/img/ivf-hero.png` (Round 21) |
| `mother-doctor` | `ivf-and-reproductive-medicine/Reassuring prenatal consultation with Indian doctor.png` | 1402×1122 | no | 2,065.5 KB | IVF intro (5:4) |
| `couple-consult` | `ivf-and-reproductive-medicine/Side-profile consultation with shared eye contact.png` | 1254×1254 | no | 2,177.0 KB | IVF "When should you consider" (1:1) |

Notes on the images:

- **All 13 design-system images are accounted for.** Nothing in §7 is missing.
- Several files share pixel dimensions (two at 1402×1122, two at 1254×1254, two at 1400×1002).
  I compared them by downscaled pixel signature: **no two are the same photograph.** They are
  distinct images that happen to come out of the same generator sizes.
- `care-hand.webp` is byte-identical in the Maternity and Paediatrics folders — it becomes one
  served asset.
- The two IVF sources are **PNG at ~2 MB each**, the only unoptimised originals in the set. They
  must go through the pipeline; they cannot be served as delivered.
- `paed-hero` is the only **portrait** hero (1081×1455). The other heroes are landscape or square.
  §7's face-safe `object-position: center 38–40%` matters most here.
- `ivf-hero.avif` is 620×538 — already the *composed* hero frame from Round 21, not a raw cut-out.
- Longest side is ≤1455px everywhere, so the ≤1400px rule costs almost nothing in quality.

### Character check

The designs contain only these non-ASCII characters: `→` `←` `·` `×` `"` `'` `©`.
**No em-dashes** (Round 21 had to strip those; none are reintroduced here).

---

## Phase 0.2 — Map of the current site

### Routes

| Route | Handler | Renders |
|---|---|---|
| `/gynaecology`, `/maternity-and-obstetrics`, `/paediatrics-and-neonatology`, `/ivf-and-reproductive-medicine` | `backend/server.js:1719` `app.get('/:serviceSlug')` | `frontend/views/speciality.ejs` |
| `/about` | `backend/server.js:730` | `frontend/views/about.ejs` |

The speciality route resolves the slug through `visibleDepartmentBySlug()`, 404s hidden
departments, builds locals with `specialityLocals(dept)`, and renders a per-slug view if one exists
on disk (none does for these four), else `speciality.ejs`.

### Templates and partials

All four speciality pages are `content.version === 4`, so `speciality.ejs:10` takes the v4 branch:

| Part | File | Lines |
|---|---|---|
| Page shell, `<title>`, MedicalWebPage JSON-LD | `frontend/views/speciality.ejs` | 48 |
| Hero: breadcrumb, H1, booking form, blocks, badge | `frontend/views/partials/speciality/v4/hero.ejs` | 69 |
| Body: jump links → facts → intro → cards → facility/alert → FAQ+doctors → booking band → shared → contact | `frontend/views/partials/speciality/v4/body.ejs` | 340 |
| Round 17 brochure block | `frontend/views/partials/dept-shared.ejs` | — |
| Shared booking form (variants card/page/bar) | `frontend/views/partials/booking-form.ejs` | — |
| Breadcrumb, modals, header, footer, plus-mnemonic | `frontend/views/partials/*.ejs` | — |

About Us uses `frontend/views/about.ejs` plus `partials/contact-cards.ejs`, `partials/modals.ejs`.

**The v3 renderers are not used by any live page** but remain the fallback for the 23 draft
departments: `partials/speciality/hero.ejs`, `sections.ejs`, `content.ejs`, `content-v2.ejs`,
`content-v3.ejs`.

### CSS

Loaded on every public page, in this order (`partials/header.ejs:49-57`):
`vendor/bootstrap.min.css`, `vendor/owl.carousel.min.css`, `vendor/fontawesome.min.css`,
`vendor/fancybox.css`, `brand-tokens.css`, `style.css`, `responsive.css`, `i18n.css`, `brand.css`.

Page-specific: `speciality-v4.css` (264 lines), loaded by `v4/hero.ejs` itself rather than from the
header, deliberately, so the shared header stays byte-identical on the rest of the site. The
redesign follows the same approach.

### JS

Site-wide, all `defer`, all through `asset()` which appends the content hash as `?v=`:
`vendor/jquery.min.js`, `vendor/bootstrap.bundle.min.js`, `vendor/owl.carousel.min.js`,
`vendor/fancybox.umd.js`, `custom.js`, `lead-client.js`, `custom_form.js`, `site_search.js`,
`action-bar.js`, `speciality-extras.js`, `round2.js`, `i18n.js`.
Page-specific: `speciality-v4.js` (jump-link scroller, FAQ accordion).

### Where the content lives

| Content | Location |
|---|---|
| Speciality copy | `departments[].content` (version 4) in `data/database.seed.json` and `data/database.json` |
| FAQs | `departments[].faqs` |
| Hero image + dimensions + alt | `departments[].heroImage` / `heroImageWidth` / `heroImageHeight` / `heroImageAlt` |
| Facts band, contact, heritage | `sharedBlocks` in `backend/server.js` |
| About Us copy | the `/about` entry in `pages[]` (`heading`, `subheading`, `content` HTML), written by `tools/round20/sync-content.js`, with a hard-coded brand-manual fallback in `about.ejs` |
| Doctors | `doctors[]` |
| Phone, WhatsApp, email, address, socials | `siteInfo`, read by views through `contact` |

### Admin screens — and what they can actually edit

| Screen | Edits |
|---|---|
| `/admin/services` → `admin/service-form.ejs` | **only** `name`, `slug`, `icon`, `overview`, `metaDescription` |
| `/admin/doctors` → `admin/doctor-form.ejs` | **only** `name`, `slug`, `speciality`, `designation`, `qualifications`, `image`, `overview`, `publishedLive` |
| `/admin/pages` → `admin/page-editor.ejs` | the `/about` entry: heading, subheading, content HTML |
| `/admin/settings` | `siteInfo` |

**This is an important baseline:** the services admin has *never* been able to edit v4 structured
content, FAQs, hero images, or anything else the speciality pages render. Moving to the redesign's
structured content therefore takes nothing away that works today. The doctors admin cannot edit
`experience`, `regNo`, `departments` or `opdSchedule` today either.

### Tests and check scripts covering these pages

| File | Relevance |
|---|---|
| `tests/test_routes.js` | 22 references — route/status coverage for all five pages |
| `tests/test_seo.js` | 15 — titles, descriptions, JSON-LD, heritage/facts block shapes |
| `tests/test_round21.js` | 19 — hero images, FAQ two-column split, awards, hero slider |
| `tests/test_round17.js` | 8 — asserts `v4-dept-shared`, "KHAAS CARE, SABSE KHAAS KE LIYE", "How we grew up" |
| `tests/test_round19.js` | 2 — asserts the dept-shared partial is **absent** |
| `tests/test_round20.js` | 3 — About Us CMS content |
| `tests/test_search.js`, `test_search_fuzzy.js` | 36 / 22 — the four slugs in the search index |
| `tests/test_cms_pages.js` | 4 | `tests/test_tbc.js` | 1 — `[TBC:]` chips |
| `tests/test_booking_flow.js`, `test_lead_*.js`, `test_sheet_layout.js` | the booking/lead path from these pages |
| `tools/checks/round5_checks.py`, `browser_checks.py`, `search_checks.py` | redirects, crawl, contrast, screenshots |
| `npm run smoke`, `npm run perf`, `npm run check:assets` | gates |

`tests/test_round17.js` and `test_round19.js` assert content this round removes; they are the
primary candidates for update in Phase 4.

### Images the current pages use

| Page | Image |
|---|---|
| Gynaecology | `/upload/fileManager/test2/Splbanner9-img.png` (372×514) |
| Maternity | `/img/maternity-hero.jpg` (620×538) |
| Paediatrics | `/upload/fileManager/banner/paediatric-medicine-ban.png` (418×440) |
| IVF | seed: `/img/ivf-hero.png` (552×503) · **live DB: empty** |
| About | no images (gradient hero) |

All four hero images are replaced by the design's. None of the three old upload-folder images is
referenced by any other page, so they become deletion candidates (Phase 4).

---

## Phase 0.3 — Design map, section by section

Every design matches its `DESIGN_SYSTEM.md` §5 blueprint; I found no section in a design that the
blueprint omits, and none in the blueprint that a design omits.

Legend for "Have it?": **reuse** = the site has this component and it is restyled, not rebuilt ·
**new** = built this round · **shared** = untouched shared component.

### Gynaecology (§5.2)

| # | Section | Component | Have it? |
|---|---|---|---|
| 1 | Service hero, H1 "Gynaecology" | 3.3 hero + real booking form | **reuse** — `v4/hero.ejs` already has breadcrumb, H1, form card, "Prefer to talk?", blue/orange blocks, frame, plus-mnemonic badge |
| 2 | Facts band | 3.4 | **reuse** — `v4-facts` restyled to spec |
| 3 | Introduction: photo + lead + body | 3.6, 3.16 | **new** (photo frame + blob) |
| 4 | What we look after: 10 `.cond` cards, 5 cols, chips "All conditions / Viewed by laparoscopy", `.ltag` "Laparoscopy" on 4, caption when filtered | 3.8, 3.9 | **new** |
| 5 | Laparoscopy and hysteroscopy: text left, beige panel + pill tabs "To find a cause / To treat" right; then "Advantages of Laparoscopic Surgery" 5 `.soft` cards | 3.10, 3.11, 3.7 | **new** |
| 6 | Facility & technology (3 `.soft` rows) beside When to see a gynaecologist (4-row accordion → booking button) | 3.7, 3.13 | **new** |
| 7 | Our doctors in Raipur — 3 cards | 3.15 | **new** card, real data |
| 8 | FAQ — 7 items, native `<details>` | 3.14 | **new** (today it is a JS button accordion) |
| 9 | Footer | 3.5 | **shared** |

Exact copy extracted from the design's own data arrays — 10 conditions (`lap: true` on Fibroids/
polyps/ovarian cysts, Endometriosis, Pelvic infections (PID), Ectopic pregnancy) and 4 warning
signs. State: `{ step, filter, tab, active }`, matching §6.

### Maternity & Obstetrics (§5.3)

| # | Section | Component | Have it? |
|---|---|---|---|
| 1 | Hero, H1 "Maternity & Obstetrics" | 3.3 | **reuse** |
| 2 | Facts band | 3.4 | **reuse** |
| 3 | Introduction: photo, "Your khushkhabri deserves care that feels like good news." lead, department text, commitment line in a beige callout | 3.6, 3.16 | **new** |
| 4 | What we look after: 8 `.cond` cards **with the hand icon**; chips All services / Pregnancy / Delivery / After birth | 3.8, 3.9 | **new** |
| 5 | How we care for you: vertical step tabs, 5 stages (Before and during pregnancy · High-risk pregnancy · Foetal medicine and pregnancy scans · Antenatal classes · After delivery); **PC&PNDT notice in a bordered white callout inside the foetal stage** | 3.12 | **new** |
| 6 | Painless Delivery: text + 5 benefit `.soft` rows + photo with one large rounded corner | 3.7, 3.16 | **new** |
| 7 | Facility & technology beside When to come to hospital without waiting (accordion → emergency call button) | 3.7, 3.13 | **new** |
| 8 | Doctors — 3 cards | 3.15 | **new** |
| 9 | FAQ | 3.14 | **new** |

### Paediatrics & Neonatology (§5.4)

| # | Section | Component | Have it? |
|---|---|---|---|
| 1 | Hero, H1 "Paediatrics & Neonatology" | 3.3 | **reuse** |
| 2 | Facts band | 3.4 | **reuse** |
| 3 | Introduction: photo + lead + body + department paragraph | 3.6, 3.16 | **new** |
| 4 | What we look after: 7 `.cond` cards with the hand icon; chips All / Newborns / Children; "Vaccination and growth" `--sky` note below the grid | 3.8, 3.9 | **new** |
| 5 | NICU and SCBU: text + Level III box with 4 white pill labels; beige panel with **4-option tabs** (Admissions · Equipment · Treatments · Team & support) | 3.10 `.tabs4`, 3.11 | **new** |
| 6 | Merged `--bg-alt` two-column: left "A child-friendly paediatric ward" (3 tinted feature rows + white closing box, **no media** — §3.16 says do not leave an empty frame); right "When to see a paediatrician promptly" accordion → emergency call | 3.13 | **new** |
| 7 | Doctors — Dr. Anuj Gautam, Dr. Nikita Agarwal | 3.15 | **new** |
| 8 | FAQ — 6 items | 3.14 | **new** |

### IVF & Reproductive Medicine (§5.1)

| # | Section | Component | Have it? |
|---|---|---|---|
| 1 | Hero, H1 **"Fertility care"**, couple photo | 3.3 | **reuse** |
| 2 | Facts band | 3.4 | **reuse** |
| 3 | Intro: photo left, "A Trusted Start to Your Parenthood Journey", "Take the First Step with Confidence" button | 3.6, 3.16 | **new** |
| 4 | Comprehensive IVF & Fertility Services — 5 slide-on-hover `.row` items (translateX 6px, bubble fills blue) | — | **new** |
| 5 | Why Choose Our Fertility Care — 5 `.soft` cards, centred icons | 3.7 | **new** |
| 6 | Our Approach — 4 numbered `.soft` steps on a dashed `--sky-line` connector | 3.7 | **new** |
| 7 | Soft feature banner — "Your journey deserves the right care, guidance, and expertise." | 3.17 | **new** |
| 8 | When Should You Consider — photo + 5-row accordion → "Book Your IVF Consultation Today" | 3.13 | **new** |
| 9 | Advanced Facilities & Clinical Support — 4 `.soft` cards + centred booking button | 3.7 | **new** |
| 10 | FAQ — 6 items | 3.14 | **new** |
| — | **No doctors section** | — | correct: IVF has no assigned doctor (Phase 3a) |

### About Us (§5.5)

| # | Section | Component | Have it? |
|---|---|---|---|
| 1 | `.ab-hero` — blue clip-path panel, skewed orange panel, diagonal line, H1 "Khaas Care, Sabse Khaas Ke Liye" with "Khaas Care," in orange, lead, two buttons, building cut-out | 4 | **new** |
| 2 | How we grew up `.jy` — "2002" at 88px, `.road` timeline with dashed connector, `.stop` pins, `.now` for Raipur | 4 | **new** |
| 3 | Promise band `.promise` — full-bleed mother photo + glass quote card | 4 | **new** |
| 4 | Here is what we do well `.wwd` — blue panel + `.seg` switch (women/children) + 2-col `.svc` rows | 4 | **new** |
| 5 | What we have built for better care `.bento` — 4-col bento, `.head` and `.wide` spanning 2 | 4 | **new** |
| 6 | CTA `.cta` — blue block, number at 40px as `tel:`, orange bottom strip | 4 | **new** |
| — | **No facts band, no service hero** | — | per §5.5 |

The About design replaces the entire current page (gradient hero + brand-manual cards). Its
components are explicitly **not** reusable on the service pages.

---

## Phase 0.4 — Conflict list, and what I am applying

| # | Conflict | Found in the code? | Applied |
|---|---|---|---|
| a | Design nav includes "Events & Outreach" | Yes — hidden site-wide in Round 21; `backend/server.js:735` sets `robots = 'noindex'` behind a `ROUND-21 HIDDEN` marker, and nothing links to it | **Keep it hidden.** The shared header is used as-is; the design's nav list is not copied. |
| b | Address: brochure "Ward No. 25, Devendra Nagar, Sector 4, Raipur 492001" vs footer | **More than the design system knew — see the finding below.** `data/database.seed.json` has `"Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001"`; `data/database.json` has `"Neotia Bhagirathi Woman and Child Care Centre, Mandi Gate, Devendra Nagar, Raipur"` (no pin code) | **Change no address anywhere.** Pages render `siteInfo.address`. `v4/body.ejs:280` already maps either brochure address onto `siteInfo.address`; the redesign keeps that behaviour. The live-vs-seed disagreement is reported, not fixed. |
| c | IVF H1 "Fertility care" vs page/nav/breadcrumb "IVF & Reproductive Medicine" | **Already resolved in the data** — `content.h1` is `"Fertility care"` and the hero renders `c4.h1 \|\| department.name` | **Use the design's H1.** URL `/ivf-and-reproductive-medicine`, nav label, breadcrumb, meta title and sitemap name all stay. Reported. |
| d | Doctor names / OPD in the design vs the client's final list | Design cards name Veronica Yuel, Geeta Agrawal, Aanchal Agrawal (Gyn + Maternity) and Anuj Gautam, Nikita Agarwal (Paediatrics) — the same five, same order | **Phase 3a wins.** Differences listed in Phase 0.6 below. |
| e | Design's WhatsApp / phone / email / form markup | Design ships a static form; the site has the real 2-step form on the Round 6 lead pipeline | **Use the shared versions.** The existing `partials/booking-form.ejs` is restyled, never replaced. |
| f | Cards must not lift on hover; Round 21 added hover effects elsewhere | `brand.css` has `--shadow-card-hover` and lift transforms used by other pages | **Follow §3.7 exactly on these 5 pages** (background + border tint only), scoped under the page class so no other page changes. |
| g | Facts band is identical everywhere | `v4-facts` exists, fed by `sharedBlocks.keyFacts` | **Restyle the existing component** to §3.4, same wording: Level 3 NICU / 100 beds / 24x7 / Since 2002. |
| h | Placeholder or "To be confirmed" text in the design | **None found in any of the five designs.** The only `[TBC: …]` strings are in the *data*: `doctors[].opdSchedule[].days` on all 7 doctors (`"[TBC: OPD days to confirm]"`), Nikita's `experience`, and Ritu's `regNo` | **Keep the approved wording exactly.** Phase 3a removes the OPD-days TBC (the client gave no days, so no days are shown). Listed under "Needs client decision". |
| i | Inline `<script>` / inline handlers in the design | Yes — all five designs are React-ish components with `onClick` bound in a logic class | **Moved to external, CSP-compliant JS.** Note: the site's CSP still allows `'unsafe-inline'` for scripts (`backend/lib/security.js:38`) because legacy templates need it; I am not tightening it this round, as that would break pages I must not touch. The new pages add no inline script regardless. |

### Two findings the brief did not anticipate

**1. `data/database.json` is badly out of date — this blocks a meaningful before/after.**

The live local database diverges from the seed in **309 paths**. The local file is Round-8 era; the
seed carries Rounds 17–21:

| | live `database.json` | `database.seed.json` |
|---|---|---|
| speciality `content.importedOn` | 2026-12-03 | 2026-12-06 / 12-07 |
| `content.source` | `brand-assets/Raipur_Department_Pages_Content.docx` | `Raipur brochures, December deck (Round 17)` / the Guwahati IVF page |
| IVF `heroImage` | *(empty)* | `/img/ivf-hero.png` |
| Nikita `experience` | `6 years [TBC: the form also says 10 years; to confirm]` | `10 years` |
| Ritu `regNo` | `MP [TBC: registration number to confirm]` | `MP-3669` |
| `siteInfo.address` | `Neotia Bhagirathi Woman and Child Care Centre, Mandi Gate, Devendra Nagar, Raipur` | `Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001` |

Why it went unnoticed: Vercel preview runs `PREVIEW_MODE=true`, and `backend/database.js` then
loads **the seed** into memory. So the deployed preview has been showing the current content while
a local `npm start` shows Round-8 content. The two have been telling different stories.

Consequence for this round: Phase 5.6 ("other pages identical before vs after") and Phase 5.1
(visual fidelity) are measured locally. If I baseline against the stale local DB, every "after"
shot differs for reasons that have nothing to do with my work.

**Recommendation — needs your go-ahead:** back up `data/database.json`, refresh it from
`data/database.seed.json`, take the baseline from that, then build. Nothing is lost (the backup is
kept, and the seed is the shipping truth). I have not done this yet.

**2. `sharp` is declared but not installed.**

`package.json` lists `"sharp": "^0.35.6"`, but `node_modules/sharp` does not exist (only 112
packages are installed, and none of the `@img/*` platform binaries). The Phase 2.4 image pipeline
cannot run until `npm install sharp` is done. `node_modules/` is git-ignored, so this changes
nothing that gets committed. Python/PIL 12.0.0 *is* available and was used for this inventory.

---

## Phase 0.5 — Deletion plan (nothing deleted yet; Phase 4 executes it after Phase 5 passes)

Each candidate was re-grepped across `frontend/`, `backend/`, `crm/`, `tests/`, `tools/` and the
two data files.

### Safe to delete once the new pages pass

| File | Size | Proof it is unreferenced |
|---|---|---|
| `frontend/views/partials/speciality/v4/hero.ejs` | 69 ln | Included only by `speciality.ejs:26`, which the redesign replaces |
| `frontend/views/partials/speciality/v4/body.ejs` | 340 ln | Included only by `speciality.ejs:28` |
| `frontend/views/partials/dept-shared.ejs` | — | One include: `v4/body.ejs:310`. Asserted by `test_round17.js:64,82` and `test_round19.js:141` — tests updated in Phase 4 |
| `frontend/public/css/speciality-v4.css` | 264 ln | Linked only from `v4/hero.ejs:17` |
| `frontend/public/js/speciality-v4.js` | — | Linked only from `v4/body.ejs` last line |
| `frontend/views/speciality-alt.ejs` | — | Rendered only at `server.js:1730` for `dept.slug === 'obstetrics-gynaecology'` + `?layout=alt`; that slug now 301s via `RENAMED_SPECIALITIES`, so the branch is **unreachable**. The dead branch goes too |
| `/upload/fileManager/test2/Splbanner9-img.png` | — | Gynaecology hero only; no other reference |
| `/upload/fileManager/banner/paediatric-medicine-ban.png` | — | Paediatrics hero only |
| `/img/maternity-hero.jpg` (+ webp/avif twins) | — | Maternity hero only — **confirm no other use at Phase 4** |

### Keep — listed because the brief named them as candidates

| File | Why it stays |
|---|---|
| `partials/speciality/hero.ejs`, `sections.ejs`, `content.ejs` | The render path for the **23 draft departments**, which have no `content` and would fall to this branch if republished |
| `partials/speciality/content-v2.ejs`, `content-v3.ejs` | No department is version 2 or 3 any more (v2 lives in `contentArchive`, unrendered), so these *look* dead — but the project instructions file records keeping `content-v2.ejs` deliberately. **Unsure → keeping**, flagged for your call |
| `partials/speciality-tabs.ejs` | **Not** the Round 18 partial. Used by `index.ejs:174` and `specialities.ejs:101` — the homepage speciality tabs |
| `partials/speciality-extras.ejs` + `speciality-extras.js` | Included by 10+ legacy `paediatric-*.ejs` / `cardiac-cath-lab.ejs` views |
| `partials/speciality-booking.ejs` | Included by `service-detail.ejs:9` |
| `partials/doctor-card.ejs` | Used by `index.ejs:214`, `doctor-detail.ejs:200`, `speciality/sections.ejs:94` |
| `frontend/views/doctor-detail.ejs` + doctor-hero CSS (`brand.css` 11.2) | Phase 3b says comment out, **not** delete |
| `tools/round17/`, `round19/`, `round20/`, `round21/` | Round logs reference them; `round21/make-*.js` are the live image pipeline the redesign reuses. Rerunnable history |
| `content-tabs` CSS in `responsive.css` | **The brief's "Round 18 content-tabs partial and JS" does not exist** — there is no `tools/round18/`, no partial, no JS, and no code reference to Round 18. The `content-tabs` *class* is used by the legacy `paediatric-*.ejs` views, which must not change |
| `brand-assets/`, `reports/`, `import/`, database backups, header, footer, booking form, facts band, contact cards, all lead/CRM code | Excluded by the brief |

### Tests to update rather than delete

`tests/test_round17.js` (asserts `v4-dept-shared`, "KHAAS CARE, SABSE KHAAS KE LIYE", "How we grew
up" on the speciality pages), `tests/test_round19.js:141`, and the parts of `tests/test_seo.js` and
`tests/test_round21.js` that match removed block shapes.

---

## Phase 0.6 — Doctor differences (design vs the client's final list)

The data already holds exactly the five confirmed doctors plus the two to hide. Slugs, designations,
qualifications, registration numbers and OPD times already match the Phase 3a table.

| Field | Current data | Phase 3a table | Action |
|---|---|---|---|
| **Fields of expertise** | **field does not exist** | Gynaecology · Laparoscopic Surgery · Obstetrics & Gynaecology · Level 3 NICU & PICU · Paediatrics | **Add** `expertise` |
| OPD days | `"[TBC: OPD days to confirm]"` on all 7 | no days given | **Remove** the days; show time only, e.g. "OPD: 10 AM to 5 PM". The design's "All days" / "Mon to Sat" is **not** used |
| Nikita experience | live `6 years [TBC: …10 years…]` · seed `10 years` | **6** | Set to 6; the 10 goes to "Needs client decision" |
| Geeta expertise | — | sheet reads `LAPROSCOPIC SURGE…` (misspelt, truncated) | Use "Laparoscopic Surgery"; flagged |
| `overview` (bio) | all five carry generated bio HTML (254–347 chars) | client left blank | **Blank it** — don't show or invent. Originals saved to `import/redesign/old-doctors-backup.json` |
| Education | — | blank | Not shown |
| `image` | `/img/doctor-placeholder.svg` on all five | none supplied | Render the §3.15 inline placeholder avatar; no old photo reused |
| Dept of doctors 4–5 | `speciality: "Paediatrics & Neonatology"` | table says `Paediatrics` | **Keep** `speciality` as the department name — it drives find-a-doctor filtering, doctor matching and booking dropdowns. Difference flagged, not applied |
| To hide | `dr-ritu-s-haripriya`, `dr-parul-koumarya` (Radiology) | must not appear anywhere | Hide, don't hard-delete; data to `import/redesign/old-doctors-backup.json`; photos stay in `brand-assets/` |

Phase 3b's mechanism already exists: `ARCHIVED_DOCTOR_SLUGS` (`server.js:297`) 301s unknown
doctor slugs to `/find-a-doctor`, and the `ROUND-21 HIDDEN:` comment-marker convention is already
in use at `server.js:735` — Phase 3b's `ROUND-22 HIDDEN:` markers follow it.

---

---

# Phase 1 — Tokens and shared components

## 1.1 Token mapping

Added to `frontend/public/css/brand-tokens.css` in a marked Round 22 block. Where a design token
is the same hex as an existing brand token it is an **alias**, never a second copy of the value, so
there is exactly one place to change any colour.

| Design token | Hex | Mapped to | New? |
|---|---|---|---|
| `--blue-2` | `#0E4E95` | `var(--brand-blue-2)` | alias |
| `--blue-1` | `#0061AE` | `var(--brand-blue-1)` | alias |
| `--blue-hero` | `#16469D` | `var(--brand-blue-1-tint-2)` | alias |
| `--orange` | `#F7931D` | `var(--brand-orange)` | alias |
| `--ink` | `#222222` | `var(--grey-900)` | alias |
| `--btn-ink` | `#093153` | `var(--brand-blue-2-tint-3)` | alias |
| `--text` | `#4D4D4D` | `var(--grey-700)` | alias |
| `--text-2` | `#666666` | `var(--grey-600)` | alias |
| `--bg` | `#FFFFFF` | `var(--white)` | alias |
| `--bg-alt` | `#F5F5F5` | `var(--grey-bg)` | alias |
| `--border` | `#DDDDDD` | `var(--grey-200)` | alias |
| `--font` | — | `var(--font-brand)` | alias — see 1.2 |
| `--r-sm` | 12px | `var(--radius-control)` | alias |
| `--r-md` | 16px | `var(--radius-card)` | alias |
| `--orange-hover` | `#F9A443` | — | **new** |
| `--beige` / `--beige-hover` / `--beige-border` | `#FFF3E3` / `#FFF6EC` / `#F3DFC6` | — | **new** |
| `--sky` / `--sky-hover` / `--sky-border` / `--sky-line` | `#E6F2FB` / `#EEF5FB` / `#CFE0F0` / `#C9DCEE` | — | **new** |
| `--orange-soft` / `--orange-soft-hover` | `#FFF4E6` / `#FFE9CF` | — | **new** |
| `--photo-fallback` | `#DCE6F0` | — | **new** |
| `--r-xs` `--r-lg` `--r-xl` `--r-2xl` `--r-3xl` `--r-pill` | 4 / 20 / 24 / 28 / 32 / 999px | — | **new** |
| `--ease` `--ease-out` `--t-fast` `--t-base` `--t-slow` | — | — | **new** |

No duplicate name holds the same hex. Verified that **no existing rule anywhere consumes any of
these names** before this round (`grep` for `var(--blue-1)`, `var(--border)`, `var(--text)` and the
rest returns `redesign.css` only), so adding them cannot restyle another page.

**One name could not be reused: `--shadow-card`.** The site already defines it
(`brand-tokens.css:81`, `0 6px 24px rgba(brand-blue-2,.08)`) and 17 rules in `brand.css` use it on
other pages. The design system's `--shadow-card` is a different, two-layer value. Redefining it at
`:root` would have restyled those pages. All five `--shadow-*` tokens are therefore declared
**inside the `.rd` scope** in `redesign.css`, where they shadow the global value for redesign
descendants only and cannot leak. Documented in both files.

## 1.2 Font

Zen Maru Gothic 400/700, already loaded by `partials/header.ejs:26`. `--font` aliases
`--font-brand`, which is `'Zen Maru Gothic', 'Zen Maru Fallback', 'Noto Sans Devanagari',
sans-serif`. The design system's literal stack (`'Zen Maru Gothic', system-ui, sans-serif`) is
**not** used: it would drop the Noto Sans Devanagari fallback and break Hindi, and the
`'Zen Maru Fallback'` metrics face that Round 16 added to stop the web-font swap shifting layout.
Weights stay 400 and 700 only — `brand.css` §2 already forces every intermediate weight class to
one of the two.

## 1.3 Components — `frontend/public/css/redesign.css`

438 lines. Validated: braces balanced (255/255), **every selector scoped under `.rd`** (checked
programmatically), and the only raw hex values left are four accent inks the brand sheet has no
token for, declared once as `.rd` properties: `--tag-bg #FFF1E0`, `--tag-ink #93500A`,
`--tag-ink-2 #B5650A`, `--hl-border #9FC2E3`.

Built, to the exact sizes, radii, colours and timings in §3: service-hero chrome (incl. the
absolutely-positioned 261×250 orange and 352×346 blue blocks, the 488×424 photo with
`18px 18px 56px 18px` radius, and the 125×135 badge), facts band, eyebrow+heading stack, `.rd-soft`
card with the odd/even beige/sky hover alternation, `.rd-cond` static tinted card with
checkerboard, filter chips, pill tabs, 4-option tabs, tab panel with `.rd-tx` rows and `.rd-risk`
bullet grid, vertical step tabs, accordion rows, native-`<details>` FAQ with the stacked-squares
plus icon, doctor card with the 132px placeholder avatar, photo frames and blobs, soft feature
banner, plus the IVF slide-on-hover rows and numbered steps, the Paediatrics NICU/ward components,
and the Gynaecology laparoscopy split.

Breakpoints 1199 / 991 / 640px are implemented as specified, including the `display: none
!important` that stops the hero blocks' and badge's inline positioning winning at ≤1199px. Both
`@media (hover: none)` (hover-only transforms dropped) and
`@media (prefers-reduced-motion: reduce)` are in place.

**Class naming.** The design system allows mapping its class names 1:1, and we had to: 11 of its
names already mean something else here and would collide even when scoped — `.row` (85 existing
rule-matches; Bootstrap's grid), `.btn` (235), `.search` (49), `.step` (25), `.cta` (19), `.tab`
(10), `.panel` (8), `.h1`/`.h2` (4 each; Bootstrap utilities), `.chip` (3), `.lead` (Bootstrap).
The map is a single prefix: design class `x` becomes `rd-x`. The full table is in the file header.

**State is expressed with ARIA, not a state class.** The CSS keys off `aria-pressed` (chips),
`aria-selected` (tabs, step tabs) and `data-open` + `aria-expanded` (accordions), so the styling
cannot drift from the semantics the brief requires.

**Verified no regression so far:** server starts clean and `/`, the four speciality routes,
`/about`, `/find-a-doctor`, `/contact` and a doctor profile all return 200 with the new token file
served. The full before/after screenshot diff is Phase 5.6.

## 1.4 Header and footer — differences from §3.1 / §3.5

Both stay exactly as they are. Nothing was changed. The differences I found:

| Where | Design system says | The live site has | Call |
|---|---|---|---|
| Nav items | Appointment · Specialities ▾ · Find a Doctor · Events & Outreach · About Us · Contact | the same six, **plus Experience and Blog** (`nav-item--secondary`, `header.ejs:195-196`) | **No change.** The design's list is simply shorter; dropping two nav items would change every page on the site |
| Events & Outreach | listed in the nav | already commented out behind a `ROUND-21 HIDDEN` marker (`header.ejs:190-192` and `220-222`) | **Keep hidden** — conflict (a), already correct |
| Header height | top bar min-height 126px | `--header-height: 122px` | 4px. Not a bug: the token is the whole fixed-header offset, not the top-bar min-height. **No change** |
| Logo | 195×80, 140×58 mobile | 195×80 | matches |
| Action bar | search placeholder "Search For Doctor & Specialties...", then "Book An Appointment" and "Request a Callback" | identical, word for word | matches |
| Footer address | brochure "Ward No. 25, Devendra Nagar, Sector 4, Raipur 492001" | `siteInfo.address` | **No change** — conflict (b) |
| Footer Doctors column | — | links to `/doctor/<slug>` (`footer.ejs:42`) | **Phase 3b.3 changes these** to `/find-a-doctor#<anchor>`. The only footer change this round |
| Footer bottom line | "© Neotia Bhagirathi 2026. All Rights Reserved. Disclaimer \| Privacy & Policies" | same wording, Disclaimer and Privacy & Policies links present | matches |

No bug was found in either component, so neither was modified.

---

# Phase 1.5 — Environment and baseline (approved steps 1-5)

## Step 1 — Local-only audit before refreshing

Compared `data/database.json` against `data/database.seed.json` by record key (slug/id), not by
array index. Result: **41 local-only paths, 55 seed-only paths, 124 differing scalars.** Top-level
keys were identical on both sides; no collection existed on one side only.

Of the 41 local-only paths, 37 are stale Round-8 speciality content (card ids, `jumpLinks`,
`lookAfter` items and `facility` items that Rounds 17-19 replaced with differently-named ones) and
one is an empty string (`siteInfo.emergencyNumbers[1]`). **Three findings did not fit "only stale
content":**

| Finding | Why it mattered | Decision |
|---|---|---|
| `admins[]` — 1 account (`admin`, SuperAdmin, argon2 hash) | **Local-only and still in use.** The seed keeps `admins` empty by design, so a straight copy would have deleted the account and broken admin login | **Preserved** |
| `pages[obstetrics-gynaecology].revisions` (2) + `lastModified` `2026-12-02T13:52:14Z` | Page-editor history by "Hospital Administrator", **newer than the seed's** `2026-10-28`. One revision is real copy, the other reads "Test rewrite content." | **Preserved** (additive history; costs nothing to keep) |
| `siteInfo.addressNote` = "Pin code to be confirmed by the client (Round 5)" | Looks like a deliberate note, but it is **obsolete**: the seed's address now carries the pin code (492001) | Took the seed's empty value |

Everywhere else the local file was **emptier, not newer**: `siteInfo` had blank
`emergencyNumbers`, `opdEnquiriesNumber`, `diagnosticsNumber`, `whatsappNumber`, `email`,
`socialLinks` and `mapEmbedUrl` where the seed has real values; `awards` was empty where the seed
has 3; `pages[about]` had empty `subheading`/`content` where the seed has the Round-20 copy;
`siteInfo.contactCards` and `siteInfo.homeCampaigns` did not exist at all. The em-dash differences
in `pages[homepage].subheading` and six blog fields are the **Round-21 em-dash fix**, so the seed
is the corrected side. `content.importedOn` was `2026-12-03` locally against `2026-12-06`/`-07` in
the seed on all four speciality pages.

**Uploaded images: nothing was lost.** Of 169 image paths referenced locally, **0 were local-only
and present on disk**. 20 referenced files are missing on disk, but those are draft departments and
the same references exist in the seed — pre-existing, not caused by this. The refresh *adds* four
references, all present on disk: `/img/ivf-hero.png` and the three award photos.

## Step 2 — Backup and refresh

Backed up to `import/redesign/database-local-backup-2026-12-09.json` (402,379 bytes, git-ignored;
dated by UTC, which was still 9 Dec when it ran), then rebuilt `data/database.json` from the seed
with the two preserved items carried forward (449,042 bytes). The script asserts `appointments`
and `enquiries` are empty before writing, and is idempotent. A second untouched copy is kept at
`import/redesign/database-refreshed-pristine.json` as the restore reference.

## Step 3 — Confirmed after the refresh

| Check | Result |
|---|---|
| `siteInfo.address` | PASS `Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001` |
| `siteInfo.appointmentNumber` | PASS `0771 6515000` |
| `siteInfo.whatsappNumber` | PASS `+91 9147246111` |
| `siteInfo.email` | PASS `connect.nbwcccrpr@neotiahealthcare.com` |
| whole `siteInfo` | PASS byte-identical to the seed |
| appointments / enquiries | PASS 0 / 0 |
| admins | PASS 1 account preserved, argon2 hash intact |
| **admin login** | PASS `POST /admin/login` -> 302, `GET /admin` -> 200, dashboard shows "Hospital Administrator"; `/admin/doctors` lists all 7; a wrong password is still rejected |
| awards / doctors / published departments | PASS 3 / 7 / 4 |

## Step 4 — sharp, from the lockfile only

The lockfile was already in sync with `package.json` and already contained sharp plus its 28
`@img/*` platform entries, so `npm ci` was the right call: it never writes the lockfile.

First attempt failed (`EPERM` unlinking `argon2.glibc.node`) **after** it had already emptied
`node_modules` to 3 entries, leaving the app unable to start. Cause: two `node server.js` processes
of mine from earlier in this session were still holding the file — `pkill` had not reached them.
Stopped both and re-ran; 149 packages installed in 3s.

| Check | Result |
|---|---|
| `package.json` sha256 | **unchanged** `51bf5819…e3f6` |
| `package-lock.json` sha256 | **unchanged** `a47e158a…9dbd` |
| `git status` for both | clean — neither file changed |
| sharp | loads, **0.35.6**, libvips 8.18.8 |
| AVIF output | works (via the heif encoder; `sharp.format.avif` is not a separate entry, which is normal) |
| argon2 | loads; `hash`/`verify` available. npm warned it skipped argon2's install script, but its prebuilt binary is used and admin login works |

## Step 5 — The "before" baseline

Captured with Python Playwright and Chromium 159 (no Node Playwright in this project) at the five
widths the brief names: **21 pages x 5 widths = 105 screenshots** in `reports/round-22/before/`
(git-ignored by the `reports/**/*.png` rule), plus the rendered HTML at 1280 for each page in
`import/redesign/baseline/before/html/` (git-ignored) — that HTML is what will prove the Phase 5.6
"other pages unchanged" check. The set covers the 5 pages this round rebuilds and 16 that must come
out unchanged, including all 5 doctor profiles.

**Every page returned 200, with no horizontal overflow and no JavaScript error at any of the five
widths.** That is the bar the rebuilt pages have to match.

### Test baseline: all 20 suites pass

Worth recording how this was established, because two earlier runs of mine were misconfigured and
looked like real failures. The suite has two kinds of test:

- tests that **spawn their own server** against `TEST_DATABASE_URL` (`neotia_raipur_test`):
  isolation, sheet, booking, leads, pipeline, concurrency, leads-security, cache;
- tests that need a **server already running on port 3000**: routes, admin, cms, i18n, search,
  seo, round17, round19, round20, round21, tbc.

Running a server on 3100 and the suite with `PORT=3100` made the first group fail (the harness could
not spawn, so its leads went to the dev database while it verified against the test database);
stopping the server made the second group fail. With a server on **port 3000** and `npm test` with
no override: **all 20 suites pass**, `tbc` included — the refreshed content has **0 `[TBC]` gaps in
published pages** even in production mode (the 50 `[TBC]` strings left in the data are all in
`contentArchive` / `faqsArchive` entries and draft departments, none of which render).

Also found and fixed while establishing this: the local PostgreSQL dev and test databases exist and
are fully migrated (`leads` schema, 7 tables) — `npm run db:migrate` reports nothing to apply. No
schema change was needed.

The data the tests wrote was restored from the pristine copy afterwards (sha256 verified identical).

---

## Next steps, in order

1. **Your decision on the stale local DB** (Phase 0.4). Phase 2's content storage and every
   measurement in Phase 5 depend on it.
2. `npm install sharp` for the Phase 2.4 image pipeline.
3. Phase 1 EJS partials for the components above, then Phase 2 one page at a time:
   Gynaecology → Maternity → Paediatrics → IVF → About.
4. Phase 3 doctors, Phase 4 deletions, Phase 5 verification.

## Files changed so far

| File | Change |
|---|---|
| `docs/DESIGN_SYSTEM.md` | new — moved from the repo root (tracked reference copy). **One word changed:** the §8 heading named an AI assistant alongside "editors"; that word is now "implementers", because the ground rules forbid an assistant name anywhere in the repo. No rule, token, component or value was touched |
| `reports/round-22.md` | new — this report |
| `frontend/public/css/brand-tokens.css` | Round 22 token block added; nothing existing altered |
| `frontend/public/css/redesign.css` | new — the component library |
| 5 design folders | moved to git-ignored `import/redesign/` |

Nothing has been committed. No server is running.

---

# Stage 1 — Gynaecology  (built and verified)

`/gynaecology` now renders the approved redesign. It is the first page on the new
**content version 5** renderer; the other three speciality pages are untouched and still render
version 4, so they can be converted one at a time.

## What was built

| Piece | Where |
|---|---|
| Page content | `tools/round22/content/gynaecology.json` → `departments[].content` (version 5) + `departments[].faqs`, written to **both** data files by `node tools/round22/sync-content.js gynaecology` |
| Renderer | `frontend/views/partials/speciality/v5/` — `hero.ejs`, `body.ejs`, `doctors.ejs`, `faq.ejs`, `icon.ejs`, `doctor-avatar.ejs`, `sections/gynaecology.ejs` |
| Dispatch | `frontend/views/speciality.ejs` — `content.version === 5` picks the new renderer, else version 4, else legacy |
| Styles | `frontend/public/css/redesign.css`, every selector under `.rd` |
| Behaviour | `frontend/public/js/redesign.js` — condition filters, the laparoscopy tabs, the "when to see" accordion |
| Images | `node tools/round22/make-images.js` → `frontend/public/img/redesign/`, AVIF + WebP at each width |

## Verification

**Copy.** `node tools/round22/check-content.js gynaecology` → **71 of 71 strings found verbatim**
in the approved design file. The page's own test re-proves it against the rendered HTML.

**Visual, against the design at 375 / 768 / 1024 / 1440.** Every computed style the check
measures matches — type sizes, weights, line heights, colours, radii, spacing, shadows, grid
columns and gaps, on all 18 component pairs. No horizontal overflow and no JavaScript error at
any width, on either side.

The only difference in rendered elements, identical at all four widths:

| Element | Design | Built | Where |
|---|---|---|---|
| doctor avatar | 3 | 4 | `#g-doctors` |
| card title | 22 | 23 | `#g-doctors` |
| soft card | 11 | 12 | `#g-doctors` |

All three are the same thing: **a fourth doctor card**. The design shows three doctors; the page
renders the four the shared doctor data assigns to Gynaecology. Phase 3a hides Dr. Ritu S
Haripriya, which brings it to three. Nothing else differs — `attribute.py` attributes every count
to its section and the rest match exactly. This also accounts for the page being ~510 px taller
than the design at 1024 and ~585 px at 1440; at 375 and 768 the heights match within 8 px.

**Behaviour.** 45 checks passed, 0 failed: the two condition chips, the two laparoscopy tabs
(click plus ArrowLeft/Right/Up/Down/Home/End with focus following), the four accordion rows
(one open at a time, clicking the open row closes it) and the seven FAQ rows, with
`aria-pressed` / `aria-selected` / `aria-expanded` / `data-rd-open` correct after every step.

**Form.** A real submission from the page produced lead **NBR-20261210-0017**, stored in
`leads.leads` with department Gynaecology and status New. The form is the site's own partial,
restyled only: CSRF token, endpoint, field names, validation, gclid/fbclid/landing-page/referrer
capture and the success flow are untouched.

**Accessibility.** All 35 text styles inside `.rd` meet WCAG AA contrast. axe reports 14 passes
and 3 failures; all three are identical on the untouched `/contact`, so they come from the shared
header, not this page, and this page additionally passes two checks `/contact` fails.

**Other pages.** **16 of 16** pages that must not change are byte-identical to the "before"
baseline, after masking three things that vary per request anyway (the origin inside absolute
hreflang/JSON-LD URLs, the per-request `nbr_key`/`nbr_tts`, and the empty `style=""` the site's
own script adds).

**Test suite.** `npm test` → **all 21 suites pass**, including the new one. Run it with the
server on port 3000 and no `PORT` override; any other combination makes the harness and the
suites disagree about which database they are using.

## Two defects found and fixed during verification

**1. The FAQ field names were wrong.** I had stored the new FAQs as `{ q, a }`. The site's own
schema, everywhere else, is `{ question, answer }` — used by the admin service editor, `/faq`,
the search index, `backend/server.js` and the SEO test. The page looked right because its own
partial read `q`/`a`, but the FAQs would have been invisible to the CMS and to search. Both the
content file and `v5/faq.ejs` now use `question`/`answer`.

**2. `tools/round21/restore-faqs.js` was overwriting this page's approved FAQs.** It restores
`faqsArchiveRound17` onto Maternity, Gynaecology and Paediatrics — the three pages this round
rebuilds — and `tests/test_round21.js` runs it as an idempotence check, so simply running the
test suite silently reverted the seven approved FAQs to the three archived ones. It now skips any
department already on content version 5 and says so; the pages still on version 4 are restored
exactly as before, and `faqsArchiveRound17` stays in place as provenance.

## Test changes (the Phase 4 work for this page, done now so the suite is honest)

Three suites asserted the old version-4 Gynaecology page. None was weakened: each is now
version-aware, so a page still on version 4 is checked exactly as before.

| Suite | Change |
|---|---|
| `tests/test_seo.js` | `HERITAGE_BLOCKS` now also cuts out the version-5 key-facts band (`<section class="rd rd-band">`). This was the cause of the "Kolkata" and "24x7" failures — the band's wording is client-confirmed and unchanged, but the exemption regex only knew `class="v4-facts"`. The hero and section-order checks accept version 5, reading the expected order from the stored content rather than a hard-coded list. 290 pass, 0 fail (was 286/4) |
| `tests/test_round17.js` | The brochure-copy and shared-brochure-partial checks now assert, for a version-5 page, that the retired copy really is gone; the key-facts band and the FAQ JSON-LD checks read whichever markup the page renders. 62 pass, 0 fail (was 59/4) |
| `tests/test_round21.js` | The version-4 structure checks (cards, jump chips, FAQ accordion, two-column FAQ, hero panel, archived FAQ wording) skip a converted page, and the hero-badge check reads a page still on version 4. 229 pass, 0 fail (was 220/9) |

**New: `tests/test_round22.js`** (42 checks, registered in `tests/run-all.js` and as
`npm run test:round22`) carries the coverage those suites no longer apply to a rebuilt page, and
runs against *every* version-5 department, so each page is covered the moment it is converted. It
checks the seed matches the live data, section order against the stored content, that every stored
string reaches the page and is word for word the design's, the key-facts wording, the hero image
srcsets and preload with every variant actually served, the chip/tab/accordion ARIA, the FAQ
JSON-LD against both the page and the data, that the doctor cards come from the shared doctor data
with no profile links, that the booking form keeps its own backend, and that the redesign's
partials add no inline script.

**Verification scripts** are now in `tools/round22/checks/` with a README, so the developer can
re-run any of this. Note that `compare.py` counts hidden nodes too (a closed tab panel, for
example); `attribute.py` counts only visible ones and says which section a difference is in.

## Worth your attention before the next page

- **The hero's "Prefer to talk?" line.** The design shows only "Call 0771 6515000". The live site
  had "Call / WhatsApp us". I followed the design; WhatsApp is still reachable through the
  site-wide float, which is unchanged. Say the word if you want the WhatsApp link back in that line.
- **The fourth doctor card** stays until Phase 3a hides Dr. Ritu S Haripriya, as the brief sets out.

Nothing has been committed. Both servers are stopped.

### Correction to the Stage 1 report: the test leads WERE delivered live

My Stage 1 report said the form test "produced a real lead". I did not check where that lead
went. It went to the client's live Lead Hub. **18 test leads reached the live Google Sheet as
rows 5-22, and the Apps Script emailed each one to its 2 configured recipients — 36 emails.**
The CRM was never reached (`CRM_ENABLED=false`; every row shows `crm=skipped`).

| Sheet row | Lead ID | Name | Phone | Created (IST) |
|---|---|---|---|---|
| 5 | NBR-20261210-0001 | Aarav Sharma | +919876543210 | 01:19:32 |
| 6 | NBR-20261210-0004 | Priyanka Sen | +919123456789 | 01:19:32 |
| 7 | NBR-20261210-0003 | Kavita Singh | +919876512340 | 01:19:32 |
| 8 | NBR-20261210-0002 | Priya Verma | +919876501234 | 01:19:32 |
| 9 | NBR-20261210-0007 | Ananya Gupta (Test Child) | +919831198765 | 01:19:33 |
| 10 | NBR-20261210-0006 | Sneha Roy (Test Callback) | +919830012345 | 01:19:32 |
| 11 | NBR-20261210-0008 | Pipeline Test | +919876512345 | 01:19:33 |
| 12 | NBR-20261210-0005 | Rajesh Mukherjee (Test Contact) | +919876543210 | 01:19:32 |
| 13 | NBR-20261210-0010 | Priya Verma | +919876501234 | 01:20:09 |
| 14 | NBR-20261210-0009 | Aarav Sharma | +919876543210 | 01:20:09 |
| 15 | NBR-20261210-0011 | Kavita Singh | +919876512340 | 01:20:09 |
| 16 | NBR-20261210-0012 | Priyanka Sen | +919123456789 | 01:20:09 |
| 17 | NBR-20261210-0014 | Sneha Roy (Test Callback) | +919830012345 | 01:20:10 |
| 18 | NBR-20261210-0015 | Ananya Gupta (Test Child) | +919831198765 | 01:20:10 |
| 19 | NBR-20261210-0013 | Rajesh Mukherjee (Test Contact) | +919876543210 | 01:20:10 |
| 20 | NBR-20261210-0016 | Pipeline Test | +919876512345 | 01:20:10 |
| 21 | NBR-20261210-0017 | Round22 Check | +919876500011 | 01:42:06 |
| 22 | NBR-20261210-0018 | TEST Delivery Guard | +919876500022 | 02:21:17 |

All 18 are on 2026-12-10. Rows 5-20 are the test suite's own fixtures; row 21 was my manual
check of the rebuilt form; row 22 was my attempt to verify that test mode prevents this.

**How it happened.** `crm/channels/test-guard.js` is sound, and `tests/helpers/test-harness.js`
sets `NBR_TEST_MODE=true` on every server it spawns. But:

1. Rows 5-20 came from the two runs where I invoked the suite as `PORT=3100 npm test` against a
   server **I had started by hand**. The harness could not spawn its own server, so the tests
   posted to mine, which had loaded `.env` with the live `APPS_SCRIPT_URL` and no test mode. This
   is the identical failure the header comment of `test-guard.js` records from Round 8.
2. Row 21 was my manual submission against that same hand-started server.
3. Row 22 is the important one. I restarted with
   `NBR_TEST_MODE=true APPS_SCRIPT_URL= APPS_SCRIPT_SECRET= CRM_ENABLED=false node server.js`
   and submitted a lead named "TEST…". It was **still delivered live**, because a second process
   — an `npm start` and its `node server.js` child, running from `.env` without test mode — was
   up at the same time. Its delivery worker polls the same PostgreSQL every minute, picked the
   lead up, and delivered it.

**The lesson, which is more than "use test mode".** The pipeline saves first and delivers
asynchronously, so test mode on the process that *serves the form* is not sufficient. Any other
process pointed at the same database will deliver whatever is pending, whatever the serving
process refused. A safe form test needs **every** process on that database to be in test mode, or
no delivery worker running at all — which is exactly what the test harness achieves by owning the
server it talks to.

**The safe way to test a form, and the only way I will do it from now on:**

- Prefer `npm test` with **no `PORT` override and no hand-started server**. The harness spawns its
  own server with `NBR_TEST_MODE=true` and `CRM_ENABLED=false` and points the channels at
  `tests/helpers/mock-apps-script.js`.
- For a manual check, first confirm **no other** `server.js` or `npm start` process is running
  against the same `DATABASE_URL`, then start one server with `NBR_TEST_MODE=true`, and afterwards
  confirm in `leads.lead_deliveries` that `sheet` and `email` are **not** `delivered`.
- `APPS_SCRIPT_URL=` is not a safeguard on its own: `dotenv` fills it back in from `.env`, because
  an empty value is not treated as "already set" for this purpose.

**Not yet cleaned up, and needing your decision:** sheet rows 5-22 and the 36 emails are still
there, and the 18 rows are still in the dev database. Two `node` processes (an `npm start` and its
child) were still running when I stopped; I could not end them because stopping processes was
refused here, so they are listed for you below.

### Your three instructions, recorded

**2. WhatsApp.** Kept as built: Gynaecology, Maternity and Paediatrics show
"Prefer to talk? Call 0771 6515000" only, exactly as their designs do. The IVF hero line will
keep **"or WhatsApp us"** exactly as the IVF design has it, when IVF is built in Stage 4. The
site-wide WhatsApp float is unchanged on every page.

**3. The three axe failures are pre-existing and out of this round's scope.** All three are
identical on the untouched `/contact`, so they come from the shared header chrome, not from the
rebuilt page. For the record they are the same three on every page of the site, and the rebuilt
page additionally passes two checks that `/contact` fails. Not fixed here, by design — the ground
rules keep shared chrome as it is.

---

# Clean-up and the permanent fix

## 1. Processes

Confirmed with `tasklist /FI "IMAGENAME eq node.exe"`: **no node process was running** before any
of the work below, and none is running now.

## 2. The 18 test leads are gone from the dev database

Backed up first, with `pg_dump` from `E:\PostgreSQL\16\bin`, to
`import/redesign/leads-backup-2026-12-10-0239.sql` (193 KB, git-ignored; `leads.leads`,
`leads.lead_deliveries`, `leads.audit_log`; all 18 lead ids present). The connection string was
passed through the environment, so it is not in any command line or log.

Deleted in one transaction, from `neotia_raipur_dev` only:

| Table | Rows deleted |
|---|---|
| `leads.leads` | **18** |
| `leads.lead_deliveries` | **54** (the three channels for each) |
| `leads.audit_log` | **0** |

Row counts before and after match the deletions exactly (leads 19 → 1, deliveries 57 → 3), so
nothing else was touched. The one lead left is `NBR-20261204-0009` "TEST – sheet check" from
6 December, which predates this round.

**Why 0 audit_log rows.** Its 49 rows are admin activity — 22 `view_list`, 18 `login`,
8 `view_lead`, 1 `login_failed` — and none references any of the 18 leads, by `lead_uuid` or
anywhere in its `detail`. There was nothing to delete, so nothing was.

## 3. Nothing else went out

| Possible message | Sent? | Evidence |
|---|---|---|
| Dead-letter alert to `ALERT_EMAIL_TO` | **No** | Every one of the 54 delivery rows was `delivered` or `skipped` at `attempts = 1`. No row ever reached `failed` or `dead`, and the alert fires only on `dead`. |
| "Email quota low" alert to `ALERT_EMAIL_TO` | **No** | The threshold is 20 (`QUOTA_ALERT_THRESHOLD`). `leads.worker_state.email_quota` records `remaining: 62` at the last send. The key `email_quota_alert`, which is written only when that alert is sent, **does not exist** — so it has never fired. |
| Apps Script reminders | **No** | "Reminder 1-3" (sheet columns S-U) are staff-owned date cells. The script never mails them; there is no reminder or digest trigger in `crm/apps-script/lead-hub.gs`. |
| CRM records | **No** | `CRM_ENABLED=false`; all 18 CRM rows are `skipped` at 0 attempts. |

So the blast radius is exactly what I reported: **18 sheet rows (5-22) and 36 notification
emails**, and nothing else.

## 4. Live delivery is now opt-in, in code

A habit was not enough, so the behaviour changed. Three layers, all of which must agree before
anything real is contacted:

| Layer | File | What it does |
|---|---|---|
| The gate | `crm/channels/test-guard.js` | New `isLiveDeliveryEnabled()`, `isDeliveryAllowed(target)` and `assertDeliveryAllowed(channel, target)`. A real target may be called only when `LIVE_DELIVERY=true` **and** the process is not in test mode. Loopback is always allowed, so the test mock still works. Checked inside the channel, at the moment of the call, so it holds for every code path and every process. |
| The channels | `crm/channels/apps-script-client.js`, `crm/channels/crm.js` | Both now call `assertDeliveryAllowed` instead of the old test-mode-only `assertNotLive`. Email goes through the Apps Script client, so it is covered by the same lock. |
| The queue | `crm/pipeline/lead-store.js` | Without the opt-in a new lead's deliveries are written as **`held`** instead of `pending`. `claimDueDeliveries` only ever takes `pending` and `failed`, so a held delivery is never attempted and never retried — not by this process, and not by a worker in any other process on the same database. This is what closes the hole that caused row 22. |
| The worker | `crm/pipeline/delivery-worker.js` | `deliverableChannels()` asks about each channel's own target, so a machine without the opt-in claims nothing at all; `runOnce()` reports `live delivery not enabled (LIVE_DELIVERY unset) — leads are saved and held`. |
| The admin | `crm/views/admin/lead-detail.ejs`, `crm/views/admin/leads.ejs` | A held row shows as **"held (dev)"** with the reason, and offers no "Retry now" button. `requeueDelivery` also refuses to re-arm a held row, so it cannot be revived by hand and picked up later. |
| Schema | `crm/db/migrations/002_delivery_held_status.sql` | Widens the status CHECK to allow `held`. Applied with `npm run db:migrate`; safe on a live database, since it only widens the allowed values and rewrites nothing. |

**Proved, not assumed.** `tests/test_delivery_isolation.js` grew from 29 to 30 checks, all passing,
and it runs first in `npm test`:

- with `LIVE_DELIVERY` unset **and test mode off** — the shape of a plain `npm start` — the Apps
  Script client and the CRM channel both refuse, naming `LIVE_DELIVERY`;
- `LIVE_DELIVERY=false` is not an opt-in either;
- no channel is deliverable even with a live `APPS_SCRIPT_URL` set;
- `runOnce()` attempts nothing and says why;
- a lead taken without the opt-in gets `held` rows, `held` is never claimed, and admin
  "Retry now" cannot re-arm it;
- a loopback mock stays deliverable, so the delivery suites still run;
- `LIVE_DELIVERY=true` restores all three channels, so **production still delivers**;
- `LIVE_DELIVERY=true` still does not let an automated test reach a live target.

And end to end against the real configuration — `.env` loaded, the live Apps Script URL present,
`LIVE_DELIVERY` and `NBR_TEST_MODE` both unset — a lead created through
`crm/pipeline/lead-store.js` came out as `sheet=held email=held crm=skipped`, the worker attempted
nothing, "Retry now" was refused, and the proof lead was deleted again.

`npm test`: **all 21 suites pass.**

### What you must set on Vercel

**`LIVE_DELIVERY=true`, in the Production environment only.** Project → Settings → Environment
Variables. Do not set it for Preview or Development.

Two things to know:

- **Until it is set, production holds every lead** — saved and visible at `/admin/leads` as
  "held (dev)", but not delivered. If anything is already serving real traffic, set this before
  the next deployment goes live.
- Vercel **preview** is unaffected either way: `PREVIEW_MODE` makes `lead-pipeline.js` return
  early (`leadId: 'PREVIEW'`), so a preview deployment never saves or delivers a lead at all.

No secret was changed, printed or committed; `APPS_SCRIPT_URL`, `APPS_SCRIPT_SECRET`, `CRM_*` and
`DATABASE_URL` are untouched.

## 5. The test fixtures were real-looking phone numbers; they are now plainly fake

The eight fixtures that reached the client's sheet and mailbox, masked:

| Suite | Old name | Old phone | Now |
|---|---|---|---|
| `test_booking_flow.js` | Aarav Sharma | +91 98765 ••••3210 | TEST Two Step Booking / +91 90000 00001 |
| `test_booking_flow.js` | Priya Verma | +91 98765 ••••1234 | TEST Single Step Booking / +91 90000 00002 |
| `test_booking_flow.js` | Kavita Singh | +91 98765 ••••2340 | TEST No JS Booking / +91 90000 00003 |
| `test_booking_flow.js` | Priyanka Sen | +91 91234 ••••6789 | TEST Enquiry / +91 90000 00004 |
| `test_lead_flow.js` | Rajesh Mukherjee (Test Contact) | +91 98765 ••••3210 | TEST Contact Enquiry / +91 90000 00005 |
| `test_lead_flow.js` | Sneha Roy (Test Callback) | +91 98300 ••••2345 | TEST Callback Request / +91 90000 00006 |
| `test_lead_flow.js` | Ananya Gupta (Test Child) | +91 98311 ••••8765 | TEST Child Enquiry / +91 90000 00007 |
| `test_lead_pipeline.js` | Pipeline Test | +91 98765 ••••2345 | TEST Pipeline / +91 90000 00008 |

**Yes, several of those could belong to a real person.** `98765`, `98300` and `98311` are live
Indian mobile series, not reserved ranges, so the numbers that went into the client's sheet and
into 36 emails may well be allocated to strangers. That is worth saying plainly when you inform
the client.

So every visitor fixture in the repository was changed, not only the eight — names now begin with
`TEST` and describe what they exercise, and numbers are in the `90000 0000x` range you proposed:

| Also changed | Old | Now |
|---|---|---|
| `test_lead_pipeline.js` | DB Down Test / 98765 ••••8765 | TEST DB Down / +91 90000 00009 |
| `test_lead_security.js` | Security Test / 98765 ••••3456 | TEST Security / +91 90000 00010 |
| `test_delivery_isolation.js` | Isolation Guard Check / 98765 ••••0000 | TEST Isolation Guard / +91 90000 00011 |
| `test_routes.js` | Test Parent / 98765 ••••3210 | TEST Route Parent / +91 90000 00012 |
| `test_sheet_layout.js` | Test Patient / 98765 ••••3210 | TEST Sheet Patient / +91 90000 00013 |
| `tools/checks/browser_checks.py` | (form fill) 98765 ••••3210 | +91 90000 00014 |

Fixture email addresses were renamed to match (all on `example.com`, which is reserved and cannot
reach anyone). The new numbers still satisfy the validator (`/^[6-9]\d{9}$/`) and trip no spam
heuristic, so nothing was weakened; one assertion that hard-coded the old formatted number
(`test_sheet_layout.js`, "Phone is formatted") was updated with it. No test asserts on a fixture
name, and the hospital's own numbers — 0771 6515000 and +91 9147246111 — were not touched
anywhere.

## Still outstanding, for you

- **Sheet rows 5-22** in the live Lead Hub, and the **36 emails** already in the two mailboxes.
- Informing the client, including that some fixture numbers may belong to real people.
- Setting **`LIVE_DELIVERY=true`** on Vercel Production.

Nothing has been committed. No server is running. Stage 2 has not been started.
---

## Stage 2 — Maternity & Obstetrics (built and verified)

Design: `import/redesign/maternity-and-obstetrics/Maternity.dc.html`. Built in the order of the
design: Introduction, What we look after, How we care for you, Painless Delivery, then Facility &
technology beside When to come to hospital without waiting; doctors and FAQ from the shared
partials. `v5/hero.ejs` was reused unchanged — the hero is identical in both designs.

### Copy

96 of 96 stored strings appear word for word in the design file (`node tools/round22/check-content.js
maternity-and-obstetrics`). The copy was extracted from the design programmatically rather than
retyped, so no sentence passed through a transcription step. The stage numbers 01-05 are derived in
the template, exactly as the design computes them, so they are not stored as copy.

### New reusable pieces

| Piece | Classes | Used by |
|---|---|---|
| Care journey (vertical tablist) | `.rd-care`, `.rd-care-list`, `.rd-care-tab`, `.rd-care-n`, `.rd-care-panel` | Maternity stages 01-05; driven by the existing `data-rd-tabs` module, which already handled both key axes |
| Two-column tick list | `.rd-risk`, `.rd-risk-dot` | The high-risk factors inside stage 02 |
| Standing notice | `.rd-notice` | The PC&PNDT statement inside stage 03 |
| Benefit rows | `.rd-ben` | Painless Delivery |
| Round icon holder on a card | `.rd-cond-ic` | The 8 service cards |
| Photo shapes | `.rd-frame--soft-98`, `.rd-frame--leaf-43` | Intro (9:8) and Painless Delivery (4:3 with the long corner) |
| Copy modifiers | `.rd-bp--hl`, `.rd-bp--note`, `.rd-ct--17`, `.rd-ct--22`, `.rd-ct--lead`, `.rd-ben-t` | Beige callout, the stage-01 note, the smaller card titles |

11 icons were added to `v5/icon.ejs`, every path copied from the design file. All of it is scoped
under `.rd` and built from tokens; no new hex value was introduced. The reusable layer is documented
in `frontend/views/partials/speciality/v5/README.md`, pointed to from `docs/DESIGN_SYSTEM.md`.

The chip filter was generalised while building this page. It used to read a Gynaecology-specific
`data-rd-lap="true|false"`; it now reads `data-rd-key="<category>"`, so one module serves 2 chips or
4 (or more), and a card may list several categories. The Gynaecology markup was updated to the same
attribute and its behaviour check still passes 45/45 — the page renders and behaves identically.

### Verification

| Check | Result |
|---|---|
| `tools/round22/check-content.js` | 96/96 strings verbatim in the design |
| `npm run test:round22` | 80 passed, 0 failed (both version-5 pages) |
| `behaviour_maternity.py` (Playwright, 1440px) | 60 passed, 0 failed — chips (each of the 4 categories highlights the right cards), the 5-stage tablist including ArrowUp/ArrowDown/Home/End and focus, the accordion, the FAQ without JavaScript, the form's backend, no JavaScript errors |
| `behaviour.py` (Gynaecology, after the filter refactor) | 45 passed, 0 failed |
| `compare.py` at 375 / 768 / 1024 / 1440 | No style mismatch at any width on any of the 26 measured components. No overflow on either side, no JavaScript errors on either side |
| `attribute.py` (visible nodes, by section) | Every count delta accounted for: body paragraphs 13 = 13, bubbles 10 = 10, care panel 1 = 1, risk rows and notice 0 = 0 (they sit in the stages the design does not draw). The remaining +1s on card title, soft card and doctor avatar are **the one extra doctor card** — the site has 4 doctors on this speciality, the design drew 3. The −1s on the two button counts are **the shared header's buttons**, which use the site's own classes, not `.rd` ones |
| `a11y.py` | 14 passed, 3 failed — the same 3 as Gynaecology and `/contact`: the `navbar-brand` link's accessible name, one `aria-expanded` control in the shared header, and the footer quick-links' 17px height. Pre-existing shared chrome, out of this round's scope, as agreed. All 38 distinct text styles in `.rd` meet WCAG AA contrast |
| `unchanged.py` | 16 of 16 must-not-change pages byte-identical to the baseline |
| `test_seo.js` | 290 passed, 0 failed |
| `test_round17.js` | 61 passed, 0 failed |
| `test_round21.js` | 216 passed, 0 failed |
| `npm run test:tbc` | PASSED in PRODUCTION mode — 0 data gaps, 0 chips, 0 raw `[TBC` in visible HTML |

Screenshots (built and design, four widths): `reports/round-22/maternity-and-obstetrics/`.

### Three things this page forced, each recorded rather than decided quietly

**1. "Call Emergency 0771 6515000".** The design's accordion button carries that label. `CLAUDE.md`
says the hospital number is "never labelled Emergency" and that emergency numbers "stay blank until
the client confirms them". That note is now out of date: `siteInfo.emergencyNumbers` is set to
`0771 6515000` in both the live data and the seed, and `partials/footer.ejs` has been rendering
**"Emergency: 0771 6515000"** since Round 14. The design and the shipped site agree, so the design's
wording was kept. Only the prefix "Call Emergency" is stored; the number after it and its `tel:`
value come from `siteInfo`. **For the client to confirm:** that this number is the one to call in an
emergency, or to supply a separate emergency number.

**2. A phone link that was wrong, and a test that hid it.** The hero's call line was building its
`tel:` from the display number, which gave `tel:07716515000`. The Round 22 brief asks for
`tel:+917716515000`, and `siteInfo.contactCards` already store it that way. My own check for this
searched the whole page rather than the call line, so it matched a contact card's link and passed
while the hero was wrong. Fixed at the source: `contactInfo()` in `backend/server.js` now also
returns `appointmentTel`, a dialable value (a leading 0 becomes +91), the hero and the new button use
it, and the check is now scoped to the call line itself. A second check proves no phone number is
written into any version-5 partial. Both version-5 pages now render `tel:+917716515000`; nothing
outside them changed (all 16 must-not-change pages are still byte-identical).

**3. "world-class" in the client's opening line.** The approved Maternity copy opens "The Department
of Obstetrics & Gynaecology offers comprehensive, world-class care…". `tests/test_seo.js` fails any
claim word, with a documented exception for pages carrying the client's own brochure wording —
whose comment names this very phrase on this very department. The rebuilt page no longer matched
that exception because its content source changed. The exception now also covers version-5 pages,
on the same ground: the words are the client's, `check-content.js` proves every one of them comes
from the approved design, and they are listed for review. A new **Round 22** section in
`reports/claims-to-review.md` lists all six flagged lines on this page. **For the client to decide:**
whether to keep "world-class", "renowned" and "advanced", or soften them. Nothing was reworded.
---

## Stage 3 — Paediatrics & Neonatology (built and verified)

Design: `import/redesign/paediatrics-and-neonatology/Paediatrics.dc.html`. Sections in the design's
order: Introduction, What we look after (with the "Vaccination and growth" note), NICU and SCBU,
then the child-friendly ward beside When to see a paediatrician promptly. Hero reused unchanged.

### Copy

93 of 93 stored strings verbatim in the design, extracted programmatically rather than retyped.

### New reusable pieces

| Piece | Classes |
|---|---|
| Four-across tab bar in a panel | `.rd-tabs4`, `.rd-ntab`, `.rd-npanel` (the beige panel itself is Maternity's `.rd-care-panel`, reused) |
| Levels-of-care box | `.rd-lvl-box`, `.rd-lvl` |
| Icon + paragraph row in a panel | `.rd-tx` |
| Note under a card grid | `.rd-vac` |
| Ward feature rows | `.rd-wlist`, `.rd-wrow` (+`--beige` / `--sky`), `.rd-wic`, `.rd-ward-note` |
| Column that pushes its last box to the bottom | `.rd-mcol`, `.rd-mcol-end` |
| Photo shape | `.rd-frame--soft-75` (7:5) |
| Section decoration | `.rd-blob--paed-tr/-bl`, `.rd-blob--ward-tl/-br` |

Maternity's `.rd-risk` tick list was reused for the Admissions and Equipment lists, and 7 more
icons were added to `v5/icon.ejs`. The chip filter needed no change: this page's cards sit in two
categories at once ("Vaccination and growth monitoring" is both Newborns and Children), which the
space-separated `data-rd-key` already supported.

### Verification

| Check | Result |
|---|---|
| `check-content.js` (all pages) | 252 strings checked across three pages, 0 not found |
| `npm run test:round22` | 117 passed, 0 failed (three pages) |
| `behaviour_paediatrics.py` | 59 passed, 0 failed — the 3 chips including the 3 cards that belong to both ages, the 4 NICU tabs with wrapping arrow keys and End, the ward rows in order, the 5-row accordion, the FAQ without JavaScript, the form's backend, no JavaScript errors |
| `compare.py` at 375 / 768 / 1024 / 1440 | No style mismatch on any of the 32 measured components at any width. Page height at 1440: design 6418, built 6420. No overflow, no JavaScript errors on either side |
| `attribute.py` (visible nodes) | **Every measured count matches exactly**: body paragraphs 10 = 10, card titles 16 = 16, soft cards 2 = 2, bubbles 1 = 1, doctor avatars 2 = 2, risk rows 9 = 9, ward rows 3 = 3, tx rows 0 = 0, notice 0 = 0, care panel 1 = 1. The only differences are the design's own header buttons, which the built page replaces with the site's shared header |
| `a11y.py` | 14 passed, 3 failed — the same pre-existing shared-chrome three. All 38 text styles meet WCAG AA |
| `unchanged.py` | 16 of 16 must-not-change pages identical |
| `test_seo.js` | 290 passed, 0 failed |
| `test_round17.js` | 59 passed, 0 failed |
| `test_round21.js` | 203 passed, 0 failed |
| `npm run test:tbc` | PASSED in PRODUCTION mode |

Screenshots: `reports/round-22/paediatrics-and-neonatology/`.

### Two checks corrected while building this page

**A copy check that could pass without proving anything.** `check-content.js` and
`test_round22.js` both walk the stored content and require every string to appear in the design.
They were also walking `k`, a card's filter category, and `tint`, a background name — internal ids,
not copy. Short ids pass by accident: Maternity's `preg` was "found" inside the design's word
"pregnancy". Paediatrics' `nb ch` matched nothing and exposed it. Both keys are now skipped
explicitly, with the reason written next to them, and all three pages still pass.

**A Round 17 fix that no longer applies.** `test_round17.js` checked that
"Neonatology Chest Care Cardiology" renders as one list item — a brochure list that Round 17 had
repaired. The approved design has no such list, so the check now runs only while the page still
carries the brochure content, in the same way as the other version-aware checks in that file.

One run of `unchanged.py` during this stage reported 15 of 16 while the design server was starting
and the accessibility check was hitting the site at the same time; the page it named was outside the
output I captured. Four consecutive runs since have all reported 16 of 16.

## Stage 5 — About Us (built and verified)

About Us is not a department, so it could not use the `content.version` dispatch the three
speciality pages share. It dispatches instead on `pages[].redesign.version === 5` in
`frontend/views/about.ejs`, with the Round 20 markup kept in the `else` branch. The redesign is
stored *alongside* the untouched `content` blob rather than replacing it, so the page reverts by
deleting one key and nothing the client wrote is lost.

Copy is the page's existing client-approved text, re-laid-out to the approved design.
`node tools/round22/check-content.js about` — **52 of 52 strings verbatim**.

New files: `tools/round22/content/about.json`, `frontend/views/partials/about/v5/page.ejs`,
`tools/round22/checks/behaviour_about.py`. The About block in `frontend/public/css/redesign.css`
is scoped `.rd.rd-about` so it cannot reach the three speciality pages.

The segmented speciality tablist reuses the shared tabs module in
`frontend/public/js/redesign.js`. It needed one addition: a tab here also shows and hides the
count beside the list, in a different part of the section. That is now `data-rd-also="<id>"` on
the tab, which the module toggles alongside the panel — declarative, no new module, and nothing
page-specific in the JS.

| Check | Result |
|---|---|
| `check-content.js about` | 52 / 52 verbatim |
| `behaviour_about.py` | 20 passed, 0 failed |
| `compare.py about` (375 / 768 / 1024 / 1440) | every computed style matches; no overflow; no JS error either side |
| `widths.py` About | 84 / 84 (19 widths + 200% zoom) |
| `a11y.py about` | 14 passed, 0 failed, 5 notes |

### Needs a decision — two contrast values carried from the design

Measured from the **rendered pixels** on both sides (not from the DOM — an earlier DOM-based
reading was unreliable here, because `elementsFromPoint` skips `pointer-events: none` elements):

| Element | Colour | On | Measured | AA floor |
|---|---|---|---|---|
| `.rd-ab-year-note` "Where it all began", 14.5px | `#B5650A` | `#FFFFFF` | 4.35 : 1 | 4.5 : 1 |
| `.rd-when` "Raipur · Now", 13px | `#B5650A` | `#FFF3E3` | 3.97 : 1 | 4.5 : 1 |

The design page renders the identical `#B5650A` at the identical sizes, so these are the approved
design's own values, not a conversion error. I have **not** changed them, because the brief makes
the design the source of truth for colour.

**The fix, when you agree:** `#A35A09` — 5.22 : 1 on white, 4.77 : 1 on the cream. The smallest
step that clears AA on both, same hue. One token: `--amber-ink` in `brand-tokens.css`.

Both are recorded in `tools/round22/checks/a11y.py` as `BY_DESIGN`, so they print as notes every
run with that remedy attached, and the script still fails on any *new* contrast defect.

### Also for the client

The design renders the closing phone number as "+91 (0771) 6515000". The site shows
"0771 6515000", the shared `siteInfo` format, because the brief's shared-data rule puts contact
details ahead of the design HTML. Say the word and the stored format changes site-wide.

---

# Phase 3 — Doctors

## 3.1 The five, from the client's list

`tools/round22/sync-doctors.js` applies `tools/round22/content/doctors.json` to both data files and
backs up all seven originals to `import/redesign/old-doctors-backup.json` first.

| Doctor | Expertise line | Note |
|---|---|---|
| Dr. Veronica Yuel | Gynaecology | |
| Dr. Geeta Agrawal | Laparoscopic Surgery | client's sheet reads "LAPROSCOPIC SURGE…" — misspelt and truncated; written out correctly |
| Dr. Aanchal Agrawal | Obstetrics & Gynaecology | |
| Dr. Anuj Gautam | Level 3 NICU & PICU | |
| Dr. Nikita Agarwal | Paediatrics | experience set to 6 years; a client form elsewhere says 10 |

Dr. Ritu S Haripriya and Dr. Parul Koumarya are `status: "draft"`, which removes them from the
public site and from every booking dropdown. Nothing is deleted.

## 3.2 Profile pages hidden, not deleted

`/doctor/:slug` now 301s to `/find-a-doctor#<slug>` for a doctor who has a card there, and to
`/find-a-doctor` for a hidden one. The route's original body is kept directly beneath it in a
comment marked `ROUND-22 HIDDEN`, with the one-line instruction to restore it. The sitemap entry
is commented out the same way.

Every "View Profile" affordance went with it: the doctor card, Find a Doctor, and — caught late by
the unchanged-pages check — the **search results page**, which still rendered one. Footer links
and search result URLs now point at `/find-a-doctor#<slug>`; `.doctor-card-col` got
`scroll-margin-top: 120px` so the anchor clears the sticky bar.

## 3.3 A latent bug this exposed

With the doctor list shortened, five doctors appeared on the IVF page, which has none of its own.
`getDoctors()` in `backend/database.js` had a speciality fallback that fell back to the **raw**
array, bypassing the draft filter — so hidden doctors could reach dropdowns, and the fallback came
back a different length from `getDoctors()`, which is exactly how `matchedDoctors()` in
`backend/server.js` detects that a fallback happened. Fixed at source; the fallback now uses the
filtered list. A test pins it.

---

# Phase 4 — Deletions

Only one file was provably dead and is deleted with `git rm`:

- **`frontend/views/speciality-alt.ejs`** — reachable only via `?layout=alt` on
  `obstetrics-gynaecology`, which 301s before the branch can run. The unreachable branch in
  `backend/server.js` went too.

**The rest of the deletion plan is blocked, and deliberately not executed:**

- The v4 renderers stay, because **IVF is still content version 4** and renders through them.
- The three old speciality hero images stay, because two draft departments still reference them.

Deleting either now would break a live page or a draft the client may restore.

---

# Phase 5 — Verification

All against a local instance on `:3000` with the design pages served on `:3200`.

| Check | Result |
|---|---|
| `npm test` | **21 of 21 suites passed** |
| `npm run test:round22` | **185 passed, 0 failed** |
| `npm run test:tbc` (PRODUCTION mode) | PASSED — 0 gaps, 0 chips, 0 raw `[TBC]` |
| `check-content.js` × 4 pages | 71 + 88 + 93 + 52 = **304 strings verbatim, 0 missing** |
| behaviour × 4 pages | 45 + 60 + 59 + 20 = **184 passed, 0 failed** |
| `compare.py` × 4 pages, 4 widths | every computed style matches; no overflow; no JS error either side |
| `widths.py` | **336 passed, 0 failed** — 4 pages × (19 widths + 2 zoom configs) × 4 checks |
| `a11y.py` × 4 pages | **56 passed, 0 failed**, 14 documented notes |
| `unchanged.py` | **7 of 7** must-not-change pages byte-identical to the baseline |
| `npm run check:assets` | 17 found, 2 "missing" — both homepage hero JPGs that return HTTP 200; the checker cannot parse their `?v=` suffix. Pre-existing, homepage, out of scope |

## What the width sweep caught

`widths.py` is new this round: 19 viewport widths from 320 to 1920, plus 2560 and 2880 at 200%
browser zoom, checking each page for horizontal overflow, text clipped by a fixed-height box,
controls under 24px, and JS errors. It found two real defects, both mine:

1. **`.rd-cta-tel` shrank to 21px below 640px.** I had applied the design's `@media (max-width:
   640px) { .cta-bot a { font-size: 21px } }` to the wrong element — that rule is for the link in
   the orange strip, which this page does not use. The band's own number carries `font-size: 40px`
   inline in the design and keeps it at every width. Rule removed.
2. **`.rd-hero-tel` was `inline-block`, not `inline`.** The site's own stylesheet makes every `<a>`
   inline-block, which broke the design's in-sentence telephone link and pushed it under the 24px
   target size that WCAG 2.5.8's inline exception exempts it from. Scoped back to `inline`.

Two of the sweep's own checks were too blunt on first run and were narrowed, not silenced: the
clipping probe now looks only at boxes whose own content is text (a section legitimately clips its
decorative blob), and the target-size probe skips links that sit inline inside a sentence.

## What the layout-shift check caught

`/about` measured **CLS 0.251** against a 0.1 budget. The two About images had no `width`/`height`,
so nothing reserved their space. Intrinsic sizes are now stored in `tools/round22/content/about.json`
and rendered: **CLS 0.078**, inside budget.

`npm run test:round22` now guards both of this phase's defects — every redesign image must render
`width` and `height`, and `.rd-hero-tel` must be declared `inline`.

LCP reads ~5.3–5.7s on every page measured, **including `/ivf-and-reproductive-medicine`, which
this round does not touch** (5.28s) and `/contact` (5.29s). That is the dev server and this
machine, not the redesign. `tools/perf-budget.js` had to drop `/doctor/dr-veronica-yuel`, which
now 301s and which Lighthouse cannot measure; `/paediatrics-and-neonatology` took its place.

## How the checks were made honest

Three check scripts were reporting things that were true but not this round's doing, which buries
real defects. Each now separates the two instead of being relaxed:

- **`unchanged.py`** — Phase 3 changes the shared footer and booking dropdowns on *every* page, so
  all 16 baselines differed. Those two changes are now masked on both sides, the 8 pages Phase 3
  changes by design are a separate `phase3` kind, and whatever is left must still match the
  baseline byte for byte. That is what caught the stray "View Profile" on the search page.
- **`a11y.py`** — the 12 shared-chrome failures (`PRE_EXISTING`) and the 2 design-carried contrast
  values (`BY_DESIGN`) print as notes with their reasons; any new defect still fails.
- **`widths.py`** — the two design-carried target sizes print as notes with their fixes.

## Needs client decision

1. **The IVF page is not built.** Three questions, and the copy is already extracted and the
   components identified, so answers unblock a short piece of work:
   - the body copy reads "At Neotia Bhagirathi **Women** and Child Care Centre, **Guwahati**…" —
     wrong unit name and wrong city;
   - the design's H1 is "Fertility care", not the department name "IVF & Reproductive Medicine"
     used in nav, footer, /specialities, booking and SEO;
   - the design has no doctors section, unlike the other three.
2. **About Us: two amber text styles fall short of WCAG AA** (4.35:1 and 3.97:1 against 4.5).
   `#A35A09` clears both. Design-carried, so not changed unilaterally.
3. **About Us: the phone format.** Design "+91 (0771) 6515000" vs the site's shared "0771 6515000".
4. **Dr. Geeta Agrawal's expertise** reads "LAPROSCOPIC SURGE…" in the client's sheet; written as
   "Laparoscopic Surgery".
5. **Dr. Nikita Agarwal's experience** — 6 years used; a client form elsewhere says 10.
6. **Two design-carried touch targets** under WCAG 2.5.8's 24px: "View all doctors" (21px) and the
   About breadcrumb (20px). Both render at the same size in the design.
7. **Phase 4 deletions stay blocked** until IVF moves off content version 4 and the two draft
   departments stop referencing the three old hero images.
