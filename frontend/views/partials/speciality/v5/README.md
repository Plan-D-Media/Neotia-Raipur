# Speciality pages, content version 5 (Round 22 approved redesign)

These partials render a speciality page built to the designs the client approved in Round 22.
`frontend/views/speciality.ejs` dispatches on `departments[].content.version`, so a page moves to
this renderer the moment its stored content is version 5, and every other page keeps the version-4
renderer untouched.

Everything here is namespaced. The markup carries `rd-` classes and the stylesheet
`frontend/public/css/redesign.css` puts every rule under `.rd`, so the layer can be adopted by
another page (the homepage, for instance) without touching existing styles.

## The files

| File | What it renders |
|---|---|
| `body.ejs` | The page shell: loads `css/redesign.css` and `js/redesign.js` (deferred), then the hero, the page's own sections, the doctors block and the FAQ |
| `hero.ejs` | Breadcrumb, H1, the site's real 2-step booking form in a white card, the "Prefer to talk?" line, the photo with its two offset colour blocks and the plus badge, and the key-facts band. **Identical on every page** — no page-specific code |
| `sections/<slug>.ejs` | Only that page's own sections, in the order of its design |
| `doctors.ejs` | The doctor cards, from the shared doctor data. No profile links |
| `faq.ejs` | Native `<details>` accordion plus the FAQPage JSON-LD, from `departments[].faqs` (`{ question, answer }` — the site's schema everywhere) |
| `icon.ejs` | The icon set. Every path is copied from a design file, so an icon is the shape the design shows. `include('../icon', { name, size, strokeWidth })` |
| `doctor-avatar.ejs` | The placeholder avatar used when a doctor has no photo |

## Where the copy lives

Never in these templates. Each page's copy is stored in `departments[].content` and
`departments[].faqs`, written there from `tools/round22/content/<slug>.json` by
`node tools/round22/sync-content.js <slug>`.

Two scripts keep it honest:

- `node tools/round22/check-content.js [slug]` — every stored string must appear word for word in
  that page's approved design file. Run it after editing a content JSON.
- `npm run test:round22` — runs against every version-5 page: section order, that each stored
  string actually renders, the copy against the design, the ARIA, the FAQ JSON-LD against the data,
  the image variants, and that the booking form keeps its own backend.

Phone numbers, the address and the doctor list come from `siteInfo` / `doctors` through `contact`,
never from a design file. `contact.appointmentTel` gives the number as a dialable `tel:` value.

## Shared data that must not come from a design

The designs were drawn with placeholder chrome (their own header, footer, doctor list and a static
form). None of it is used. The header, footer, WhatsApp float and contact cards are the site's; the
doctor cards come from the real doctor data; and the booking form is `partials/booking-form.ejs`
unchanged — same endpoint, CSRF token, field names, validation, gclid/fbclid capture, success flow
and lead pipeline. It is only restyled, by `.rd` rules that target its real class names
(`.bk-form`, `.bk-steps`, `.bk-field`…).

## Behaviour

`frontend/public/js/redesign.js` is one deferred external file with three independent modules. A
page without one of these markers simply has nothing wired, so there is no per-page JavaScript and
the page needs no inline script.

| Marker | Interaction | Contract |
|---|---|---|
| `data-rd-filter="<name>"` on a wrapper | Filter chips | Chips are `[data-rd-chip="<id>"]`; cards in the same `<section>` are `[data-rd-key="<id>"]` (space-separate several). The reserved id `all` clears the filter. Unmatched cards get `.rd-cond--dim` and matched ones `.rd-cond--hl`, so the grid never reflows. An optional `[data-rd-filter-note]` shows only while a filter is on |
| `data-rd-tabs="<name>"` on a wrapper | Tab panels | Standard tablist: each `[role="tab"]` has `aria-controls` pointing at its `[role="tabpanel"]`. Arrow keys (both axes, so a vertical list works), Home and End move and focus. Works for the horizontal tabs on Gynaecology and the vertical care journey on Maternity |
| `data-rd-accordion="<name>"` on the list | Accordion | Rows are `.rd-sg-item` with a `.rd-sg-btn` and a `.rd-sg-more`. One row open at a time; clicking the open row closes it |

State lives in `aria-pressed` / `aria-selected` / `aria-expanded` / `hidden` / `data-rd-open`, and
the stylesheet styles on those attributes. There is no separate "is-active" class that could drift
out of step with what assistive technology is told.

## Components

Tokens and the component rules are in `frontend/public/css/redesign.css`; the brand tokens it
builds on are in `frontend/public/css/brand-tokens.css`. Notable pieces, all reusable:

- Layout: `.rd-sec` (+`--alt` grey, +`--blob` for decoration), `.rd-wrap`, `.rd-g2` / `.rd-g3` /
  `.rd-g4` / `.rd-g5`, `.rd-stack--<gap>`, `.rd-blob`, `.rd-deco`
- Type: `.rd-h1`, `.rd-h2`, `.rd-lead`, `.rd-bp` (+`--hl` beige highlight, +`--note`),
  `.rd-ct` (+`--17`, `--22`), `.rd-eyebrow`, `.rd-cx`
- Cards and lists: `.rd-soft`, `.rd-cond` (+`--ta` / `--tb` tints, `--hl` / `--dim` filter states),
  `.rd-cond-ic`, `.rd-bub` (+`--48`, `--white`), `.rd-fac`, `.rd-adv`, `.rd-risk` + `.rd-risk-dot`,
  `.rd-ben`, `.rd-notice`
- Photo frames: `.rd-frame` plus a shape — `.rd-frame--soft-54` (5:4), `.rd-frame--soft-98` (9:8),
  `.rd-frame--leaf-43` (4:3 with the long bottom-right corner). `.rd-frame--intro` is the original
  name for the 5:4 shape and is kept so the Gynaecology markup did not have to change
- Interactive: `.rd-chips` / `.rd-chip`, `.rd-tabs` / `.rd-tab` / `.rd-jpanel` (horizontal tabs),
  `.rd-care` / `.rd-care-list` / `.rd-care-tab` / `.rd-care-n` / `.rd-care-panel` (vertical care
  journey), `.rd-sg` accordion, `.rd-faq` details
- Buttons: `.rd-btn` (orange), `.rd-btn-b` (blue), `.rd-btn-ol` (outline), `.rd-lnk`

Breakpoints are the designs': 1199, 991 and 640, plus `@media (hover: none)` and
`prefers-reduced-motion`.

## Adding the next page

1. Read its design file in `import/redesign/<page>/` and write `tools/round22/content/<slug>.json`.
2. `node tools/round22/check-content.js <slug>` until every string is verbatim.
3. Register its images in `tools/round22/make-images.js`, then `node tools/round22/make-images.js <page>`.
4. Write `sections/<slug>.ejs` from the components above; add a component only if the design has one
   that does not exist yet, and put its rule under `.rd` with tokens, never a hex value.
5. `node tools/round22/sync-content.js <slug>`, then `npm run test:round22`.
6. Checks in `tools/round22/checks/`: `compare.py` (design vs built at 375/768/1024/1440),
   `attribute.py` (accounts for every count delta), `behaviour_*.py`, `a11y.py`, `unchanged.py`.
