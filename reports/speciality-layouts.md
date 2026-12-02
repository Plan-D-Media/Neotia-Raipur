# Speciality page layouts: default and alternative

Round 2, for the client to compare. Both use the same content (`departments[]` in the data), the same brand tokens, the same booking form and the same section content. Only the arrangement differs.

| | Default (all 13 pages) | Alternative (Obstetrics only) |
|---|---|---|
| URL | `/obstetrics-gynaecology` (and every other speciality) | `/obstetrics-gynaecology?layout=alt` (not linked anywhere) |
| Template | `views/speciality.ejs` + `views/partials/speciality/hero.ejs` + `sections.ejs` | `views/speciality-alt.ejs` |
| Hero | Full-width band on the section grey. The person from the banner image on one side (`heroImageSide`), the breadcrumb, H1, one-line tagline and the **booking form as a white card** on the other side. Pages without an image get a brand-blue hero with the plus mnemonic. | Same hero without the card: image, breadcrumb, H1 and tagline only, so the hero is shorter. |
| Booking form | Inside the hero card, compact: step 1 Patient Name + Mobile, step 2 Speciality (pre-selected) + Doctor + Date. | A **compact horizontal bar directly under the hero**, same two steps, fields in one row. On desktop it stays in view (sticky under the header and action bar) while the visitor reads. |
| Content | Stacked sections, same order on every page, alternating white and grey: Overview → What we care for → Your care journey → Our doctors → Experience our facility → FAQs → closing CTA band. Each section reveals softly on scroll (off with reduced motion). | **Tabbed area** (Overview / Conditions / Care journey / FAQs) with roving-tabindex keyboard support, then the same Our doctors, Experience our facility and CTA band. `#faqs` in the URL opens the FAQs tab. |
| Page length | Longer; everything is visible without interaction and every section is crawlable in flow. | Shorter above the doctors; one block is visible at a time. |
| Mobile (≤ 768) | Image as a short band on top, then H1, then the card. Fields and Next are visible without scrolling, above the fixed bottom bar. | Image band, H1, then the bar (static on mobile) and the tabs. |
| Pros | Booking is the first thing in view on every device; scannable; no hidden content for search engines or screen readers; consistent rhythm across all 13 pages. | Tighter page; the sticky bar keeps booking within reach while reading; tabs suit visitors who know what they are looking for. |
| Cons | Longer scroll; the hero is tall on desktop when the form card is open. | Tabs hide content behind a click (FAQs in particular); the sticky bar competes with the action bar on desktop; two sticky elements cost vertical space on small laptops. |

## Our recommendation

Keep the **default layout**. It puts the appointment form in the first screen on every device (the client's main goal), keeps every section visible to visitors and to search engines, and gives all 13 pages the same rhythm. The alternative is worth considering only if the client prefers a shorter page and accepts that conditions and FAQs sit behind tabs.

## What is shared

- Content fields: `tagline`, `overview`, `careFor[]`, `journey[]` (default steps in `careJourney`), `media[]`, `faqs[]`, `heroImage`, `heroImageSide`, `seoTitle`, `seoDescription`.
- Partials: `views/partials/booking-form.ejs` (variants `card`, `page`, `bar`), `views/partials/doctor-card.ejs` (Quick Booking), `views/partials/breadcrumb.ejs` (nav + BreadcrumbList), `views/partials/plus-mnemonic.ejs`.
- Behaviour: `public/js/round2.js` (reveal, slider, tabs, Quick Booking pre-selection), `public/js/custom_form.js` (2-step submit), `public/js/speciality-extras.js` (FAQ accordion).
- Styles: `public/css/brand.css` §9; spacing from `public/css/brand-tokens.css`.


## Round 4: the four pages and `layoutVariant`

The four Round-4 pages (`/paediatric`, `/gynaecology`, `/maternity-and-obstetric`, `/ivf-and-reproductive-medicine`) carry their content in `departments[].content` with `version: 2` (imported from the client's Guwahati pages, see `docs/guwahati-content-notes.md`) and render through `views/partials/speciality/content-v2.ejs`. The hero (H1 + booking form + image) is unchanged. Below it the sections follow the source order, then Our doctors, Why Choose, Experience our facility, FAQs, closing CTA band. Mid-page "Book" CTAs scroll to the hero form; the form is never repeated.

`departments[].layoutVariant` picks how the body is laid out:

| Variant | When | Layout |
|---|---|---|
| `standard` | set explicitly, or automatically when the body has 1,500 words or fewer | every section laid out in full: intro block with the plus device, icon card grid for the services, checklist for the symptoms, detail cards, alert-style panel for "when to seek immediate care", highlight band for the closing text, feature cards for Why Choose, accordion FAQs |
| `extended` | set explicitly, or automatically above 1,500 words | the services grid shows 8 cards plus "View all N services"; the middle sections (symptoms, details, when-to-seek, approach, facilities) collapse into tabs on desktop and an accordion on phones (the `ctabs` component from Round 3); everything else as in standard |

The automatic choice counts every word of the stored content (headings, paragraphs, cards, lists, CTA labels). Today all four pages are under 1,500 words (Paediatric 681, Gynaecology 719, Maternity 716, IVF 379), so they render as standard; set `layoutVariant: "extended"` on a department to switch it, or leave it empty to keep the automatic rule when the client's final content arrives.

Section kinds in the content model (`content.sections[].kind`): `intro`, `services`, `symptoms`, `details`, `urgent`, `urgent-list`, `closing`, `why`, `approach`, `facilities`; `placement: "after-doctors"` moves a section after Our doctors (Why Choose and what follows it on the source page). Block types: `p`, `cta`, `checklist`, `cards` (title, text, icon), `detail-cards` (title, text, list), `feature-cards` (title, text).

## Round 5: the client's Raipur pages (`content.version` 3)

The four pages are now `/paediatrics-and-neonatology`, `/gynaecology`, `/maternity-and-obstetrics` and `/ivf-and-reproductive-medicine`, with the client's own draft copy (`brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx`) in `departments[].content` (`version: 3`, English + `content.hi`), rendered by `views/partials/speciality/content-v3.ejs` in the document order: Introduction (two-column lead block), What we look after (icon card grids; sub-groups as titled groups, tabs on desktop / accordion on mobile when there are three or more, as on the Maternity page), the highlight panel ("What parents can expect" / "What a visit here feels like" / "What will feel different" / "Why couples may find it easier here": quote style, soft brand background, photo slot), the alert checklist ("When to see …" / "When to come to hospital without waiting": warning icon, light orange tint, the phone number as a click-to-call button), Experience our facility (placeholder), FAQs (accordion + FAQPage JSON-LD), Our doctors, the "Book a consultation" band (Call 0771 6515000, Book online, address) and the document's disclaimer in a small legal-note box. The Round-4 content is kept in `departments[].contentArchive`.

Word counts of the English body (hero lines, headings, bullets, FAQs, band, disclaimer): Paediatrics & Neonatology 587, Gynaecology 475, Maternity & Obstetrics 574, IVF & Reproductive Medicine 517. All four are far under the 1,500-word threshold, so `layoutVariant` resolves to `standard` automatically on every page (the `extended` behaviour, folding and tabbed middle sections, applies only to the version-2 renderer; version 3 has no middle sections to fold). `layoutVariant` is unset (`""`) on all four.
