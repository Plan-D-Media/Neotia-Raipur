# Round 19 — IVF & Reproductive Medicine page: Guwahati content on the Raipur page

**Date:** 7 December 2026
**Scope:** body content of `/ivf-and-reproductive-medicine` only. No template, style, layout or contact change — this round touched **no frontend file at all** (no EJS, no CSS, no JS). The content arrived through data only.
**Client instruction (Pratik, Neotia):** use the content of the Neotia Guwahati IVF page, https://guwahati.neotiahospital.com/ivf-and-reproductive-medicine, on the Raipur IVF page, replacing "Guwahati" with "Raipur".

## What changed, in one paragraph

The Guwahati IVF page was downloaded verbatim (`import/round19/guwahati-ivf.html`, 67 KB, plain `curl`), its body copy extracted with a cheerio parser (`tools/round19/extract.js` → `import/round19/guwahati-ivf-extracted.md`), and the copy was placed word for word — after the three approved swaps — into the Raipur IVF page's existing v4 components by `tools/round19/sync-content.js` (idempotent; local DB backed up to `data/database.backup-round19-2026-12-07.json` first; the replaced copy archived in `departments[].contentArchive.round19prev`). `siteInfo` and every Raipur contact detail are untouched and proven so. Six FAQs were added to `departments[].faqs`, so the existing FAQ accordion and its FAQPage JSON-LD (which the template generates from the same array, so they always match) now render on the page.

## Step 1 — the extracted Guwahati content (verbatim)

Checked against the saved live HTML: every section's card/item count matches the markup (services 5, why-choose 5, approach steps 4, consider 5, facilities 4, FAQs 6); no merged or split items. The page builds its "lists" as `.feature-card > p` card grids and its FAQ as a custom `.faq-item` accordion — the extractor reads both.

```markdown
# IVF & Fertility Consultation in Guwahati

Advanced reproductive care with expert guidance to support your journey towards parenthood.

## A Trusted Start to Your Parenthood Journey

At Neotia Bhagirathi Women and Child Care Centre, Guwahati, we understand that every fertility
journey is unique. Our approach combines advanced reproductive care with compassionate clinical
support, helping you move forward with clarity and confidence.

With experienced specialists and a structured care pathway, we ensure that every consultation
is tailored to your individual needs.

## Comprehensive IVF & Fertility Services

Our fertility services are designed to provide complete and personalised care at every stage:

- Detailed fertility consultation and medical evaluation
- Guidance on IVF and assisted reproductive techniques
- Hormonal and diagnostic assessments
- Personalised treatment planning
- Continuous monitoring and clinical support

Our goal is to provide a safe, comfortable and reassuring pregnancy journey supported by
experienced obstetricians and modern medical facilities.

## Why Choose Our Fertility Care

- Experienced fertility specialists and multidisciplinary team
- Advanced reproductive medicine support
- Ethical, transparent, and patient-focused approach
- Modern infrastructure with a safe clinical environment
- Integrated women and childcare under one roof

## Our Approach to Fertility Care

A Structured and Patient-Centred Process

- **Initial Consultation** — A detailed understanding of your medical history and concerns.
- **Diagnostic Evaluation** — Appropriate investigations to assess reproductive health.
- **Personalised Care Plan** — A tailored treatment approach based on clinical findings.
- **Ongoing Support** — Continuous guidance and monitoring throughout your journey

[CTA button] Book Your IVF Consultation Today

## Your journey deserves the right care, guidance, and expertise.

## Book Your Appointment

#### IVF and Reproductive Medicine Doctors
(Dr. Pratibha Pasari Agarwal — Obstetrics and Gynaecology, MBBS, MD, Reg. No. 16652 AMC,
Mon - Sat - 10.00 am to 12.00 pm & 5.00 pm to 7.00 pm · Dr. Biswajit Bayan — Obstetrics &
Gynaecology, MBBS, MS, DMH & FRM (Fellowship in Reproductive Medicine), Reg. No. 19672 AMC,
Mon - Sat - 10.00 am to 6.00 pm · Dr Shreemanti Bhattacharyya — IVF Specialist, Laparoscopic
Surgeon, MBBS, MS, DNB (Obstetrics and Gynaecology), FNB (Reproductive Medicine and IVF),
MRCOG UK (Part 1 & 2))

## When Should You Consider an IVF Consultation?

- Difficulty in conceiving
- Planning pregnancy with medical guidance
- Irregular cycles or hormonal concerns
- Need for expert reproductive health advice
- Previous unsuccessful attempts to conceive

## Advanced Facilities & Clinical Support

- Modern consultation and diagnostic infrastructure
- Access to advanced reproductive technologies
- Dedicated and experienced care team
- Clean, safe, and patient-friendly environment

## Frequently Asked Questions

Q: What is IVF and how does it work?
A: IVF (In Vitro Fertilisation) is an assisted reproductive technique where fertilisation
   takes place outside the body under controlled medical conditions.
Q: When should I consult a fertility specialist?
A: If you are having trouble in conceiving or planning pregnancy with medical guidance,
   it is advisable to consult a specialist.
Q: Is IVF suitable for everyone?
A: Suitability depends on individual medical conditions, which are evaluated during consultation.
Q: How long does the IVF process take?
A: The duration varies depending on individual health factors and the treatment plan advised
   by the specialist.
Q: Do both partners need evaluation?
A: Yes, fertility assessment may involve both partners to ensure accurate diagnosis and planning.
Q: How can I book a consultation?
A: You can contact our care team directly or visit the hospital to schedule your appointment.
```

The full machine-made extract is `import/round19/guwahati-ivf-extracted.md` (git-ignored with the rest of `import/`).

## Step 2 — every swap made (old → new)

| Where | Guwahati text | Raipur text |
|---|---|---|
| Intro, para 1 | "At Neotia Bhagirathi **Women** and Child Care Centre, **Guwahati**, we understand…" | "At Neotia Bhagirathi **Woman** and Child Care Centre, **Raipur**, we understand…" (the Raipur site's own wording) |

That is the only swap the copied text needed: "Guwahati" appears nowhere else in the copied copy (the FAQs are location-free), and "Assam" appears nowhere on the Guwahati page's body at all.

**Not copied, by the brief's own rules (word for word, for the record):**

- The Guwahati H1 "**IVF & Fertility Consultation in Guwahati**" — the Raipur page title stays as it is (the rendered H1 is "Fertility care", from the client's final 2 Dec document; the department is named "IVF & Reproductive Medicine" in the nav). Unchanged.
- The three Guwahati doctors (Dr. Pratibha Pasari Agarwal, Dr. Biswajit Bayan, Dr Shreemanti Bhattacharyya), their qualifications, AMC registration numbers and timings. The Raipur page's doctor-card logic is unchanged: no Raipur doctor is assigned to the IVF department, so the page shows no doctor list — exactly as before this round — and the booking band's doctor dropdown still renders.
- The Guwahati booking-section heading "**Book Your Appointment**" and CTA label "**Book Your IVF Consultation Today**" — the Raipur booking components (hero booking card, booking band, their headings and labels) are functional elements and stay word-for-word as they were.
- Phone, WhatsApp, email, address, map, images: all Raipur values from `siteInfo` / the page's existing assets. Nothing Guwahati-specific was downloaded or used.

## Left out – needs Pratik's confirmation

**Nothing.** Every copied sentence was checked against the leave-out list (years of operation / "since…", patient or baby counts, success rates, regional "first/only/best" claims, awards or accreditations, "North East"/Guwahati places, centre-specific equipment claims) — the Guwahati body copy is generic throughout and contains none of these, so no sentence had to be left out as untrue for Raipur. ("Integrated women and childcare under one roof" was kept: Raipur is a woman and child care centre.)

## Step 3 — section mapping (Guwahati block → existing Raipur component)

The Raipur v4 template renders a fixed component order (intro + side list → cards → facility → FAQs → doctors → booking → contact + heritage). Every Guwahati block went into an **existing** component — no new component or style was created:

| Guwahati block | Raipur v4 component |
|---|---|
| Banner tagline ("Advanced reproductive care with expert guidance…") | `content.heroLine` — renders as the lead line of the intro section |
| "A Trusted Start to Your Parenthood Journey" + 2 paras | `content.intro` |
| "Why Choose Our Fertility Care" (5 cards) | `content.lookAfter` — the tick-list beside the intro (same slot the old "How we start" list used). *Order note:* the template shows this beside the intro, so it reads before the services card, whereas Guwahati shows it after; the fixed, approved template order rules. |
| "Comprehensive IVF & Fertility Services" (para + 5 cards + para) | `content.cards[0]` — para / list / para blocks |
| "Our Approach to Fertility Care" (subtitle + 4 titled steps) | `content.cards[1]` — para + `sub`-heading/para pairs (steps render as H3 sub-headings inside the card, closest existing component to Guwahati's step cards) |
| "Your journey deserves the right care, guidance, and expertise." (standalone heading strip) | `content.cards[2]` — a heading-only card (closest existing component; the template renders a card with no body blocks cleanly) |
| "When Should You Consider an IVF Consultation?" (5 heading-only cards) | `content.cards[3]` — one list of 5 items (closest existing component; Guwahati's items are single-line card titles) |
| "Advanced Facilities & Clinical Support" (4 cards) | `content.facility` — the tick-list facility component |
| 6 FAQs | `departments[].faqs` — the existing FAQ accordion; its FAQPage JSON-LD is generated from the same array |
| CTA button, booking section, doctors | not copied (see above) — the page's own booking and doctor components are unchanged |

`cardsHeading` is `''` (the Round 17 mechanism), so the cards carry the document's own H2s. Heading outline of the new content: H1 → H2 sections → H3 step/FAQ headings — **no skipped levels in the content**. (The site-wide hero booking card and callback modal use H5s — "Book An Appointment" / "Request A Callback" — a pre-existing pattern on every page, unchanged and identical before/after this round.)

One honest note on the brief's banned-strings list: the word "Guwahati" does appear once on the rendered page — in the **pre-existing "Our heritage" card** ("Through our hospitals in Kolkata, Siliguri and Guwahati…"), the client's own approved copy, present on every v4 page before this round and required to stay by the Round 17 tests. The new test scans the whole page with only that shared section cut out (the same carve-out `tests/test_seo.js` already uses for the heritage blocks), and verifies the heritage sentence itself is unchanged.

## Removed old copy (restorable)

Archived in `departments[].contentArchive.round19prev` (both files); previous FAQs (`faqsArchiveRound19`) were an empty list. Replaced copy, word for word — source: `brand-assets/Raipur_Department_Pages_Content.docx` (client final, 2 Dec 2026):

- **Hero line:** Trying for a baby? Talk to us.
- **Introduction:** If you have been trying for a baby for a year (or six months if you are over 35), talk to us. Our gynaecologists start with simple tests for both partners and explain what they show.
- **How we start:** Simple tests for both partners · A clear explanation of the results · Hysteroscopy or laparoscopy to find and treat causes such as blocked tubes, fibroids, polyps or endometriosis

Kept unchanged (not copy, functional/config): `h1` "Fertility care", the hero buttons ("Book a fertility consultation" / "Call 0771 6515000"), the booking band copy, `jumpLinks` (empty), the key-facts band, the contact block and the heritage card.

## Suggested meta (NOT applied — suggestion only)

The IVF page's live meta is unchanged this round (title "Fertility Care in Raipur | Neotia Bhagirathi", description "Fertility consultations for couples in Raipur at Neotia Bhagirathi Woman and Child Care Centre, Devendra Nagar."). The Guwahati page's meta, with the swap, would be:

- Title: `IVF & Reproductive Medicine in Raipur | Neotia Bhagirathi`
- Description: `Looking for IVF and reproductive medicine in Raipur? Get expert consultation, personalised care, and advanced fertility support. Call 0771 6515000.` (the Guwahati original ends "Call +91 361 7115000"; any Raipur version must use 0771 6515000)

## Contact details and siteInfo — proven unchanged

- `siteInfo` SHA-256 before and after the sync, in **both** files: `fa3f8744f6547432e69fdc99b80ace43296442bb047363911706bf45a9bdfb4d` (identical). The test suite re-runs the sync and asserts `siteInfo` byte-for-byte and whole-file idempotence on every `npm test`.
- Object-level diff of the pre-sync backup vs the synced local DB: the **only** record that differs is the `ivf-and-reproductive-medicine` department (fields `content`, `faqs`, `contentArchive`, `faqsArchiveRound19`). Header, footer, contact band, booking form: untouched (no frontend file edited).
- On the rendered IVF page: email `connect.nbwcccrpr@neotiahealthcare.com` (mailto), phone `0771 6515000` / `tel:+917716515000`, WhatsApp `https://wa.me/919147246111`, address "Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001" — all verified by `tests/test_round19.js`. Phone links carry `translate="no"` (pre-existing markup, re-asserted by the test). *Note:* the four-card contact band is a homepage component (Round 17) and is not part of the speciality template — on this page the numbers show in the hero, booking band, contact block and footer, all from `siteInfo`, exactly as before.
- **Every other page renders byte-for-byte identically** before vs after this round (production server, CSRF token normalised): `/`, `/contact`, `/about`, `/events`, `/faq`, `/specialities`, `/find-a-doctor`, `/maternity-and-obstetrics`, `/gynaecology`, `/paediatrics-and-neonatology`, `/doctor/dr-veronica-yuel` — all SAME; only `/ivf-and-reproductive-medicine` differs.

## Admin panel

`/admin/services` keeps working on the page: the six new FAQs are editable in the existing FAQ fields, and `saveDepartment` merges form posts onto the stored record, so the v4 `content` object survives admin saves — the same editing model as the other v4 department pages (content blocks via the data/sync script, FAQs/SEO/name/tagline via the admin).

## Testing

| Gate | Result |
|---|---|
| `npm test` (17 suites) | 16 PASS, 1 FAIL — `cms`, the **pre-existing** production-mode case (secure session cookie over plain-HTTP localhost; proven pre-existing on clean `origin/main` in the Round 17 follow-up). Re-proven this round: the same suite **passes flawlessly** against a dev instance on port 3001. Everything else, including `seo`, `round17` and `tbc`, passes. |
| `tests/test_round19.js` (new, in `npm test`) | **91 passed, 0 failed** — every copied block renders exactly once; all banned Guwahati strings absent (heritage carve-out as above); one H1, unchanged title; 6 visible FAQs = 6 JSON-LD entries; Raipur contact values; facts band + heritage kept, no dept-shared; new copy on no other page; sync idempotent + `siteInfo` byte-identical across a re-run |
| `npm run smoke` | **102 passed, 0 failed** |
| `npm run perf` | On this machine, the same single-run picture as Rounds 16–17 (their reports: "single runs on this busy PC swing ±8 points… the gate is built for the idle Vercel preview"): veronica 99 and contact 96–97 pass everything; home 92 (LCP 3.11), maternity 87 (3.86), gynaecology 88 (3.77) and find-a-doctor 88 (3.78) fail the 90 / 2.5 s line **exactly as they did before this round** — none of those pages changed (byte-identical HTML, see above). The IVF page passes score (94), CLS and weight even inside the heated back-to-back gate run; only its LCP reads 2.96 s there, while clean runs of the identical tool give 1.75 s every time (see the before/after table). Run the gate against the idle Vercel preview for the real numbers: `npm run perf -- --base=<preview-url>`. |
| Horizontal overflow | none at 320, 360, 375, 414, 600, 768, 820, 1024, 1280, 1440, 1680, 1920, 2560 px (before and after) |
| Screenshots | `reports/round-19/ivf-{before,after}-{375,768,1024,1440}.png` (git-ignored like all report images). Same template, same components, same styles; the page is longer because the brochure copy fills components (cards, facility list, FAQs) that the template already provided and the old two-block copy left empty. |

## Perf on the IVF page, before vs after

The IVF page was also **added to the `npm run perf` budget** (`tools/perf-budget.js`, 1500 KiB like the other department pages), so it is gated from now on.

Lighthouse mobile (performance only), production server on localhost, identical invocation before and after. The "after" was run **three times**; all three runs returned the same numbers:

| Measure | Before | After (3 identical runs) |
|---|---|---|
| Performance (mobile) | 99 | **99** |
| LCP | 1.75 s | **1.75 s** |
| CLS | 0.002 | **0.002** |
| Transfer weight | 651 KiB | **653 KiB** (+2 KiB: the added copy and FAQ JSON-LD — text only, no new asset) |

The new content costs the page nothing measurable: no new image, script or style loads (the copy fills existing components), so LCP (the hero panel) and CLS are unchanged.

## Files changed (all uncommitted — read-only git, no commits made)

- `data/database.seed.json`, `data/database.json` — the IVF department only (content, faqs, archives); local DB backed up first
- `tools/round19/extract.js`, `tools/round19/sync-content.js` — new
- `tests/test_round19.js` — new; registered in `tests/run-all.js`
- `tools/perf-budget.js` — IVF page added to the perf gate
- `package.json` / `package-lock.json` — `cheerio` as a dev dependency (the extractor's HTML parser, per the brief)
- `import/round19/` — the saved page + extract (git-ignored)
- `reports/round-19.md`, `reports/round-19/*.png` (images git-ignored)

**No git commit, push, merge or rebase was run.** No frontend template, style or script file was changed. No secret was printed or committed.

---

## Addendum (7 Dec 2026, developer's instruction)

The standalone line **"Your journey deserves the right care, guidance, and expertise."** was removed from the IVF page. It had been carried as a heading-only card (`id="care-line"`, no body blocks) and rendered as a blank block, so the developer asked for it to go. `tools/round19/sync-content.js` no longer writes it (the comment in the script records why), `tests/test_round19.js` now asserts the line is absent (91 checks, all passing), and both data files were re-synced. The line remains available word-for-word here and in `import/round19/guwahati-ivf-extracted.md` should the client want it back with body copy.
