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
| 4 | Forms submit and reach the database | **BLOCKED** — see below |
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

## Blocked: the form submission test (verification point 4)

The five lead test suites and the end-to-end form test cannot run. **PostgreSQL rejects the credentials in
`.env`**: both `DATABASE_URL` and `TEST_DATABASE_URL` fail with
`28P01 password authentication failed for user "neotia_app"`. This is pre-existing — nothing in Round 8 touches
`.env`, `crm/` or the database — but it means:

- the lead suites crash before their first assertion;
- with PostgreSQL down, `lead-pipeline.js` takes its fallback path and sends the lead to the **live** Apps Script
  hub, i.e. the client's Google Sheet. `npm run test:routes` already put two records there
  (`NBR-F-ROUTESMX7L`), which you may want to delete.

So I have not submitted the hero form or the booking band on the four pages: doing so now would write test
appointments into the client's live Sheet, and would still not prove the leads reach the database.

What **is** verified about the booking band without submitting it: it is a real form posting to
`/form-sub/booking_band_submit.php`; that endpoint runs `security.formProtection()` (same-origin, CSRF, spam and
rate limits) and calls the same `leadPipeline.submitLead('appointment', …)` as every other form, with
`form_location: "Booking band – /<slug>"`, the browser's idempotency key, and the attribution cookie; the form
matches `lead-client.js`'s `form[action^="/form-sub/"]` selector, so it is given its idempotency key, honeypot
and offline retry automatically.

**I need the working local PostgreSQL password** (or permission to reset it) to finish this check.

## Questions for you

1. **PostgreSQL password** — above. **Decided: you will fix it.** I have not touched `.env`, the database or
   `crm/`, and I have not submitted any test lead. Tell me when `neotia_app` authenticates and I will run
   `test:booking`, `test:leads`, `test:pipeline`, `test:concurrency` and `test:leads-security`, then submit the
   hero form and the booking band on all four pages and confirm each lead lands with the right Form Location and
   appears at `/admin/leads`.
2. **Fertility care URL and menu label.** The document calls the page "Fertility care"; the URL stays
   `/ivf-and-reproductive-medicine` and the menu still says "IVF & Reproductive Medicine", as instructed. The
   breadcrumb and the H1 both read "Fertility care", so the nav label and the page heading now differ. Please
   confirm with the client whether the menu label should change too.
3. **The homepage speciality tabs still show the Round 5 taglines** (e.g. "Your khushkhabri deserves care that
   feels like good news.", "Care for every woman, at every age."). The brief says not to touch the homepage, so I
   left them. They do not contradict the new pages, but they are not from the new document. Shall I update them?
4. **`siteInfo.address`** still reads "Mandi Gate, Devendra Nagar, Raipur" in the footer and on `/contact`, while
   the new contact block on the speciality pages carries the document's fuller address, "Ward No. 25, Devendra
   Nagar, Sector 4, Raipur, Chhattisgarh 492001". Changing `siteInfo` would change the footer, which the brief
   says must stay exactly as it is, so I left it. The site now shows two versions of the address.
5. **Hindi.** The Round 5 Hindi for these four pages is archived and `?lang=hi` falls back to the site's
   translation. Is that acceptable for the review, or does the client need a Hindi version of the new document?
6. **The duplicate design file.** `brand-assets/` now holds the design export twice — your
   `Raipur Maternity & Obstetrics – merged design.html` and my copy under the name the brief used,
   `Raipur_Maternity_merged_design.html`. They are byte-identical (same MD5). Say which name you want and I
   will delete the other; the Round 8 tooling reads the underscored one.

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

npm start
python tools/round8/check_text.py       # 165 of 165 fragments
python tools/round8/check_chrome.py     # header + footer unchanged
python tools/round8/checks.py           # browser checks + screenshots
```
