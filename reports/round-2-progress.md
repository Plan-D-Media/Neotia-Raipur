# Round 2 progress log

Started and completed 2026-11-15. Source of truth: client minutes of 4 November (Part A of the brief). This file is the running log: what is done, assumptions and open questions. Resume point if interrupted: everything below is built and verified; only client inputs remain.

Working rules for this round: no git commands (the client commits); `data/database.json` backed up to `data/database.round2-start.bak` (git-ignored) before the first change and to a scratch copy before the test run, then restored byte-for-byte; every data change also went into `data/database.seed.json`; every new English string has a Hindi string (`public/js/i18n.js`, speciality copy in `public/js/i18n-content.js`); healthcare content rules observed (no claims, no numbers in headings, nothing on sex determination, nothing promising a fertility outcome).

## Status by part

| Part | What | Status |
|---|---|---|
| K (before) | Baseline screenshots at 1440 / 1024 / 768 / 390, 12 pages → `docs/round-2/before` (52 files); Lighthouse → `docs/round-2/lighthouse-before.md` | done |
| B | Round-1 finish: Kolkata sweep (0 on every served page and file; see note), nav order with Events & Outreach, drawer below 1200, About (brand-manual text only, unchanged), Fertility in the shared template without Genome / outcomes, FAQs on all 13 pages, testimonials removed everywhere | done |
| C | Booking page: hero removed, breadcrumb → H1 → form, "Find care by speciality" cards (13, grouped, 2 per row on mobile) | done |
| D | One shared speciality template + partials, hero with the form merged in (image side from `heroImageSide`, brand hero with the plus mnemonic when there is no image), fixed section order, copy rewritten into the data for all 13 pages, alternative layout at `/obstetrics-gynaecology?layout=alt`, `docs/speciality-content.md`, `docs/speciality-layouts.md`. The 8 hard-coded views were deleted | done |
| E | Doctor profiles: no OPD table or time slots anywhere; Availability (days only) + policy line; Quick Booking on the page and on every card with department + doctor pre-selected and kept through step 2; scannable top (photo, name, speciality, qualifications, tiles, chips, timeline); Awards & Accolades from data (placeholder in preview) | done |
| F | Spacing tokens `--space-section / --space-block / --space-heading` (96/40/24 → 72/32/20 → 56/24/16) in `brand-tokens.css`, applied to every section; automated adjacent-section audit at 4 widths on 8 pages (`tools/checks/browser_checks.py`); `scroll-margin-top` on every anchored id | done |
| G | Hero slider with the default brand slide + active campaigns; `campaigns[]` + `/admin/campaigns`; `/events`; awards slider next to Rainbow Bridge; social icons from `siteInfo.socialLinks` (render only when set); `docs/campaign-recommendation.md` | done |
| H | `lib/search.js` + `data/search-synonyms.json`; used by the autocomplete, the action bar and `/search?q=`; "Did you mean"; Paediatrics fallback; hidden pages excluded; `tests/test_search.js` (69 checks) | done |
| I | Titles ≤ 60 / descriptions ≤ 155 in the data for every page; one H1 per page; JSON-LD (MedicalOrganization+Hospital, MedicalWebPage+MedicalSpecialty, Physician, FAQPage, BreadcrumbList everywhere); `/sitemap.xml` + `/robots.txt` (Disallow all in preview); lazy images with width/height; WebP twins (81 files) served through `<picture>`; non-critical JS deferred; Google Translate bridge loaded only for Hindi; gzip/brotli + 7-day static caching; `data/seo-keywords.json`; Lighthouse after → `docs/round-2/lighthouse-after.md` | done |
| J | `lib/leads.js` pipeline (database behind a store interface, email via nodemailer, Google Sheet via `tools/lead-webhook.gs`, CRM webhook with `data/crm-field-map.json`), all form endpoints routed through it, `.env.example` updated, `docs/lead-management-recommendation.md` | done |
| K (after) | After screenshots → `docs/round-2/after` (52 files); `npm test` (8 suites incl. the new search and SEO suites) passed; browser checks passed; preview mode verified on port 3001 | done |

## Verification record

- `npm test`: routes, admin, CMS, i18n, booking, leads, search (69 checks), SEO (427 checks) all passed. Database copied before and restored after (byte-identical).
- `tools/checks/browser_checks.py` (Playwright + Chrome): booking flow on a speciality page through step 2 and to the thank-you page (preview instance, nothing stored); Quick Booking pre-selection from a card and from `?doctor=`; department change reloads the doctor list; Hindi strings, `lang=hi` and Noto Sans Devanagari; keyboard operation of the FAQ accordion, the alt-layout tabs and the hero slider (arrows, dots, pause, inert slides); reduced motion disables autoplay and reveals; preview placeholders (2 campaign slides, 3 awards, facility media, events) and their absence in production; lazy doctor images; nav drawer below 1200 and a single-line nav clear of the logo at 1280 / 1440; adjacent-section spacing ≥ 40 px at 4 widths × 8 pages; no console errors on 15 pages at 1440 and 390.
- Fonts loaded: Zen Maru Gothic 400/700 (+ Font Awesome icons); Noto Sans Devanagari only in Hindi. White-on-orange text: none found by computed-style scan.
- Preview mode (`PREVIEW_MODE=true`): robots.txt is `Disallow: /`, admin POST → 303 with `preview_blocked=1`, seed loads with the new fields.

## Kolkata / New Town note

0 matches in views, CSS, JS, SVG, server, libs, image file names and on every rendered page (checked by `tests/test_seo.js` on 30 pages including Hindi). The only remaining matches are inside 24 blog records that are already `status: "draft"` (titles, slugs, excerpts, content: 91 fields in the seed). They are unpublished, excluded from every list and from the sitemap, and were left for the client to decide whether to delete or rewrite, because removing them deletes client content. One comment line in the local `.env` mentions the old reCAPTCHA key's domain; `.env` is not served and not committed.

## Assumptions

1. **Hero image side (D1).** The banner images are cut-outs on a transparent background, so the person can sit on either side; recorded `heroImageSide: "right"` for all eight specialities with an image (the H1 and form on the left, as the brief describes for Obstetrics). `"left"` mirrors the layout. The three `*_hero_banner.jpg` photos previously used on Foetal / NICU / Vaccination carry a fictitious "City Hospital" sign and were not used.
2. **Homepage hero image (G1).** The one existing image in `public/` that genuinely shows a woman receiving care from a doctor is the Foetal Medicine banner cut-out (`/upload/fileManager/banner/foetal-medicine-ban.png`). It is `siteInfo.heroImage`; blank it to show the placeholder frame, or replace it with a Raipur photograph.
3. **Campaign placement (G2).** Slider in the hero (recommendation); alternatives written up.
4. **Nav breakpoint (B3).** Seven items plus the language pill do not fit cleanly at 1024, so the drawer takes over below 1200 px.
5. **Availability (E2).** Derived only where the data has days (Dr. Poonam Guha Vaze: Tuesday, Thursday, Saturday). Everyone else shows the policy line and the Quick Booking button.
6. **Doctor highlights (E4).** Parsed from the existing `overview` HTML (Overview / Experience / Education / Skills sections); explicit fields override when supplied. Nothing invented.
7. **Search (H2).** In-house Damerau-Levenshtein matcher, no new dependency.
8. **Email channel (J1).** `nodemailer` added as the only new dependency.
9. **Speciality copy (D3).** Rewritten to about half from the old pages; equipment, technology, procedure lists and outcome statements were dropped rather than rewritten. "Detailed services – to be confirmed by the hospital" appears on the 5 previously blank pages and on Diagnostics.
10. **SEO storage (I1).** Static pages: `pages[]` (editable at `/admin/pages`); specialities: `departments[].seoTitle/seoDescription`; doctors: `doctors[].seoTitle/seoDescription` or the pattern in the view.
11. **Hindi for speciality copy.** Kept in `public/js/i18n-content.js` (loaded on speciality pages only, same mechanism as the round-1 `i18n-faqs.js`) to keep `i18n.js` small; UI strings went into `i18n.js`.
12. **Specialities page hero.** Replaced with the shared page-hero pattern: its stock "little doctor" photo was cut off under the action bar and the vertical callback tab duplicated the action bar.
13. **Dependencies.** `nodemailer` only. Lighthouse ran through `npx`; screenshots and browser checks use the machine's Python Playwright + Chrome.

## Open questions for the client

Listed in the report under "Needs client input": hero/facility images, campaign details, awards, social links, Raipur contact details, lead email IDs, Sheet access emails, CRM details, hospital-specific services, doctor availability days, and the decision on the 24 draft blogs.

---

# Round 3 (2026-11-15): front-end design fix

Brief: keep the client's content exactly, make it look excellent. Hero of speciality pages, header/nav, round-1 changes, booking logic, lead pipeline, search and SEO untouched. Git used read-only (`git show HEAD:...`) to recover the pre-Round-2 files.

| # | Item | Status |
|---|---|---|
| 1a | Homepage hero restored exactly as before Round 2 (video, overlay, search bar, two buttons), H1 kept; Round-2 hero image and campaign slider removed from the hero | done |
| 1b | Full-width care slider after the hero, data-driven `homeSlides[]`: Mother Care (pregnant woman with doctor, text left) and Child Care (sharp 1920×1080 still at 6 s from `banner_video.mp4`, father, child and doctor all visible, saved as `public/img/home-slide-child-care.jpg` + `.webp`; text right). Arrows, dots, pause, swipe, 6 s autoplay pausing on hover/focus, none under reduced motion, keyboard operable, image on top on mobile. Hindi strings added | done |
| 2a/2b | Original content of the 7 pages recovered from `git HEAD:views/<slug>.ejs` with the round-1 wording for the Kolkata / New Town lines, every visible section, heading, paragraph, list item and case-study video, stored in `departments[].content` (both data files). Fertility keeps its round-1 rewrite; the 5 blank pages keep their Round-2 copy | done |
| 2c | New presentation: two-column overview with the page illustration, card grids, tabs (desktop) / accordion (mobile) for groups of service cards, highlight panel + columns for long prose, pill lists, video tiles; alternating white / grey, spacing tokens, 1200 px, reveal animation; then care journey (compact band), Our doctors, facility placeholder, FAQs (the pages had none, so the Round-2 drafts stay), CTA band | done |
| 2d | `docs/content-restore-check.md`: every original segment found on every page (0 missing). Not restored: hidden `panel` sections that were never visible, and the videos round 1 removed | done |
| 2e | `docs/claims-to-review.md`: claim-type lines listed, unchanged | done |
| 3a | Quick Booking and Request a Callback buttons removed from the doctor banner; the Quick Booking card beside it and the sticky action bar still pre-select the doctor | done |
| 3b | On doctor pages the sticky action bar's "Book An Appointment" (and the CTA band) scroll to the page's own form with the department and the doctor pre-selected again (`data-preselect-dept` on the form, handler in `public/js/round2.js`); Quick Booking buttons on doctor cards elsewhere unchanged | done |
| 3c | Pre-Round-2 structure and text of the doctor page restored from `git HEAD:views/doctor-detail.ejs`: banner (name, speciality, designation, qualifications), "Doctor Overview" with the doctor's own sections in their original order and wording, "Quick Appointment" card, "Other Specialists in this Department". Kept: no OPD schedule / time slots, the Availability line, the policy disclaimer. `lib/doctor-profile.js` now only splits the stored overview at its own headings (no rewording, no parsing into new fields) | done |
| 3d | Look only: photo in a soft brand frame with a plus-mnemonic accent, tiles for experience / registration / speciality, Experience and Education as timelines, skills as chips, Memberships as a list, each section its own block with spacing tokens, booking form in the hero on every width (phone: directly under the profile). `docs/content-restore-check.md` (doctor section, `node tools/round3/check_doctor_restore.js`): 0 missing on the 3 compared pages | done |
| 4a | Rainbow Bridge is slide 1 of a slider; slides 2–3 come from active / upcoming campaigns (`eventSlides()` in `server.js`: title, date text, description, image, CTA to the event link or /events). Preview: two labelled "Upcoming event – details to be provided" placeholders; production: only real events, none → Rainbow Bridge alone with no controls. Same engine as the care slider (`initSlider`), styled to the card | done |
| 4b | "Social Welfare Initiative" now `--brand-orange-tint-3` on the blue card (≈ 9:1) | done |
| 4c | Gap above Rainbow Bridge was 192 px (What's New bottom padding + section padding): What's New now ends flush, the Rainbow section uses the block token (min 40 px). Awards moved to their own section after the slider, rendered only when `awards[]` has entries (preview placeholders), so an empty list leaves no space | done |

Verification (3b–4c): `npm test` (8 suites) passed, database restored byte-for-byte; browser checks extended (doctor page: form and action-bar pre-selection, no banner buttons, section order; Rainbow slider: arrows, dots + keyboard, swipe, inert, reduced motion, placeholders in preview, gap, subtitle colour) all passed; white-on-orange DOM audit on home and doctor pages at 1440 / 390 in both modes: none; Kolkata / New Town: 0 in views, scripts, styles and site data (the only matches are addresses inside stored appointment records and the 24 draft blogs); Hindi verified on home and doctor pages; no console errors. Screenshots: `docs/round-3/normal` and `docs/round-3/preview` (`python tools/checks/screenshots_r3.py`).

Client input: event slides need campaigns with dates in `/admin/campaigns` (none yet); awards list; the 47 claim lines from 2e; registration numbers are empty for most doctors (tile hidden until set).

Verification: `npm test` (8 suites) passed; browser checks (care slider, restored-content tabs/accordion, order, swipe, reduced motion, preview placeholders, spacing, console) passed; database restored byte-for-byte after the test run.

# Round 4 (2026-11-19): site search "Did you mean"

Brief: make the search work like Google's "Did you mean" for misspelt specialities, doctors, events and pages. Root cause, algorithm, weights, accuracy table and remaining failures: `docs/search.md` (metrics regenerated by `WRITE_DOC=1 node tests/test_search_fuzzy.js` into `docs/search-metrics.md`).

| # | Item | Status |
|---|---|---|
| 1 | Diagnosis: whole-token fuzzy matching with a length-difference gate rejected misspelt half-typed words ("obeste"); no debounce, no minimum length, no request cancellation; index rebuilt per keystroke | done |
| 2 | Index (`lib/search/index.js`): 13 specialities, all doctors (full / first / last / initials / speciality), active + upcoming events, 6 main pages; weighted fields, normalised forms, Double Metaphone + Indian-English keys, skeletons, trigrams; cached, rebuilt on data version / synonyms file / day change | done |
| 3 | Scoring (`lib/search/score.js`): exact / prefix / inside, weighted Damerau-Levenshtein with the brief's cost matrix, prefix-aware distance, Jaro-Winkler, trigram Dice, phonetic, skeleton; token assignment for multi-word queries, stop-words, coverage | done |
| 4 | Query correction (`lib/search/correct.js`): noisy-channel over the index vocabulary, conservative plausibility rules, "Showing results for … / Search instead for …" | done |
| 5 | Synonyms: `aliases` (abbreviations, 0.95) + lay terms, Hinglish and Hindi; Devanagari transliteration in the normaliser | done |
| 6 | `tests/test_search_fuzzy.js`: generated misspellings of every name and alias + 98 hand-written cases + 50 nonsense queries; accuracy, false positives, latency against the targets | done |
| 7 | UI (`public/js/site_search.js`, `views/search.ejs`): 2 chars, 140 ms debounce, stale requests cancelled, grouped dropdown with doctor photos, bold matches, Did-you-mean row, "See all results" row, ARIA combobox, live region; results page banner, groups, no-results help; query log | done |
| 8 | Verification: `npm test` (9 suites incl. the new accuracy suite) passed, database restored byte-for-byte; `tools/checks/search_checks.py` (ARIA, keyboard, grouping, Did-you-mean, stale requests, Hindi, mobile, no console errors) 0 failures; screenshots `docs/search/`. Accuracy on the default set: top-1 95.6 %, top-3 96.5 %, single-edit 97.5 %, phonetic 97.1 %, truncation 98.9 %, double-edit 90.1 %, 0 / 50 false positives, p95 6.6 ms (all targets met); with every abbreviation and initials alias mutated too: top-1 93.6 %, single-edit 96.0 % and double-edit 88.4 % miss their targets (documented in `docs/search.md`) | done |
| 9 | Hero dropdown fix: the hero still used the legacy `#suggestions` inside the fixed-height `#trendingBox` (rows unstyled and pushed out of view, clipped by the hero's `overflow: hidden`). Now one dropdown component (markup, CSS, JS) for the hero, the find-a-doctor hero, the action bar, the mobile panel and the `/search` box; content-fit height capped at min(420px, 60vh), input-aligned, floats above sections and sticky bars, loader row, single no-results row, Esc / outside / clear. `search_checks.py` extended (hero geometry via `elementFromPoint`) and a 44-shot matrix in `docs/search/dropdown/`; `npm test` passed, database restored | done |
| 10 | Search round 2: several spelling readings kept and merged (auto-replace only when the typed query is weak and one reading dominates, else a "Did you mean: gynaecology · goenka" row); every name part indexed with spelling variants (`data/name-variants.json`); phonetic-prefix signal; results page in recall mode with every matched speciality's doctors under "Doctors in …", typed-query heading, 12 + "Show all". Harness: multi-intent recall set (29 queries, 245 expected entities) → recall 100 %, top-1 96.1 %, all top-3 targets met, 0 false positives in both modes, p95 16.6 ms / 5.7 ms; `npm test` passed, database restored; screenshots `docs/search/round-2/` | done |

