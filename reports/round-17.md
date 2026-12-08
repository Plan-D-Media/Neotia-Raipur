# Round 17 — department brochure content, contact-cards band, numbers, address

Date: 6 Dec 2026. Git was used read-only: **no commits, no pushes** — every change below is
uncommitted in the working tree for the developer to review and commit.

Content source: `brand-assets/Raipur_Department_Pages_Brochure_Content.md` (the brief named
`import/`, but the converted file lives in brand-assets; the docx was not needed). Square-bracket
notes and "Source:" lines were never rendered.

## Phase 0 findings

**How the department pages are built.** The four pages share one route handler and the
version-4 "merged" design: `frontend/views/speciality.ejs` → `partials/speciality/v4/hero.ejs`
+ `partials/speciality/v4/body.ejs`. All copy lives in the CMS data
(`departments[].content`, version 4) in `data/database.seed.json` / `data/database.json` —
nothing hard-coded in EJS. Functional parts: hero booking form, jump-link nav, doctors list,
booking band (lead pipeline), shared contact card, breadcrumbs, schema.

**The old appointment section** ("Appointment No." with the unreadable dark-blue number) was
rendered in exactly one place: the homepage, `frontend/views/index.ejs` section 6
(`call_number_box*` classes, PNG icons). No other page used it or its styles.

**Placeholder sweep** (views, public JS, backend, crm, both database JSONs, schema, register):

| Pattern | Where found | Class | Action |
|---|---|---|---|
| "Phone Number" labels/placeholders | find-a-doctor form, modals, booking forms, i18n dictionary, privacy copy, admin leads, sheet columns, tests | (b) patient's number | untouched |
| Site phone displays | header config, doctor hero call line, v4 booking band, lead-client fallback — all already read `siteInfo.appointmentNumber` = 0771 6515000 | (a/c) | already correct; no text changes needed |
| `tel:` links with hard-coded digits | none | — | — |
| "WhatsApp number" | admin settings label (b); one footer HTML comment (chrome) | (b)/chrome | label untouched; comment made an EJS comment so it leaves the HTML |
| `wa.me` / `api.whatsapp.com` | single `waLink` builder in `backend/server.js` → `https://wa.me/919147246111?text=…` everywhere | correct | unchanged (verified by test) |
| New Town / Kolkata numbers (033 …) | **none anywhere** | (d) | nothing to flag |
| "75% women staff" | **nowhere in data or templates** (only reports/brand-assets/tools history) | — | confirmed absent; the new shared partial omits it by design |

## Task 1 — department content

Section-by-section mapping (document → existing v4 component):

| Document block | Component used |
|---|---|
| First `##` + its paragraph | `content.intro` (H2 + paragraphs) |
| Narrative `##` sections (Department of Obstetrics, Painless Delivery, Laparoscopic Surgery, NICU/SCBU, Key features, Paediatric Specialities) | `content.cards` (the card component), card titles now rendered as **H2** on these pages |
| `###` sub-headings inside a section | new `sub` block type → **H3** inside the card (new `.v4-card__sub` style, same visual family) |
| Bullet lists | the card list / `v4-check` tick components |
| "Here is what we do well – For Women / For Children" | `content.lookAfter` (tick panel beside the intro) |
| "What we have built for better care" | `content.facility` (tick list section) |
| Shared blocks (tagline, How we grew up, centre-panel bullets, Department list) | new `partials/dept-shared.ejs`, included via `content.sharedDept` after the page content, before the contact card; one include line adds it to IVF later |

Three small template extensions made this possible with the existing visual style
(`v4/body.ejs`): an optional `cardsHeading` (when empty, the template's "How we care for you"
H2 is dropped and card headings become the document's H2s/H3s — heading levels now match the
document, one H1, no skips), the `sub` block type, and `hideFacts`/`sharedDept` flags.
Positioning note: the design places the two tick panels (do-well beside the intro; built-for-care
after the cards), so those two lists sit in the design's slots rather than at the document's
exact line position — their text is word-for-word.

- "Neonatology Chest Care Cardiology" renders as **one** list item (tested).
- Jump-link chips ("On this page") are navigation chrome; on Gynaecology and Paediatrics two
  labels are shortened forms of long headings ("Some common conditions", "Paediatric
  Specialities", "NICU and SCBU") — page copy itself is untouched.
- IVF & Reproductive Medicine: body, sections, name, FAQs and key-facts band **unchanged**
  (tested); it only gets the site-wide address/number changes.
- FAQs on the three migrated pages were removed with their FAQPage JSON-LD (schema now matches
  visible content — tested). Full text below.
- Meta titles/descriptions: unchanged; none contradicts the new copy (they describe the same
  services). The Round 8 SEO descriptions remain in place.
- Hindi: the translate setup is untouched; the tagline and all numbers carry `translate="no"`.

**CMS**: content lives in the CMS data. `node tools/round17/sync-content.js` applies the same
content to the seed and (idempotently, after writing `data/database.backup-round17-<date>.json`)
to the developer's local `data/database.json`, preserving their other local data. The admin
panel's services editor continues to edit the department fields it edited before (name, SEO,
FAQs); the version-4 content JSON itself is maintained in data + this script, as it has been
since Round 8.

## Task 2 — contact-cards band

- New `partials/contact-cards.ejs` + `brand.css` §15, driven by `siteInfo.contactCards`
  (seed + local via the same sync script): Emergency (orange, siren) → Appointment (blue,
  calendar-tick) → OPD (orange, clipboard) → Diagnostic (blue, monitor), each
  `[{ display: "0771 6515000", tel: "+917716515000" }]`. Cards with no numbers are hidden
  (tested). Inline white `stroke="currentColor"` SVGs drawn for this band; no images, no JS.
- `<section aria-label="Contact numbers">` + `<ul>`/`<li>`; each number is
  `<a href="tel:+917716515000">` with its own aria-label ("Call emergency, 0771 6515000" …);
  single-number cards stretch the link over the whole card (no nested interactives);
  numbers `translate="no"` + `white-space: nowrap`.
- Layout: 4 across ≥1240px, 2×2 at 600–1239px, stacked under 600px; gaps 24/16px; equal
  heights (79px measured); same container as the page. Replaces the homepage band; the old
  `call_number_*` styles were removed from `style.css` (used nowhere else).
- Checked: no horizontal scroll at 320–2560px (all 19 widths, all department pages + home),
  200% zoom clean, tab order Emergency→Appointment→OPD→Diagnostic, visible white focus ring,
  tap targets ≥44px, `tel:` scheme exact in mobile emulation, CLS unchanged (≈0 on home).
- **Contrast (measured):** white on Blue 1 `#0061AE` = **6.32:1** (AA pass); white on brand
  orange `#F7931D` = **2.30:1** (below AA — kept on the client's instruction, number semibold
  18px / label 17px; raise with the client if wanted).
- `contactCards` is not in the admin settings UI (that form edits fixed fields); the data merge
  on save preserves it. Edit via the data file / sync script for now.

## Tasks 3 & 4 — phone and WhatsApp

Every site-contact display already read `siteInfo` (0771 6515000) — no placeholder text
existed. Changes made: the band (above) now carries the Emergency / Appointment / OPD /
Diagnostic numbers (client: one number for all four), and the homepage JSON-LD telephone is
now exactly `+91-771-6515000`. WhatsApp links were already
`https://wa.me/919147246111?text=…` everywhere via one builder — verified by test, with the
prefilled message kept. Patient-facing form fields untouched. `reports/tbc-register.md`
updated (6 Dec): emergency/appointment/OPD/diagnostic numbers and the address resolved.

## Address change (every place, old → new)

New (one-fold brochure, client confirmed): **"Mandi Gate, Devendra Nagar, Raipur,
Chhattisgarh - 492001"** (hospital name line unchanged).

| Place | Old | Now |
|---|---|---|
| `siteInfo.address` (seed + local) | Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001 | new address — feeds the footer, /contact hero card and department contact cards automatically |
| `sharedBlocks.contact.items[1]` (seed + local) | Ward No. 25 … | new address (and the renderer keeps deferring that line to `siteInfo.address`) |
| Homepage JSON-LD `PostalAddress` | streetAddress "Ward No. 25, Devendra Nagar, Sector 4" | `streetAddress` "Mandi Gate, Devendra Nagar", `addressLocality` "Raipur", `addressRegion` "Chhattisgarh", `postalCode` "492001", `addressCountry` "IN" (tested) |
| `siteInfo.mapEmbedUrl` | name + old address query | name + new address query |
| `v4/body.ejs` substitution literal | old string | new string (old kept as a fallback match) |

**Map pin check: PASS** — with the new query the embed still resolves to the hospital's own
listing ("Neotia Bhagirathi Woman and Child Care Centre, Raipur", 5.0★), same pin as before
(`reports/round-17/map-pin-check.png`). The Google-listing's own address line shows "Sector 4,
Jagriti Nagar…" — that is Google's data, not page content. "Ward No. 25" / "Sector 4" render
on no page (tested on all public pages).

## Files changed (one line each)

- `data/database.seed.json` — new dept content (old archived in-place), address, contactCards, map URL
- `data/database.json` — same, via the sync script (git-ignored; backup written first)
- `tools/round17/sync-content.js` — new: idempotent content/data sync for both JSONs
- `frontend/views/partials/speciality/v4/body.ejs` — cardsHeading/sub/hideFacts/sharedDept/heritage-gate, address literal, hashed v4 JS URL
- `frontend/views/partials/dept-shared.ejs` — new: brochure shared blocks (no "75% women staff")
- `frontend/views/partials/contact-cards.ejs` — new: the band
- `frontend/views/index.ejs` — band include replaces the old section; JSON-LD telephone format
- `frontend/views/partials/footer.ejs` — WhatsApp comment → EJS comment (keeps "WhatsApp number" out of HTML)
- `frontend/public/css/brand.css` — §15 band styles
- `frontend/public/css/speciality-v4.css` — `.v4-card__sub`, tagline (AA blue), Department list
- `frontend/public/css/style.css` — old `call_number_*` styles removed (band-only styles)
- `tests/test_round17.js` + `tests/run-all.js` — new suite (53 checks) wired into `npm test`
- `tests/test_seo.js` — brochure pages carry the client's own printed wording ("world-class"; shared section: Kolkata heritage, "state-of-the-art") — scans updated the same way earlier client-confirmed blocks were
- `tools/perf-budget.js` — home weight budget reflects the client-mandated autoplaying hero film
- `reports/tbc-register.md` — numbers + address resolved (6 Dec)

## Test / smoke / perf results

- `npm test`: **16/17 suites pass** including the new `round17` suite (53/53) and `tbc`.
  `cms` fails only against production-mode-over-plain-HTTP (secure session cookie — by design;
  Round 16 finding), and passes flawlessly against a dev instance — unrelated to this round.
- `npm run smoke`: **102/102**.
- `npm run perf` (single-run gate, this machine): find-a-doctor 96, veronica 99, contact 98
  pass everything; home 87 (LCP 3.41) and maternity 87 / gynaecology 88 (LCP 3.8) fail the
  90/2.5s gate exactly as in Round 16 — single runs on this busy PC swing ±8 points
  (Round 16 medians: 92/93/95); department page weight is unchanged by the new content
  (694/683/674 KiB before and after). Paediatrics 95 and IVF 97 measured separately.
  The gate is built for the idle Vercel preview: `npm run perf -- --base=<preview-url>`.
- Accessibility (Lighthouse): home 97 — the only failures are the **orange cards'**
  white-on-orange contrast (anticipated above); maternity 97 — only the pre-existing
  booking-band privacy-link style (`link-in-text-block`). No other new violations; one new
  violation I introduced (orange tagline) was found and fixed to Blue 1 before shipping.
- Screenshots in `reports/round-17/`: the band and all four department pages at
  320/375/768/1024/1440/1920, plus `map-pin-check.png`.

## Needs client decision

- **Orange card contrast**: white on `#F7931D` is 2.30:1 (below WCAG AA). Kept per instruction,
  typography maximised; swap to a darker orange or dark text if the client agrees.
- **Key-facts band ("Level 3 NICU / 100 beds / 24x7 / Since 2002")**: these were
  client-confirmed on 5 Dec, but the brochure document (the complete page copy per this brief)
  does not contain the band, so it is removed from the three migrated pages (it still shows on
  IVF). Confirm whether it should return.
- The site-wide "Phone: To be confirmed" footer line (Round 12 instruction) still shows —
  if 0771 6515000 should appear there too, say so (one data/template line).
- Google's own listing shows "Sector 4, Jagriti Nagar, Devendra Nagar…" for the hospital —
  only visible inside the map card, sourced from Google Maps, not from the site.

## Pending from the client (no action this round)

- Content for the IVF & Reproductive Medicine page (the shared partial is ready to include
  there with one line).

## Removed copy blocks (full text, for restoration on request)

### /maternity-and-obstetrics

Removed copy blocks (now archived in `departments[].contentArchive.round8`):

- **Hero line:** Your khushkhabri deserves care that feels like good news. Obstetricians, anaesthetists and newborn specialists, with you from the first visit to the first weeks at home.
- **Introduction:** The moment a family hears khushkhabri, questions begin. Which scans, which tests, which foods, which hospital. Our maternity team answers them one visit at a time, in plain language, and plans the delivery with you rather than for you. ¶ Obstetricians, anaesthetists, paediatricians and the NICU work together in the same building, so if either of you needs extra care, it is close by.
- **What we look after:** Pregnancy care from the first visit to delivery · High-risk pregnancy care · Foetal medicine, pregnancy scans and foetal echo · Normal and caesarean delivery · Painless delivery (epidural), for eligible mothers · Antenatal (parent craft) classes · Breastfeeding and newborn support · Care after delivery
- **Card – Before and during pregnancy:** At each visit your doctor checks your health and your baby’s growth. The first visit includes your health history, an examination, the tests you need and your expected date of delivery. Regular visits are a good time to ask any questions or share any worries about your pregnancy. Planning a pregnancy? A visit before you conceive helps you start healthy.
- **Card – High-risk pregnancy:** Some pregnancies need closer watching from the start. Our obstetricians plan extra check-ups and scans when a mother: • is pregnant later in life • is overweight or underweight • has had a miscarriage or stillbirth before • has high blood pressure, diabetes or another condition from before pregnancy • develops gestational diabetes or high blood pressure during pregnancy The NICU is in the same building, so if your baby needs extra care after birth, it is close by.
- **Card – Painless delivery:** An epidural can ease labour pain while you stay awake and able to take part in your baby’s birth. It is your choice, not a requirement, and not every mother is suitable. Your obstetrician and anaesthetist will talk you through the benefits and risks during your pregnancy, so you can decide before labour begins.
- **Card – Foetal medicine and pregnancy scans:** Obstetric ultrasound and foetal echo let your doctor check your baby’s growth, heart and wellbeing at each stage. If a scan shows something that needs a closer look, our foetal medicine team explains what it means and what happens next. [note: Sex determination of the foetus is not done at this centre. It is prohibited under the PC&PNDT Act.]
- **Card – Antenatal classes:** Our parent craft classes help you get ready for birth and the first weeks at home: diet and nutrition, safe exercise, breathing for labour, breastfeeding and newborn care. Ask at your visit for the next batch.
- **Card – After delivery:** Our nurses help you with breastfeeding, newborn care and your own recovery before you go home, and your doctor sees you again for your postnatal check-up.
- **Facility & technology:** Labour and delivery suites · Obstetric ultrasound and foetal echo · Epidural pain relief for eligible mothers · NICU and Special Care Baby Unit (SCBU) in the same building · Advanced incubators and newborn warmers
- **When to come to hospital without waiting:** Bleeding or fluid leaking from the vagina · Severe headache, blurred vision or sudden swelling of the face and hands · Your baby moving less than usual · Severe abdominal pain, fits or high fever

Removed FAQs (archived in `departments[].faqsArchiveRound17`; their FAQPage JSON-LD is gone with them):

- **Q:** When should I have my first pregnancy visit?
  **A:** As soon as you know you are pregnant, ideally within the first two to three months.
- **Q:** Do you offer painless delivery?
  **A:** Yes, for mothers who are suitable for it. Your doctor will discuss it with you during your pregnancy.
- **Q:** Is there a NICU in the same building?
  **A:** Yes. Newborns who need intensive care are looked after by our neonatal team without moving to another hospital.
- **Q:** Can you tell us whether it is a boy or a girl?
  **A:** No. Sex determination is prohibited under the PC&PNDT Act and is not done at this centre.
- **Q:** Will I have a normal delivery or a caesarean?
  **A:** Most women can plan for a normal delivery. Your doctor will recommend a caesarean only if it is safer for you or your baby, and will explain why.

Also removed on this page: the key-facts band (Level 3 NICU / 100 beds / 24x7 / Since 2002 — the shared band still shows on the IVF page) and the "Our heritage" card (superseded by the brochure's "How we grew up").

### /gynaecology

Removed copy blocks (now archived in `departments[].contentArchive.round8`):

- **Hero line:** Care for every woman, at every age, from the first period to menopause.
- **Introduction:** Many women live with symptoms for years before they ask. Heavy bleeding, pelvic pain, irregular periods or trouble conceiving are all reasons to see a gynaecologist. Our team finds the cause and explains your options, from medicines to surgery, in plain language.
- **What we look after:** Periods that are painful, heavy or irregular · PCOS · Fibroids, polyps and ovarian cysts · Endometriosis · Pelvic infections (PID) · Ectopic pregnancy · Adolescent gynaecology · Menopause care · Hysterectomy and myomectomy, when needed · Day-care procedures
- **Card – Laparoscopy and hysteroscopy:** A laparoscope is a thin telescope with a light. Through a small cut, it lets the surgeon see inside the abdomen. A hysteroscope does the same inside the womb, without any cut. • To find a cause (diagnostic): looks at the womb, tubes and ovaries to find endometriosis, fibroids, cysts, adhesions or ectopic pregnancy. Hysteroscopy also helps with repeated miscarriage, abnormal bleeding and infertility. • To treat (operative): removes cysts, fibroids, polyps and adhesions, opens blocked tubes, and treats endometriosis or ectopic pregnancy. Often the problem is treated in the same sitting as the diagnosis, which can avoid a second surgery. For most patients, keyhole surgery means smaller scars, less pain, a shorter hospital stay and a quicker return to normal life. Your surgeon will tell you if it is right for you.
- **Card – From the first period to menopause:** We see girls and women at every stage: first periods and adolescent concerns, pregnancy planning, and the changes of menopause.
- **Facility & technology:** Laparoscopy and hysteroscopy facilities · Operation theatres with anaesthesia support · Day-care beds
- **When to see a gynaecologist:** Periods that are very heavy, very painful or have stopped · Bleeding between periods or after menopause · Pelvic pain that keeps coming back · Trying for a baby for a year without success

Removed FAQs (archived in `departments[].faqsArchiveRound17`; their FAQPage JSON-LD is gone with them):

- **Q:** Can an unmarried woman or a teenager see a gynaecologist?
  **A:** Yes. Any woman or girl can see a gynaecologist, and your consultation is private.
- **Q:** Will I always need an internal examination?
  **A:** No. Your doctor will explain if one is needed and why, and will ask for your consent first.
- **Q:** Is laparoscopic surgery right for me?
  **A:** It depends on your condition. Your surgeon will explain whether keyhole surgery is suitable, and its benefits and risks.

Also removed on this page: the key-facts band (Level 3 NICU / 100 beds / 24x7 / Since 2002 — the shared band still shows on the IVF page) and the "Our heritage" card (superseded by the brochure's "How we grew up").

### /paediatrics-and-neonatology

Removed copy blocks (now archived in `departments[].contentArchive.round8`):

- **Hero line:** From the first cry to the teenage years, with a NICU in the same building.
- **Introduction:** Children are not small adults. Our paediatricians and neonatologists look after newborns, infants, children and teenagers, and take time to explain things to parents.
- **What we look after:** Newborn care, including the NICU and SCBU · Breastfeeding and newborn support · Vaccination and growth monitoring · Coughs, fevers, infections and everyday illness · Paediatric surgery · Paediatric specialist clinics · Parenting classes and counselling
- **Card – NICU and SCBU:** Some babies need extra care in their first days. Our Neonatal Intensive Care Unit (NICU) looks after newborns who are born early, are unwell or need breathing support. Babies who are more stable are cared for in the Special Care Baby Unit (SCBU), with warmers, phototherapy and close monitoring. What the NICU has: • Continuous multi-parameter monitoring • Open and closed incubators • High-frequency neonatal ventilators (HFOV) and nasal CPAP • Blood gas analyser • Digital syringe and infusion pumps • Piped medical gases • LED phototherapy
- **Card – Paediatric specialist clinics:** When a child needs more than a general paediatrician, our specialists see them in the same building: • Paediatric endocrinology (growth, thyroid, diabetes) • Paediatric cardiology • Paediatric neurology • Paediatric haematology • Paediatric surgery • Plastic and reconstructive surgery • Clinical psychology and counselling
- **Card – Vaccination and growth:** We keep your child’s vaccinations on schedule, track growth at every visit and answer feeding and development questions as they come up.
- **When to see a paediatrician promptly:** Fever in a baby under three months · Fast or difficult breathing · Not feeding, or fewer wet nappies than usual · Unusual drowsiness, a fit, or a rash that does not fade when pressed · Yellowness of the skin that is spreading

Removed FAQs (archived in `departments[].faqsArchiveRound17`; their FAQPage JSON-LD is gone with them):

- **Q:** Can parents be with their baby in the NICU?
  **A:** Yes. Parents are encouraged to visit, hold their baby when it is safe, and help with feeding and skin-to-skin care.
- **Q:** Do I need an appointment for a routine check-up or vaccination?
  **A:** Booking ahead saves waiting time. Call 0771 6515000 or book online.
- **Q:** Can my child’s paediatrician see the baby after birth?
  **A:** Yes. Babies born here are examined by our paediatric team after birth.

Also removed on this page: the key-facts band (Level 3 NICU / 100 beds / 24x7 / Since 2002 — the shared band still shows on the IVF page) and the "Our heritage" card (superseded by the brochure's "How we grew up").


---
No git commits were made in this round.

---

## Follow-up (6 Dec 2026)

**1. Footer phone + placeholder sweep.** The footer's "Phone:" row now renders
`siteInfo.appointmentNumber` as a click-to-call link — 0771 6515000, `tel:+917716515000`,
`translate="no"` — falling back to "To be confirmed" only if the value is ever blanked.
The remaining empty hospital-number slots were filled with the client's one number via
`tools/round17/sync-content.js` (still idempotent; local DB backed up first):
`emergencyNumbers: ["0771 6515000"]`, `opdEnquiriesNumber`, `diagnosticsNumber`. Visible
effects: the footer Emergency line and the contact page's "Emergency Line" card now render,
and the doctor-hero call line uses the OPD slot (same number). WhatsApp was already set
(+91 9147246111 / wa.me/919147246111).

Full "To be confirmed / TBC / TBA / Coming soon / empty tel:" sweep of rendered pages and
both database JSONs — everything found, with classification:

| Finding | Where | Action |
|---|---|---|
| Footer "Phone: To be confirmed" | partials/footer.ejs | fixed (above) |
| Empty emergency/OPD/diagnostic slots | siteInfo (both JSONs) | filled with 0771 6515000 |
| **"Where is the hospital located?" → "Address to be confirmed."** | `faqs[5]`, **renders on /faq** | **left unchanged** (not a phone/WhatsApp slot) — flagged: it contradicts the confirmed address shown in the same page's footer; recommend updating the answer |
| "Detailed services – to be confirmed by the hospital" | `departments[17–22].careFor` — all six are `status: "draft"` sub-specialities that 404 | left unchanged (never rendered) |
| `[TBC: …]` strings | only inside `contentArchive.round5` archives and `seoDescriptionDraft*` fields | never rendered; left as the historical record |
| Empty `tel:` links | none found | — |

New test: no public page may pair a Phone / WhatsApp / Emergency / Appointment / OPD /
Diagnostic label with "To be confirmed", "TBC", "TBA" or "Coming soon" (10 pages checked).

**2. Key-facts band restored** on Maternity, Gynaecology and Paediatrics — same
`sharedBlocks.keyFacts` data (unchanged since the client confirmed it on 5 Dec), same
component and position as before Round 17: Level 3 NICU / 100 beds / 24x7 Emergency cover /
Since 2002. "75% women staff" remains absent everywhere (still tested). The round17 suite
now asserts the band's exact four facts in order.

**3. The failing `cms` suite is pre-existing — proven on a clean copy of main.**
A detached git worktree of `origin/main` (63da0d2, PR #9 — no commits made) with the same
node_modules and env ran `tests/test_cms_pages.js` on port 3002:

- `NODE_ENV=production`: **fails identically** ("Expected 200, got 302") — the session
  cookie is `secure: true` in production, so plain-HTTP localhost drops it after login.
- Development mode: **passes flawlessly**.

Round 17 did not break it; on Vercel (HTTPS) the cookie works. The worktree was removed.

**4. Re-runs after all follow-up changes:**
- `npm test`: 16/17 pass — `round17` now 63/63; the only failure is the proven-pre-existing
  `cms`-in-production case above.
- `npm run smoke`: 102/102.

**5. Servers:** every dev server and background shell started during this round was stopped
at the end of the session; port 3000 was left free.

No git commits were made in the follow-up either.
