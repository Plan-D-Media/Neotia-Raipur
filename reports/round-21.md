# Round 21 — Homepage hero: the film replaced by the Woman Care / Child Care images

**Date:** 7 Dec 2026 · **Instruction (developer):** take the images in `frontend/public/img/hero_img/` and put them into the hero banner in place of the video — the two Desktop images for desktops, laptops and tablets, the two Mobile images for phones.

## What shipped

The homepage hero (`#home-banner`) no longer loads `banner_video.mp4` or its poster. In the same `.banner-video` layer — same container, same `object-fit: cover`, same `center 25%` focal point, same dark contrast overlay and untouched overlay content (H1, search, trending box, the two buttons) — two `<picture>` slides now render:

1. **Woman Care** (first slide, the LCP, preloaded from `<head>` with a responsive `imagesrcset`)
2. **Child Care**

Each `<picture>` art-directs by viewport: below 768px the Mobile images (1080×1350, 4:5), from 768px up the Desktop images (1920×700). Verified in-browser: 375px loads `hero-woman-mobile.webp`; 768/1024/1440px load `hero-woman-desktop.webp`.

The slides cross-fade every 6 seconds (CSS opacity transition + a tiny inline script that starts after `window.load`); under `prefers-reduced-motion` the page stays on the first image — verified both ways with Playwright (active slide 1 → 2 after ~6.5s normally; stays 0 with reduced motion).

## The asset pipeline (why not the SVGs directly)

Each supplied SVG is a wrapper around **one base64-embedded PNG** (with a non-standard `data:img/png` mime) — 1.4 MB to 11.8 MB per file, far beyond the hero's budget. `tools/round21/make-hero-images.js` extracts each bitmap with sharp and writes properly sized pairs next to the originals (which stay untouched as source assets):

| Source (kept) | Served files | Size |
|---|---|---|
| Woman Care Desktop.svg (1920×700, 1.5 MB) | hero-woman-desktop.webp / .jpg | 47 / 78 KiB |
| Child Care Desktop.svg (3500×1276, 11.8 MB) | hero-child-desktop.webp / .jpg (1920×700) | 103 / 134 KiB |
| Woman Care Mobile.svg (1080×1350, 1.8 MB) | hero-woman-mobile.webp / .jpg | 57 / 93 KiB |
| Child Care Mobile.svg (1080×1350, 4.6 MB) | hero-child-mobile.webp / .jpg | 128 / 128 KiB |

WebP is served to every modern browser; the JPEGs are the `<img>`/`<source>` fallback. Re-run the script if the client replaces the SVGs.

## Performance (honest numbers, same machine, localhost)

| Home | Performance | LCP | CLS | Weight |
|---|---|---|---|---|
| Before (this morning's gate run, with the film) | 93 | 3.09 s | 0.002 | 2770 KiB |
| After (hero images) | 93 | 3.02 s | 0.002 | **1067 KiB** |

The page is ~1.7 MB lighter (the film no longer loads at all); score and LCP are unchanged within this machine's documented ±8-point swing — the 2.5 s LCP line has missed on this busy PC in every local gate run since Round 16, with the gate built for the idle Vercel preview. The home transfer budget in `tools/perf-budget.js` was tightened from the film-sized 3300 KiB to **1500 KiB**.

Full `npm run perf` gate on this machine after the change:

| Page | Perf | LCP | CLS | Weight | Gate |
|---|---|---|---|---|---|
| **/** | **93** | 3.02 s | 0.002 | **1067 / 1500 KiB** | LCP fail only (3.09 s with the film this morning — unchanged by this round) |
| /maternity-and-obstetrics | 87 | 3.84 s | 0.002 | 692 / 1500 KiB | perf + LCP fail |
| /gynaecology | 88 | 3.70 s | 0.002 | 682 / 1500 KiB | perf + LCP fail |
| /ivf-and-reproductive-medicine | 94 | 3.01 s | 0.002 | 651 / 1500 KiB | LCP fail |
| /about | 99 | 1.66 s | 0.002 | 639 / 1200 KiB | PASS |
| /find-a-doctor | 88 | 3.77 s | 0.004 | 775 / 1200 KiB | perf + LCP fail |
| /doctor/dr-veronica-yuel | 99 | 1.82 s | 0.002 | 751 / 1200 KiB | PASS |
| /contact | 97 | 2.35 s | 0.002 | 660 / 1200 KiB | PASS |

Every weight and CLS budget passes, including home's tightened one. The LCP/score failures are the documented behaviour of back-to-back gate runs on this busy PC — the same pages have failed the same way in every local run since Round 16 while their HTML was byte-identical, and which of them dips varies run to run (this morning gynaecology and find-a-doctor passed). The gate is built for the idle Vercel preview (`npm run perf -- --base=<url>`).

## Checks updated and results

- `tests/test_seo.js` — "home: video hero" became "home: image hero": all four hero images referenced, `banner_video.mp4` gone. **`npm test`: all 18 suites pass.**
- `tools/smoke.js` — the single poster check became eight checks (each hero image, WebP + JPEG, responds 200). **`npm run smoke`: 109/109.**
- `tools/checks/browser_checks.py` — the video locator became the two-slide check.
- No horizontal overflow on the homepage at 320–2560 px (13 widths). Hero screenshots at 375/768/1024/1440 plus the second slide: `reports/round-21/` (git-ignored PNGs).
- The project instructions file's hero row updated (its "do not replace with an image" note described the pre-Round-21 state).

## Files changed (all uncommitted — read-only git, no commits made)

- `frontend/views/index.ejs` — hero markup (two picture slides + rotator script; responsive preload)
- `frontend/public/css/style.css` — the `.banner-slide` rules (Round 21 block next to the old video rules, which remain for the inner-page banners)
- `frontend/public/img/hero_img/hero-*.webp|jpg` — generated hero assets (8 files; the 4 client SVGs untouched)
- `tools/round21/make-hero-images.js` — the generator
- `tests/test_seo.js`, `tools/smoke.js`, `tools/checks/browser_checks.py`, `tools/perf-budget.js`, the project instructions file — as above
- `reports/round-21.md`, `reports/round-21/*.png` (images git-ignored)

`banner_video.mp4` and `home-banner-1920.webp` remain in the repo (nothing references them on the homepage any more; kept so the film can be restored).

**No git commit, push, merge or rebase was run.** No secret was printed or committed. No AI-assistant name or attribution appears in the changes.

---

## Round 21 fix (7 Dec 2026): horizontal slider, stale-CSS root cause

The client-side regression report (desktop: clipped faces + a strip of the second image along the bottom; narrow: both photos stacked with a blue gap on the right) was reproduced and root-caused, and the cross-fade was replaced by the requested horizontal slider.

### Root cause of the broken screenshots

`backend/server.js` hashes each asset **once per process** (`assetHashes`, "hash computed once per process") and serves versioned URLs `immutable` for a year. A server process started **before** the Round-21 `style.css` edit keeps emitting the old `?v=` hash, so the browser serves the old cached stylesheet without the `.banner-slide` rules. The two `<picture>` elements then flow as normal in-page content: stacked vertically at natural size, the blue hero background showing beside them, and a strip of the second photo visible under the first - exactly both screenshots. Restarting the server recomputes the hash and the page renders correctly (verified: with the current process, computed layout at 375/767/768/1024/1440/1920 px is a full-bleed hero at every width). **After any CSS/JS edit the server must be restarted**, or browsers that cached the old asset keep it for up to a year.

### What changed

- `frontend/views/index.ejs` - the two slides now sit in a Bootstrap carousel (`.banner-slider.carousel` inside the untouched `.banner-video` background layer). The inline script starts it on `load` (interval 6000 ms, wrap, no hover/touch/keyboard interaction), never starts it under `prefers-reduced-motion` (Woman Care stays), and pauses/resumes autoplay on `focusin`/`focusout` within the hero, so keyboard focus on the search or the two buttons halts the motion. The old cross-fade timer was removed.
- `frontend/public/css/style.css` - the cross-fade block was replaced: every layer (`.banner-slider`, `.carousel-inner`, `.banner-slide`, `picture`, `img`) is explicitly sized to the full background area; `object-fit: cover`; the glide is 700 ms (only under `prefers-reduced-motion: no-preference`); `pointer-events: none` on `.banner-video` so the background never intercepts clicks; per-photo focal points at 768-1199 px (Woman Care 30% keeps the doctor's face, Child Care 36% keeps the baby + mother) and `50% 30%` elsewhere. Clipping stays on `.banner-video` only - the hero section keeps `overflow: visible`, so the search dropdown and focus rings are never cut.

### Verified in Chromium (Playwright)

- Active slide fills the hero edge to edge at 375/767/768/1024/1440/1920 px; `currentSrc` confirms the mobile art below 768 px and the desktop art from 768 px up; no horizontal overflow at 13 widths 320-2560 px.
- Full loop watched at 1 s steps: Woman (6 s) -> Child (6 s) -> Woman, continuous leftward glide, no visible reset. Mid-transition capture: outgoing and incoming edges meet exactly (no gap, no flash) - `reports/round-21/hero-slider-midtransition-1440.png`.
- Focus pause: with the search focused the slide did not advance for 8 s; it resumed after blur. Search suggestions render and the Book An Appointment link and Request-a-Callback modal both work while the slider runs.
- Reduced motion: still on Woman Care after 7.5 s.
- Screenshots of both slides at 375, 768 and 1440 px: `reports/round-21/hero-slider-{woman,child}-{375,768,1440}.png` (git-ignored).

### Checks

The project has no lint or build step; the gates are the test suites and checks. **`npm test`: all 18 suites pass. `npm run smoke`: 109/109. `python tools/checks/browser_checks.py`: all passed.** The hero locator in `browser_checks.py` now looks for `.banner-slide.active` (Bootstrap's class). While running the checks, several references in `browser_checks.py` that predate the committed doctors-profile merge and the Round-17 v4 layouts were found already broken (old Guwahati doctor names/ids, the retired Quick Booking card button, round-4/5 section classes, the old facility-media block, the owl-carousel doctor list, the 40 px spacing rule vs the v4 36 px phone rhythm) and were brought up to date with the current site; none of these were related to the hero.

The local database was restored from the Round-20 backup and re-synced after the test run (0 appointments, 0 enquiries).

**No git commit, push, merge or rebase was run.** No secret was printed or committed. No AI-assistant name or attribution appears in the changes.


---

# Round 21 (part 2) — Site-wide design uniformity

Homepage campaign section, service-page components, heading dashes. Same ground rules as every round: read-only git (nothing committed), no wording changes beyond the Task-1 heading and button label, contact details untouched, brand tokens only, no new libraries.

## Phase 0a — Guwahati reference audit (pattern reference only)

Downloaded to `import/round21/` (git-ignored): `guwahati-maternity.html` + its 7 stylesheets, and `guwahati-ivf.html` (Task 7 re-download). Facts from their CSS, no code or assets copied:

- Palette: `--theme-color #0d4e96` (navy), `--snd-color #f7941e` (orange), body text `#4d4d4d` / `#666`.
- Service cards (`.about-card`): white, 10px radius, 25px 20px padding, 3px `#ddd` border, centered text, 100px navy icon circle; h4 18px/600 navy; p 14px `#666`.
- **The uniform hover**: `background: var(--snd-color)` (orange), text `#fff`, `translateY(-5px)`, border goes orange, icon circle inverts, `transition: all .3s ease`. The same orange-fill hover is reused on `.cli001-item` and `.login-btn` — one treatment site-wide, which is the pattern this round re-implements with our own tokens (#F7931D, 200ms).
- Type/spacing rhythm: `.section-heading` 40px/700 navy with an orange span, `.section-padding` 60px, banner h1 38px.

## Phase 0b — inventory: inconsistencies found → how this round fixes them

| Inconsistency (before) | Fix (this round) |
|---|---|
| Decorative dash before headings: `v4-rule` span before every v4 section H2 (8 in `body.ejs`, 2 in `dept-shared.ejs`) and the `hero__eyebrow::before` bar on home | All removed (Task 5); headings left-align cleanly; test guards against return |
| Section padding hand-set per block: v4 sections 56px with 44/36px media overrides duplicated in `speciality-v4.css` §12.11 | One token `--section-space` (56/44/36) used by `.v4-section` and the campaign section; the §12.11 duplicates deleted |
| Card metrics differ per component: v4-card 12px radius, shared/alert/doc blocks 14-16px radii and 18-20px paddings each hand-set | Tokens `--card-radius` 14px, `--card-pad` 20px, `--card-border` 1px `--grey-200` applied to v4-card, v4-alert, v4-doc, v4-shared__card |
| "How we care for you" cards: body heights varied 116-432px in one row (long document sections since Round 17) | 5-line clamp + Read more (Task 4); every body rests at exactly 116px |
| Jump chips: wrapped to extra lines under the old 767px rule, no scroll affordance, hover was blue like every other link | One-line row ≥1280, horizontal scroll row with snap + edge fades below; orange hover (Task 2) |
| Hover treatments mixed: chips blue, look-after items static, cards static | One orange-fill hover treatment (`--hover-fill`, `--hover-speed` 200ms) on chips and look-after items, under `@media (hover: hover)` only |
| Homepage care slider: JS carousel, only one slide's text visible at a time, not CMS-editable per campaign | Static CMS-driven "Ongoing Campaigns" section (Task 1) |
| H2 sizes hand-set per page block | `--type-h2` 30/25/22 token |

## Task 1 — "Ongoing Campaigns"

- The care slider on home became a static campaign section: H2 **"Ongoing Campaigns"** (CMS-editable heading), one `article.campaign` per **active** campaign (image beside text, 1-3 cards, same layout each).
- Data: `siteInfo.homeCampaigns` — `heading` + 3 slots, each with active toggle, eyebrow, title, text, image, button label, button URL. Seeded by the idempotent `tools/round21/sync-content.js` (backs up the local DB first: `data/database.backup-round21-2026-12-07.json`; refuses to run if anything in `siteInfo` beyond `homeCampaigns` would change). `homeSlides[]` stays in the data for rollback.
- This month: slot 1 active — Child Care / "Caring for Your Child's Health" / same image and text as the old slide, button **"Explore Paediatrics & Neonatology" → `/paediatrics-and-neonatology`**. Slot 2 holds the old Mother Care slide, **inactive** (see "Needs client decision"). URLs are used exactly as entered (UTM-safe); `rel="noopener"` only on external (`http(s)://`) URLs.
- Admin: new "Homepage: Ongoing Campaigns" fieldset in `/admin/settings`. A settings POST that carries no campaign fields leaves `homeCampaigns` untouched (so older forms/scripts cannot wipe it).
- Hero CTAs sit inside the hero image block and are never under the sticky header (overflow sweep + screenshots).

## Tasks 2-6 — the uniform components

New tokens in `frontend/public/css/brand-tokens.css` (one `:root` block + 991/767px overrides): `--section-space` 56/44/36, `--type-h2` 30/25/22, `--card-radius` 14px, `--card-pad` 20px, `--card-border`, `--hover-fill` (brand orange), `--hover-speed` 200ms, `--chip-fs` 15px, `--chip-pad` 10px 18px, `--chip-gap` 10px.

- **Chips (Task 2)**: one line at ≥1280 on all four pages (measured: every chip shares one offsetTop at 1280/1366/1440/1920); below that one horizontal scroll row (`overflow-x: auto`, scroll-snap, hidden scrollbar, white edge fades toggled by a tiny scroll listener in `speciality-extras.js`). Touch targets 44px min. Hover = orange fill, white text, 200ms, no layout shift, `@media (hover:hover)` only; `:focus-visible` = blue ring + orange fill. The pages have 3 chips each (IVF has fewer than 3 jump targets, so it renders no chip row — the ≥3 rule is Round 17's).
- **"What we look after" (Task 3)**: items unchanged at rest; `align-items: stretch` keeps each row's items equal height with text vertically centred; hover = orange fill, white text and dot, border matches fill, 220ms ease-out, 2px lift; reduced-motion = colour change only; still purely decorative (no links, no tabindex).
- **Cards + Read more (Task 4)**: the brief's reference card ("After delivery", ~5 lines) no longer exists — Round 17 replaced the maternity cards with the client's brochure sections. The 5-line desktop reference was kept as the uniform resting height: every `.v4-card__body` rests at **5 body lines = 116px** (max-height clamp — the legacy `-webkit-line-clamp` fails on bodies containing lists, which most of these do), grid `align-items: start`, uniform `min-height: 190px` per card. Cards whose *titles* wrap to 2-3 lines are taller by exactly those title lines (titles are client wording and cannot be shortened). "Read more"/"Read less" is a real `<button>` (Blue1, underline on hover, focus ring, `aria-expanded` + `aria-controls`), created by JS **only** on bodies that overflow (checked after `document.fonts.ready`, rechecked on resize); a soft white fade marks the cut on those cards. Expanding opens one card in place — measured: the other cards' heights do not move, the page does not jump. Clamp is CSS gated on a JS-added class, so **no-JS = full text, no buttons** (verified); print = full text; full text is always in the server HTML.
- **Dashes (Task 5)**: all `v4-rule` spans and the `hero__eyebrow::before` bar removed; `tests/test_round21.js` greps the five stylesheets for the dash rules and 11 rendered pages for the markup.
- **Uniformity (Task 6)**: v4-alert / v4-doc / v4-shared cards moved onto the card tokens; the §12.11 one-off overrides deleted. Untouched as instructed: doctor cards, booking forms, the contact-number band. There is **no Round-18 Gynaecology tabs/advantages component in this repo** — the gynae "Advantages of Laparoscopic Surgery" content is an ordinary v4 card (it received the same tokens); nothing separate existed to exempt.

## Task 7 — IVF verification

`guwahati-ivf.html` re-downloaded today. Of 68 distinct body fragments (≥25 chars), 56 checked: **all present on the Raipur page** (Guwahati→Raipur swap applied). The only absent fragments are the documented Round-19 omissions — the Guwahati H1, the 3 Guwahati doctors (names, qualifications, timings), the booking CTA ("Take the First Step with Confidence" is the Guwahati *booking button*), their site chrome/nav labels — plus the heading strip removed in Round 20 on the developer's instruction. Raipur IVF contacts, doctors and images unchanged (text diff: byte-identical before/after this round). The IVF page received Tasks 2-6 like the other three (its facts band and FAQs untouched).

## Wording diff (text-only, rendered pages, before vs after)

Extracts of 14 pages (body text, csrf-normalised). **13 pages byte-identical.** Home differs only by the allowed Task-1 set: added "Ongoing Campaigns" + button label "Explore Paediatrics & Neonatology" (was "Explore Child Care"); removed the Mother Care slide's text (now an inactive campaign slot — see below). One repair during the round: a PowerShell edit had double-encoded `·` / `—` in `body.ejs` (PS 5.1 ANSI read); fixed byte-for-byte, re-verified identical.

## Tests, checks, a11y

- `npm test` — **19/19 suites pass** (incl. new `tests/test_round21.js`: 66 checks — campaigns active-only/heading/label/URL, no dashes in CSS or 11 pages, full card text server-side with no server-side buttons, chip markup, Raipur contacts + no Guwahati details on every page, sync idempotence + siteInfo guard).
- `npm run smoke` — **109/109**.
- `python tools/checks/browser_checks.py` — **all passed** (care-slider checks replaced by campaign checks).
- `python tools/checks/round21_checks.py` (new) — **39/39**: chips one line at 1440 + 44px targets + orange hover with zero layout shift + scroll row at 768; equal resting card bodies, Read more only on overflowing cards, aria toggles, expansion isolation; look-after orange hover; no dash on 9 pages; **no horizontal overflow at 18 widths (320-2560) × 5 pages**; axe-core 4.10.2 (injected from the git-ignored `import/round21/axe.min.js`, nothing added to the repo) on home + 4 service pages: **no critical violations and no new ones** — every flagged node is pre-existing (orange contact-card contrast, footer disclaimer/privacy links, landmark/region structure, WhatsApp float); none involves the new campaign, chip, card or look-after styles.
- CLS 0.002 on every gated page (the clamp + uniform min-height add no shift; Read more only ever *expands* on click).

## Performance (honest numbers, same machine, back-to-back with two Node servers during the day)

Best of 3 gate runs this afternoon vs the Round-20 table:

| Page | Perf | LCP | CLS | Weight | vs Round 20 |
|---|---|---|---|---|---|
| / | 93 | 3.02 s | 0.002 | **1033 KiB** | same score; LCP 3.09→3.02; weight 2770→1033 KiB (the hero-film removal, part 1) |
| /maternity-and-obstetrics | 87 | 3.84 s | 0.002 | 850 KiB | identical score and LCP to Round 20's 87 / 3.84 s |
| /gynaecology | 87 | 3.92 s | 0.002 | 840 KiB | R20 passed it (97/2.42) — the run-to-run swing documented since Round 16; its HTML/CSS is now identical in structure to maternity, which failed both rounds |
| /ivf-and-reproductive-medicine | 94-99 | 1.97-3.01 s | 0.002 | 653 KiB | R20: 94 / 3.02 — same or better |
| /find-a-doctor | 88-98 | 2.04-3.77 s | 0.028 | 777 KiB | untouched page; swung pass→fail between two consecutive runs — the clearest measure of machine variance |
| /about, /doctor/…, /contact | 96-99 | 1.66-2.47 s | ≤0.002 | 641-753 KiB | pass |

The service-page weight rise vs Round 20 (+~150 KiB) is `dr-ritu-s-haripriya.png` (151 KiB), the doctor photo that arrived with the roster PR — not this round, which adds ~3 KiB of CSS/JS text in total. LCP elements (hero photos) are untouched by this round. The gate remains built for the idle Vercel preview.

## Screenshots (`reports/round-21/`, git-ignored)

`u-before-*` / `u-after-*` for home + the 4 service pages at 375/768/1024/1440/1920, plus `u-before-hover-chip-1440.png`, `u-before-hover-lookafter-1440.png` and the after hover shots showing the orange states.

## Needs client decision

1. **Orange hover contrast** — white text on `#F7931D` measures **2.30:1**, below WCAG AA 4.5:1. Hover is a transient state and the resting state is fully conformant, but it is the same ratio as the existing orange contact cards (flagged since Round 20). If the client wants AA on hover, the orange tint ramp cannot get there with white text; dark text on orange (~5.9:1) would.
2. **Underline-style bars kept** — the brief's examples were dashes *in front of* headings; those are gone. Bars that sit *under or inside* elements (doctor-hero `.gapline`, `.dh-underline`, `.faq-title::after`, `.explore-link::before`) were left; say the word and they go the same way.
3. **Mother Care text left the homepage** — the old slider showed two slides; the campaign brief activates only Paediatrics & Neonatology, so the Mother Care copy ("Care for Mothers, at Every Stage…") is stored in campaign slot 2, inactive. One toggle in `/admin/settings` brings it back as a second campaign card.
4. The `[TBC]` register is unchanged by this round.

## Files changed (all uncommitted — read-only git, no commits made; no AI-assistant name anywhere)

- `frontend/public/css/brand-tokens.css` — the Round-21 uniformity tokens
- `frontend/public/css/speciality-v4.css` — chips row + scroll wrapper, card clamp/Read-more/fade, look-after hover, tokens applied, dash rules and §12.11 one-offs removed
- `frontend/public/css/brand.css` — campaigns section (§10.1b); eyebrow dash removed
- `frontend/views/index.ejs` — care slider → campaigns section
- `frontend/views/partials/speciality/v4/body.ejs` — dash spans removed; card bodies wrapped (ids for `aria-controls`); jump row in the scroll wrapper
- `frontend/views/partials/dept-shared.ejs` — dash spans removed
- `frontend/public/js/speciality-extras.js` — chip edge-fade sync + Read-more (vanilla, deferred, CSP-clean, no inline handlers)
- `frontend/views/admin/settings.ejs`, `backend/server.js` — campaigns admin fieldset + guarded POST handling
- `tools/round21/sync-content.js` — idempotent campaign seeding (seed + local DB, backup first)
- `data/database.json`, `data/database.seed.json` — `siteInfo.homeCampaigns` only (verified: no other key changed)
- `tests/test_round21.js` (new, in `tests/run-all.js`), `tests/test_seo.js` (care-slider check → campaigns check), `tools/checks/round21_checks.py` (new), `tools/checks/browser_checks.py` (care-slider block → campaigns block)
- `reports/round-21.md`, `reports/round-21/*` (images git-ignored); `import/round21/` (git-ignored reference downloads + axe)


---

# Round 21 — Follow-up (hero slider)

Same rules: read-only git (nothing committed), no secrets, no AI-assistant name.

## 1. Dev cache

`backend/server.js`: in development (`NODE_ENV !== 'production'`) the `?v=` hash is now recomputed whenever the file's mtime changes **and** versioned statics are served `Cache-Control: no-cache`, so a CSS/JS edit shows after a normal refresh without restarting. Production is byte-identical in behaviour: hash once per process, `public, max-age=31536000, immutable` on versioned statics. New suite `tests/test_cache.js` (registered in `run-all.js` as `cache`) spawns one server in each mode on 3210/3211, simulates an edit to `brand-tokens.css` (restored byte-for-byte in `finally`), and proves all four behaviours: same bytes → same hash in both modes; dev no-cache vs production immutable; dev hash changes on edit without restart; production hash fixed for the process. 7/7.

## 2. Slider accessibility (WCAG 2.2.2)

- **Hover pause**: autoplay pauses on `mouseenter` over the hero and resumes on `mouseleave`, alongside the existing keyboard-focus pause. One `sync()` reconciles the three pause reasons (hover, focus, button).
- **Pause/play button**: a real `<button class="banner-pauseplay">` bottom-right of the hero — `aria-label` "Pause slideshow"/"Play slideshow", `aria-pressed`, 44×44px, white icon on a semi-transparent dark circle (`rgba(0,0,0,.45)`), visible focus ring. It ships `hidden` and is shown only once the carousel actually starts, so no-JS and reduced-motion users never see a dead control (an explicit `[hidden]{display:none}` rule keeps the attribute winning over the flex display). The hero is 100vh tall but starts below the header, so the script lifts the button to sit inside the first viewport at every width (re-checked on resize); measured clear of the search box, CTAs and the WhatsApp float at 320/375/768/1024/1440/1920. Focus on the button itself is exempt from the focus-pause (otherwise Play could never resume), and an explicit Play wins over the hover pause until the pointer leaves.
- **Reduced motion**: unchanged — the carousel never starts, Woman Care stays, and the button stays hidden.
- Playwright probe (scratch, not committed): hover holds the slide for 6.8s; button click freezes it through an interval and flips `aria-pressed`/label; second click resumes and the slide advances; reduced-motion shows no autoplay and no button. 22/22 behaviour checks.

## 3. Hero performance

- `tools/round21/make-hero-images.js` now emits **AVIF + WebP + JPEG at two widths per art** (desktop 1920w + 1280w, mobile 1080w + 720w; 24 files, AVIF 22–80 KiB each).
- **Slide 1 (LCP)**: never lazy, `fetchpriority="high"`, explicit `width`/`height`, full `srcset`+`sizes` per format, and two art-directed `<link rel="preload" as="image" type="image/avif">` tags in `<head>` (media-split at 768px) whose `imagesrcset` matches the picture exactly — the preload wins the race it used to lose to the WebP-only preload. `partials/header.ejs` gained a generic `preloads` array for this (the old single-image `preloadImage` form still works for every other page).
- **Slide 2**: `loading="lazy"` in the server HTML (it never competes with slide 1), flipped to eager in the `load` handler — fetched well before the first 6s transition. Verified: lazy in HTML, eager + complete after load.
- `npm run perf`, same machine, back-to-back with the whole gate:

| Home (mobile gate) | Perf | LCP | CLS | Weight |
|---|---|---|---|---|
| Round 16/17 era (hero film) | 87–93 | 3.41 s (R17 run; R16 median score ~92) | 0.002 | ~2,770 KiB |
| Round 20 (film) | 93 | 3.09 s | 0.002 | 2,770 KiB |
| Round 21 part 1 (WebP images) | 93 | 3.02 s | 0.002 | 1,033 KiB |
| **This follow-up (AVIF + preload + lazy slide 2)** | **95** | **2.72 s** | **0.002** | **973 KiB** |

Home desktop (one-off `--preset=desktop`, not a gate): **100 / LCP 0.57 s / CLS 0.003**; its 4,055 KiB "weight" counts every lazy below-fold image because the unthrottled run waits for network idle — not comparable with the mobile gate figure. Honest note: mobile LCP still misses the 2.5s gate line by 0.22s on this busy PC, where the untouched `/find-a-doctor` also reads 3.77s; every number above is from the same machine, so the **direction** (3.09 → 3.02 → 2.72, −1,800 KiB since the film) is the reliable part. The gate is built for the idle Vercel preview. The other pages' results are unchanged from part 2's table.

## 4. Unused assets removed

Grepped every reference (views, CSS, JS, both database JSONs, tools, tests) before deleting. Removed from `frontend/public` — nothing references them:

| File | Size |
|---|---|
| `img/banner_video.mp4` (the old hero film; only reference was the negative test asserting it's absent) | 1,871,344 B |
| `img/home-banner-1920.jpg` / `.webp` / `.avif` (the film-era poster set) | 159,365 / 62,842 / 63,000 B |
| `img/home-banner-1080.webp` / `.avif` | 33,066 / 30,270 B |
| **Total** | **2,219,887 B (2.1 MB)** |

Kept: the Round 15 pop-up video `video/neotia-raipur-care.mp4` and its `video-thumb-care-*` posters (all still referenced on the homepage), and `img/home-banner.png`/`.webp` (the PNG is `experience.ejs`'s onerror fallback; the WebP is its pair).

## 5. Leftovers check (views, both database JSONs, tests)

- **"Abha Saraf"**, **"Chandrani Pal"**: zero hits anywhere.
- **"0361"**, **"nbwcccgw"**: hits only inside the tests' own banned-strings lists (`test_round19/20/21.js`) — the guards that assert these never appear; not content.
- **"Guwahati"**: in rendered site content exactly one place — the client's own approved heritage sentence ("Through our hospitals in Kolkata, Siliguri and Guwahati…") in `dept-shared.ejs` and the About copy in both DBs, which the Round 17/20 tests require to stay. Every other hit is non-rendered: `contentArchive` provenance notes marked "Not rendered" in both DBs (the Round 4 archive), EJS comments naming the source site, and test descriptions. No Guwahati contact detail, place or name renders anywhere (re-verified by `test_round21`'s per-page banned-strings check).

## 6. Round 21 task status + gates

| Task | Status |
|---|---|
| 1. Hero → campaign section ("Ongoing Campaigns", CMS-driven, active-only) | Done (part 2) |
| 2. Chips row: one line ≥1280, scroll row below, orange hover | Done (part 2) |
| 3. "What we look after" hover (orange fill, white text/dot, equal rows) | Done (part 2) |
| 4. Uniform cards + Read more (5-line clamp, aria, no-JS full text) | Done (part 2) |
| 5. Heading dashes removed site-wide + test | Done (part 2) |
| 6. Token-driven uniformity pass on the 4 service pages | Done (part 2) |
| 7. IVF content verification (fresh Guwahati download, all blocks present) | Done (part 2) |

Gates after this follow-up: **`npm test` 20/20 suites** (incl. the new `cache`), **`npm run smoke` 125/125** (hero checks now cover all 24 AVIF/WebP/JPEG files), **`python tools/checks/browser_checks.py` all passed** (prod :3000 + preview :3001). Local DB restored after the runs (backup + `homeCampaigns` only; appointments/enquiries empty). Servers stopped, ports 3000/3001 freed.

Files changed in this follow-up: `backend/server.js` (dev cache), `tests/test_cache.js` + `tests/run-all.js` (new suite), `frontend/views/index.ejs` (hero sources, preloads, pause button, behaviour script), `frontend/views/partials/header.ejs` (`preloads` array), `frontend/public/css/style.css` (button styles), `tools/round21/make-hero-images.js` (+AVIF, +widths) and the regenerated `img/hero_img/*` set, `tools/smoke.js` (hero asset checks), 6 files deleted as above, `reports/round-21.md` + `reports/round-21/hero-pausebtn-*.png` (git-ignored).


---

# Round 21 — Fix: FAQ + doctors restored

Client instruction: bring back the previous two-column section — "Frequently asked questions" on the left, "Our doctors in Raipur" on the right. Same rules: read-only git (nothing committed), no secrets, no AI-assistant name.

## 1. Source of truth (read-only investigation first)

Two independent sources, compared field by field:
- `departments[].faqsArchiveRound17` in both database JSONs (where Round 17 archived the removed FAQs, printed in `reports/round-17.md`);
- `git show HEAD:data/database.seed.json` — HEAD (894df44) predates all Round-17+ work, so it *is* the pre-Round-17 state.

The archive is **byte-identical** to the committed seed for every question and answer. State per page:

| Page | Before Round 17 | Before this fix | After |
|---|---|---|---|
| Maternity & Obstetrics | 5 FAQs + doctors, two columns | 0 FAQs — doctors full width | 5 FAQs restored, two columns |
| Gynaecology | 3 FAQs + doctors, two columns | 0 FAQs — doctors full width | 3 FAQs restored, two columns |
| Paediatrics & Neonatology | 3 FAQs + doctors, two columns | 0 FAQs — doctors full width | 3 FAQs restored, two columns |
| IVF & Reproductive Medicine | 0 FAQs (its 6 came with Round 19) | 6 FAQs, full width | unchanged — see §4 |

## 2. What was done

- **Data only, word for word**: `tools/round21/restore-faqs.js` (new) copies `faqsArchiveRound17` back into `departments[].faqs` on the three pages — same wording, same order, verified byte-identical in the tests. Safe and idempotent: local DB backed up first (`data/database.backup-round21fix-2026-12-07.json`), throws if an archive is missing or malformed, touches nothing but the three `faqs` arrays (verified: the final DB differs from the pre-fix backup in exactly `maternity[faqs] + gynaecology[faqs] + paediatrics[faqs]`), second run changes nothing. Seed + local DB both synced.
- **No template work was needed** — the v4 template kept the whole section: the accordion (`aria-expanded`, `aria-controls`, keyboard toggling via real buttons), the FAQPage JSON-LD generated from the same array, and the `v4-two-col` grid with FAQs first / doctors second in source order. It all comes back alive with the data.
- **One scoped CSS rule**: the shared `.v4-two-col` auto-fit needs a 968px container for two columns, which Bootstrap's container only provides from 1200px up — so at 1024px the section would have stacked. `@media (min-width: 1024px) { .v4-faq-section .v4-two-col { grid-template-columns: 1fr 1fr } }` pins FAQ-left / doctors-right from 1024px, stacked (FAQs first) below. Scoped to this section only; the intro/facility/heritage uses of `v4-two-col` are untouched.
- **Doctors list untouched**: same doctors, OPD timings, photos and "View all doctors" link as before the fix (wording diff proves no text changed except the added FAQs).
- **Round 21 kept**: no heading dashes, token heading size / card border / radius / spacing, brand colours — the restored section renders through the same tokens.

## 3. Chips

Every chip on every service page jumps to a section that exists — verified per page by the new test (each `v4-jump__link` href's `id` must be present in the HTML): maternity 3/3, gynaecology 3/3, paediatrics 3/3. **No page has a "FAQs" chip** (the chip rows are the Round-17 document anchors; FAQs were never a chip), so nothing needed repointing and **no chip was removed**. IVF still renders no chip row (it has fewer than 3 jump links — the Round-17 ≥3 rule).

## 4. IVF

IVF's Round-19 FAQs (6) already render through the identical section and accordion. Its **doctors half is absent by data**: no Raipur doctor is assigned to the IVF department (pre-existing, documented in Round 19), so there is no right column and the FAQs take the full width — the template renders the two-column grid the moment a doctor is assigned to the department in the admin. No wording changed anywhere.

## 5. Admin

`/admin/services` still edits every FAQ: the service form's FAQ rows post through `faqsFromForm()` into `departments[].faqs` — the same array the page and its JSON-LD render from. Nothing in the admin path changed.

## 6. Tests and results

- `tests/test_round21.js` extended: per page — exact FAQ count renders, two-column section with FAQs before doctors in source order (IVF: full-width variant), accordion aria attributes, **FAQPage JSON-LD equals the visible FAQs and the stored data exactly**, every chip target exists; restored wording byte-identical to the Round-17 archive; restore-faqs idempotence. **90/90.**
- `tools/checks/round21_checks.py` extended (Playwright): FAQ column left of the doctors column on the same top row at **1440 and 1024**, stacked with FAQs first at **375**, on all three restored pages (IVF noted as full-width/no doctors); accordion opens on click with `aria-expanded` and closes from the keyboard. **50/50.**
- `tests/test_round17.js`: its "no FAQPage JSON-LD" assertion documented the Round-17 removal; flipped to assert the schema is present again (client reversal), with the schema-matches-visible check unchanged.
- **Wording diff** (rendered text vs the Round-21 baseline extracts): the three pages gained exactly the FAQ heading + restored questions and answers, **nothing removed**; IVF and all other pages byte-identical; home carries only the known Task-1 campaign deltas.
- Gates: **`npm test` 20/20**, **`npm run smoke` 125/125**, **`python tools/checks/browser_checks.py` all passed** (one transient failure on the first run — the Google-Translate fallback was slow to inject the Hindi FAQ heading on IVF; clean pass on the re-run, page byte-identical this round). `tools/smoke.js`'s blanket "long cache" assertion was updated to accept the mode-appropriate header (production immutable / development no-cache — the behaviour this round's follow-up introduced deliberately; `tests/test_cache.js` pins each mode strictly).
- Screenshots in `reports/round-21/` (git-ignored): `faq-doctors-{maternity,gynae,paeds,ivf}-{375,1024,1440}.png`.
- Local DB after the runs: pre-fix backup + the three restored `faqs` arrays only; appointments/enquiries empty. Servers stopped, ports 3000/3001 freed.

## Files changed in this fix (all uncommitted)

- `tools/round21/restore-faqs.js` — new idempotent restore sync (backup first)
- `data/database.json`, `data/database.seed.json` — the three departments' `faqs` arrays (from their own `faqsArchiveRound17`)
- `frontend/public/css/speciality-v4.css` — the scoped 1024px two-column rule for `.v4-faq-section`
- `tests/test_round21.js`, `tools/checks/round21_checks.py` — the checks above
- `tests/test_round17.js` — FAQ-removal assertion flipped to the restored state
- `tools/smoke.js` — mode-aware asset cache-header check
- `reports/round-21.md`, `reports/round-21/faq-doctors-*.png` (images git-ignored)


---

# Round 21 — Fix: facts band centred

Client instruction: the key-facts band (Level 3 NICU / 100 beds / 24x7 / Since 2002) had every block left-aligned with its text starting straight on the divider to its left. Same rules: read-only git (nothing committed), no secrets, no AI-assistant name.

## What was wrong and what changed

The band is already **one shared component** — `.v4-facts` in `partials/speciality/v4/body.ejs`, styled only in `speciality-v4.css`, rendered on exactly the four service pages (nothing else uses it; grep across the front end confirms). The old CSS gave each cell `padding: 18px 24px 18px 0` — zero left padding, so text sat on the previous cell's border — plus an unpredictable auto-fit column count (3-across at tablet widths).

The fix is CSS-only, in the one 12.4 block (no markup, wording, data or colour change):

1. **Container alignment** — the band's content was already inside the page `.container` (measured: its left edge matches the sections above/below to <1px at every width); the blue stays full-bleed.
2. **Centred cells** — each `<li>` is now a flex column, `justify-content/align-items: center`, `text-align: center`: heading + sub-line centred horizontally, the pair centred vertically; equal `padding: 18px 16px` (14px 10px under 600px) on both sides so text can never touch a line.
3. **Dividers between cells only, inset** — the border-right approach was replaced by `::before`/`::after` pseudo-element lines in the band's existing `rgba(white, 0.2)`: at ≥1024px a 1px line on cells 2-4 only, inset 14px from top and bottom; in the 2×2 grid one inset vertical line between the columns (even cells) and one horizontal hairline between the rows (cells 3-4's top edge) — nothing before the first cell, after the last, clipped or doubled.
4. **Responsive** — ≥1024px: `repeat(4, 1fr)` one row; below: `repeat(2, 1fr)` 2×2; under 600px the type steps down (title 21→18px, note 14→13px). The old 767px override (bottom-border list) was removed with the rewrite.
5. Fonts, wording, colours (`--brand-blue-1-tint-2` band, white text) and the band's height feel unchanged; everything sizes off the existing tokens.

## Verification

- `tools/checks/round21_checks.py` gained a facts-band block, run on **all four service pages at 375 / 768 / 1024 / 1440**: one row of four equal cells at ≥1024, a 2×2 grid of equal cells below; **every heading and sub-line centred within its cell to ≤2px**; **no text box within 6px of a divider edge**; band content aligned with the page container. The suite's existing sweep covers **no horizontal overflow at 18 widths, 320-2560px**. **102/102 passed.**
- Gates re-run: **`npm test` 20/20 suites**, **`npm run smoke` 125/125**, **`python tools/checks/browser_checks.py` all passed** (prod :3000 + preview :3001). `test_round17`'s exact-facts-in-order check still passes — the markup and wording are untouched.
- Screenshots (git-ignored): `reports/round-21/facts-band-{maternity,gynae,paeds,ivf}-{320,375,768,1024,1440}.png` — identical band on all four pages at every width.
- Local DB after the runs: unchanged by this fix (CSS only); test-written page revisions restored; appointments/enquiries empty. Servers stopped, ports 3000/3001 freed.

## Files changed in this fix (all uncommitted)

- `frontend/public/css/speciality-v4.css` — the rewritten 12.4 key-facts block (+ the old 767px override removed)
- `tools/checks/round21_checks.py` — the facts-band geometry checks
- `reports/round-21.md`, `reports/round-21/facts-band-*.png` (images git-ignored)


---

# Round 21 — Fix: campaign carousel restored

Client instruction: bring back the auto-sliding "Ongoing Campaigns" carousel, with every slide in the NEW (Round 21) design. Same rules: read-only git (nothing committed), no secrets, no AI-assistant name.

## 1. Content (CMS, homeCampaigns)

- **Mother Care restored word for word from git HEAD** (the pre-Round-21 `homeSlides[0]`): eyebrow "Mother Care", title "Care for Mothers, at Every Stage", text "Support through pregnancy, childbirth and beyond.", the foetal-medicine cut-out image + alt, image on the right, button **"Explore Woman Care" → `/maternity-and-obstetrics`**. Nothing reworded.
- **Child Care stays exactly as Round 21 set it** ("Explore Paediatrics & Neonatology" → `/paediatrics-and-neonatology`).
- **Order as the old carousel** (checked against git HEAD): Mother Care first, Child Care second. The empty third slot is untouched.
- Synced into seed + local DB by the new idempotent `tools/round21/restore-campaign-slider.js` (local DB backed up first to `data/database.backup-round21camp-2026-12-07.json`; the script verifies the stored Mother Care copy has not drifted from the HEAD slide before touching it, and a second run changes nothing). `tools/round21/sync-content.js` was updated to the same state so the two scripts agree — each now reports "unchanged" after the other.
- Every campaign keeps its Active toggle at `/admin/settings`; only active campaigns render, and the section disappears when none is active.

## 2. Design

The whole section moved into one shared partial, `frontend/views/partials/home-campaigns.ejs` (index.ejs just includes it). The "Ongoing Campaigns" H2 stays fixed above the carousel; every slide is the Round 21 card exactly — rounded image one side, eyebrow / title / text / orange button the other, no heading dashes, shared tokens, no new colours. A small script measures both cards at the current width and locks each to the tallest, so nothing below the carousel jumps when slides change (re-measured on resize and after page load).

## 3. Behaviour

- Auto-advance every **6 s** with a **~700 ms** horizontal glide, wrapping last → first with the same glide (Bootstrap carousel, already loaded — no new libraries, no inline handlers, CSP-compliant; the 6 s window restarts after any manual change).
- **Controls centred below the card**: previous arrow, one dot per slide, next arrow, pause/play — the hero-control look (brand-blue outline circles, orange active dot), every one a real `<button>` with an aria-label at **44×44px**.
- **Pause** on mouse hover and on keyboard focus anywhere inside; resumes on leave/blur unless the user pressed pause. The pause button toggles `aria-pressed`, its label (Pause ↔ Play) and its icon.
- **Swipe** left/right on touch devices (Bootstrap pointer-swipe); **Left/Right arrow keys** when focus is inside the carousel.
- **`prefers-reduced-motion`**: no autoplay, no slide animation (`transition: none`), pause button hidden; prev/next/dots still change slides instantly.
- **One active campaign** → the card alone: no carousel, no controls, no script (the EJS partial branches; proved by rendering it with mock data in the tests).
- **Accessibility**: section `aria-roledescription="carousel"`, slides `role="group" aria-roledescription="slide" aria-label="1 of 2"`, the hidden slide is `inert` (kept in step on every change), live region `off` while auto-playing and `polite` whenever paused. One a11y defect caught by axe during the round (aria-selected on the dot buttons, not allowed on `role=button`) was fixed by switching the active dot to `aria-current`.

## 4. Responsive

≥1024px and 768–1023px: image beside text (the old single-column breakpoint at 991px moved to 767px, with the heading stepped to 28px on tablets so it fits). <768px: image on top at a fixed 16:10 ratio across the card, text and button below, controls under the text — the Mother Care cut-out scales into the fixed-aspect box (a flex-chain bug that cropped it on phones was caught in the screenshots and fixed). Checked at 320 / 360 / 375 / 390 / 412 / 430 / 568 / 640 / 667 / 740 / 768 / 820 / 834 / 844 / 1024 / 1280 / 1366 / 1440 / 1920 / 2560 px: no horizontal overflow (640 px reflows identically to 1280 px at 200% zoom), no clipped text or buttons, equal slide heights, controls never over the card text.

## 5. Performance

- Slide 1 loads normally (below the fold — no preload); slide 2's image is `loading="lazy"` and flipped eager only after `window.load`.
- Both campaign images gained AVIF + WebP twins (`tools/round21/make-campaign-images.js`: child-care 199 KiB JPEG → 69 KiB AVIF; foetal cut-out 269 KiB PNG → 19 KiB AVIF), served through a new `avifFor()` helper beside `webpFor()` in `backend/server.js`; explicit `width`/`height` on every slide image.
- Home, same machine, `npm run perf` (mobile gate): **95 / LCP 2.72 s / CLS 0.002 / 950 KiB** — vs the last run's 95 / 2.72 s / 973 KiB; the second slide added **zero** mobile cost (its image never loads before window-load, and the page actually weighs less because the active slide's AVIF replaced the old JPEG). Desktop one-off (`--preset=desktop`): **100 / LCP 0.6 s / CLS 0.003** — unchanged. CLS ≈ 0 on both. The known machine-bound LCP/score dips on the untouched pages (maternity 87, gynaecology 88, find-a-doctor 88) repeat exactly as documented since Round 16.

## 6. Decorative cross

The orange/blue cross by the campaigns section sat in the same right-edge strip as the floating WhatsApp and back-to-top buttons (fixed, right 15–20 px, 48 px wide), so scrolling could park it under them. It is now offset to `right: 96px` — past their strip with a 28 px gap at every scroll position — and below 992 px it was already hidden by the existing responsive.css rules (verified; a redundant hide I first added was removed). The floating buttons themselves are untouched. Checked at 375 / 768 / 1024 / 1440: hidden below 992, visible and never intersecting either button above.

## 7. Tests and results

- `tools/checks/round21_checks.py` gained a carousel block: auto-advance within 6 s; hover pauses (no advance in 6.7 s) and resumes on leave; live region off/polite; pause button toggles `aria-pressed` + label + icon; focus pauses; ArrowRight/ArrowLeft move slides; swipe in a real touch context; equal locked heights; controls below the card; 44×44 targets; inert bookkeeping; reduced-motion (no autoplay, no transition, hidden pause button, buttons still work); the 20-width overflow sweep; the cross-vs-floating-buttons geometry; screenshots of **both slides at 375 / 768 / 1024 / 1440** → `reports/round-21/campaigns-slide{1,2}-{w}.png`. **127/127.**
- `tests/test_round21.js`: two active slides, Mother Care word-for-word + order, Child Care kept, carousel ARIA, labelled controls, AVIF/WebP + width/height, slide-2 lazy flag, no `rel="noopener"` on internal buttons, single-active renders card-only (partial rendered with mock data), both sync scripts idempotent, 2-active-of-3 data state.
- `tests/test_seo.js` and `tools/checks/browser_checks.py` updated for the two-slide carousel.
- Gates: **`npm test` 20/20**, **`npm run smoke` 125/125**, **`browser_checks.py` all passed** (prod :3000 + preview :3001).
- Local DB after the runs: pre-carousel backup + the `homeCampaigns` change only; appointments/enquiries empty. Servers stopped, ports 3000/3001 freed. Nothing committed.

## Files changed in this fix (all uncommitted)

- `frontend/views/partials/home-campaigns.ejs` — new shared campaign section/carousel partial (card markup, controls, behaviour script)
- `frontend/views/index.ejs` — section replaced by the include
- `frontend/public/css/brand.css` — §10.1b carousel/controls/breakpoints + active-dot `aria-current` selector
- `frontend/public/css/style.css` — decorative cross offset clear of the floating buttons
- `backend/server.js` — `avifFor()` helper (mirrors `webpFor()`)
- `tools/round21/restore-campaign-slider.js` — new idempotent data sync (backup first); `tools/round21/sync-content.js` — constant brought to the same state
- `tools/round21/make-campaign-images.js` — new AVIF/WebP generator; `frontend/public/img/home-slide-child-care.{avif,webp}`, `frontend/public/upload/fileManager/banner/foetal-medicine-ban.{avif,webp}` — generated twins
- `data/database.json`, `data/database.seed.json` — `siteInfo.homeCampaigns` (two active, carousel order)
- `tests/test_round21.js`, `tests/test_seo.js`, `tools/checks/round21_checks.py`, `tools/checks/browser_checks.py` — the checks above
- `reports/round-21.md`, `reports/round-21/campaigns-slide*.png` (images git-ignored)


---

# Round 21 — Fix: Rainbow Bridge link, What's New spacing, em dashes

Same rules: read-only git (nothing committed), no secrets, no AI-assistant name.

## 1. Rainbow Bridge / "Explore" links — line and label side by side

The `.explore-link` pattern (an orange bar + label) positioned the bar absolutely under the text, so the hover growth (40%→60% on the Rainbow Bridge banner, 65→110px on cards) could run the bar over the label. Reworked as **one flex row** in `style.css` (the bar is now the `::before` flex item, `align-items: center`, fixed `column-gap: 16px`): flex layout makes overlap impossible — on hover the bar grows into the free space and always stops a full gap short of the label; when there is no free space it simply cannot grow. Applied to every user of the pattern: the Rainbow Bridge banner, the event-slide variant and the mobile override in `brand.css` (their old `padding-left: 82px` hack is now just `justify-content: flex-start` + a fixed-basis bar), and the What's New card "Explore" links. Each link stays one real `<a>` (global focus ring kept, growth also on `:focus-within`), now `min-height: 44px`, label on one line (`white-space: nowrap`). Verified at 320 / 375 / 768 / 1024 / 1440 / 2560: **gap ≥ 14px at rest and on hover on both link types, one-line label, 44px target, zero horizontal overflow** (36 geometry checks).

## 2. "What's New at Neotia Bhagirathi" spacing

The sub-line sat flush against the cards (measured 0px at every width). Fixed with the shared Round 21 tokens only: heading → sub-line `var(--space-gap)` (16px), sub-line → cards `var(--space-block)` (40px desktop / 32px tablet / 24px mobile — the same responsive values every section uses). Measured after: 16px + 40/32/24px at all six widths; the cards never touch the sub-line. The other homepage heading + sub-line sections were checked for the same problem: **Our Doctors** already spaces its head block with `var(--space-heading)` (24px to the carousel — its tight 4px heading→sub-line is the deliberate compact head with the "View all doctors" side link), and the Rainbow Bridge overlay is a banner, not a stacked section. No other section had the defect.

## 3. Em dashes removed from visible text

Searched both database JSONs (every string, recursively), all EJS views/partials, front-end JS strings, meta/SEO fields, JSON-LD sources, alt text, button labels and the lead/offline messages. Every replacement, word for word:

**Data (9 fields, via the new idempotent `tools/round21/fix-em-dashes.js` — local DB backed up to `data/database.backup-round21dash-2026-12-08.json` first; exact whole-string matching, so it refuses to overwrite anything the admin has edited; admin editing unchanged):**

| Where | Before → After |
|---|---|
| Gynaecology hero support line (`departments[].taglineSupport`) | "From a teenager's first period question to care after menopause **—** gynaecologists who listen first." → "…after menopause**:** gynaecologists who listen first." (dash introduced an explanation → colon) |
| Maternity hero support line | "Obstetricians, labour-room nurses and newborn specialists **—** with you from the first visit to the first weeks at home." → "…newborn specialists**,** with you from…" (aside → comma) |
| Homepage Woman & Child Care sub-heading (`pages[0].subheading`) | "Compassionate care at every stage**—**from pregnancy and childbirth to your child's growth." → "…at every stage**,** from pregnancy…" (aside → comma) |
| Blog 35 title/excerpt/content (draft post) | "Top 5 Child Hospitals in Kolkata **—** A Parent's Trusted Guide (2026)" → "…Kolkata **-** A Parent's…" (title separator → " - ") |
| Blog 38 title/excerpt/content (draft post) | "Best IVF Specialist in Kolkata **—** Fertility Care at Neotia Bhagirathi Hospital" → "…Kolkata **-** Fertility Care…" (title separator → " - ") |

**Views / JS (6 strings):**

| Where | Before → After |
|---|---|
| `/experience` page | "Every staff member**—**from doctors and nurses to patient care coordinators**—**is trained to treat young patients with tenderness, patience, and empathetic communication." → "Every staff member**,** from doctors and nurses to patient care coordinators**,** is trained…" (paired aside → commas) |
| Homepage hidden video heading (screen readers) | "Compassionate care at every stage **—** video" → "…at every stage **-** video" (label separator) |
| `paediatric-endocrinology/-ent/-neurology.ejs` (3 views; not routed — these URLs 301 to the speciality page — fixed anyway) | "…in children**—**from infancy to adolescence." / "…in children**—**from newborns to adolescents." (×2) → "…in children**,** from…" (aside → comma) |
| Offline lead message (`lead-client.js`) | "Please call 0771 6515000 **—** we have also kept your request and will keep retrying automatically." → "Please call 0771 6515000**.** **W**e have also kept…" (two sentences → full stop) |

**Left untouched, by design:** `departments[].contentArchive` (Round 4/5 provenance, never rendered — kept verbatim), `seoDescriptionDraftHi` draft fields (not rendered or referenced), `sharedBlocks.source` (internal provenance note), one orphaned i18n dictionary entry ("Patient testimonial — …": no source string renders it anywhere), and all code/HTML comments.

**En dashes used as sentence dashes (listed for your decision — not changed):**
- "Placeholder **–** content to be provided" (preview-mode placeholder flags, several views) and its i18n mirrors ("Upcoming event **–** details to be provided", "Detailed services **–** to be confirmed by the hospital" on six hidden departments' careFor lists)
- departments[8] (hidden Round-1 dept) content: "…successful painless deliveries at par with International Clinical norms to post-natal care **–** we take great pride…"
- departments[23/24/25] `content.lookAfter.heading`: "Here is what we do well **–** For Children / For Women"
- Blog 33 title: "Meet Cardiac Specialist Doctors **–** Trusted Paediatric & Foetal Cardiologist in New Town Kolkata"
- Number/time ranges ("Monday **–** Saturday", "11:00 AM **–** 2:00 PM", event date ranges) are proper en-dash ranges and stay.

**New test:** `test_round21.js` fetches 17 public pages (all main pages + `/experience` + a doctor page + the four Hindi service pages) and asserts the rendered output contains no `—` (nor `&mdash;` / `&#8212;`), with HTML comments stripped so code comments stay out of scope. The sync script's idempotence (second run byte-identical) is asserted too.

## 4. Gates and screenshots

- `tools/checks/round21_checks.py` **169/169** (the 43 new link-geometry / spacing checks above included).
- **`npm test` 20/20** (round21 now 110 checks incl. the em-dash sweep), **`npm run smoke` 125/125** (one transient failure while the preview server was booting on the same machine; clean on re-run), **`browser_checks.py` all passed** (prod :3000 + preview :3001).
- Screenshots (git-ignored) in `reports/round-21/`: `rb-link-rest-{375,768,1024,1440}.png`, `rb-link-hover-{…}.png` (orange line beside the label, clear gap, on hover too), `whats-new-{…}.png` (sub-line clear of the cards).
- Local DB after the runs: pre-fix backup + exactly the 9 dash fields; appointments/enquiries empty. Servers stopped, ports 3000/3001 freed. Nothing committed.

## Files changed in this fix (all uncommitted)

- `frontend/public/css/style.css` — `.explore-link` flex rework (base, banner variant, modern-card hover)
- `frontend/public/css/brand.css` — event/mobile explore-link overrides on flex; What's New spacing tokens
- `frontend/views/experience.ejs`, `frontend/views/index.ejs`, `frontend/views/paediatric-{endocrinology,ent,neurology}.ejs` — em-dash text fixes
- `frontend/public/js/lead-client.js` — offline message em dash
- `tools/round21/fix-em-dashes.js` — new idempotent data sync (backup first)
- `data/database.json`, `data/database.seed.json` — the 9 fields above
- `tests/test_round21.js`, `tools/checks/round21_checks.py` — the new checks
- `reports/round-21.md`, `reports/round-21/rb-link-*.png`, `whats-new-*.png` (images git-ignored)

## Fix: Events hidden, contact band spacing, hero pause removed (8 Dec 2026)

### 1. Events & Outreach hidden (commented out, nothing deleted)

Where it appeared, and what was done in each place (every block carries the marker
"ROUND-21 HIDDEN: Events & Outreach (restore by uncommenting)" at start and end):

- Header menu item, mobile list and desktop list: frontend/views/partials/header.ejs (2 places, EJS comments).
- Footer "Quick Links" entry: frontend/views/partials/footer.ejs (EJS comment).
- Homepage: the only homepage appearance was slides 2 and 3 of the Rainbow Bridge slider
  (event slides built from campaigns by eventSlides() in backend/server.js).
  The Rainbow Bridge banner itself is separate: it is slide 1 of that slider and is not
  events content, so it stays. Only the event slides are hidden: in index.ejs the
  evSlides assignment is commented behind the marker and replaced by an empty list,
  so the slider renders its built-in single-slide mode (no arrows, no dots, no gap).
- Sitemap: the "/events" entry in the urls array in backend/server.js, commented behind the marker.
- Search: the "Events & Outreach" page entry in backend/lib/search/index.js, commented
  behind the marker, so searching "events" no longer returns a link to the page.
- JSON-LD: the site emits none for events; nothing to do.
- No other internal links or buttons point to the events pages (grep across
  frontend/views and frontend/public/js; admin screens untouched). The i18n dictionary
  entry for the label stays; it is inert without the menu item.

The /events route and template keep working (HTTP 200) but the page now sends
<meta name="robots" content="noindex"> via res.locals.robots, set in the route behind
the same marker. Content data (campaigns) is untouched in data/database.json and
data/database.seed.json. No empty gap, orphan divider or doubled menu separator is
left anywhere the section was (nav and footer entries are plain list items).

Restore steps: search the project for "ROUND-21 HIDDEN: Events & Outreach" and
uncomment each block (header.ejs x2, footer.ejs, index.ejs, server.js x2,
backend/lib/search/index.js). In index.ejs also delete the added
"const evSlides = [];" line and in server.js the added res.locals.robots lines, as each
marker says. Then re-enable the commented checks in tools/checks/browser_checks.py and
the "events" hand case in tests/test_search_fuzzy.js, and restart the server.

### 2. Homepage contact-number band spacing

Cause: the band section (partials/contact-cards.ejs) carried the full .section-padding
(--space-section top and bottom) while the sections around it (Our Doctors, What's New,
and the About page blocks) already carry their own, so the visible gaps were doubled.

Fix in brand.css section 15, on the shared tokens only, no new numbers:
".contact-cards.section-padding { padding-bottom: 0; }" (the next section's token
padding is the gap everywhere) and "#home-page .contact-cards.section-padding
{ padding-top: 0; }" (Our Doctors already ends with the token). On About the section
above the band is flush-bottom, so there the band's own top padding stays and is the gap.

Measured gap above / below the cards (px, nearest content edge to the cards row):

| Width | Home before | Home after | About before | About after | Token |
|---|---|---|---|---|---|
| 375  | 112 / 112 | 56 / 56 | 56 / 112 | 56 / 56 | 56 |
| 768  | 144 / 144 | 72 / 72 | 72 / 144 | 72 / 72 | 72 |
| 1024 | 192 / 192 | 96 / 96 | 96 / 192 | 96 / 96 | 96 |
| 1440 | 192 / 192 | 96 / 96 | 96 / 192 | 96 / 96 | 96 |

Every after-gap equals the section token exactly (tolerance was +/- 2px).

### 3. Hero pause/play button removed

Removed cleanly from frontend/views/index.ejs: the button markup (with both icons), the
userPaused state, the click handler, and the placeBtn() code that lifted the button into
the first viewport (plus its resize listener). The style.css block for .banner-pauseplay
is removed too. Kept, and proven by checks: autoplay pauses on mouse hover and while
keyboard focus is inside the hero, resumes after both, reduced motion never starts the
slideshow at all, slides still auto-advance every 6 seconds, and no other hero control
changed. No existing test had asserted the button existed, so none needed flipping.

### 4. Tests and checks

- tests/test_round21.js: new block asserts no rendered public page (all pages, plus
  /experience, a doctor page and /search?q=events) links to /events or shows the menu
  label; /events stays 200 and carries noindex; the sitemap has no /events entry;
  Rainbow Bridge renders as a single slide with the banner kept; the hero has no
  pause button. Suite: 137 passed, 0 failed.
- tools/checks/round21_checks.py: contact-band gaps equal the token (+/- 2px) at
  375/768/1024/1440 on / and /about; hero has no pause button, still auto-advances,
  hover and focus pause it and it resumes after; plus all earlier checks including the
  320-2560px overflow sweeps. 183 passed, 0 failed.
- tools/checks/browser_checks.py: the Hindi nav check now asserts the hidden events
  item is absent; the preview multi-slide Rainbow Bridge behaviour block is commented
  behind the ROUND-21 HIDDEN marker (the slider is single-slide while events are
  hidden) with a single-slide check in its place. All passed.
- tests/test_search_fuzzy.js: the "events" hand case commented behind the marker.
- npm test: all 20 suites passed. Smoke: 125 passed, 0 failed.
- Screenshots in reports/round-21/: home-hero-, home-menu-, home-contact-band- at
  375, 768, 1024 and 1440px.
- data/database.json re-verified after npm test against the round21dash backup:
  exactly the 9 em-dash fields differ, appointments and enquiries empty.

Files changed: frontend/views/partials/header.ejs, frontend/views/partials/footer.ejs,
frontend/views/index.ejs, backend/server.js, backend/lib/search/index.js,
frontend/public/css/brand.css, frontend/public/css/style.css, tests/test_round21.js,
tests/test_search_fuzzy.js, tools/checks/round21_checks.py,
tools/checks/browser_checks.py. Nothing committed.

## Fix: floating buttons, campaign pause, doctor buttons, What's New overlap (8 Dec 2026)

### 1. Floating buttons

Back-to-top arrow removed completely: the button markup and its scroll/click script in
`partials/footer.ejs`, its inline styles in `partials/header.ejs`, the three brand.css rules
(shared z-index pair, mobile-bar position, `button.go-top`), and its name in the
`action-bar.js` layout skip-list. A sweep of frontend/ and backend/ finds no trace of it.
Only historical scripts from earlier rounds (`tools/round8`, `tools/round19`, `tools/round20`
extractors) still mention the class name, and they are not run against the site.

WhatsApp moved into the arrow's old corner. Size, colour, link (https://wa.me/919147246111)
and aria-label unchanged:

| Width | Before (right / bottom) | After (right / bottom) |
|---|---|---|
| desktop (769px and up) | 20 / 80 px | 24 / 24 px + env(safe-area-inset-bottom) |
| phones and tablets (768px and down) | 15 / 72 px above the bottom booking bar | 16 / 16 px above the bottom booking bar |

On 768px and down the site has a fixed Book / Callback bar along the bottom edge, so
"16px from the bottom" is measured from that bar: the arrow's old spot. The bar's
measured height already includes the iPhone home-bar inset (its own padding), so the
safe-area inset is not added twice there.

Collision check (320-2560px), what was found and how it was resolved:
- Cookie banner: the site has none (the only cookie is the lead-attribution cookie, which
  has no on-screen banner). Nothing to collide with.
- Footer last line: collided at 375px. At the very end of the page the button covered
  "Disclaimer" at the end of the first copyright line. Fixed by giving the copyright row
  72px bottom padding on 768px and down (button 48px max + its 16px offset + 8px gap), so
  the last line always ends above the button. Clear at every width tested.
- Booking form submit: on `/book-an-appointment` on short phones (measured at 375x700),
  the "Next" button sits under the bubble on first load (13x21px overlap). A fixed button
  covers whatever scrolls beneath it, so no static spot can avoid a full-width form button.
  Resolved in `action-bar.js`: while a visible form submit button is under the
  bubble (8px margin), the bubble fades out (`.is-yielding`: opacity 0, hidden, not
  clickable). It never moves, and it comes back as soon as the button has passed. A check
  steps through the page every 40px and proves it is hidden exactly when a submit is under
  it and visible otherwise. Speciality-page forms and every desktop width never collide.
- Decorative orange and blue cross: hidden below 992px (existing design), clear of the
  button from 992px up (checked at 1024 and 1440).

### 2. Campaign carousel pause button removed

Removed from `partials/home-campaigns.ejs`: the button, the `pauseBtn` / `userPaused` script,
and its aria and icon syncing. In brand.css the `.campaigns-controls .hero__pause` size rule is
gone. The shared `.hero__pause` style stays because the Rainbow Bridge slider still uses it.
Kept and checked: prev/next arrows and the two dots, centred (within 2px); pause on hover
and on keyboard focus, resume after; arrow keys; swipe; no autoplay under reduced motion
(where next still changes the slide instantly).

### 3. Doctor card buttons

Cause: the button row was a two-column grid (`1fr 1fr`) whose columns grew to fit the label
text, so on narrow cards the pair was wider than the card. At 1440px: 114 + 8 + 132 = 254px in
a 246px inner width, so "Quick Booking" ran 9px past the card edge.

Fix (brand.css, `.dc-card__actions`): a wrapping flex row, centred, 8px gap. Both
buttons share the row equally while they fit, with equal height and the same top.
When they don't fit, each wraps to its own full-width line, View Profile first. The
row sits at the card bottom (body is `flex: 1`), so it is at the same height on every card
in a grid row. The old phone-only "one column" rule is removed (the wrap now decides).
Measured: homepage cards keep one row at 320-1024px and stack at 1440 and 2560px (the cards
are 281px wide there); Find a Doctor cards keep one row at all four widths. Nothing
overflows the card at any width.

Where the card renders:
- Homepage, related doctors on doctor pages, `speciality-alt`: the shared
  `partials/doctor-card.ejs`, fixed by the CSS above.
- Find a Doctor: it had its own card, with "View Profile" as a small blue text link inside the
  body and "Quick Booking" as a full-width blue bar under the card. It now uses the same
  button row (`.dc-card__actions`, same classes), so it lines up identically. **Colour note
  for the client:** on this page Quick Booking was blue. It is now the orange button and View
  Profile the blue button, matching the colours the brief specifies and the homepage card.
  Labels, links and the Quick Booking aria-label are unchanged.
- Speciality (department) pages: their v4 template shows a compact doctor list (photo,
  name link, qualifications, OPD) without these buttons, so there was nothing to change.

### 4. What's New overlap

Cause: a decorative grey strip, `.whats-new::before` in style.css: absolutely
positioned, a fixed 100px tall, pinned to the bottom of a section that also had no bottom
padding (`section-padding--flush-bottom`). The strip started about 18px above the cards'
bottom edge, so the cards ran into the grey.

Fix: strip removed; the section gets its normal token padding (flush-bottom class dropped
in `index.ejs`). The section now fully contains its cards. Measured at 375 / 768 / 1024 / 1440:

| | 375 | 768 | 1024 | 1440 |
|---|---|---|---|---|
| Section token | 56 | 72 | 96 | 96 |
| Last content (View More) to next section, after | 56 | 72 | 96 | 96 |
| Card row bottom to next section, after | 138 | 154 | 178 | 178 |
| Card row bottom to next section, before (grey started 18px inside the cards) | 82 | 82 | 82 | 82 |

The "View More" button sits between the cards and the next section, so the token gap is
measured from it (the cards' bottom is one link height + its 24px margin further up).

Consequence: the gap from "View More" to the Rainbow Bridge banner grew from 40px (strip
+ the grey section's 40px top padding) to token + 40px (136px desktop, 96px on phones).
browser_checks' old "at most 110px" rule encoded the strip; it now checks the gap equals
the token plus that padding.

Every other homepage section was scanned for the same fault (any visible element below
its section's bottom edge, at 375 / 768 / 1024 / 1440, and 320-2560 in the probe): none found.

### 5. Tests and checks

- `tests/test_round21.js` (171 passed): campaign checks now require prev/next + 2 dots and
  no pause button (rendered page and the two-campaign mock); new checks: no back-to-top
  markup or script on any public page; WhatsApp link and label unchanged; Find a Doctor
  uses the shared button row; What's New section has no flush-bottom.
- `tools/checks/round21_checks.py` (206 passed): the campaign pause-button checks replaced
  by "no pause button / arrows and dots present / controls centred"; new: WhatsApp at
  375 (16/16 above the bar) and 1440 (24/24) within 2px, size/link/label; no back-to-top;
  WhatsApp clear of the footer last line and both booking forms' submit at 14 widths
  320-2560; the step-aside sweep; doctor buttons inside the card, one centred row with an
  8px gap or stacked, same top per card row, on / and /find-a-doctor at 375/768/1024/1440;
  What's New token gap at the four widths; no section run-over on the homepage; no
  horizontal overflow 320-2560 on /, /find-a-doctor, /contact, /about (plus the existing
  homepage sweeps).
- `tools/checks/browser_checks.py`: campaign control count 5 -> 4 (no pause); the Rainbow
  Bridge gap rule as above. All passed.
- npm test: all 20 suites passed. Smoke: 125 passed, 0 failed.
- Screenshots in `reports/round-21/` at 375 / 768 / 1024 / 1440: `floating-button-*`,
  `campaign-controls-*`, `doctor-cards-*` (homepage), `doctor-cards-find-a-doctor-*`,
  `whats-new-contained-*`.
- `data/database.json` re-verified after npm test: exactly the 9 em-dash fields differ from
  the round21dash backup; appointments and enquiries empty.
- Report housekeeping: earlier sections of this file had doubled apostrophes
  ("client''s") from an escaping slip when they were appended; all 48 corrected.

Files changed: frontend/views/partials/header.ejs, frontend/views/partials/footer.ejs,
frontend/views/partials/home-campaigns.ejs, frontend/views/find-a-doctor.ejs,
frontend/views/index.ejs, frontend/public/css/brand.css, frontend/public/css/style.css,
frontend/public/js/action-bar.js, tests/test_round21.js, tools/checks/round21_checks.py,
tools/checks/browser_checks.py, reports/round-21.md. Nothing committed.


## Fix: cross badge, WhatsApp green, Rainbow Bridge, mobile specialities, mobile hero gap

Date: 8 Dec 2026. Git read-only: nothing committed or pushed. No secrets touched. Contact details (`siteInfo`) unchanged.

### 1. Decorative cross is now a badge on the campaign image

- **What moved.** The orange/blue cross (`img/big-plus.png`) is no longer a free-floating `img.abs-1` under the campaigns. Each campaign slide now carries its own badge (`.campaign__badge`) inside a new `.campaign__figure` wrapper, so it moves with the active slide and the image.
- **Position.** It is anchored to the image's bottom-right corner, 80px in from the image's right edge. About a third of its height (measured 0.33) overlaps the image; the rest hangs below. The slide reserves that room, so the carousel never clips it.
- **Size.** 108 × 140px from 1200px up; 88 × 114px at 992–1199px. Hidden below 992px, where the stacked mobile card has no clean corner for it.
- **Behaviour.** `aria-hidden="true"`, `alt=""`, `pointer-events:none`, `z-index:0`. The text block and the controls sit above it.
- **Clearances.**
  - Its column never meets the fixed WhatsApp button's column (right 24px + 48px), so the two cannot touch at any scroll position. The tightest width is 1200px, with 12px clear.
  - It sits on the bellies and hands in Mother Care and on the father's shirt in Child Care: no faces.
- **Old element.** The old `abs-1` and its CSS are removed. The faint `abs-2` plus stays.
- **Carousel script.** The height equaliser now measures the card rather than the whole slide, because the slide includes the badge room.

### 2. WhatsApp button in WhatsApp green

- **Colours.** Background `#25D366` with a white glyph. Hover and keyboard focus `#1EBE5D`.
- **Focus ring.** 3px brand navy (`--brand-blue-2-tint-3`) with a 2px white gap, so it stays visible on white, on photos and on the blue footer.
- **Unchanged.** Position, size, link `https://wa.me/919147246111`, `aria-label="Chat on WhatsApp"` and the fade-out over form submit buttons.
- **Tokens.** New `--whatsapp-green` / `--whatsapp-green-hover` in `brand-tokens.css`.
- **Colour note for the client.** This is the only non-Neotia colour on the site: it is WhatsApp's own brand colour, used only on that button.
- **Contrast note for the client.** WhatsApp's own white-on-green pairing measures about 2:1. That is WhatsApp's standard look, and the glyph is a recognisable logo rather than text. The button's accessible name comes from its `aria-label`.

### 3. Rainbow Bridge card

- **Structure.** The photo is now the card's background (`object-fit: cover`) and the text sits in normal flow. The card therefore grows with its text instead of the text overflowing a fixed-ratio image.
- **Desktop (992px up).**
  - Blue text half on Blue2, with even 56px padding on all sides and the text vertically centred.
  - The "hard cut" is replaced by a soft gradient (solid Blue2 to 48%, fading to clear by 74%) that covers the composite's own blue panel and the arc where the photos begin.
  - Spacing uses the tokens: heading → subtitle 8px (`--space-gap / 2`), subtitle → paragraph `--space-heading`, paragraph → link `--space-gap`.
  - One card height at every desktop width: 412px.
  - Hover zoom 1.03 only under `(hover: hover)` and `prefers-reduced-motion: no-preference`.
  - The yellow subtitle (`#FFCB0B`) on Blue2 measures 5.43:1. On the old Blue1 panel it was 4.15:1, below AA, so this also fixes an existing contrast miss.
- **Phones and tablets (up to 991px).**
  - A new crop of the photo half is the card background, with the focal point at the top right where the faces are.
  - Overlay: Blue1 at 75% at the top, deepening to Blue2 tint 3 at 85–90% from where the text starts.
  - Padding uses `--space-block`. The link row stays a 44px target.
  - **Decision:** this stacked treatment runs up to 991px, not just below 768px. At 768–991px the desktop 50/50 split would leave about 236px for the text.
- **Images.** `tools/round21/make-rainbow-images.js` (new, sharp) writes:
  - `rainbow-bridge-1039.avif`: the desktop composite. `landing.webp` stays as the WebP fallback.
  - `rainbow-bridge-m-360` / `-m-479` in `.avif` + `.webp`: the mobile crop.
  - They are served through one art-directed `<picture>` with `srcset`, `loading="lazy"` and width/height set. There is no CLS: the image is absolutely positioned inside a card whose height comes from its text.
- **Image quality.** No higher-resolution original exists (only the 1039 × 241 composite), so the photo is upscaled on large screens. A larger original from the client would sharpen it.
- **Contrast, measured on pixels.** The text is hidden, the area behind it is captured, and the brightest pixel is the worst case:

  | Width | White | Yellow subtitle |
  |---|---|---|
  | 375 | 8.60 | 5.65 |
  | 768 | 8.55 | 5.62 |
  | 1024 / 1440 / 1920 | 8.26 | 5.43 |

- **Wording.** No wording changed.

### 4. Homepage speciality cards

Scoped to the homepage section, so `/specialities` and desktop (1024px up) are unchanged. Woman Care holds Gynaecology, Maternity & Obstetrics and IVF & Reproductive Medicine; Child Care holds Paediatrics & Neonatology.

- **Phones (below 768px).**
  - One horizontal swipe row with scroll-snap and a 16px gap. Cards are about 80% of the screen (capped at the row width minus 40px, so the next card always peeks inside the 540px container at 576–767px).
  - No visible scrollbar. Equal heights.
  - Dot indicators follow the scroll, with the last dot active at the end of the row. They are decorative (`aria-hidden`), because every card is itself a link.
  - A row with a single card (Child Care) gets no dots.
  - Script: new `js/home-specialities.js`, loaded on the homepage only.
- **Whole-card link.**
  - Each card is one link (≥44px) with a press state: scale 0.97 plus the orange hover treatment. No scale under reduced motion. The press scale sits on the link because the card runs the fade-in animation.
  - Keyboard focus shows a 3px ring and scrolls the card fully into view inside the row.
- **Decorative lines.** The orange and blue lines are re-anchored to each card's own border box, replacing the old 101.3% / −2px offsets that overshot it.
- **Tablet (768–1023px).**
  - 2-column grid with a 24px gap. Woman Care has 3 cards, so the third is centred under the first two.
  - **Existing bug fixed:** at 768–991px each icon was offset by the desktop centring and hung off its circle. It is now centred at the desktop 0.6 ratio.
  - Type is 16/13px, as on phones; the old 2-up sizes were 13/10px.

### 5. Mobile hero → campaigns gap

- **The navy strip.** It was the hero section's own background (`--brand-blue-2-tint-3`) showing through the old `.banner-sec { padding-bottom: 40px }` (style.css, ≤991px) under the image. The images already fill the hero, so that padding is removed below 992px.
- **The white gap.** On phones the campaigns section now opens with a 28px top padding instead of the full 56px section token.
- **Desktop.** Untouched.

Measured from the bottom of the hero image to the "Ongoing Campaigns" heading:

| Width | Before | After |
|---|---|---|
| 360 | 96px (40 navy + 56 white) | 28px (no navy) |
| 375 | 96px (40 navy + 56 white) | 28px |
| 390 | 96px (40 navy + 56 white) | 28px |
| 412 | 96px (40 navy + 56 white) | 28px |
| 768 (tablet) | 112px (40 navy + 72) | 72px (no navy; section token kept) |
| 1024 / 1440 | 96px, hero 800px | 96px, hero 800px (unchanged) |

### Tests and checks

| Gate | Result |
|---|---|
| `npm test` | all 20 suites passed; `test_round21.js` now 180 checks (+9: badge markup, `abs-1` gone, WhatsApp tokens/link, RB picture + images served + wording, swipe script homepage-only, four card links) |
| `tools/checks/round21_checks.py` | 289 passed, 0 failed |
| `tools/smoke.js` | 127 passed, 0 failed |
| `tools/checks/browser_checks.py` (preview on 3001) | all passed |

`round21_checks.py` changes:
- The old `img.abs-1` cross check is replaced by per-slide badge checks:
  - At 992, 1024, 1200, 1440, 1920 and 2560: the badge overlaps its image by 25–40%, sits on the image, stays inside the slide, is clear of the text, the controls and the WhatsApp column, is decorative and sits behind the text.
  - It is 100–140px tall from 1200px up and scaled down below.
  - It is hidden at 375, 768 and 991.
- WhatsApp is `rgb(37, 211, 102)` with a white glyph, `#1EBE5D` on hover and keyboard focus, with a 3px ring.
- Rainbow Bridge:
  - desktop padding 48–56 on all sides, centred, one height at every desktop width;
  - mobile photo background + overlay;
  - measured AA contrast at 375, 768, 1024, 1440 and 1920;
  - hover zoom present, and none under reduced motion.
- Speciality cards:
  - swipe row with no overlap, snap, 16px gap, hidden scrollbar, dots and keyboard scroll-into-view at 360, 375, 390, 412, 480, 600 and 767;
  - 2×2 grid at 768, 900 and 1023;
  - desktop unchanged at 1024 and 1440.
- Hero gap is 24–32px with no navy strip at 320–767, 72px at 768, and unchanged on desktop.
- No horizontal overflow at 19 widths from 320 to 2560.

`browser_checks.py`: the "adjacent sections ≥ 36px" spacing rule now exempts the hero → campaigns pair on phones only, and asserts the brief's 24–32px target for it instead.

Other notes:
- `npm run check:assets` reports two hero JPEGs as missing. Both exist and return 200; the checker does not strip the `?v=` cache-busting query. This is a pre-existing false positive, unrelated to this fix.
- Data: the test suites' records were removed afterwards. Appointments 0, enquiries 0. The database matches the backup except the 9 known em-dash fixes.

Screenshots in `reports/round-21/` at 375 / 768 / 1024 / 1440:

| Fix | Files |
|---|---|
| Cross badge | `fix-cross-badge-*.png` (plus `campaigns-slide1-*` / `campaigns-slide2-*` for both slides) |
| WhatsApp green | `fix-whatsapp-green-*.png` |
| Rainbow Bridge | `fix-rainbow-bridge-*.png` (plus `rb-link-rest-*` / `rb-link-hover-*`) |
| Speciality cards | `fix-specialities-*.png` |
| Hero gap | `fix-hero-gap-*.png` |

### Files changed

- `frontend/views/partials/home-campaigns.ejs`: badge inside each slide (`.campaign__figure`); the equaliser measures the card.
- `frontend/views/index.ejs`: `abs-1` removed; Rainbow Bridge `<picture>`; `home-specialities.js` loaded; stale pause-button note removed from the hero comment.
- `frontend/views/partials/header.ejs`: WhatsApp colours and hover/focus.
- `frontend/public/css/brand-tokens.css`: `--whatsapp-green`, `--whatsapp-green-hover`.
- `frontend/public/css/brand.css`: badge, WhatsApp focus ring, hero padding and campaigns top padding on phones, Rainbow Bridge card, homepage speciality row and grid.
- `frontend/public/css/style.css`, `frontend/public/css/responsive.css`: old `abs-1` rules removed.
- `frontend/public/js/home-specialities.js` (new): dots and keyboard scroll-into-view.
- `frontend/public/img/rainbow-bridge-1039.avif`, `rainbow-bridge-m-360.{avif,webp}`, `rainbow-bridge-m-479.{avif,webp}` (new).
- `tools/round21/make-rainbow-images.js` (new).
- `tests/test_round21.js`, `tools/checks/round21_checks.py`, `tools/checks/browser_checks.py`.
- `reports/round-21.md` (this section) and the screenshots in `reports/round-21/`.

Servers stopped. Nothing committed.


## Fix: footer links left-aligned, mobile hero order

Date: 8 Dec 2026. Git read-only: nothing committed or pushed. No secrets touched. Contact details (`siteInfo`) unchanged. No wording, links or order changed.

### 1. Footer: everything left-aligned

**Cause.** An old block in `responsive.css` centred the footer's logo, text lines, links and social icons below 768px. The column headings are now `h2.footer-title`, not the `h5` that block also centred, so they stayed left. Result: every link list sat centred under a left-aligned heading. From 768px up the footer was already left-aligned.

**Fix** (`brand.css`, new "Footer alignment" block, all widths):
- Every footer column now starts on its column's left edge: logo, hospital name, address, phone/email lines, social icons, and the Specialities, Doctors and Quick Links lists.
- Measured: each link and line starts within 0px of its heading's left edge at 375, 768, 1024 and 1440.
- The logo keeps its existing brand-manual clear-space inset (`max(0, 20px - gutter/2)`, 8px on phones).
- **Left centred on purpose:** the copyright line ("© Neotia Bhagirathi … Disclaimer | Privacy & Policies"), and only from 992px up, where it closes the page as a full-width line. Below 992px it is left-aligned like the rest.
- **Phones (below 768px):** each link-list row is now a 44px tap target at one even 44px pitch (before: 20px rows at a 30px pitch). The lock icon in "Staff / Admin Portal" keeps its space before the text.

### 2. Speciality hero: image before the form on phones

**Pages.** All four speciality pages come from one shared template (`partials/speciality/v4/hero.ejs` + `speciality-v4.css`), so one rule covers Maternity & Obstetrics, Gynaecology, Paediatrics & Neonatology and IVF & Reproductive Medicine.

**New order below 992px:** breadcrumb → H1 → hero image → "Book an appointment" form → "Prefer to talk…" line → chips row.

**Approach: a CSS reorder, with the DOM order unchanged.**
- The content column's wrapper (a plain `div` with no role) uses `display: contents`, so the breadcrumb, H1, form card, call line and image share one grid. `grid-template-areas` then places the image after the H1.
- **Why the DOM was not changed:**
  - The image is not interactive, so the tab order is unchanged: breadcrumb links, then the form's fields, then the call links.
  - A screen reader still meets the form right after the H1. The image's alt text follows the form, which does not change the page's meaning.
  - Moving the image earlier in the DOM would have needed CSS to undo it on desktop for no accessibility gain.
- Checked: nothing in the image is focusable, and the first focusable element after the breadcrumb is in the form, at every phone width.

**Image on phones.**
- The image keeps its 620:538 frame, capped at 300px tall (346 × 300px).
- At 375px the form's first field is at y = 656–702, visible on load above the bottom bar. Before, it was at 324 and the image sat at 641–946.
- The white cross badge stays inside the screen (right edge 372 of 375) and ends 20px above the form.
- The H1 → image gap is the H1's own margin. A breadcrumb → H1 margin that collapsed before (and no longer does inside a grid) is compensated, so the H1 sits exactly where it did.

**Desktop.** Unchanged at 992px and up. A before/after comparison of every hero element at 992 and 1440 on all four pages is identical.
- Note: at 992–1015px the hero was already a single stacked column, because the two-column grid needs 960px of content width. It keeps its old form-then-image order there, since the brief keeps ≥992px unchanged.

**Performance (the image is the LCP on phones).**
- New `tools/round21/make-speciality-hero-images.js` (sharp) writes:
  - an AVIF twin at native size for each hero image;
  - a 360w AVIF + WebP pair where the image is wider than 400px (Maternity, Paediatrics).
- New `heroSrcset()` in `backend/server.js` lists only files that exist.
- The hero `<picture>` serves AVIF then WebP `srcset`s with `sizes` matched to the layout (phones ≤346px wide, desktop ≤488px).
- The `<img>` keeps `width`/`height`, `fetchpriority="high"` and is never lazy-loaded.
- The page preloads the same AVIF `srcset`, type-gated (`type="image/avif"`), so each browser fetches exactly one file. Verified: one hero request per page at 375px @1x (360w AVIF), 375px @3x (full AVIF) and 1440px. AVIF is 22 KB against the old 40 KB WebP for Maternity.
- A browser without AVIF skips the preload and loads the WebP through the `<picture>`.
- IVF & Reproductive Medicine has no photo (brand-colour panel), so it has no image preload.

**LCP and CLS, `/maternity-and-obstetrics`, mobile.** Lighthouse mobile (simulated slow 4G, Moto G Power), median of 3 runs:

| | LCP | CLS | Performance | LCP element |
|---|---|---|---|---|
| Before | 3.94 s | 0.002 | 74 (runs: 74 / 86 / 87) | hero `<img>` (`maternity-hero.webp`, below the form at y 641) |
| After | 3.77 s | 0.002 | 88 (runs: 88 / 88 / 88) | hero `<img>` (`maternity-hero.avif`, above the form) |

- **Not fixed here, for the client:** LCP is still above 2.5s. Lighthouse's breakdown shows the image itself is fast (load delay about 20ms, download about 40ms). The remaining time is the throttled page waiting on its 10 render-blocking stylesheets (first contentful paint is already 1.8s). Cutting that means critical-CSS work across the site, outside this fix.

### Tests and checks

| Gate | Result |
|---|---|
| `npm test` | all 20 suites passed; `test_round21.js` now 192 checks (+12) |
| `tools/checks/round21_checks.py` | 400 passed, 0 failed (+111) |
| `tools/smoke.js` | 127 passed, 0 failed |
| `tools/checks/browser_checks.py` (preview on 3001) | all passed |

New in `test_round21.js`:
- The hero `<picture>` has AVIF + WebP `srcset`s with `sizes`, and the `<img>` is eager with `fetchpriority="high"` and width/height.
- The preload is the same AVIF `srcset` and `sizes`, and there is only one.
- IVF has no image preload.
- The hero DOM order is kept.
- Footer Quick Links wording/links/order and the column headings are unchanged.

New in `round21_checks.py`:
- **Footer**, on /, /about and /gynaecology:
  - every link and line starts on its heading's left edge (±2px) at 375, 768, 1024 and 1440;
  - nothing in the footer is centred;
  - the copyright is centred only at 1024 and 1440;
  - link rows are ≥44px at one even pitch at 375.
- **Hero**, on all four pages at 360, 375, 390, 412 and 768:
  - H1 above the image, image top above the form top, form above the call line, form above the chips row;
  - image 260–320px tall;
  - badge inside the screen and above the form;
  - focus order unchanged;
  - LCP image eager, high priority, sized, served as AVIF.
- **Desktop**: at 992 and 1440, the image and form positions equal the pre-change baseline on all four pages.
- **Overflow**: none from 320 to 2560 on the four speciality pages and /about. The existing 18-width sweep of home + the four pages also passed.
- The IVF page has no chips row (fewer than three jump links), so its order check stops at the call line.

Data: the test suites' records were removed afterwards. Appointments 0, enquiries 0. The database matches the backup except the 9 known em-dash fixes.

Screenshots in `reports/round-21/` at 375 / 768 / 1440:
- `fix-footer-*.png`;
- `fix-hero-order-maternity-and-obstetrics-*.png`, `fix-hero-order-gynaecology-*.png`, `fix-hero-order-paediatrics-and-neonatology-*.png`, `fix-hero-order-ivf-and-reproductive-medicine-*.png`.

### Files changed

- `frontend/public/css/brand.css`: footer alignment block.
- `frontend/public/css/speciality-v4.css`: phone/tablet hero order, image cap.
- `frontend/views/partials/speciality/v4/hero.ejs`: AVIF/WebP `srcset`s + `sizes`.
- `frontend/views/speciality.ejs`: type-gated AVIF `srcset` preload.
- `backend/server.js`: `heroSrcset()` helper, exposed to the views.
- `tools/round21/make-speciality-hero-images.js` (new).
- New images:
  - `frontend/public/img/maternity-hero.avif`, `maternity-hero-360.{avif,webp}`;
  - `frontend/public/upload/fileManager/banner/paediatric-medicine-ban.avif`, `paediatric-medicine-ban-360.{avif,webp}`;
  - `frontend/public/upload/fileManager/test2/Splbanner9-img.avif`.
- `tests/test_round21.js`, `tools/checks/round21_checks.py`.
- `reports/round-21.md` (this section) and the screenshots in `reports/round-21/`.

Servers stopped. Nothing committed.


## Awards: brand-level awards added

Date: 8 Dec 2026. Git read-only: nothing committed or pushed. No secrets touched. Raipur contact details (`siteInfo`) unchanged.

### Source

- **Page:** https://neotiahospital.com/awards (the client's group website).
- **How it was read:** downloaded with a plain HTTP request (200, 203 KB, UTF-8) to `import/awards/neotia-awards.html` (git-ignored).
- **Wording:** every word on the cards is taken from that file. A test checks the card phrases against it word for word whenever the file is present.

The three source paragraphs used, exactly as the page writes them:

> Bhagirathi Neotia Woman and Child Care Centre is recognized as Times Brand Icon 2021 for leading women & children Healthcare in the eastern region.

> Bhagirathi Neotia Woman and Child Care Centre conferred as the Top Rated Healthcare Destination in Eastern India for women & children by The Times Health Survey 2022 amongst Kolkata Single Speciality & East Single Speciality Hospitals.

> Bhagirathi Neotia Woman and Child Care Centre is honoured JOYEE 2023 for its caregiving excellence by Confederation of Indian Industries (CII) and Indian Women Network for their exceptional and extraordinary contribution to the society at the 4th CII Recognition of Excellence in Caregivers on the back of the 7th CII Nursing Conclave held by the CII Eastern Region and Indian Women Network in Kolkata.

None of the three names a unit (New Town, Rawdon Street, Guwahati), a person or the Ambuja Neotia Group.

### What the cards show (in this order)

| # | Heading (award name) | Line under it | Awarding body · year |
|---|---|---|---|
| 1 | Times Brand Icon | for leading women & children Healthcare in the eastern region | 2021 |
| 2 | Top Rated Healthcare Destination in Eastern India for women & children | (none) | The Times Health Survey · 2022 |
| 3 | JOYEE 2023 | 4th CII Recognition of Excellence in Caregivers | Confederation of Indian Industries (CII) and Indian Women Network · 2023 |

### Differences between the brief and the source (the page's wording is used)

1. **"&" instead of "and".** The page writes "women & children" in awards 1 and 2. The brief wrote "women and children" and "women and children's".
2. **Award 1's capital H.** The page writes "Healthcare" with a capital H.
3. **Award 1 has no separate awarding body.** "Times" is part of the award's name, and the page names nobody else. The card therefore shows the year only.
   - Strictly, the brief's own rule ("leave out any award with no awarding body") would exclude it. It is kept because the brief names it as one of the three.
   - **For the client:** confirm the awarding body, or drop the award.
4. **CII's name in award 3.** The page writes "Confederation of Indian Industries (CII)"; the brief wrote "Industry".
   - The same page writes "Confederation of Indian Industry (CII)" for the 2025 award, and "Industry" is CII's registered name.
   - **For the client:** confirm which spelling to show. It is one edit in `/admin/awards`.
5. **Award 3's title is split.** The brief's single line "JOYEE 2023: 4th CII Recognition of Excellence in Caregivers" becomes the award name "JOYEE 2023" plus the line under it, with no colon added. The page itself puts the two parts in different places in the sentence.
6. **Award 2's closing qualifier is left out.** The page ends award 2 with "amongst Kolkata Single Speciality & East Single Speciality Hospitals".
   - It names a city, and the brief's version leaves it out.
   - Note that the qualifier limits the scope of the claim (the hospital category it was rated in).
   - **For the client:** confirm the shorter wording is acceptable.
7. **Hospital name.** The page writes the hospital name as "Bhagirathi Neotia". The cards carry no hospital name at all; the section's intro line uses "Neotia Bhagirathi", as the rest of the site does.
8. **Heading.** The heading stays "Awards", per this brief (the earlier fragment's "Awards and recognition" was superseded).

**Left out, by the brief's rules:**
- **Names a unit:**
  - FICCI 2026;
  - Times Now Leaders of Excellence 2026;
  - both ICC National Healthcare Excellence Awards;
  - the NICU / Maternity Hospital of the Year awards 2026;
  - Ankuram 2026 (Guwahati);
  - IGBC Gold (both entries);
  - Indian Social Impact Awards 2025;
  - ET Now 2025;
  - FE Healthcare 2025;
  - Joyee 2024 and Joyee 2025 (Rawdon Street and New Town).
- **Names Ambuja Neotia Healthcare Venture Limited or the Ambuja Neotia Group:**
  - both EIILM awards;
  - ET Healthcare Awards 2026;
  - Global CSR & ESG Awards 2026;
  - ISO/IEC 27001;
  - MAA 2024.
- **Names a person:** Mr. Parthiv Neotia, Mr. Ramesh Kumar Dixit, Mr. Santanu Adak.
- **No year:**
  - the Rotary Club of Calcutta "Neonatal Child Care" recognition;
  - "Best IT Enabled Hospitals in Eastern India" (which also has no awarding body);
  - the heading "Recognition of Excellence for Caregivers by Confederation of Indian Industries (CII)".

### Where the awards appear

**Filled: the homepage "Awards" section only,** directly below the Rainbow Bridge banner, through its existing `awards[]` data.

Searched for any other awards or recognition section or placeholder:
- every view and partial in `frontend/views` and `crm/views`;
- `pages[]` (CMS page HTML), `departments[]` and `siteInfo` in both database files;
- the About page.

No other brand-level awards section exists, so none was created.
- The doctor profile's "Awards & Accolades" is each doctor's own list (`doctors[].awards`, a person's awards), so it was left alone.
- That profile's placeholder branch sits inside `if (showAwards)` and can never render.

The heading "Awards" keeps its element, style and position. The intro line under it is "Recognition earned by Neotia Bhagirathi Woman and Child Care Centre", laid out exactly like "Our Doctors" (heading, 4px gap, one line). There is no "Raipur", unit, city or person inside the section.

### Placeholders removed

- **Homepage awards.** The two dashed "Placeholder – content to be provided" / "Award title – to be provided" cards came from `awardsForDisplay()` in preview mode (Vercel always runs preview). That fallback is gone. The section shows the active awards, or does not render at all when none is active, in every mode.
- **`/events` in preview.** It showed two labelled placeholder events. Preview now shows the page's own empty state, as production already did. (The page is still unlinked and `noindex`.)
- **Checked by crawl:** every sitemap page plus the main pages, in both production and preview mode. No "Placeholder" or "to be provided" text renders anywhere.
  - The only match is the CSS rule `input::placeholder` in a `<style>` block, which is not visible text.
  - Two dormant fallbacks remain in code but cannot render today:
    - the Rainbow Bridge event slides (hidden since Round 21);
    - the preview hero-campaign fallback, which only runs if no campaign is active and carries no "Placeholder" label.

### Card design and layout

**Cards** (`brand.css` "Awards section"; brand tokens only, Zen Maru Gothic from the site font):
- **Surface:** the doctor cards' style: white, a solid 1px border (`--grey-100`), the card radius (`--radius-card`, 16px) and the card shadow.
- **Hover:** the same 3px lift with the hover shadow; no motion under `prefers-reduced-motion`.
- **Content, top to bottom:**
  1. the existing orange Font Awesome award icon;
  2. the award name as an `h3` in Blue 2;
  3. the line under it;
  4. the awarding body · year, in smaller grey text, pinned to the card bottom.
- **No images:** no logos or downloaded images.
- **Equal heights:** every card in the section is the same height at every width (grid rows of equal height; stretched flex items on phones).

**Layout:**

| Width | Layout |
|---|---|
| 1024px and up | One centred row of 3 (a six-track grid with each card two tracks wide, so a short last row would also centre). No dots, arrows or carousel. |
| 768-1023px | 2 + 1, with the last card centred at the same width as the others. No carousel. |
| Below 768px | **A horizontal swipe row (not 1 column)**, identical to the homepage speciality cards: cards at min(80% of the screen, row minus 40px), scroll-snap, 16px gap, three dots below that follow the swipe (the same `js/home-specialities.js`). |

The old owl carousel (autoplay, dots, 1-2 items) is removed from the markup, the script and the CSS.

**Spacing:**
- **Above:** Rainbow Bridge's grey band ends with its own padding, then the white Awards section opens with the section token (96px on desktop). This is the same rhythm as every grey-to-white change on the homepage (for example "Why choose" into "Our Doctors"), with no extra margins.
- **Below:** the white footer follows directly and opens with its own 60px, so the section now closes with the shorter block gap, `max(40px, var(--space-block))`. This is the same treatment Rainbow Bridge already uses at its top. The white run from the cards to the footer content is 100px at every width; without it, it was 156px on desktop (two paddings stacked).
- **Overflow:** none on the homepage at 16 widths from 320 to 2560px.

### CMS

- **Data:** `awards[]` in both data files holds `id`, `name`, `detail`, `body`, `year`, `icon` (award / trophy / medal / star / certificate) and `active`. Array order is display order.
- **Admin screen:** new `/admin/awards`, with an "Awards" item in the admin menu after Campaigns & Events. It can:
  - list the awards with their status;
  - add and edit;
  - show / hide with one click;
  - move up / down;
  - delete.
- **Hidden automatically:** the section disappears when no award is active.
- **Preview:** admin writes are refused, as for every admin form.
- **Tested end to end** on the local server with a one-off script (13/13): login required; add an award (appears last, with its icon); move it up; edit it with an invalid icon (falls back to the award icon); hide and show; delete; hide all three (section gone); show all three again. The local database was then restored from its pre-test copy, so the admin test left nothing behind.

**Data sync:** `tools/round21/sync-awards.js`.
- It backs up the local DB first, to `data/database.backup-round21awards-2026-12-08.json` (git-ignored).
- It writes the three awards only when `awards[]` is empty.
- It does nothing when they are already there.
- It refuses to overwrite any other content, so a later admin edit is never lost.
- Run twice: the second run changed nothing. Only `awards` differs in either file.

### Tests and checks

| Gate | Result |
|---|---|
| `npm test` | all 20 suites passed; `test_round21.js` 216 checks (+24) |
| `tools/checks/round21_checks.py` | 463 passed, 0 failed (+63) |
| `tools/smoke.js` | 127 passed, 0 failed |
| `tools/checks/browser_checks.py` (preview on 3001) | all passed |

New in `test_round21.js`:
- On `/` and `/?lang=hi`: exactly the three awards, with the source wording, in the order Times Brand Icon, Times Health Survey, JOYEE 2023.
- The heading, the intro line, the icon on every card, and no carousel.
- No "Raipur", unit, city or placeholder inside the section.
- Every card phrase is on the downloaded source page.
- The seed holds the three with every field.
- No awards section on any other page.
- No "Placeholder" / "to be provided" text on any of the 62 crawled pages.
- `sync-awards.js` is idempotent.

New in `round21_checks.py`:
- **At 1440, 1280 and 1024:** 3 across in one row, centred, no dots.
- **At 1023, 900 and 768:** 2 + 1 with the last card centred.
- **At 767, 412, 390, 375, 360 and 320:** a swipe row with about 80% cards, scroll-snap, a 16px gap and 3 dots. Swiping to the end activates the last dot.
- **At every width:**
  - equal card heights;
  - no carousel controls;
  - directly below Rainbow Bridge, with only the two section paddings above;
  - one gap down to the footer;
  - no overflow.
- **Card surface:** solid 1px border, radius and shadow equal to the doctor cards; hover lifts 3px.
- **Overflow sweep:** none from 320 to 2560.

Updated for the new behaviour:
- `test_seo.js`: the awards section renders exactly when an award is active.
- `browser_checks.py`: preview shows the three awards and no placeholders; `/events` in preview shows its empty state; production shows the three awards with no carousel controls.

**Data:** the test suites' records were removed afterwards. Appointments 0, enquiries 0. Against the earlier backup, the database differs only by the 9 known em-dash fixes and the 3 new awards. The local `awards[]` is identical to the seed.

`npm test` prints "Failures (61)" from the fuzzy-search accuracy report. That is its usual informational list (1,507 cases, all targets met), not a failure.

Screenshots: `reports/round-21/awards-375.png`, `awards-768.png`, `awards-1024.png`, `awards-1440.png`. Each shows the end of Rainbow Bridge, the section, and the top of the footer.

### Files changed

- `backend/database.js`: awards fields and methods (save, show/hide, move, delete; allowed icons).
- `backend/server.js`:
  - `awardsForDisplay()` returns active awards only, with no placeholders;
  - `/events` has no preview placeholders;
  - new `/admin/awards` routes.
- `frontend/views/index.ejs`: Awards section markup (heading + intro line, card list, no carousel).
- `frontend/views/admin/awards.ejs`, `frontend/views/admin/award-form.ejs` (new); `frontend/views/admin/layout.ejs` (menu item).
- `frontend/public/css/brand.css`:
  - the Awards section block;
  - the old awards carousel and placeholder rules removed.
- `frontend/public/js/round2.js`: the awards owl carousel init removed.
- `frontend/public/js/home-specialities.js`: the swipe-row dots also serve the awards row.
- `tools/round21/sync-awards.js` (new).
- Data:
  - `data/database.seed.json` (`awards[]`);
  - `data/database.json` (local, git-ignored);
  - the backup above.
- `tests/test_round21.js`, `tests/test_seo.js`, `tools/checks/round21_checks.py`, `tools/checks/browser_checks.py`.
- The project instructions file: the awards note now points to `/admin/awards` and the sync script.
- `reports/round-21.md` (this section) and `reports/round-21/awards-*.png`.
- Source copy: `import/awards/neotia-awards.html` (git-ignored).

Servers stopped. Nothing committed.

## Award images and IVF hero image

### 1. Award images

**Where the images came from, and why each was used or not.** I only matched an image to an award on clear evidence: a file name, alt text or caption, or text visible in the image. Nothing was guessed.

| Source | Visible evidence | Decision |
|---|---|---|
| Client photo `brand-assets/awards/times-award-jpg.jpg` (1008x1440) | "TIMES NOW LEADERS OF EXCELLENCE - EAST 2026", Mr. Parthiv Neotia, names the Rawdon Street and New Town units | **Not used.** It's a different award from the three in the section, and it names other units |
| Client photo `brand-assets/awards/joyee-awards-2026jpg.jpg` (826x1105) | "JOYEE 2026", "Rawdon Street and New Town are awarded" | **Not used.** It's JOYEE 2026, not 2023, and it names other units |
| neotiahospital.com/awards, image `65c741f7bbd2f_2-jpg.jpg` (1200x1200), the image row under the Times Brand Icon paragraph | Certificate: "TIMES BRAND ICONS EAST-2021 ... BHAGIRATHI NEOTIA WOMAN AND CHILD CARE CENTRE for LEADING WOMAN & CHILD CARE CENTRE, 15th December, 2021". Caption in the image: "recognized as 'TIMES BRAND ICON 2021' for Leading Women & Children Healthcare in the eastern region". No unit named | **Used: Times Brand Icon 2021** |
| neotiahospital.com/awards, image `65c741f7163f8_1-jpg.jpg` (1080x1348), the image row under the Times Health Survey paragraph | "Conferred as the Top-Rated Healthcare Destination in Eastern India for women & children by The Times Health Survey 2022" | **Used: Top Rated Healthcare Destination ... 2022.** Flag: the image's small print also reads "1st Amongst Kolkata Single Specialty & East Single Specialty Hospitals". That's the brand's own award graphic, but it names Kolkata, so the client should confirm they're happy to show it on the Raipur site |
| neotiahospital.com/awards, image `65c741fa06a75_6-jpg.jpg` (2048x2048), the image row under the JOYEE paragraph | "Neotia Bhagirathi Woman and Child Care Centre, Rawdon Street and New Town are awarded"; the certificates name the units | **Not used.** It names units. JOYEE 2023 keeps its icon |

How the source page was searched: it was downloaded with plain HTTP (200, 203,120 bytes, 73 `<img>` tags) to `import/awards/` (git-ignored). Images were in `src` attributes only; there was no `data-src`, and the CSS background URLs are interface icons. Every image has `alt=""` and a numbered file name, so each match rests on the text visible in the image together with its position under the award's paragraph. The two images used are kept as byte-identical copies (checked with `cmp`) in `brand-assets/awards/neotiahospital-com/` (`times-brand-icon-2021.jpg`, `times-health-survey-2022.jpg`).

**Needs an image from the client:**
- **JOYEE 2023** (4th CII Recognition of Excellence in Caregivers). The only image of it is the one above, and it names the Rawdon Street and New Town units. Note: that image suggests JOYEE 2023 was awarded to those units rather than to the brand, so the client should confirm whether this award belongs in a brand-level section at all.

**Card design:**
- A fixed **4:3 frame** at the top of every card, flush with the card's top edge, so the card's own radius rounds it.
- The photo uses `object-fit: contain` on the light neutral grey (`var(--grey-bg)`), so certificates and trophies are never cropped.
- Below the frame: title, detail line, then awarding body and year.
- The orange icon only appears where there's no photo. It sits inside the same frame, so every card has the same height.
- Layout unchanged: 3 across at ≥1024, 2+1 at 768–1023, swipe row below 768.

**Image formats:**
- `<picture>` with AVIF + WebP sources and a JPEG fallback `<img>`, each with a 400w + 800w `srcset` and a `sizes` matching the displayed width.
- `width`/`height` set, `loading="lazy"`, `decoding="async"`.
- Alt text is "<name> <year> award", for example "Times Brand Icon 2021 award".
- Files are in `frontend/public/img/awards/`. The 800w AVIFs are 32.9 KB and 44.7 KB; the 400w AVIFs are 10.6 KB and 14.6 KB.

**Admin:**
- `/admin/awards` edit and add now have an "Award photo" field (JPEG, PNG or WebP, up to 15 MB), a preview of the current photo, and a "Remove the photo" box. The list shows a thumbnail column.
- Uploads go through the existing `optimiseUpload` pipeline. `backend/lib/award-images.js` then builds the same AVIF/WebP/JPEG 400w + 800w set into `frontend/public/upload/awards/`, which is git-ignored.
- Saving an award without a new file keeps its photo.
- Preview mode still refuses every admin POST.
- Round trip on the dev server, 10/10 passed: create with upload, then all six versions served with alt/size/lazy, then a non-image file ignored, then remove photo (back to the icon), then edit without a file (photo kept), then delete. Afterwards the test files were deleted and the database restored, so the awards in `database.json` match the seed exactly.

### 2. IVF hero image

- Source: `brand-assets/reference/ivf-hero-cutout-trimmed.png`, as you chose. The file named in the brief (`brand-assets/heroes/ivf-hero-couple.png`) does not exist.
- `tools/round21/make-speciality-hero-images.js` (the existing hero generator) now composes the cut-out into the 620x538 hero frame:
  - fitted inside the frame, centred, bottom-aligned on a transparent canvas;
  - 47 px of headroom above the heads.
- It writes `ivf-hero.png` (PNG fallback, 533 KB, only fetched by browsers without AVIF/WebP), `ivf-hero.webp` 37.0 KB, `ivf-hero.avif` 22.3 KB, `ivf-hero-360.avif` 10.6 KB and `ivf-hero-360.webp` 16.6 KB. All keep transparency.
- Re-running the generator left the other three heroes byte-identical.
- `tools/round21/sync-ivf-hero.js` sets the IVF department's `heroImage`, `heroImageWidth: 620`, `heroImageHeight: 538` and `heroImageAlt: "Couple smiling together while holding a pregnancy test"` in both data files. It's idempotent and refuses to overwrite a different image.
- The page now uses the same v4 hero as the other three pages: blue and sand shapes, badge, size, position and the Round 21 mobile order. The brand-colour panel is gone.
- LCP: `fetchpriority="high"`, never lazy, `width`/`height` set, and one `<link rel="preload" as="image" type="image/avif">` whose `imagesrcset`/`imagesizes` match the picture.
- No crop: the image is composed at the frame's own ratio, so `object-fit: cover` crops nothing. The browser check measures 620:538 at every width. In the screenshots at 375, 768, 1024 and 1440 both heads and faces are whole.
- **Old IVF image files:** the IVF page had no hero image before (brand panel, `heroImage: ""`), so there was no old IVF hero to remove. Two unrelated IVF files exist and were **left in place**:
  - `frontend/public/img/IVF.png` (70x70, 4,412 bytes): an old menu icon, still referenced in older database backups.
  - `frontend/public/upload/fileManager/specialise_banner/FertilityReproductiveMedicine.png` (801x408, 55,509 bytes): a legacy banner that nothing references now. It can be deleted if the client agrees.

**IVF page, Lighthouse mobile, median of 3 runs, same machine:**

| | Perf | LCP | CLS | Weight | LCP element |
|---|---|---|---|---|---|
| Before (brand panel) | 93 | 3.10 s | 0.002 | 659 KiB | header logo |
| After (couple image) | 90 | 3.54 s | 0.002 | 682 KiB | the hero image |

- The page is 23 KiB heavier: the 360w AVIF plus the preload.
- LCP rose by 0.44 s because the largest element is now the hero photo instead of the small logo. The photo itself downloads in under 10 ms locally, with about 0.19 s render delay.
- 3.54 s is in line with the other photo-hero pages in the same gate run: gynaecology 3.69 s, maternity 3.77 s.
- CLS is unchanged.

### 3. Checks

| Check | Result |
|---|---|
| `tests/test_round21.js` | **232 passed, 0 failed**. New checks: two photo cards with AVIF/WebP/JPEG srcsets, alt text, width/height, lazy, no icon; JOYEE keeps the icon; all 12 award image files served; IVF hero image, srcsets, alt, size, fetchpriority, not lazy, one matching AVIF preload, all five files served, page text unchanged; both new sync scripts idempotent |
| `tools/checks/round21_checks.py` | **492 passed, 0 failed**. New checks: award photos loaded (AVIF), alt, contained in the frame, all frames 4:3 and the same size, equal card heights at 1440/1024/768/375; IVF hero image at 375/768/1024/1440, no crop, same frame/shapes/badge/form position as Maternity & Obstetrics, no overflow. Overflow from 320 to 2560 passes on the homepage and all four speciality pages |
| `npm test` | **All 20 suites passed**. The data was restored afterwards: 0 leaf changes against the pre-test copy; appointments 0, enquiries 0 |
| `npm run smoke` | **127 passed, 0 failed** (dev and preview) |
| `tools/checks/browser_checks.py` (preview) | **All passed** |
| `npm run perf` (preview) | All weight and CLS budgets pass. LCP over 2.5 s on home, maternity, gynaecology and IVF (with maternity and gynaecology scoring 88): the same pattern on this machine documented since Round 16, with different pages dipping each run. The gate is built for the idle Vercel preview |
| Screenshots | `reports/round-21/awards-{375,768,1024,1440}.png`, `reports/round-21/ivf-hero-{375,768,1024,1440}.png` (git-ignored like all report images) |

### Files changed

- `frontend/views/index.ejs`: award card markup (photo frame with `<picture>`, or the icon).
- `frontend/public/css/brand.css`: "Awards section" card styles (4:3 frame, contain, body padding).
- `frontend/views/admin/award-form.ejs`, `frontend/views/admin/awards.ejs`: photo field, preview, remove option, thumbnail column.
- `backend/lib/award-images.js` (new): builds and lists the card image versions.
- `backend/server.js`: award photo upload (multer, existing `optimiseUpload` pipeline), `awardImageSet` view helper.
- `backend/database.js`: `saveAward` stores, keeps or removes the photo.
- `.gitignore`: `frontend/public/upload/awards/`.
- `tools/round21/sync-award-images.js` (new), `tools/round21/sync-ivf-hero.js` (new), `tools/round21/make-speciality-hero-images.js` (IVF compose).
- `frontend/public/img/awards/` (12 files, new); `frontend/public/img/ivf-hero{,-360}.{avif,webp}`, `ivf-hero.png` (new).
- `brand-assets/awards/neotiahospital-com/` (two source copies, new).
- `data/database.seed.json` and the local `data/database.json`: award image fields on the two matched awards, and the IVF hero fields.
- `frontend/views/partials/speciality/v4/hero.ejs`: comment only.
- `tests/test_round21.js`, `tools/checks/round21_checks.py`: the checks above.
- The project instructions file: notes for award photos and speciality hero images.
- `reports/round-21.md` (this section) and the screenshots above.

Contact details untouched. Servers stopped. Nothing committed.

## Awards: JOYEE 2026 replaces JOYEE 2023

### The image

- File: **`brand-assets/awards/joyee-awards-2026jpg.jpg`**. It's a **JPEG** (JFIF, baseline), **826 x 1105 px**, 85,233 bytes.
  - The dot is missing before the first "jpg", but the file does end in `.jpg`, and that matches its real format. So the extension is neither missing nor wrong.
  - The original was **not renamed or changed**: SHA-256 `d327ea70…828c` before and after.
- A byte copy, `brand-assets/awards/neotiahospital-com/joyee-2026.jpg`, went through the existing sharp pipeline (`backend/lib/award-images.js`). It produced AVIF + WebP + JPEG at 400w and 800w in `frontend/public/img/awards/joyee-2026-{400,800}.{avif,webp,jpg}`:
  - 800w AVIF: 47.8 KB;
  - 400w AVIF: 18.0 KB;
  - 800w JPEG fallback: 800 x 1070.
- Served like the other award photos: `<picture>` with srcset/sizes, `width="800" height="1070"`, `loading="lazy"`, `decoding="async"`.
- **It's the same file as the source page's image.** The client's photo is byte-identical (`cmp`) to the only image in the JOYEE 2026 entry on neotiahospital.com/awards, `…/upload/13-7-2026/6a553ea44e1c2_nbwcccrs-joyee-awards-2026-zoom-jpg.jpg` (re-downloaded today: page 200, 203,120 bytes, saved to `import/awards/fresh/`, git-ignored).
- **Flag:** the photo itself shows unit names:
  - a header line, "Neotia Bhagirathi Woman and Child Care Centre, Rawdon Street and New Town are awarded";
  - a "RAWDON STREET" logo at the bottom.

  The brief accepts the photo. The card text and alt text name no unit.

### Where every word comes from

The page does have a JOYEE 2026 entry. Its only text is one paragraph, followed directly by that image:

> `<p>Recognition of Excellence for Caregivers by Confederation of Indian Industries (CII)</p>`

The page text gives no title or year for the entry. Those come from the image's file name and from the headline printed on the photo, quoted exactly:

> "JOYEE 2026"
> "Recognition of Excellence for Caregivers"
> "by Confederation of Indian Industries (CII)"

| Card field | Value | Source |
|---|---|---|
| Title | **JOYEE 2026** | Headline printed on the photo (the page's image file name also reads `joyee-awards-2026`) |
| Line under it | **Recognition of Excellence for Caregivers** | The page's entry text, word for word; also printed on the photo |
| Awarding body | **Confederation of Indian Industries (CII)** | The page's entry text, word for word ("Industries" as the source spells it); also printed on the photo |
| Year | **2026** | The headline on the photo ("JOYEE 2026") |
| Alt text | **JOYEE 2026 award, Recognition of Excellence for Caregivers** | "JOYEE 2026 award" plus the printed recognition name, as the brief asks |

**Left out, because nothing clear supports it:**
- **No edition number** (such as "7th"). Neither the page nor the photo's legible text has one. The certificate and trophy-plaque small print is unreadable at this resolution, even enlarged, so I didn't use it.
- The trophy's date/place line ("… June 2026 | Kolkata", barely legible) isn't used either: it names a city and isn't part of the card format.
- No second awarding body. The JOYEE 2023 card's "Indian Women Network" isn't on the 2026 entry.

### Data

- `tools/round21/sync-joyee-2026.js` (new) backs up the local DB first (`data/database.backup-round21joyee2026-2026-12-08.json`). It then updates the JOYEE 2023 entry **in place** in both data files:
  - same `id` 3, third position, after Times Brand Icon 2021 and Times Health Survey 2022;
  - `active: true`.
- 8 fields changed in each file and nothing else: `name`, `detail`, `body`, `year`, `image`, `imageWidth`, `imageHeight`, `imageAlt`.
- Safe to re-run: it changes only an unedited JOYEE 2023 entry, does nothing when JOYEE 2026 is already set, and refuses anything else, so it never overwrites an admin edit.
- `tools/round21/sync-awards.js` now accepts this set of three as "already present". `tools/round21/sync-award-images.js`: comment only.
- **Old JOYEE 2023 values, for a restore.** The data has no provenance field, so they're recorded here and in the `OLD` constant of `sync-joyee-2026.js`:
  - `name: "JOYEE 2023"`
  - `detail: "4th CII Recognition of Excellence in Caregivers"`
  - `body: "Confederation of Indian Industries (CII) and Indian Women Network"`
  - `year: "2023"`, `icon: "award"`, `active: true`, `id: 3`, `createdAt: "2026-12-08T00:00:00.000Z"`
  - no image fields.

  They were sourced from neotiahospital.com/awards ("honoured JOYEE 2023 … Confederation of Indian Industries (CII) and Indian Women Network … at the 4th CII Recognition of Excellence in Caregivers").
- **New optional field `imageAlt`.** Without it, the default alt "<name> <year> award" would have read "JOYEE 2026 2026 award".
  - The default now leaves out the year when the name already contains it.
  - `/admin/awards` has a "Photo alt text (optional)" field; `saveAward` stores it.
  - The other two cards' alt text is unchanged.
- `/admin/awards` checked on the dev server, 7/7 passed:
  - the list shows JOYEE 2026 third, with its thumbnail and "shown", and no JOYEE 2023;
  - the edit form holds the name, line, body, year, alt text and current photo, and "active" is checked;
  - saving without a new file leaves the homepage card byte-identical;
  - an empty alt field gives "JOYEE 2026 award".

  The database was restored afterwards, so the awards in `database.json` match the seed.

### Checks

| Check | Result |
|---|---|
| `tests/test_round21.js` | **237 passed, 0 failed**. Includes: third card JOYEE 2026 with the sourced wording, photo srcsets, alt, 800x1070, lazy (EN and HI homepage); no icon frame left; no "Raipur" or unit name in the section; the source entry is followed by the joyee-awards-2026 image; all 18 award image files served; **"JOYEE 2023" renders on none of the 62 crawled pages** nor the Hindi homepage; `sync-joyee-2026.js` idempotent |
| Focused awards browser check (dev server) | **21 passed, 0 failed**. At 375, 768, 1024 and 1440: the three cards in order with the sourced wording and alt; every photo loaded (AVIF), `object-fit: contain`, whole in the 4:3 frame; frames and card heights equal; 3 across at 1024 and 1440, 2 + 1 (third centred) at 768, swipe row at 375; no JOYEE 2023, unit name or Raipur in the section text or alt. No horizontal overflow on the homepage at 14 widths from 320 to 2560 |
| `tools/checks/round21_checks.py` | The awards block was updated to expect three photos (JOYEE 2026 alt included). The full 15-minute run was stopped at your request, so it wasn't re-run for this change. The focused check above covers its awards layout, image, height and overflow assertions |
| `npm test` | **All 20 suites passed**. Data restored afterwards: 0 leaf changes against the pre-test copy; appointments 0, enquiries 0 |
| `npm run smoke` | **127 passed, 0 failed** (dev and preview) |
| `tools/checks/browser_checks.py` (preview) | **All passed** |
| Screenshots | `reports/round-21/awards-{375,768,1024,1440}.png` (git-ignored like all report images) |

Note: a dev server on port 3000 had been started at 16:46, before the data change, and still held JOYEE 2023 in memory. It was restarted before testing. The data file was checked first and still held JOYEE 2026, so nothing was lost.

### Files changed

- `tools/round21/sync-joyee-2026.js` (new).
- `tools/round21/sync-awards.js`: accepts the JOYEE 2026 set.
- `tools/round21/sync-award-images.js`: comment only.
- `frontend/public/img/awards/joyee-2026-{400,800}.{avif,webp,jpg}` (6 new files).
- `brand-assets/awards/neotiahospital-com/joyee-2026.jpg` (byte copy, new). The original is untouched.
- `data/database.seed.json` and the local `data/database.json`: awards[2], 8 fields.
- `backend/database.js`: `imageAlt` field.
- `frontend/views/index.ejs`: alt text (`imageAlt`, no repeated year).
- `frontend/views/admin/award-form.ejs`: alt text field.
- `tests/test_round21.js`, `tools/checks/round21_checks.py`: checks updated.
- The project instructions file: award notes.
- `reports/round-21.md` (this section) and the screenshots above.

Contact details untouched. Servers stopped. Nothing committed.

## Fix: campaign cross removed, IVF FAQ aligned, slide clipping check

### 1. Campaign cross removed

The orange/blue cross badge (`/img/big-plus.png` as `img.campaign__badge`) is gone from both campaign slides (Mother Care, Child Care) at every width. Nothing is left behind:

- **Markup:** the badge `<img>` and its comment are removed from `frontend/views/partials/home-campaigns.ejs`.
- **Styles:** in `frontend/public/css/brand.css`, removed:
  - the whole badge block: `.campaign__badge`, the `--badge-w` / `--badge-h` / `--badge-room` variables, and their 992px and 1200px media queries;
  - the room the slides reserved below themselves for the badge's overhang: `.carousel-item { padding-bottom }` and the single-campaign `margin-bottom`;
  - the 992px `margin-top: 0` override on the controls, which existed only because that room acted as the gap.
- **Script:** no script positioned the badge. The slide-height script's comment that mentioned it is updated.
- `/img/big-plus.png` itself stays: the homepage "why" icons use it as their image fallback (`onerror`).
- Not touched: the white cross badge on the speciality heroes (`.v4-hero__badge`) and the header logo.

**Spacing after removal:** the controls now sit 28px below the card at every width from 768px, and 20px on phones, as they already did below 992px. Before, there were 84–101px of badge room on desktop. They're centred under the card (≤2px, measured). The section's own padding is unchanged.

### 2. IVF FAQs left-aligned

**Cause:** the IVF page has no doctors, so its FAQ section is single-column (`.v4-one-col`). There, the shared accordion rule (`.faq-accordion { max-width: 860px; margin: 0 auto }`) centred the accordion under a left-aligned heading: 38px in at 1024px, 158px in at 1440px.

**Fix:** option **(b)**, a readable max-width aligned left. On the other three service pages the FAQ accordion fills its column: 444px at 1024, 564px from 1200 (half the content width less the 48px gap). Option (a), the full content width (1176px at 1440), would have been twice as wide as those.

- The rule lives in `frontend/public/css/speciality-v4.css` on the shared FAQ section, so any service page without doctors gets it automatically:
  - `.v4-faq-section .v4-one-col .faq-accordion { margin-left: 0; margin-right: 0; }`;
  - from 1024px, `max-width: calc((100% - 48px) / 2)`.
- Measured on IVF:
  - **375** → left 12 = heading 12, width 351;
  - **768** → 36 = 36, width 696;
  - **1024** → 44 = 44, width 444;
  - **1440** → 132 = 132, width 564.

  Every width matches the other pages' FAQ column.
- The two-column pages are untouched (the rule targets `.v4-one-col` only).
- Markup, accordion script, `aria-expanded`, keyboard handling and the FAQPage JSON-LD are unchanged.

**Pre-existing, not changed:** at 992–1023px the three two-column pages also stack to one column, and their accordion is centred there with the same 38px indent under the heading. The brief keeps those pages' FAQ + doctors layout unchanged, so it was left as is. If the client wants it aligned too, the same `margin-left: 0` rule would apply to `.v4-two-col` below 1024px.

### 3. Slide clipping check

At rest, at 375, 768, 1024 and 1440, for **both** slides (before and after a slide change):
- the active slide's text box (`.campaign__body`) lies fully inside the carousel's visible area and the viewport;
- the other slide lies fully outside it (Bootstrap hides it at rest).

No clipping was found, so no change was needed.

### Checks

| Check | Result |
|---|---|
| `tests/test_round21.js` | **239 passed, 0 failed**. New: no badge or cross image in the campaign section and no badge rule or variable in brand.css; the speciality hero badge and header logo kept; the single-column FAQ rule present |
| `tools/checks/round21_checks.py` (full run) | **530 passed, 0 failed**. New:<br>• no cross badge and no reserved room at 320, 375, 768, 991, 992, 1024, 1200, 1440, 1920, 2560<br>• controls centred, 20/28px below the card, at 375/768/1024/1440<br>• both slides at rest: text inside, other slide outside, at 375/768/1024/1440<br>• IVF FAQ left edge = heading edge (±2px) and width = the other pages' FAQ column at 375/768/1024/1440, with no overflow, `aria-expanded` false at rest, Enter opens and closes, FAQPage JSON-LD present<br>• on the other three pages, FAQs left of the doctors in the same row at 1024/1440, stacked above them at 375/768, accordion at the heading edge<br>• no horizontal overflow from 320 to 2560 on the homepage and all four speciality pages |
| `npm test` | **All 20 suites passed**. Data restored afterwards: 0 leaf changes against the pre-test copy; appointments 0, enquiries 0 |
| `npm run smoke` | **127 passed, 0 failed** (dev and preview) |
| `tools/checks/browser_checks.py` (preview) | **All passed** |
| Screenshots | `reports/round-21/campaigns-slide1-{375,768,1024,1440}.png`, `campaigns-slide2-{…}.png` (campaign section, both slides, no cross), `ivf-faq-{375,768,1024,1440}.png` (git-ignored like all report images). The older `fix-cross-badge-*.png` from the earlier fix are left as a record; the check script no longer rewrites them |

### Files changed

- `frontend/views/partials/home-campaigns.ejs`: badge markup removed, comment updated.
- `frontend/public/css/brand.css`: badge styles, reserved room and controls override removed.
- `frontend/public/css/speciality-v4.css`: single-column FAQ accordion left-aligned, two-column width from 1024px.
- `tests/test_round21.js`, `tools/checks/round21_checks.py`: checks above. The old badge-geometry checks were replaced by removal, centring and clipping checks; the IVF FAQ checks and screenshots were added.
- `reports/round-21.md` (this section) and the screenshots above.

Contact details untouched. Servers stopped. Nothing committed.

## Fix: IVF FAQs in two columns

The IVF & Reproductive Medicine page has no doctors column. Its six FAQs sat in one left-aligned column, leaving the right half of the section empty.

**Layout, from 1024px:**
- Two equal columns side by side, the same width and gap as the FAQ + doctors columns on the other service pages: 444px each with a 48px gap at 1024 (x 44 / 536), and 564px with a 48px gap from 1200 (x 132 / 744 at 1440).
- Left column: FAQs 1–3, "What is IVF and how does it work?", "When should I consult a fertility specialist?", "Is IVF suitable for everyone?".
- Right column: FAQs 4–6, "How long does the IVF process take?", "Do both partners need evaluation?", "How can I book a consultation?".
- The heading "Frequently asked questions" stays above both columns, at the left column's left edge.
- Each column is its own vertical stack (`align-items: start`), not one grid with shared rows. Opening a question in one column never stretches or moves the other; this was measured when opening question 1 and question 5.

**Below 1024px:** one column, 1–6. The two stacks simply follow each other, with the same 12px rhythm between every item.

**How it works:**
- `frontend/views/partials/speciality/v4/body.ejs` builds the two stacks inside the **one** existing accordion (`[data-faq-accordion]`). So the DOM order, the reading and focus order, and the arrow-key order stay 1–6, and Down from question 3 goes to question 4 across the columns. The accordion script needed no change.
- The rule is generic: any service page with two or more FAQs and no doctors column gets it. The left column takes the extra one with an odd count. Rendering the template's FAQ fragment gives 5 FAQs as 3 + 2 and 7 as 4 + 3. One FAQ stays one stack, and a page with doctors never splits.
- `frontend/public/css/speciality-v4.css`: from 1024px, `.v4-faq-section .v4-one-col .v4-faqs--split` is a two-column grid (`minmax(0, 1fr)` x 2, `gap: 0 48px`, `align-items: start`).
- **The other three pages are unchanged.** Their rendered accordion markup is identical, whitespace-normalised, to the pre-change template rendered with their data. Their layout checks (FAQs left of the doctors, same row, at 1024/1440; stacked at 375/768) pass.

**Kept exactly as before:** FAQ wording and order, `aria-expanded`, Enter/Space/arrow/Home/End keyboard support, the FAQPage JSON-LD (all six, 1–6), and the Round 21 styling: item borders, radius, spacing, chevrons and colours.

### Checks

| Check | Result |
|---|---|
| `tests/test_round21.js` | **244 passed, 0 failed**. New: IVF renders two stacks (3 + 3, ids 0–5 in DOM order) in one accordion; the three FAQ + doctors pages render one stack (unchanged); the split CSS rule present; the existing per-page FAQPage JSON-LD check (matches the visible FAQs exactly, in order) passes |
| `tools/checks/round21_checks.py` (full run) | **538 passed, 0 failed**. New at 1440 and 1024: FAQs 1–3 left and 4–6 right, top-aligned; heading edge = left column edge (±2px); column widths and gap = the FAQ + doctors columns; opening question 1 or 5 leaves the other column unmoved. At 768 and 375: one column, 1–6, every item at the heading edge. At all four: wording, order and JSON-LD 1–6; arrow key from 3 to 4 and Enter open/close (`aria-expanded`); no overflow. The other three pages are unchanged, and there is no horizontal overflow from 320 to 2560 on all five checked pages |
| `npm test` | **All 20 suites passed**. Data restored afterwards: 0 leaf changes against the pre-test copy; appointments 0, enquiries 0 |
| `npm run smoke` | **127 passed, 0 failed** (dev and preview) |
| `tools/checks/browser_checks.py` (preview) | **All passed** |
| Screenshots | `reports/round-21/ivf-faq-{375,768,1024,1440}.png`, at rest (git-ignored like all report images). The first set caught question 4 with the keyboard check's focus ring, so the script now clears focus before the shot and the four were retaken |

### Files changed

- `frontend/views/partials/speciality/v4/body.ejs`: the FAQ items come from one local helper, split into two stacks when there is no doctors column.
- `frontend/public/css/speciality-v4.css`: the two-column rule for the split accordion from 1024px; comment updated.
- `tests/test_round21.js`, `tools/checks/round21_checks.py`: the checks above (the IVF FAQ browser block now checks the two columns).
- `reports/round-21.md` (this section) and the screenshots above.

Contact details untouched. Servers stopped. Nothing committed.
