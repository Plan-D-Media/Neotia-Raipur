# Round 8 — the four speciality pages rebuilt on the approved design

3 December 2026. Branch `swayang/4-speciality-page`. Nothing committed or pushed.

The four speciality pages are rebuilt to the approved design, with the client's final content:

| Page | URL |
|---|---|
| Maternity & Obstetrics | `/maternity-and-obstetrics` |
| Gynaecology | `/gynaecology` |
| Paediatrics & Neonatology | `/paediatrics-and-neonatology` |
| Fertility care | `/ivf-and-reproductive-medicine` |

## Sources

| | File | Role |
|---|---|---|
| Design | `brand-assets/Raipur_Maternity_merged_design.html` | Layout, spacing, grid, card shapes, section backgrounds, component types. Its header and footer were **not** copied. Its hero photograph was extracted from the bundle. |
| Content | `brand-assets/Raipur_Department_Pages_Content.docx` (2 Dec 2026) | Every word on the pages. Where the design's sample text differed, the document won. |
| Styles | `frontend/public/css/brand-tokens.css` | Brand colours and the brand face. The design's Hind / Mukta fonts are not used. |

Both source files were given to me in `Downloads`, not in `brand-assets/`, so I copied them in under the names
the brief uses. The design file is byte-identical to the copy already in `brand-assets/` under its original name
(`Raipur Maternity & Obstetrics – merged design.html`); the duplicate can be deleted.

### How the design's roles map onto the brand tokens

| Design | Token | Value |
|---|---|---|
| `#164a9c` dark blue | `--brand-blue-1-tint-2` | `#16469D` |
| `#f7941d` orange | `--brand-orange` | `#F7931D` |
| `#10213f` body text | `--grey-900` | `#222222` |
| `#33476b` secondary text | `--grey-700` | `#4D4D4D` |
| `#e3e9f2` card border | `--grey-200` | `#DDDDDD` |
| `#f5f6f8` hero background | `--grey-bg` | `#F5F5F5` |
| `#fff3f4` / `#b3122a` alert box | `--ui-error` tints | `#C62828` |
| Hind / Mukta | `--font-brand` | Zen Maru Gothic 400 / 700 |

No hex value is hard-coded in the new stylesheet; everything is `var(--token)`.

## Section order (every page, as in the design)

1. Site header — unchanged.
2. **Hero** — breadcrumb, H1, the site's existing working 2-step booking form on the left, page image on the right,
   and "Prefer to talk? Call 0771 6515000" as a click-to-call link. The design's WhatsApp link and its
   "Consultations open from 10 December" badge are hidden (no number, not in the document).
3. **"On this page"** — the document's own anchor ids (`#antenatal-care`, `#high-risk`, `#painless-delivery`,
   `#foetal-medicine`, `#classes`, `#conditions`, `#laparoscopy`, `#life-stages`, `#nicu`, `#specialists`,
   `#vaccination`) plus `#facility`, `#faqs`, `#doctors` where those sections exist. Hidden under 3 links.
4. **Key facts band** — only "NICU in the same building / Newborn intensive care" and
   "Since 2002 / Neotia Bhagirathi, Kolkata". "100 beds" and "75% women staff" are hidden (see the TBC register).
5. **Introduction + What we look after** — two columns; the document's hero line is the lead text.
6. **How we care for you** — one card per sub-section, each with its anchor id, heights matching per row.
7. **Facility & technology + alert box** — the photo slot stays hidden; the emergency number line is hidden.
8. **FAQs (accordion, FAQPage JSON-LD) + Our doctors in Raipur** — real doctors from the site's data, with
   designation, qualifications, OPD timing and a link to the doctor page.
9. **Booking band** — "Book a consultation" ("Book a fertility consultation" on Fertility care).
10. **Contact + Our heritage** — the document's shared blocks, phone and email as links.
11. Site footer — unchanged.

Any section the document has no content for is hidden; no placeholders are shown anywhere.

## Files changed

**New**

| File | What it is |
|---|---|
| `frontend/views/partials/speciality/v4/hero.ejs` | The design's hero |
| `frontend/views/partials/speciality/v4/body.ejs` | Sections 3–10 |
| `frontend/public/css/speciality-v4.css` | §12, the whole design mapped onto the brand tokens |
| `frontend/public/js/speciality-v4.js` | Jump links and the booking band |
| `frontend/public/img/maternity-hero.webp` / `.jpg` | The design's hero photograph, 620×538, **38.8 KB** WebP |
| `brand-assets/raipur-maternity-hero-original.jpg` | The original, as extracted from the design bundle |
| `tools/round8/extract_docx.py` | Document → `tools/round8/content/*.json` |
| `tools/round8/migrate.js` | Content JSON → both data files |
| `tools/round8/synonyms.js` | Adds the new search terms |
| `tools/round8/check_text.py` | Proves every document fragment is on the page |
| `tools/round8/check_chrome.py` | Proves the header and footer are unchanged |
| `tools/round8/checks.py` | Browser checks + the screenshot sets |
| `reports/round-8/` | Screenshots at 1440 / 768 / 390, the design reference, the side-by-side |

**Changed**

| File | Change |
|---|---|
| `frontend/views/speciality.ejs` | Renders the v4 partials when `content.version === 4`; earlier versions are untouched |
| `backend/server.js` | `sharedBlocks` added to the template locals; new `/form-sub/booking_band_submit.php` endpoint |
| `backend/database.js` | `getSharedBlocks()`, in the same shape as `getCareJourney()` |
| `data/database.json`, `data/database.seed.json` | The Round 8 content (mirrored, so the Vercel review link matches) |
| `data/search-synonyms.json` | +94 terms from the new content; nothing removed |
| `tests/test_seo.js` | Checks the new document and the new section order (details below) |
| `reports/tbc-register.md` | Round 5 department items marked superseded; the new open items added |

**Not touched**: `partials/header.ejs`, `partials/footer.ejs`, `brand.css` (byte-identical, verified by checksum),
the homepage, doctor pages, the lead backend, URLs and redirects.

## Data model

`departments[].content` is now **version 4**:

```
content: { version: 4, source, importedOn, h1, heroLine, buttons,
           intro: {heading, paras}, lookAfter: {heading, anchor, items},
           cards: [{id, heading, blocks: [{type: 'para'|'list', text}], note?}],
           facility: {heading, items} | null, alert: {heading, items} | null,
           jumpLinks: [{href, label}], book: {heading, buttonLabel, anyDoctorLabel} }
```

The shared blocks live once, at `data.sharedBlocks` (contact, heritage, key facts), not copied per page.

The Round 5 content, FAQs, SEO fields, tagline and **every Hindi field** are archived at
`departments[].contentArchive.round5` — kept, never rendered, never deleted. `tools/round8/migrate.js` is
idempotent: run twice, it will not overwrite that archive with the new content.

## Design vs the built page — every difference

Side by side at 1440px: `reports/round-8/compare-maternity-1440.png`. The built page is taller than the design
file, because the design's cards carry shortened sample text and the document's cards carry the real copy.

**Differences the brief asked for**

| # | Design file | Built page | Why |
|---|---|---|---|
| 1 | 4 key facts, two flagged VERIFY | 2 key facts | "100 beds" and "75% women staff" are unverified |
| 2 | "Consultations open from 10 December" badge | hidden | Not in the document |
| 3 | "or WhatsApp us" in the hero | hidden | No number supplied |
| 4 | 4 cards, shortened sample text | 6 cards, the document's full text | The document wins |
| 5 | Facility list of 6, incl. "24x7 obstetric & anaesthesia support VERIFY" | the document's 5 | Unverified |
| 6 | "Emergency: NUMBER TO CONFIRM" under the alert box | hidden | No number supplied |
| 7 | Orange "Photo slot…" note under the facility list | hidden | No photographs yet; no placeholder shown |
| 8 | Alert box headed "Come to hospital without waiting if you have" | "When to come to hospital without waiting" | The document's heading wins |
| 9 | Two sample doctor cards ("Dr. Obstetrician Name") | the real Raipur doctors, with OPD timings and links | Real data |
| 10 | — | Contact + Our heritage above the footer | Client requirement; the design has no slot for it |
| 11 | Its own header and footer | the site's header and footer | Brief |

**Differences I made, and why**

| # | Design file | Built page | Why |
|---|---|---|---|
| 12 | Hind / Mukta | Zen Maru Gothic 400 / 700 | Brand Manual; the brief says not to add the design's fonts |
| 13 | Container 1240px | 1200px (`--content-max`) | Lines the content up with the unchanged header and footer |
| 14 | PC&PNDT chip under the whole card grid | inside the Foetal medicine card, under its text | The document's placement, and the brief's wording |
| 15 | Jump row scrolls horizontally at every width | wraps ≥768px, scrolls below | The document's longer headings clipped the last pill at 1440px |
| 16 | Weights 500 / 600 / 800 | 400 / 700 | Zen Maru Gothic ships only those two weights |
| 17 | FAQ rows are buttons with a `+` and no panel | the site's accordion (chevron, panels, keyboard support) | The design file does not implement the open state; this is the site's existing accessible accordion |

## Decisions

1. **The PC&PNDT line** sits inside the "Foetal medicine and pregnancy scans" card, directly under that card's
   text, in the design's outlined-note style. The document puts it there; the design file puts its chip under the
   whole card grid. The brief says "directly under the Foetal medicine content", so the document's placement won.
2. **The hero line** opens the Introduction as the lead text. Where it is two sentences (Maternity), the first
   sentence is set larger, as in the design. The split is typographic only — the sentence is reproduced in full,
   in order, and the split happens at the first `". "`, so the one-sentence pages are unaffected.
3. **"How we care for you"** is the design's heading for the card grid; the document does not name that block.
   The two key-facts labels and the short jump-link labels "Facility", "FAQs", "Doctors" likewise come from the
   design. Every other word on the pages is the document's.
4. **Contact / Our heritage headings.** The document's labels are editorial ("Contact block (all department
   pages)", "Our heritage block"), so the cards are headed "Contact" and "Our heritage". The block contents are
   the document's, word for word.
5. **The new stylesheet is its own file**, `speciality-v4.css`, loaded from the v4 hero partial rather than from
   `partials/header.ejs`. That keeps the shared header byte-identical, which is what the brief asks for, and
   `brand.css` untouched. (CLAUDE.md's "change styles in brand.css" rule is the reason worth noting here.)
6. **Jump links wrap on desktop and tablet**, and become the design's horizontal scroll row at ≤767px. In the
   design the row scrolls at every width; at 1440px with the document's longer section headings the last pill was
   clipped off the right edge, which read as broken.
7. **The sticky-header offset** for anchor jumps is the dynamic `html { scroll-padding-top }` that
   `action-bar.js` already keeps in sync. `brand.css` also sets `scroll-margin-top` on every `[id]`; the two
   stacked and pushed headings ~200px too low, so the margin is cleared on v4 pages only.
8. **Container width** is the site's 1200px rather than the design's 1240px, so the content lines up with the
   header and footer, which are unchanged.
9. **`departments[].tagline` was left alone.** It is the line the homepage speciality tabs and `/specialities`
   show, and Round 8 does not touch those pages. The Round 5 value is archived as well. See the questions below.
10. **Hindi**: the document is English only. The Round 5 Hindi is archived and the site's translation fallback
    now handles `?lang=hi`. Doctor names, phone numbers, the email address and the PC&PNDT line are `notranslate`.
11. **Fertility care**: H1 "Fertility care" from the document, while the URL stays
    `/ivf-and-reproductive-medicine` and the menu label stays "IVF & Reproductive Medicine", as instructed. No
    cards, facility, alert box, FAQs, doctors or jump-link row; the booking band says "Book a fertility
    consultation" and its doctor select offers only "Any available doctor". No image, so the hero shows a neutral
    brand-colour panel.
12. **Hero images**: Maternity uses the design's photograph; Gynaecology and Paediatrics keep the images they
    had. All of them are the `departments[].heroImage` data field, editable at `/admin/services` without code.
13. **Stale doctor data was refreshed.** `data/database.json` still held the old 72-doctor Kolkata roster, while
    `data/database.seed.json` (and `tests/test_seo.js`) already had the 7-doctor Raipur roster the brief names.
    I copied the seed's `doctors` into `data/database.json`, keeping the live appointments, enquiries and admin
    account. That alone fixed 20 pre-existing test failures. Backup: `data/database.round8-start.bak`.
14. **`pg` was not installed**; `npm install` added it (29 packages, from the existing lock file; `package.json`
    unchanged). The server could not start without it.

## Test changes

`tests/test_seo.js` only:

- `clientCopy` now matches `content.version >= 3`, so the Round 8 meta titles and descriptions are checked as the
  client's own values (as Round 5's were) rather than against the 60/155 character limits.
- The Kolkata / New Town rule now cuts the key-facts band and the contact-and-heritage section out of the text
  before testing. The client's own copy names Kolkata as heritage there; a Kolkata address or contact detail
  anywhere else on the page still fails.
- The "no time slots" rule now allows the booking band's Morning / Evening select (the approved design's field,
  carried in the same `appointment_time` field) and still fails on a "Preferred Time Slot" list or a time input.
- The hero check accepts `v4-hero`; the section-order check knows the Round 8 order.
- The FAQPage check now expects a FAQPage block **only** where the document gives FAQs, so Fertility care passes
  without one.

## Verification

| # | Check | Result |
|---|---|---|
| 1 | Content: every sentence and bullet of the document on the rendered page | **165 of 165 fragments present, 0 missing** (`tools/round8/check_text.py`) |
| 1 | No leftover Round 5 copy, no design-sample text | **0 found** on all four pages |
| 1 | Meta title and description are the document's values | **PASS**, all four |
| 2 | Screenshots, design vs built page, 1440px side by side | `reports/round-8/compare-maternity-1440.png` |
| 2 | Screenshots of all four pages at 1440 / 768 / 390 | 12 files in `reports/round-8/` (git-ignored, as `.gitignore` already excludes `reports/**/*.png`) |
| 3 | Jump links scroll to the right section, clear of the sticky header | **PASS** — 8 / 6 / 5 links; Fertility has none by design |
| 3 | Every FAQ opens and closes, mouse and keyboard | **PASS** — 5 / 3 / 3 FAQs |
| 4 | Forms submit and reach the database | **PASS** — 8 leads, all with the right Form Location; see the follow-up section |
| 5 | Header and footer unchanged | **PASS** — rendered `<header>`, `<footer>` and the shared `<head>` are byte-identical to `/about`, a page Round 8 does not touch (`tools/round8/check_chrome.py`). `brand.css` verified identical by checksum. |
| 6 | PC&PNDT line present word for word on Maternity | **PASS** |
| 7 | No console errors, no failed requests | **PASS**, all four pages |
| 7 | Broken links | **0** of 26 internal links |
| 7 | `npm test` | See the table below |
| — | AA colour contrast on every text node in the new sections | **PASS** — 74 / 60 / 48 / 20 nodes, none below its threshold |
| — | One H1, no heading-level skips, every image has `alt`, every form field labelled, consent not pre-ticked | **PASS** |
| — | Mobile at 390px: columns stack, hero form above the image, cards one per row, band stacked | **PASS** |
| — | Preview mode (the Vercel review link) | **PASS** — content check 165/165, header/footer unchanged, `test:tbc` passes with 30 chips |

### `npm test`

| Suite | Result |
|---|---|
| `test:routes` | 0 failures |
| `test:admin` | 0 failures (10/10) |
| `test:cms` | 0 failures |
| `test:i18n` | 0 failures (20/20) |
| `test:search` | 0 failures (85 passed) |
| `test:search:fuzzy` | 0 failures (1600 cases, all targets met) |
| `test:seo` | 0 failures (290 passed) |
| `test:tbc` | **Fails in production mode, by design** — 9 `[TBC]` gaps remain, all of them doctor OPD days. Passes in preview. The four speciality pages now carry **no** `[TBC]` gaps (they had 44 before). |
| `test:booking`, `test:leads`, `test:pipeline`, `test:concurrency`, `test:leads-security` | **Crash before running** — see below |

### Search

+94 terms, nothing removed. Spot-checked: `ivf` → `/ivf-and-reproductive-medicine`, `laparoscopy` /
`hysteroscopy` / `pcos` / `fibroids` / `endometriosis` → `/gynaecology`, `nicu` / `scbu` →
`/paediatrics-and-neonatology`, `epidural` / `painless delivery` / `parent craft` →
`/maternity-and-obstetrics`, `fertility` → `/ivf-and-reproductive-medicine`.

## Verification point 4 — done (4 December 2026)

The PostgreSQL credentials were fixed, so this now runs. Details, the eight lead IDs and the
Apps Script isolation fix are in the follow-up section at the end of this file.

## Questions for you

Resolved on 4 December 2026 — kept here as the record:

1. **PostgreSQL password** — fixed by you. Verification point 4 is done; see the follow-up section.
2. **Fertility care URL and menu label** — unchanged, as instructed. The page's H1 and breadcrumb read
   "Fertility care" while the URL stays `/ivf-and-reproductive-medicine` and the menu still says
   "IVF & Reproductive Medicine". **Still open with the client**: should the menu label change too?
3. **Homepage speciality tabs** — done: each tab now carries its page's hero line from the document, word for
   word. The design is untouched.
4. **`siteInfo.address`** — done: the footer, `/contact` and the Hospital JSON-LD now carry the document's
   address. Only the text changed.
5. **Hindi** — the Round 5 Hindi for these four pages is archived and `?lang=hi` falls back to the site's
   translation. **Still open**: is the fallback acceptable for the review, or does the client need a Hindi
   version of the new document?
6. **The duplicate design file** — `brand-assets/` holds the design export twice, byte-identical:
   your `Raipur Maternity & Obstetrics – merged design.html` and `Raipur_Maternity_merged_design.html`.
   **Still open**: say which to keep and I will delete the other (the tooling reads the underscored one).

## Backups

| File | What it is |
|---|---|
| `data/database.round8-start.bak` | Before anything in Round 8 (still the old 72-doctor roster) |
| `data/database.seed.round8-start.bak` | The seed before the migration |
| `data/database.round8-pretest.bak` | After the migration, before the tests — `data/database.json` was restored from this after the test run, so the data is clean |

## How to re-run

```
python tools/round8/extract_docx.py     # document -> tools/round8/content/*.json
node tools/round8/migrate.js            # content -> both data files   (server stopped)
node tools/round8/synonyms.js           # search terms

node tools/round8/site_copy.js          # the address + the homepage tab lines

npm start
python tools/round8/check_text.py       # 165 of 165 fragments
python tools/round8/check_chrome.py     # header + footer unchanged
python tools/round8/checks.py           # browser checks + screenshots

npm test                                # every suite, with a summary
npm test -- --bail                      # stop at the first failure
npm test -- --only=sheet,seo            # just those suites
npm run test:sheet                      # the 21-column sheet layout, no server needed
```

---

# Round 8 follow-up — 4 December 2026

## The database, on PostgreSQL 16

`neotia_app` and both databases now exist and authenticate. **PostgreSQL 16.15** on this machine
(Pratyush's runs 19).

```
npm run db:migrate                                     # neotia_raipur_dev   -> 001_leads_schema.sql applied
MIGRATE_DATABASE_URL=<TEST_DATABASE_URL> npm run db:migrate   # neotia_raipur_test -> 001_leads_schema.sql applied
```

Both created the same seven tables (`leads.leads`, `lead_deliveries`, `lead_id_days`, `rate_limits`,
`audit_log`, `worker_state`, `schema_migrations`), and a second run is a no-op, as designed.

**Nothing in `crm/db` needs a server above 16.** The schema uses `gen_random_uuid()` (built into core
since PostgreSQL 13 — no `pgcrypto` extension is created or required) and
`bigint GENERATED ALWAYS AS IDENTITY` (PostgreSQL 10+). There is no `MERGE`, no SQL/JSON (`JSON_TABLE`,
`JSON_EXISTS`), no `uuidv7()`, no `NULLS NOT DISTINCT` and no `RETURNING OLD/NEW` — the features that
would have needed 17, 18 or 19. The runner's `pg_advisory_lock`, `ON CONFLICT`, partial indexes and
`make_interval()` are all long-standing. **Minimum supported server: PostgreSQL 13.** Running 16 here and
19 on Pratyush's machine is fine; the same migration file produces the same schema on both.

## 1. Verification point 4 — the forms

All five lead suites pass against PostgreSQL 16.15:

| Suite | Result |
|---|---|
| `test:booking` | ALL BOOKING FLOW TESTS PASSED |
| `test:leads` | ALL LEAD CAPTURE TESTS PASSED — leads reflected in PostgreSQL |
| `test:pipeline` | 28/28 passed |
| `test:concurrency` | 8/8 passed (200 concurrent leads, one sheet row and one email each, no duplicates) |
| `test:leads-security` | 19/19 passed |

Then the hero form and the booking band were submitted on each of the four pages — eight leads, driven
exactly as the pages' own JavaScript drives them (CSRF cookie and header, idempotency key, attribution,
spam gate), by `tools/round8/form_test.js`.

**The server was run with delivery locked off for this** —
`NBR_TEST_MODE=true APPS_SCRIPT_URL= APPS_SCRIPT_SECRET= CRM_ENABLED=false npm start` — so no test lead
could reach the client's live Google Sheet. The leads still go through the full pipeline into the dev
database and appear in the admin.

| # | Form | Page | Lead ID | Form Location in the database |
|---|---|---|---|---|
| 1 | Hero booking form | /maternity-and-obstetrics | **NBR-20261204-0001** | Booking form – /maternity-and-obstetrics |
| 2 | Booking band | /maternity-and-obstetrics | **NBR-20261204-0002** | Booking band – /maternity-and-obstetrics |
| 3 | Hero booking form | /gynaecology | **NBR-20261204-0003** | Booking form – /gynaecology |
| 4 | Booking band | /gynaecology | **NBR-20261204-0004** | Booking band – /gynaecology |
| 5 | Hero booking form | /paediatrics-and-neonatology | **NBR-20261204-0005** | Booking form – /paediatrics-and-neonatology |
| 6 | Booking band | /paediatrics-and-neonatology | **NBR-20261204-0006** | Booking band – /paediatrics-and-neonatology |
| 7 | Hero booking form | /ivf-and-reproductive-medicine | **NBR-20261204-0007** | Booking form – /ivf-and-reproductive-medicine |
| 8 | Booking band | /ivf-and-reproductive-medicine | **NBR-20261204-0008** | Booking band – /ivf-and-reproductive-medicine |

All eight are named `TEST Round 8 – <page>`, all are `lead_type = appointment`, all stored with the right
department. The four band leads carry `appointment_time = Morning` (the design's Morning / Evening
preference); the four hero leads carry a preferred date instead.

Admin: the route is **`/admin/appointments`**, not `/admin/leads` (`/admin/leads/<uuid>` is the detail page;
`/admin/leads` alone is a 404 — worth knowing). All eight appear in the list, and **8 of 8 detail pages show
the right Form Location**.

Three of the eight were given priority "Check – possible spam". That is correct behaviour, not a fault:
eight submissions from one IP within a few seconds trip the soft rate limit.

**Afterwards I stopped these test leads from ever being delivered.** They had 16 pending delivery rows
(sheet + email for each); on the next ordinary restart the worker would have pushed all eight into the
client's live Sheet. They are now marked `dead` with the reason recorded in `last_error`. The leads stay
visible in the admin, and **no delivery is due anywhere in the dev database**. Say the word and I will
delete the eight rows outright.

## 2. No automated test may call a real Apps Script, CRM or email

The bug: `npm run test:routes` posted an enquiry to the developer's own server on :3000. PostgreSQL was
down, so the pipeline took its fallback path and wrote two real records (`NBR-F-ROUTESMX7L`) into the
client's live Sheet. That server was started from `.env`, with a live `APPS_SCRIPT_URL`, and nothing in the
code stopped it.

Four changes:

| File | Change |
|---|---|
| `crm/channels/test-guard.js` | **New.** Under `NBR_TEST_MODE=true`, only a loopback target may be called; anything else throws. Outside test mode it does nothing, so production is unchanged. |
| `crm/channels/apps-script-client.js` | Consults the guard before every call — this covers the Sheet **and** email, which both deliver through it. |
| `crm/channels/crm.js` | Consults the guard before its own `fetch`. |
| `tests/helpers/test-harness.js` | Sets `NBR_TEST_MODE=true` and `CRM_ENABLED=false` on every server it spawns, **after** the `...extraEnv` spread, so neither a caller nor `.env` can switch them off (dotenv never overwrites a variable the spawn already set). |
| `tests/test_routes.js` | Its enquiry submission now runs against a server the suite starts itself (test database, no Apps Script), never against the shared server on :3000. |

The check is inside the channel, at the moment of the call, so it holds on every path — pipeline, delivery
worker, fallback, or a direct `require` from a test process.

**The new test: `npm run test:isolation`** (`tests/test_delivery_isolation.js`), which runs **first** in
`npm test` so nothing else starts if isolation is broken. 18 checks:

- the guard refuses a non-loopback target under test mode, allows the loopback mock, refuses an unparseable
  URL, and is a no-op when test mode is off or unset;
- `apps-script-client.call()` and `crm.attempt()` both actually consult it;
- the email channel delivers through the Apps Script client, so the same lock covers it;
- the harness really does force `NBR_TEST_MODE` and `CRM_ENABLED`, after the spread, with
  `APPS_SCRIPT_URL` defaulting to empty;
- **end to end, the original bug reproduced**: a server with a live Apps Script URL *and* a dead database is
  given a lead. It must refuse to deliver, report failure to the visitor, and never log
  "durable copy secured" — the exact signature of the `NBR-F-…` records;
- **a static rule**: every suite that submits a lead must go through the harness. A new suite that posts to
  a lead endpoint without it fails this check.

The sentinel "live" URL in the suite is `https://192.0.2.1/…` — RFC 5737 TEST-NET-1, reserved and never
routed — so even a regression could not reach Google.

I mutation-tested it: with the guard disabled, 5 of the 18 checks fail, including the end-to-end one. With
it restored, 18/18 pass.

## 3. The client's confirmed content

`Raipur_Department_Pages_Content (1).docx` is **byte-identical** to the file already in use —
same MD5 `0761c5c1dcb849fde57c3e6b94ad43da`, and all 199 paragraphs compare equal in the same order.
The "(1)" is just a second browser download of the same file. `brand-assets/Raipur_Department_Pages_Content.docx`
therefore already **is** the client-confirmed content; nothing needed re-importing and no page text changed.

## 4. The address

`siteInfo.address` is the single string the footer, `/contact` and the Hospital JSON-LD all read, so one
change updated all three. **Only the text changed** — `partials/footer.ejs`, `partials/header.ejs` and
`contact.ejs` are untouched (unmodified in git), and the rendered footer is byte-identical once the address
text is substituted back (3991 bytes before, 3976 after, exactly the length difference of the two strings).

Before → after:

| Where | Before | After |
|---|---|---|
| Footer (every page) | Neotia Bhagirathi Woman and Child Care Centre, Mandi Gate, Devendra Nagar, Raipur | **Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001** |
| `/contact` | (the same) | (the same) |
| Homepage Hospital JSON-LD | `streetAddress: "Mandi Gate, Devendra Nagar"`, `addressLocality: "Raipur"`, `addressRegion: "Chhattisgarh"` | `streetAddress: "Ward No. 25, Devendra Nagar, Sector 4"`, `addressLocality: "Raipur"`, `addressRegion: "Chhattisgarh"`, **`postalCode: "492001"`** |
| `siteInfo.addressNote` | "Pin code to be confirmed by the client (Round 5)" | cleared — the document gives the pin code |

Confirmed by rendering: the old address appears on **0** public pages, the new one on all 17 checked
(`/`, `/about`, `/contact`, `/specialities`, `/find-a-doctor`, `/book-an-appointment`, `/events`, `/faq`,
`/blog`, `/experience`, `/privacy-and-policies`, `/disclaimer`, the four speciality pages, a doctor page).

One deliberate code change: `frontend/views/index.ejs` built `streetAddress` by splitting the address and
dropping anything starting "Raipur". With a pin code in the string that would have put
"Chhattisgarh 492001" inside `streetAddress`. It now puts the city, the state and the postcode in their own
PostalAddress fields.

The speciality pages' own contact block (from the document) and the footer now carry **the same** address,
so the inconsistency I flagged is gone.

## 5. Homepage speciality tabs

`departments[].tagline` — the line the homepage tabs and `/specialities` show — is now each page's hero line
from the document, word for word. No markup or CSS changed.

| Page | Before (Round 5) | After (the document's hero line) |
|---|---|---|
| Gynaecology | Care for every woman, at every age. | Care for every woman, at every age, from the first period to menopause. |
| Maternity & Obstetrics | Your khushkhabri deserves care that feels like good news. | Your khushkhabri deserves care that feels like good news. Obstetricians, anaesthetists and newborn specialists, with you from the first visit to the first weeks at home. |
| Paediatrics & Neonatology | Care for every child, from the first breath onwards. | From the first cry to the teenage years, with a NICU in the same building. |
| IVF & Reproductive Medicine | When it is taking longer than you hoped. | Trying for a baby? Talk to us. |

The Round 5 taglines remain in `departments[].contentArchive.round5.tagline`.

The Maternity line is much the longest (173 characters against 30–72). It still fits: the cards sit on one
row at 1440px and all keep the same 323px height — `reports/round-8/homepage-speciality-tabs-1440.png`.
Worth a look, since it fills its card where the others leave white space.

## Files changed in this follow-up

**New**: `crm/channels/test-guard.js`, `tests/test_delivery_isolation.js`, `tools/round8/form_test.js`,
`tools/round8/site_copy.js`, `reports/round-8/homepage-speciality-tabs-1440.png`.

**Changed**: `crm/channels/apps-script-client.js`, `crm/channels/crm.js`, `tests/helpers/test-harness.js`,
`tests/test_routes.js`, `package.json` (adds `test:isolation`, first in `npm test`),
`frontend/views/index.ejs` (JSON-LD PostalAddress only), `data/database.json`, `data/database.seed.json`.

**Still untouched**: `partials/header.ejs`, `partials/footer.ejs`, `contact.ejs`, `brand.css`, the lead
pipeline itself, URLs and redirects.

---

# Round 8 follow-up 2 — 4 December 2026

## 1. Test leads deleted

The eight `TEST Round 8` leads (`NBR-20261204-0001` … `0008`) and their 24 delivery rows are gone
from the dev database (`ON DELETE CASCADE` took the delivery rows). `leads.leads` and
`leads.lead_deliveries` are both empty. Nothing was ever delivered to the client's Sheet.

## 2. `npm test` — it was not hanging, it was passing without running anything

The cause is worse than a hang, and worth knowing about: **`ComSpec` is empty** in this Git Bash
environment. `npm test` was fourteen `npm run test:x` calls chained with `&&`; a chain needs a
shell, npm on Windows takes the shell from `ComSpec`, and with it unset npm **silently ran nothing
and exited 0**. Reproduced: the whole run printed its two banner lines and finished green in a
second. A single `npm run test:seo` still worked, which is why each suite passed when run directly
— that is one command, with no shell needed.

So the old `npm test` would have reported success on a completely broken build.

**Fix: `tests/run-all.js`, and `"test": "node tests/run-all.js"`.** It spawns each suite as a plain
`node tests/<file>.js` child, one at a time, `stdio: 'inherit'`, **no shell anywhere** — so
`ComSpec` is irrelevant and it behaves identically on Windows, macOS and Linux. It also:

- runs every suite instead of stopping at the first failure, so one failure no longer hides the rest
  (`npm test -- --bail` restores the old fail-fast behaviour);
- prints a summary with per-suite timings;
- knows `test:tbc` is **expected** to fail in production mode while `[TBC]` gaps are open, so it is
  reported as "FAIL (expected)" and does not by itself make the run red — anything else failing does;
- exits with its own code: 1 on a real failure, 0 otherwise.

`npm test -- --only=sheet,seo` runs just those. The individual `npm run test:x` scripts are unchanged.

## 3. Homepage Maternity tab

The tab now shows only the opening sentence, word for word:

> Your khushkhabri deserves care that feels like good news.

The other three tabs are unchanged and still carry their full hero line. The rule is a one-entry
list in `tools/round8/site_copy.js` (`FIRST_SENTENCE_ONLY`), cutting at the first ". " — the
document's words, never reworded. The page itself still shows the complete hero line.

## 4. The new 21-column Google Sheet

| | | | | |
|---|---|---|---|---|
| **A** Timestamp (IST) | **F** Concern | **K** FBCLID | **P** Called? | **U** Reminder 3 |
| **B** Lead ID | **G** Duration | **L** Landing Page | **Q** Outcome | |
| **C** Priority | **H** Preferred Doctor | **M** Referrer | **R** Notes | |
| **D** Name | **I** Form Location | **N** Device | **S** Reminder 1 | |
| **E** Phone | **J** GCLID | **O** Status | **T** Reminder 2 | |

The website writes **A-O** (15 columns); **P-U** belong to the staff and are never written to.

**Source, Medium, Campaign, Term / Ad and Content are gone from the sheet only.** All five are
still written to PostgreSQL in full and still shown in the admin — `crm/pipeline/lead-store.js`
and the admin views are untouched.

### The Referrer label

One plain-English column, built from the attribution already stored:

| Label | When |
|---|---|
| Google Ads | a `gclid`, or source `google` with a paid medium |
| Google – organic | source `google`, medium `organic` |
| Bing – organic | source `bing`, medium `organic` |
| Facebook / Instagram Ads | an `fbclid`, or Meta with a paid medium |
| Facebook / Instagram | Facebook / Instagram, unpaid |
| ChatGPT / Perplexity / Gemini | that assistant referred the visit |
| Direct | no referrer |
| the referring domain | anything else, e.g. `practo.com`, `duckduckgo.com` |

Rules live in **`crm/config/referrer-labels.json`** — first match wins, paid rules above organic —
read by `crm/channels/referrer-label.js`, which re-reads the file when it changes. A label can be
reworded there without touching code and **without re-pasting the Apps Script**. A missing or
broken config never blocks a lead: it falls back to the referring domain.

### Files

| File | Change |
|---|---|
| `crm/config/referrer-labels.json` | **New** — the label rules |
| `crm/channels/referrer-label.js` | **New** — applies them |
| `crm/channels/sheet.js` | 21 headers, 15 website columns, `Referrer` is now the label; exports `SHEET_HEADERS` / `WEBSITE_COLUMNS` |
| `crm/apps-script/lead-hub.gs` | `HEADERS` (21), `WEBSITE_COLUMNS` (15), a column map in the comments, `setupSheet()` clears before applying, new `recipientList()` |
| `tests/helpers/mock-apps-script.js` | Enforces the 21-column contract: maps onto `HEADERS`, blanks the staff columns, records `unknownColumns`, keeps `rowValues` as ordered arrays |
| `tests/test_sheet_layout.js` | **New** — `npm run test:sheet`, 52 checks |
| `tests/test_lead_pipeline.js` | 5 new end-to-end assertions on the row shape |
| `reports/apps-script-setup.md` | The column map, the Referrer table, and the re-paste/redeploy sequence |

### `setupSheet()`

Dropdowns, date checks and conditional formatting all remember the **cells** they were applied to.
After the column change the old rules would have been stranded — a Status dropdown on "Notes",
priority colours on an empty column. `setupSheet()` now does
`clearDataValidations()` over the whole tab and `setConditionalFormatRules([])` **before** applying
anything, then sets Status (O), Called? (P), Outcome (Q), Reminders (S-U) and Priority colours (C).
Only rules are cleared; **cell values are never touched**. The guard that refuses to run when row 1
does not match is still there, now expecting 21 columns.

### `LEAD_EMAIL_TO`

Now goes through a `recipientList()` helper that splits on commas **and semicolons**, trims each
address, drops the empties a trailing comma leaves, and removes duplicates.
`"a@x.com , b@y.com,,"` → `['a@x.com', 'b@y.com']`. `ALERT_EMAIL_TO` was passing its raw string
straight to `MailApp` — it now uses the same helper.

### Tests

`npm run test:sheet` — 52 checks, no server or database needed, about a second:

- the header row is identical in all three places that hold a copy (`sheet.js`, `lead-hub.gs` parsed
  from the file, the mock). Each keeps its own literal copy deliberately, so changing one and not
  the others fails here rather than in production;
- the five removed columns are absent from both the sheet and the script;
- the column letters are pinned: Priority C, Status O, Called? P, Outcome Q, Reminders S-U;
- `setupSheet()` clears validation and formatting **before** applying dropdowns, date rules and colours;
- `recipientList()` exists and both properties go through it;
- `buildRow` sends exactly the 15 website columns in order, no removed column, no staff column;
- all 16 Referrer cases, including that a click id beats the organic rule.

`test:pipeline` gained 5 end-to-end checks through the mock hub: the row is 21 cells in the agreed
order, no unknown column was sent, the five removed columns are absent, the six staff columns
arrive blank, and Referrer is a label rather than a URL. It is now 33/33.

## When to re-paste the script and redeploy

**Now — `crm/apps-script/lead-hub.gs` changed.** Full sequence in `reports/apps-script-setup.md`
§6; the short version, in this order and in one sitting:

1. **Make a copy of the sheet first** (File → Make a copy).
2. Edit row 1 to exactly the 21 headers above, deleting Source, Medium, Campaign, Term / Ad and
   Content. If there are real leads already, move their values across first, or start a fresh tab
   and keep the old one as history.
3. Paste the new `lead-hub.gs` over the script, **Save**.
4. Run **setupSheet** — it stops and lists the differences if row 1 is not exactly right.
5. **Deploy → Manage deployments → Edit → Version: New version → Deploy.**

The web-app URL does not change, so **`.env` needs no edit**.

Between now and step 5 the website sends the new 15-column payload to a script still expecting 26,
so rows would land in the wrong columns — do the five steps together. Nothing is lost either way:
every lead is written to PostgreSQL before any delivery is attempted, and the delivery worker
retries, so anything missed can be re-sent once the sheet is right.

Later changes to `crm/config/referrer-labels.json` need **no** script work at all.
