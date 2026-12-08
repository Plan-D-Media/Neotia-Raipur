# Round 20 — About Us page content (from the Guwahati page)

**Date:** 7 Dec 2026 · **Scope:** the body content of `/about` only, per the client's (Pratik's) approval: use https://guwahati.neotiahospital.com/about-us with "Guwahati" replaced by "Raipur". Design, layout, header, footer, contact numbers, booking/callback widgets and every other page: unchanged and proven unchanged below.

Also in this round, on the developer's instruction: the blank "Your journey deserves the right care, guidance, and expertise." block was removed from the IVF page (see the addendum in `reports/round-19.md`), and — follow-up, 7 Dec 2026 — the **Emergency No. and Appointment No. cards** now render on the About page below "Connect with us and begin your journey with care you can trust.", using the same `partials/contact-cards.ejs` component as the homepage band (same markup, icons, styles and `siteInfo.contactCards` data; just those two cards).

---

## Phase 0 findings (read-only, before any change)

- **Route:** `GET /about` in `backend/server.js` (line ~669), rendering `frontend/views/about.ejs`. The nav label ("About Us", header.ejs) and the breadcrumb are separate from the body copy.
- **CMS entry:** `pages[]` id 38, slug `about`, url `/about` (`isSystem: true`). A middleware (`backend/server.js` ~481) injects it as `page` into every render of its URL; its `seoTitle` / `metaDescription` already drive the meta tags. Its `heading`, `subheading` and `content` fields were empty — the body copy was **hardcoded in `about.ejs`** (word-for-word brand-manual copy: Our Vision / Our Purpose / Core Values / Our Promise / Neotia Healthcare family).
- **Admin editing:** `/admin/pages/edit/38` edits `heading` ("Main Section Heading (H1)"), `subheading`, `content` ("Primary Body Text — HTML & Text Supported" textarea), CTA fields, meta. `db.savePage()` merges (`{...page, ...pageData}`) and keeps 20 revisions.
- **Functional parts of the page (untouched):** hero banner component, breadcrumb, the CTA band's "Book An Appointment" link + "Request a Callback" trigger, `partials/modals` (booking/callback), header, footer.
- **Decision:** the new copy lives in the `pages[38]` fields (synced by `tools/round20/sync-content.js`), and `about.ejs` renders those fields using the page's own existing components. So every block is genuinely admin-editable — more than before, when the copy was hardcoded. The old hardcoded blocks remain in the template only as the fallback when the CMS fields are empty (e.g. a fresh install before sync), and are listed under "Removed copy" below.

The page exists, so the round proceeded (the brief's stop-condition did not apply).

## Step 1 — the Guwahati content, verbatim

- Downloaded with plain `curl` to `import/round20/guwahati-about.html` (36,047 bytes; title "Women's and Childcare Specialists in Guwahati | About Us"). Not blocked.
- Extracted with `tools/round20/extract.js` (cheerio, adapted from the Round 19 extractor) to `import/round20/guwahati-about-extracted.md`. Header, nav, footer, footer link lists, the Book An Appointment / Request A Callback widgets, forms, popups and scripts are excluded; the Guwahati **contact band inside the body** (Emergency No. +91-361-7115000 / Tripura Road, Jayanagar, Guwahati) is extracted but marked "never copied".
- Checked against the saved markup: 1 H1 + 1 banner tagline, 6 H2 copy sections, 2+1+1+1+1 paragraphs, 5+5 list items (`.feature-card` grids), 4 why-cards (h2+p each), 1 CTA line. Nothing merged or split. The footer H5 "Child Specialist Hospital in the East" (a regional claim) left with the footer.

### Extracted text

```
# Trusted Women's and Child Healthcare Specialists in Guwahati

Dedicated IVF and Reproductive Medicine, maternity, neonatal, and paediatric care
focused on protecting every precious stage of life.

[CTA button] Book Appointment

## Care That Understands Every Stage of Life
At Neotia Bhagirathi Woman and Child Care Centre, Guwahati, care is built on
understanding- of people, of life stages and of what truly matters during them.
From planning for parenthood to caring for a growing child, these moments deserve
more than routine treatment. They need focused attention, specialised knowledge and
a reassuring presence. That is the approach we bring to every patient we serve.

## A Trusted Legacy of Women and Child Healthcare Services in Guwahati
Our journey began in Kolkata in 2002 with a simple yet powerful vision- to create a
centre dedicated entirely to women and children. Over the years, Neotia Bhagirathi
has grown into a name families trust, known for compassionate women and child
healthcare services, clinical expertise, and a patient-first approach. This legacy
now extends to Guwahati, where our experienced gynaecologists and paediatric
healthcare specialists continue to provide advanced maternity, neonatal, and child
healthcare services with the same values that have guided us for over two decades.

## Expertise You Can Rely On
They ensure every patient feels heard, supported, and confidently guided at every step.
- Experienced doctors dedicated to women's and children's health
- A thoughtful approach that balances expertise with compassion
- Advanced diagnostics supporting accurate and timely decisions
- Well-structured clinical practices focused on safety and consistency
- Personalised consultations that offer clarity and reassurance

## Facilities That Support Better Care
Our infrastructure is designed to support both clinical excellence and patient comfort.
- Modern labour and delivery suites
- Dedicated neonatal intensive care units (NICU)
- Specialised fertility and IVF services
- Integrated departments for seamless care
- A calm, supportive environment for patients and families

## Why Families Choose Neotia Bhagirathi
- Focused Specialisation — Care designed specifically for women and children at every stage
- Trusted Experience — Over two decades of legacy carried forward from Kolkata
- Confidence Through Expertise — Skilled specialists who guide you with clarity and care
- Support Beyond Treatment — A reassuring environment built on trust, empathy and understanding

## Take the First Step with Confidence
Whether you are planning for parenthood, seeking specialised care or looking for
guidance for your child's health, the right support can make all the difference.
## Connect with us and begin your journey with care you can trust.

[Contact band — Guwahati details, never copied]
Emergency No. +91-361-7115000 / Address: Tripura Road, Jayanagar, Guwahati
```

## Step 2 — swaps made (old → new)

| Where | Old (Guwahati) | New (Raipur) |
|---|---|---|
| H1 | Trusted Women's and Child Healthcare Specialists in **Guwahati** | Trusted Women's and Child Healthcare Specialists in **Raipur** ("Women's" kept: it is not the hospital name) |
| Care, para 1 | At Neotia Bhagirathi Woman and Child Care Centre, **Guwahati**, care is built on… | At Neotia Bhagirathi Woman and Child Care Centre, **Raipur**, care is built on… (the Guwahati page already writes "Woman" here, matching the Raipur name exactly) |
| Legacy H2 | A Trusted Legacy of Women and Child Healthcare Services **in Guwahati** | A Trusted Legacy of Women and Child Healthcare Services (city dropped — the only rewording, removal-only, per the brief; see "Left out") |
| Legacy para | This legacy now extends to **Guwahati**, where our experienced gynaecologists… | This legacy now extends to **Raipur**, where our experienced gynaecologists… |

Every other sentence is word for word, including the source's own punctuation ("understanding- of", "vision- to", curly apostrophes). "Assam" does not appear anywhere in the body copy, so no Assam→Chhattisgarh swap was needed.

**Kept deliberately (group statements, true for Raipur):** "Our journey began in Kolkata in 2002…" and "Over two decades of legacy carried forward from Kolkata" describe the group's history in Kolkata, not years in Raipur; "This legacy now extends to Raipur" is exactly what is happening. The literal claim "20+ years" appears only in the Guwahati **meta description**, which was not copied (see "Suggested meta").

## Left out – needs Pratik's confirmation

- **"A Trusted Legacy of Women and Child Healthcare Services in Raipur"** (the section heading with the city swapped in). "Legacy … in Raipur" suggests a long history in Raipur, which is a new centre. Until Pratik confirms it, the heading renders without the city: "A Trusted Legacy of Women and Child Healthcare Services". The section's body text (the group's Kolkata-2002 story) is kept in full.

Nothing else qualified: the body copy contains no patient/delivery/baby counts, success rates, awards, accreditations, regional first/only/best claims, "North East" references, other Guwahati places, or facility claims naming the Guwahati centre. All facilities named (labour/delivery suites, NICU, fertility & IVF, integrated departments) are confirmed for Raipur by the brochure.

**Not copied, by the brief's own rules:** the banner's "Book Appointment" button (the Raipur page keeps its own "Book An Appointment" / "Request a Callback" buttons and targets), the Guwahati contact band (+91-361-7115000, Tripura Road, Jayanagar, Guwahati), the Guwahati meta, every Guwahati image, and the footer tagline "Child Specialist Hospital in the East" (footer, and a regional claim).

## Step 3 — mapping into the existing Raipur components

No new visual component or style was created; no CSS file was touched. The body HTML uses only classes already on the About page (`section-padding`, `about-block`, `about-block--grey`, `section-heading`, `about-us-card`, `about-us-card--family`, `about-promise`) plus stock Bootstrap utilities (`text-center`, `mb-3/4`, `row g-4`, `col-lg-3 col-sm-6`, `pb-0`).

| Guwahati block | Raipur component |
|---|---|
| Banner H1 + tagline | The hero banner's existing H1 and intro-line slots (breadcrumb stays "About Us") |
| Care That Understands… (H2 + 2 paras) | `about-block` section, centred `section-heading`, paragraphs |
| A Trusted Legacy… (H2 + para) | `about-block--grey` section, same pattern |
| Expertise You Can Rely On (H2 + para + 5 card-grid items) | `about-block` section + a standard `<ul>` list — the About template has no tick-list/card-grid list component, so a plain list is the closest existing form |
| Facilities That Support Better Care (H2 + para + 5 items) | `about-block--grey` section + `<ul>`, same as above |
| Why Families Choose… (H2 + 4 cards, h2+p each on Guwahati) | The existing 4-column `about-us-card--family` grid (the "Neotia Healthcare family" component); card titles become **H3**, as that component defines — so the heading outline stays h1 → h2 → h3 with no skips |
| Take the First Step… + "Connect with us…" (two H2s + para on Guwahati) | Centred `about-block` CTA section (`pb-0` so it sits directly above what follows): `section-heading` + paragraph + the "Connect with us…" line as the existing `about-promise` prominent-line component (the "Our Promise" pattern); the page's own CTA buttons band follows unchanged |
| Guwahati's contact band under "Connect with us…" (its Emergency No. / Address boxes — Guwahati details, never copied) | On the developer's instruction (follow-up, 7 Dec 2026): the **homepage contact-cards band** (`partials/contact-cards.ejs`), filtered to the **Emergency No. and Appointment No.** cards, included from the template between the CTA text and the buttons — exactly the homepage markup, icons, tones and `siteInfo.contactCards` numbers (both 0771 6515000, `tel:+917716515000`) |

Grey/white section alternation mirrors the old page. The sections carry ids (`about-care`, `about-legacy`, `about-expertise`, `about-facilities`, `about-why`, `about-cta`) — semantic only, no styling attached.

**Where the copy lives / admin editing:** `pages[38]` (`/admin/pages/edit/38`): `heading` = hero H1, `subheading` = hero line, `content` = body HTML (the editor's "HTML & Text Supported" field). `about.ejs` renders these fields; the pre-Round-20 hardcoded copy remains in the template only as a fallback when the fields are empty. `db.savePage()` merges, so admin saves keep everything; the admin and cms suites pass.

**test_seo carve-out:** the client-approved copy names **Kolkata** as the group's heritage, and `tests/test_seo.js` bans Kolkata outside client-confirmed heritage blocks. Round 20 adds the `about-legacy` and `about-why` sections to the existing HERITAGE_BLOCKS carve-out (same mechanism as the Round 8/17 heritage blocks); a Kolkata address or contact detail anywhere else on /about still fails the scan.

**Translate:** unchanged setup (Google-translate language switch, server headers, CSP) — the i18n suite passes; the new copy carries no phone numbers, so no new `translate="no"` marks were needed.

## Removed copy (replaced old About blocks — restorable)

Archived in `pages[38].round20prev` in both data files, and still present in `about.ejs` as the empty-CMS fallback. Word for word:

- Hero H1: **About Us** · hero line: **Neotia Bhagirathi Woman and Child Care Centre, Raipur, is part of Neotia Healthcare, from Ambuja Neotia.**
- **Our Vision** — Our desire is to work towards offering best-in-class healthcare facilities across geographies and segments.
- **Our Purpose** — We took birth to honour the Neotia family name and to serve the larger community by restoring Hope, Health and Happiness.
- **Core Values**: **CARE** — Driven by warmth, thoughtfulness and attention to detail, making patients feel safe and looked after. **COMPETENCE** — Driven by responsible and capable actions, inspiring confidence and trust amongst our patients.
- **Our Promise** — Nurturing Hope, Health and Happiness.
- **Neotia Healthcare family** — Neotia Getwel (Multispeciality Hospital), Neotia Bhagirathi (Woman and Child Care Centre), Neotia Mediplus (OPD & Diagnostics Clinic), Neotia Academy (Nursing Training Institute).

The CTA buttons band was **not** removed — it stays as the page's CTA, now directly under the copied CTA text.

## Suggested meta (NOT applied — listed as a suggestion only)

The live meta is unchanged: title "About Us | Neotia Bhagirathi Raipur", description "Neotia Bhagirathi Woman and Child Care Centre, Raipur, is part of Neotia Healthcare, from Ambuja Neotia. Our vision, purpose, values and promise." (Note for the client: that description still names "Our vision, purpose, values and promise", which the new body no longer shows.)

Guwahati's meta, with the city swapped, as a suggestion:
- Title: **Women's and Childcare Specialists in Raipur | About Us**
- Description: Guwahati's reads "As a trusted woman and child care specialist in Guwahati, we have **20+ years of experience**. Our expert doctors provide advanced facilities and personalised care." — the **"20+ years" claim must not carry over to Raipur**. A truthful variant would be: "As a trusted woman and child care centre in Raipur, our expert doctors provide advanced facilities and personalised care." (needs Pratik's sign-off either way).

## siteInfo and Raipur contact details — unchanged, proven

- `siteInfo` sha256 is identical in **both** files before and after the sync: `fa3f8744f6547432e69fdc99b80ace43296442bb047363911706bf45a9bdfb4d` (same value as Round 19). The sync script itself refuses to write if `siteInfo` changed, and `tests/test_round20.js` re-runs the sync on every `npm test` and asserts both files byte-unchanged.
- Object-level diff of the local DB against the pre-round backup: only `pages[about]` (heading, subheading, content, round20prev, contentSource) and `departments[ivf]` (the removed blank block) differ.
- On the rendered About page: email **connect.nbwcccrpr@neotiahealthcare.com**, every tel: link is the hospital number (`tel:+917716515000`, plus the pre-existing local-format `tel:07716515000` in the header/footer), WhatsApp **https://wa.me/919147246111**, address **Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001**. No Guwahati number, address, email, HIMS link or social link anywhere (banned-string checks below).
- Header, footer, contact band, booking form, modals: not edited (no change to any of their files).

## Testing

- **`npm test` — all 18 suites PASS** (isolation, sheet, routes, admin, cms, i18n, booking, leads, pipeline, concurrency, leads-security, search, search:fuzzy, seo, round17, round19, round20, tbc). Note: cms, which failed in production mode in Rounds 17/19 (pre-existing secure-cookie behaviour), passed in this run too.
- **`tests/test_round20.js` (new, 83 checks):** every copied block renders exactly once after the swaps; the removed old copy is gone; banned strings absent from the whole page, attributes and JSON-LD included ("Guwahati", "Assam", "Beltola", "Jayanagar", "Kamrup", "0361", "361 711", "361-711", "91477 16299", "9147716299", "nbwcccgw", "ambujaneotiahims", "20+ years", "Tripura Road"); one H1 = the swapped heading; breadcrumb still "About Us"; meta title/description unchanged; 4 why-cards as H3s; Raipur email/tel/WhatsApp/address exact; the contact cards render exactly two — Emergency No. then Appointment No. — below the "Connect with us…" line, every card tel exactly `tel:+917716515000`; hero, CTA buttons, about components, callback modal all still present; the new copy appears on no other page; the sync is idempotent and `siteInfo` byte-identical across it (both files).
- **`tests/test_round19.js` (updated, 91 checks, all pass):** now also asserts the removed "Your journey deserves…" line is absent.
- **Every other page byte-identical:** before/after HTML snapshots of all 17 public pages (CSRF-normalised) — only `/about` and `/ivf-and-reproductive-medicine` differ; the IVF diff is exactly the one removed `care-line` card.
- **`npm run smoke`: 102/102.**
- **Screenshots** (`reports/round-20/`, git-ignored): `about-before/after-{375,768,1024,1440}.png`. **No horizontal overflow** at 320, 360, 375, 414, 600, 768, 820, 1024, 1280, 1440, 1680, 1920, 2560 px — before and after.

## Performance (honest numbers, same machine, localhost)

Lighthouse (mobile, performance-only), identical invocation to the perf gate:

| /about | Performance | LCP | CLS | Weight |
|---|---|---|---|---|
| Before | 99 | 1.67 s | 0.002 | 638 KiB |
| After (3 runs) | 99 / 99 / 98 | 1.67 / 1.66 / 1.88 s | 0.002 | 639 KiB |
| After, with the Emergency/Appointment cards | 99 | 1.66 s | 0.002 | 639 KiB |

The +1 KiB is the new text; no asset was added (the cards' icons are inline SVG already used on the homepage). `/about` was also added to the `npm run perf` gate (budget 1200 KiB).

Full `npm run perf` gate on this machine:

| Page | Perf | LCP | CLS | Weight | Gate |
|---|---|---|---|---|---|
| **/about** | **99** | **1.66 s** | **0.002** | **639 / 1200 KiB** | **PASS (all four)** |
| / | 93 | 3.09 s | 0.002 | 2770 / 3300 KiB | LCP fail |
| /maternity-and-obstetrics | 87 | 3.84 s | 0.002 | 692 / 1500 KiB | perf + LCP fail |
| /gynaecology | 97 | 2.42 s | 0.002 | 681 / 1500 KiB | PASS |
| /ivf-and-reproductive-medicine | 94 | 3.02 s | 0.002 | 650 / 1500 KiB | LCP fail |
| /find-a-doctor | 98 | 2.04 s | 0.028 | 775 / 1200 KiB | PASS |
| /doctor/dr-veronica-yuel | 99 | 1.82 s | 0.002 | 751 / 1200 KiB | PASS |
| /contact | 97 | 2.35 s | 0.002 | 660 / 1200 KiB | PASS |

The 4 failures are on pages this round did not touch (byte-identical HTML, proven above) and are the documented behaviour of back-to-back gate runs on this busy PC (Rounds 16–19 recorded the same pages failing the same way; single runs swing ±8 points — this run gynaecology and find-a-doctor passed where Round 19's run failed them, with identical pages). The gate is built for the idle Vercel preview (`npm run perf -- --base=<url>`). The IVF page is 3 KiB lighter than Round 19 (650 vs 653 KiB) from the removed blank block.

## Files changed (all uncommitted — read-only git, no commits made)

- `data/database.seed.json`, `data/database.json` — the `/about` pages entry (heading, subheading, content, round20prev archive) and the IVF department's content (blank block removed); local DB backed up first (`data/database.backup-round20-2026-12-07.json`)
- `frontend/views/about.ejs` — renders the CMS fields (hero H1/line + body HTML); old copy kept as the empty-CMS fallback; no markup/classes beyond the page's existing components; includes the homepage `contact-cards` partial (Emergency + Appointment cards only) below the CTA text (developer's follow-up instruction)
- `tools/round20/extract.js`, `tools/round20/sync-content.js` — new
- `tests/test_round20.js` — new; registered in `tests/run-all.js`
- `tests/test_seo.js` — HERITAGE_BLOCKS carve-out for the About legacy/why sections (client-approved Kolkata heritage copy)
- `tools/round19/sync-content.js`, `tests/test_round19.js`, `reports/round-19.md` — the IVF blank-block removal (developer's instruction, 7 Dec 2026)
- `tools/perf-budget.js` — `/about` added to the perf gate
- `import/round20/` — the saved page + extract (git-ignored)
- `reports/round-20.md`, `reports/round-20/*.png` (images git-ignored)

**No git commit, push, merge or rebase was run.** No CSS or JS file was changed. No secret was printed or committed. No AI-assistant name or attribution appears anywhere in the changes.
