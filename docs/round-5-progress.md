# Round 5 (2026-11-27): the client's Raipur content on the four speciality pages

Source: `brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx` (draft; Part 1 English, Part 2 Hindi). Placed word for word, nothing rewritten, shortened or added. The interim Guwahati content (Round 4) is archived, not deleted. Nothing else on the site changed: hero design, doctor pages, doctor-card sizes and the search engine logic are untouched (only slugs and synonyms were renamed/added).

## What changed

**Names and URLs** (`tools/round5/migrate.js`, both data files)

| Page | Was | Now | id |
|---|---|---|---|
| Paediatrics & Neonatology | Paediatric `/paediatric` | `/paediatrics-and-neonatology` | 24 |
| Gynaecology | `/gynaecology` | `/gynaecology` (name unchanged) | 25 |
| Maternity & Obstetrics | Maternity and Obstetrics `/maternity-and-obstetric` | `/maternity-and-obstetrics` | 26 |
| IVF & Reproductive Medicine | IVF and Reproductive Medicine `/ivf-and-reproductive-medicine` | `/ivf-and-reproductive-medicine` (name now with "&") | 27 |

`doctors[].departments` (36 / 33 / 33 / 1 doctors, same mapping as Round 4) and the two care-slider CTAs point at the new slugs. Nav, drawer, footer, `/specialities`, homepage tabs (Woman Care: Gynaecology, Maternity & Obstetrics, IVF & Reproductive Medicine; Child Care: Paediatrics & Neonatology), booking/callback dropdowns, find-a-doctor filters, sitemap, breadcrumbs and JSON-LD all render from the data, so they follow automatically.

**Redirects** (`RENAMED_SPECIALITIES`, `server.js`): `/paediatric` → `/paediatrics-and-neonatology`, `/maternity-and-obstetric` → `/maternity-and-obstetrics`; every Round-4 entry that targeted those two now points straight at the new URL (no chains). 31 old slugs (the 29 from Rounds 1–4 plus `/paediatric` and `/maternity-and-obstetric`) × 3 shapes (plain, `/find-a-doctor/…`, `/book-an-appointment/…`) = 93 URLs, re-measured into `docs/round-5/redirects.md` and `docs/round-4/redirects.md`.

**Content model** (`departments[].content`, `version: 3`): `hero { line, support }`, `sections[]` in document order (`intro`, `services` with `groups[] { title, items[] { text, icon } }`, `highlight`, `alert { lead, items, tail }`, `faqs` (heading), `doctors { note }`, `book { text }`, `footer { text }`), and `content.hi` with the same structure. FAQs: `departments[].faqs[] { question, answer, hi: { question, answer } }`. Other fields: `nameHi`, `tagline` (= hero line) + `taglineSupport` (= supporting line) and their `…Hi` twins, `seoTitle`, `seoDescription` (production value, `[TBC]` fragment removed), `seoDescriptionDraft` (document value), `seoTitleHi`, `seoDescriptionHi`, `round5 { source, importedOn, wordCount, pairing }`. The Round-4 record (name, slug, tagline, SEO, FAQs, content v2) sits in `departments[].contentArchive`. Pipeline: `python tools/round5/extract_docx.py` → `tools/round5/content/<slug>.json` + `docs/tbc-register.md`; `node tools/round5/migrate.js` (server stopped, idempotent) → both data files + `data/search-synonyms.json`.

**Rendering** (`views/partials/speciality/content-v3.ejs`, `sections.ejs`, `hero.ejs`, `speciality.ejs`; styles `public/css/brand.css` §11.4): H1 = page name; hero = the document's hero line (bold) + supporting line, approved hero layout and form unchanged; Introduction = two-column lead block; "What we look after" = icon card grids with the stored service icons (sub-groups as titled groups; Maternity's three groups are tabs on desktop / accordion on mobile via the existing `[data-ctabs]`); the "What parents can expect / What a visit here feels like / What will feel different / Why couples may find it easier here" paragraph = highlight panel (quote style, soft brand background, photo slot: `departments[].highlightImage` when set, placeholder in preview, hidden in production); "When to see … / When to come to hospital without waiting" = alert checklist (warning icon, light orange tint, the phone number in the call line as a click-to-call button); Experience-our-facility placeholder; FAQs (document heading, accordion, FAQPage JSON-LD); Our doctors (cards from data, document heading; the IVF "ART Clinic Registration No.: [TBC]" line sits under it); "Book a consultation" band (Call 0771 6515000 click-to-call, Book online → hero form, address); the document's footer disclaimer in a small legal-note box at the very end (PC&PNDT on Maternity, ART Act on IVF, the general line on the other two). The generic "Ready to book?" band is not shown on these pages. `layoutVariant` resolves to `standard` on all four (`docs/speciality-layouts.md`).

**[TBC] gaps** (`lib/tbc.js`, `tests/test_tbc.js`, `npm run test:tbc`, start-up warning): every `[TBC: …]` stays a gap and renders as a "To be confirmed" chip (dashed border, note in the tooltip / aria-label; Hindi label "पुष्टि होना बाकी") in preview and production; the production check fails and the server warns at start-up while any remains in a published page, SEO field or JSON-LD (FAQ answers carry the raw text in the FAQPage JSON-LD until confirmed). Register: `docs/tbc-register.md` (23 entries, English + Hindi). The IVF meta description's "ART registration no. [TBC]" is removed from the production value.

**Hindi**: the document's Part 2 is stored next to the English and rendered server-side when `lang=hi` (H1, hero lines, every section, FAQs, disclaimer, title/meta, MedicalWebPage and FAQPage JSON-LD) inside `lang="hi" translate="no" notranslate` wrappers, so the Google Translate fallback leaves it alone; the rest of the page (header, footer, buttons) still uses the i18n dictionary / fallback. Pairing check (`extract_docx.py`): every English block has its Hindi pair on all four pages (same section kinds, same group / item / paragraph / FAQ counts). New UI strings have Hindi entries in `public/js/i18n.js`.

**Contact details** (`siteInfo`): `appointmentNumber` 0771 6515000 (footer, contact page "OPD & Appointments", homepage number box "Appointment No.", Hospital JSON-LD `telephone`; never labelled "Emergency"), `address` "Neotia Bhagirathi Woman and Child Care Centre, Mandi Gate, Devendra Nagar, Raipur" (footer, contact page, Hospital JSON-LD `PostalAddress`, pin code pending). Emergency numbers stay blank, so the emergency pills remain hidden.

**Search**: synonym keys renamed with the slugs; the document's terms added (neonatology, neonatal care, newborn specialist, kangaroo mother care, newborn screening; khushkhabri / ख़ुशख़बरी / good news, maternity hospital, epidural, birth companion; white discharge, HPV vaccination, pelvic floor; ovulation induction, semen analysis, embryo freezing; the Hindi department names). Child-word fallback in `lib/search.js` points at the new slug. `docs/search.md` §11.

## Files changed

- Data: `data/database.json`, `data/database.seed.json` (mirror), `data/search-synonyms.json`
- Server / lib: `server.js` (redirect map, `res.locals.tbc`, start-up warning), `lib/tbc.js` (new), `lib/search.js` (fallback slug)
- Views: `views/partials/speciality/content-v3.ejs` (new), `views/partials/speciality/sections.ejs`, `views/partials/speciality/hero.ejs`, `views/speciality.ejs`, `views/index.ejs` (Hospital JSON-LD address + phone), `views/partials/header.ejs` / `footer.ejs` (asset versions)
- Front end: `public/css/brand.css` §11.4, `public/js/i18n.js`
- Tools: `tools/round5/extract_docx.py`, `tools/round5/migrate.js`, `tools/round5/check_text.py`, `tools/round5/content/*.json`, `tools/checks/round5_checks.py`, `tools/checks/browser_checks.py`, `tools/checks/search_checks.py`
- Tests: `tests/test_tbc.js` (new), `tests/test_routes.js`, `tests/test_seo.js`, `tests/test_search.js`, `tests/test_search_fuzzy.js`, `tests/test_i18n.js`, `package.json` (`test:tbc` in `npm test`)
- Docs: `docs/round-5-progress.md`, `docs/tbc-register.md`, `docs/round-5/` (screenshots, `redirects.md`), `docs/round-4/redirects.md` (re-measured), `docs/claims-to-review.md` (Round 4 marked superseded; new "Round 5" table), `docs/guwahati-content-notes.md` (superseded banner), `docs/speciality-layouts.md`, `docs/search.md`, `CLAUDE.md`, `README.md`
- Source: `brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx` (copied from the client's file)

## Decisions taken while placing the content (please confirm)

- SEO titles and descriptions are the document's values word for word. They are longer than the usual guide (titles 83 / 86 / 93 / 83 characters, descriptions 175 / 163 / 168 / 132; Google shows about 60 / 155), so `tests/test_seo.js` accepts the client values for these four pages and the lengths are flagged here. Hindi titles / descriptions likewise.
- "Call 0771 6515000 · Book online [link] · <address>" became the band's two buttons and the address line (the document's own words; "[link]" is the Book online button). The address on the Paediatrics page carries the hospital name, as in the document; the other three carry "Mandi Gate, Devendra Nagar, Raipur".
- In the alert panels only the number present in the document becomes a button (Maternity: "Hospital: 0771 6515000"); the Paediatrics line "call [TBC: emergency number]" keeps its chip and gets no invented number. The Gynaecology line "Women aged 30 and above…" and the IVF page have no call line.
- The FAQ heading is the document's "Frequently asked questions" (lower case) on these pages; the Round-4 pages had "Frequently Asked Questions".
- The chip renders in production as well as preview (never the raw bracket text); the production guard is the failing test + start-up warning.
- The services tab/accordion has no duplicate group heading inside each panel (the tab / accordion button carries it).
- The Hindi wrappers carry the `notranslate` class so the translate fallback leaves the client's Hindi alone; the site's generic `.notranslate` rule (`public/css/i18n.css`, meant for names and numbers) renders inline-block, so `brand.css` §11.4 sets the Round-5 wrappers back to block (found when the Hindi sections shrank to their content width).
- The document's "[Directory to be populated …]" line is an instruction, not page text: the doctor cards from the data render there until the Raipur roster arrives.

## Unclear in the document

- Emergency number: `[TBC]` on two pages; the pills stay hidden.
- Pin code of the address: not given.
- NICU level / bed count, newborn screening list, 24x7 dates (paediatric emergency, anaesthetist), specialist clinics, visiting / stay / birth-companion policies, female gynaecologists, laparoscopic surgeons, same-day tests, IVF / ICSI / embryo freezing (Level 2 registration), ART registration number: all listed in `docs/tbc-register.md`.
- Hindi hero line on Maternity ("ख़ुशख़बरी आपके घर आई है। अस्पताल में भी वैसा ही लगना चाहिए।") is a free rendering of the English, not a literal translation; kept as supplied. The Hindi Maternity introduction has one extra sentence ("घर में हर कोई कुछ न कुछ सलाह देता है।") not in the English; kept as supplied.
- Which services open on 10 December and which in January is not stated on the pages.

## Verification (2026-11-27)

- `python tools/round5/check_text.py`: every text fragment of the document (EN 52 / 45 / 57 / 42, HI 51 / 45 / 57 / 42 fragments per page, incl. SEO title, meta description, every bullet, FAQ and the disclaimer; `[TBC]` notes checked as chips) is on the rendered page: 0 missing.
- `npm test` (database backed up before, restored byte-for-byte after): routes, admin (10/10), CMS, i18n (20/20), booking, leads, search (78/78), fuzzy search, SEO (287/287) all pass; `test:tbc` fails by design against the production instance (44 gaps in the data, 42 chips rendered across the 8 page/language views, 0 raw "[TBC" in visible HTML) and passes against the preview instance (`PORT=3001 npm run test:tbc`).
- Fuzzy search after the rename (`tests/test_search_fuzzy.js`, 2,510 cases): top-1 96.4 %, top-3 single-edit 98.0 %, phonetic 100 %, truncations 99.4 %, double-edit 92.1 %, recall at the results page 100 %, 0 false positives, p95 12.6 ms. All targets met.
- Search queries: neonatology, nicu, paediatric → Paediatrics & Neonatology; pregnancy, khushkhabri → Maternity & Obstetrics; pcos → Gynaecology; ivf, iui → IVF & Reproductive Medicine; pizza → nothing.
- `python tools/checks/browser_checks.py`: all passed (incl. the Round-5 section order, one booking form, FAQPage JSON-LD). `python tools/checks/search_checks.py`: 0 failed.
- `python tools/checks/round5_checks.py`: 0 failed (71 checks): all 93 old URLs 301 to the current page, no chains; crawl of 128 pages with 0 broken links / assets, 0 links to old slugs, 0 Guwahati / Kolkata matches; sitemap lists the four pages only; the brief's search queries land as listed above; the client's Hindi H1, introduction, FAQs and band on `/gynaecology?lang=hi` (server-side, notranslate); 0 raw "[TBC" in visible HTML, chips with tooltips in preview, the ART registration gap under Our doctors; every text on the alert panel, highlight panel, chips, CTA band and legal note >= 4.5:1; Maternity's three service groups as desktop tabs; the number in the Maternity call line as a click-to-call button; photo-slot placeholder in preview only; no white-on-orange text; doctor-card sizes unchanged (22 / 19 / 18 / 17 / 17); doctor hero unchanged (contrast, photo width, pre-selection with the renamed department); header dropdown, care slider and homepage tabs on the new URLs; no console errors.
- Screenshots: `docs/round-5/normal/` and `docs/round-5/preview/` at 1440 / 1024 / 768 / 390: the four pages full page in English (`<slug>_<width>.png`) and Hindi (`<slug>_hi_<width>.png`), `/specialities`, the homepage tabs, the header dropdown / drawer.

## Needs client input

- The 23 `[TBC]` items (`docs/tbc-register.md`), the emergency number and the pin code: the production build fails `npm run test:tbc` until they are resolved.
- The "Round 5" lines in `docs/claims-to-review.md` (operational promises in the client's own copy).
- SEO title / description lengths (above).
- Photos for the highlight panels (`departments[].highlightImage` / `highlightImageAlt`) and "Experience our facility".
- The Raipur doctor roster: the doctor cards still show the mapped existing doctors.
