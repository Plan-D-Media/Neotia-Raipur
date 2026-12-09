# Neotia Bhagirathi Raipur — Web Design System

Source of truth for implementing the redesigned pages: IVF & Reproductive Medicine, Gynaecology, Maternity & Obstetrics, Paediatrics & Neonatology, and About Us. Follow it literally. When something is not covered here, match the closest existing pattern instead of inventing a new one.

Audience and tone: a woman and child care hospital. Everything should feel soft, gentle, calm and reassuring. Rounded shapes, pale tints, slow transitions. Nothing loud, nothing that jumps.

---

## 1. Non-negotiable rules

1. **One font, two weights.** Zen Maru Gothic only. 700 for headings, buttons, tabs, form labels and card titles. 400 for paragraphs, lists and captions. Never use 300, 500 or 600.
2. **Brand palette only** (section 2). No gradients, no new hues. The only extra colours are the pale tints listed in 2.2, which are derived from the palette.
3. **No duplicated content.** A sentence, list item or fact appears once per page. If two sources say the same thing, keep the better wording and drop the other. If a new item overlaps an existing one, merge rather than add.
4. **Do not invent copy, numbers or credentials.** Use only supplied content. Missing facts stay as obvious placeholders, never as made-up text.
5. **Soft hovers.** Content cards change background colour on hover. They do not lift, scale or drop shadows (the client rejected lift effects). Only buttons lift (2px).
6. **Header, service hero, facts band and footer are shared** across all pages and must be identical components, not copies.
7. **Accessible by default.** Real `<button>`, `<a>`, `<label>`/`<input>`; text contrast at least 4.5:1; touch targets at least 44px; `aria-hidden="true"` on decorative SVGs; respect `prefers-reduced-motion`.

---

## 2. Design tokens

### 2.1 Core colours (client brand sheet)

| Token | Hex | Use |
|---|---|---|
| `--blue-2` | `#0E4E95` | H1 on body pages, H2/H3, card titles, About hero panel, CTA block |
| `--blue-1` | `#0061AE` | Links, labels, eyebrows, active tabs/chips, icon strokes, secondary button |
| `--blue-hero` | `#16469D` | Service hero H1, facts band background, footer column headings (matches existing Raipur build) |
| `--orange` | `#F7931D` | Primary buttons, accents, active accordion icon, FAQ icon |
| `--orange-hover` | `#F9A443` | Primary button hover |
| `--ink` | `#222222` | Strong body text on tinted cards, input text |
| `--btn-ink` | `#093153` | Text on orange buttons, footer base colour |
| `--text` | `#4D4D4D` | Paragraphs |
| `--text-2` | `#666666` | Secondary text, captions, OPD timings |
| `--bg` | `#FFFFFF` | Section background |
| `--bg-alt` | `#F5F5F5` | Alternate section background, hero background |
| `--border` | `#DDDDDD` | Card borders, inputs |

### 2.2 Soft tints (derived, for the "soft" tone)

| Token | Hex | Use |
|---|---|---|
| `--beige` | `#FFF3E3` | Static beige cards, beige panels |
| `--beige-hover` | `#FFF6EC` | Beige hover state, blobs |
| `--beige-border` | `#F3DFC6` | Border on beige surfaces |
| `--sky` | `#E6F2FB` | Static light-sky-blue cards |
| `--sky-hover` | `#EEF5FB` | Blue hover state, icon bubbles, blobs |
| `--sky-border` | `#CFE0F0` | Border on blue surfaces |
| `--sky-line` | `#C9DCEE` | Dashed connectors, placeholder avatar fill, open FAQ border |
| `--orange-soft` | `#FFF4E6` | FAQ icon tile background |
| `--orange-soft-hover` | `#FFE9CF` | FAQ icon tile hover |
| `--photo-fallback` | `#DCE6F0` | Background behind images while loading |

```css
:root{
  --blue-2:#0E4E95; --blue-1:#0061AE; --blue-hero:#16469D;
  --orange:#F7931D; --orange-hover:#F9A443;
  --ink:#222222; --btn-ink:#093153; --text:#4D4D4D; --text-2:#666666;
  --bg:#FFFFFF; --bg-alt:#F5F5F5; --border:#DDDDDD;
  --beige:#FFF3E3; --beige-hover:#FFF6EC; --beige-border:#F3DFC6;
  --sky:#E6F2FB; --sky-hover:#EEF5FB; --sky-border:#CFE0F0; --sky-line:#C9DCEE;
  --orange-soft:#FFF4E6; --orange-soft-hover:#FFE9CF; --photo-fallback:#DCE6F0;

  --font:'Zen Maru Gothic', system-ui, sans-serif;

  --r-xs:4px; --r-sm:12px; --r-md:16px; --r-lg:20px; --r-xl:24px; --r-2xl:28px; --r-3xl:32px; --r-pill:999px;

  --shadow-card:0 2px 6px rgba(0,0,0,.04), 0 12px 28px rgba(14,78,149,.08);
  --shadow-photo:0 18px 40px rgba(14,78,149,.10);
  --shadow-hero-photo:0 18px 40px rgba(14,78,149,.14);
  --shadow-open:0 14px 32px rgba(14,78,149,.07);
  --shadow-btn-hover:0 10px 22px rgba(247,147,29,.28);

  --ease:ease; --ease-out:cubic-bezier(.22,.61,.36,1);
  --t-fast:.3s; --t-base:.4s; --t-slow:.6s;
}
```

### 2.3 Typography scale

Load: `https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@400;700&display=swap`

| Element | Desktop (>991px) | Tablet (641–991px) | Mobile (≤640px) | Weight | Line height | Colour |
|---|---|---|---|---|---|---|
| Page title H1 | 44px | 34px | 28px | 700 | 1.1 | `--blue-hero` (service) / white (About) |
| Section heading H2 | 30px | 25px | 22px | 700 | 1.3 | `--blue-2` |
| Card title / H3 | 19px | 19px | 19px | 700 | 1.4 | `--blue-2` |
| Lead paragraph | 20px | 18px | 18px | 700 | 1.55 | `--blue-2` |
| Body paragraph | 16.5px | 16.5px | 15.5px | 400 | 1.75 | `--text` |
| Card text | 14.5px | 14.5px | 14.5px | 400 | 1.65 | `--text` |
| Form label | 13px | 13px | 13px | 700 | — | `--text` |
| Eyebrow | 13px | 13px | 13px | 700, letter-spacing .04em | — | `--blue-1` |
| Facts value / label | 21px 700 / 14px 400 | same | 18px / 14px | — | — | white / white 92% |
| Button | 15px | 15px | 15px | 700 | — | — |

Smaller list-card titles inside dense grids use 17px 700 (condition cards, accordion rows, FAQ questions).
Headings use `text-wrap: balance`, paragraphs use `text-wrap: pretty`. Font smoothing: `-webkit-font-smoothing: antialiased`.

### 2.4 Layout and spacing

- Container: `max-width: 1200px; margin: 0 auto; padding: 0 12px` (mobile: `0 20px`). Content width 1176px.
- Section vertical padding: 96px desktop, 72px tablet, 56px mobile (About page uses 104px desktop).
- Two-column sections: `grid-template-columns: repeat(2, minmax(0,1fr)); gap: 64px`.
- Gaps: 12–14px inside lists, 20–24px inside cards and heading stacks, 32–44px between a section heading and its content.
- Sections alternate `--bg` and `--bg-alt`. Two grey sections never sit next to each other.

### 2.5 Breakpoints (desktop-first, match the existing build)

| Name | Query | What changes |
|---|---|---|
| Laptop | `max-width: 1199px` | Hero art goes static (photo fills its column, blocks and badge hidden); 5-col grids become 3 |
| Tablet | `max-width: 991px` | Main nav hidden; all two-column layouts stack; 3/4-col grids become 2; facts band becomes 2×2 |
| Mobile | `max-width: 640px` | All grids 1 column; action-bar buttons hidden (search only); smaller logo; "Call Emergency" label hidden (number stays); tighter form and FAQ padding |

### 2.6 Radii

Inputs 12px · hero form card 16px · photo frames 18–32px · cards 20–24px · panels 28px · large media 32px · buttons and chips are pills (`--r-pill`, or 23px for 46px-tall buttons).

### 2.7 Motion

- Colour and background changes: 0.35–0.45s `ease`.
- Movement (slide, rotate, scale on icons/photos): 0.4–0.6s `cubic-bezier(.22,.61,.36,1)`.
- Revealed content (opened accordion, new tab panel, filtered list): `fadeUp` 0.45s, i.e. opacity 0→1 with translateY 8px→0.
- Never animate layout properties. Animate `transform`, `opacity`, `background-color`, `border-color`, `color` only.
- Wrap everything in `@media (prefers-reduced-motion: reduce){ *{transition:none!important; animation:none!important} }`.
- On touch devices (`@media (hover:none)`), drop hover-only transforms so rows don't stay shifted after a tap.

---

## 2a. How this is implemented

This document is the design's side of the contract. What the code calls each of these pieces, which
partial renders it, how the three interactions are wired and what to do to add the next page are in
**`frontend/views/partials/speciality/v5/README.md`**. In short: tokens in
`frontend/public/css/brand-tokens.css`, components in `frontend/public/css/redesign.css` (every rule
under `.rd`), behaviour in `frontend/public/js/redesign.js`, markup in
`frontend/views/partials/speciality/v5/`, and the copy in `departments[].content` (version 5),
written from `tools/round22/content/<slug>.json`.

---

## 3. Shared components

Class names below are the ones used in the approved designs. Keep them or map them 1:1 to your component names.

### 3.1 Header (identical on every page)

- **Top bar** (white, min-height 126px; 84px on mobile): logo 195×80 (140×58 on mobile) on the left. On the right, stacked and right-aligned:
  - Row 1: "Call Emergency" (14px, `--blue-2`) plus the number in a box (13.5px 700, border .8px `--blue-2`, radius 4px, padding 3px 9px), then the Ambuja Neotia logo (170×23, hidden ≤991px).
  - Row 2: nav links (15px 700 `--blue-2`, padding 0 16px, 1px×16px `--border` dividers between items) and a language pill (globe icon, "EN", caret; 32px tall, border .8px `--border`, pill radius).
  - Nav items: Appointment · Specialities ▾ · Find a Doctor · Events & Outreach · About Us · Contact.
- **Action bar** (white, min-height 67px, 1px `#F0F0F0` top border, shadow `0 6px 14px rgba(0,0,0,.06)`): search field (flex 1, 46px tall, border .8px `#CCCCCC`, pill radius, magnifier icon in `--blue-1`, placeholder "Search For Doctor & Specialties..."), then a primary button "Book An Appointment" and a secondary button "Request a Callback".

### 3.2 Buttons

| Variant | Spec |
|---|---|
| Primary `.btn` | `--orange` background, `--btn-ink` text, 46–48px tall, padding 0 26px, pill radius, 15px 700. Hover: `--orange-hover`, translateY(-2px), `--shadow-btn-hover`. Active: scale(.97). |
| Secondary `.btn-b` | `--blue-1` background, white text. Hover: `--blue-2`. Used for "Request a Callback" and the emergency call button. |
| Outline `.btn-ol` | White background, 1px `--blue-2` border, `--blue-2` text. Used for "← Back" in the form. |
| On-blue outline `.btn-w` | Transparent, 1.5px white 70% border, white text. Hover: white background, `--blue-2` text. About hero only. |
| Text link `.lnk` | 15px 700 `--blue-1` with a "→" that slides 4px right on hover ("View all doctors", "View Profile"). |

### 3.3 Service hero (identical on all four service pages)

`--bg-alt` background, `overflow: hidden`. Two-column grid: 520px plus the rest, column-gap 111px (480px/40px ≤1199px; stacked ≤991px).

**Left column:**
- Breadcrumb: 14px, Home / Specialities / *Page* (page name 700 `--blue-2`).
- H1, 15px below the breadcrumb.
- **Booking form card**: white, radius 16px, padding 22px (18px on mobile), `--shadow-card`.
  - Title "Book an appointment" (19px 700).
  - Step indicator: 28px circles with "1 Your details — 2 Appointment details". The current step has a `--blue-1` ring, a completed step is filled `--blue-1`, and the connector line is 40px. It wraps on mobile and the line hides.
  - Inner grey box: `--bg-alt`, radius 8px, padding 30px (18px on mobile).
  - Step 1: Patient Name, Mobile, then "Next →" (primary, 150px, right-aligned).
  - Step 2: Speciality (select, current page's speciality first), Doctor (select: Select Doctor, Any Doctor, then this page's doctors), Preferred date, then "← Back" (outline) and "Submit Request" (primary).
  - Inputs: 46px tall, 1px `--border`, radius 12px, 15px text. Focus ring 2px `--blue-1`.
- Below the card: "Prefer to talk? **Call 0771 6515000**" (15px; link 700 `--blue-hero`). The IVF page also has "or **WhatsApp us**".

**Right column (hero art, `position: relative; min-height: 560px`):** decorative blocks are positioned absolutely at desktop.
- Orange block: left 0, top 299, 261×250, `rgba(247,147,29,.16)`, radius 6px.
- Blue block: left 193, top 69, 352×346, `rgba(0,97,174,.12)`, radius 6px.
- Photo: left 17, top 97, 488×424, `object-fit: cover`, radius `18px 18px 56px 18px`, `--shadow-hero-photo`.
- Logo badge: left 404, top 413, 125×135 white card, radius 22px, shadow `0 12px 30px rgba(0,0,0,.10)`, containing the Neotia cross mark.
- At ≤1199px the blocks and badge get `display: none !important` (their inline display must not override this) and the photo becomes static at 100% width with `aspect-ratio: 488/424`.

### 3.4 Facts band (identical everywhere)

`--blue-hero` background, 14px vertical padding, 4 centred columns separated by 1px `rgba(255,255,255,.25)` dividers. Value 21px 700 white, label 14px white 92%.
Content: Level 3 NICU / Newborn intensive care · 100 beds / Woman and Child Care Centre · 24x7 / Emergency cover · Since 2002 / Neotia Bhagirathi, Kolkata.
≤991px: 2×2 grid with the divider only on even items. Mobile: values 18px.

### 3.5 Footer (identical everywhere)

White, 1px `#EEEEEE` top border, padding 60px 0 20px. Grid `5fr 3fr 2fr 2fr` (2 columns ≤991px, 1 column ≤640px).
- **Column 1:** logo; unit line (13px `--blue-2`); address; Emergency/Phone (label 13px 700, number 16px); Email (wraps with `overflow-wrap: anywhere`); social circles (44px, 1px `--blue-2` border, fill on hover).
- **Columns 2–4:** Specialities, Doctors, Quick Links. Headings are 16px 700 `--blue-hero` and links are 13px `--blue-2`.
- **Bottom line:** centred 13px "© Neotia Bhagirathi 2026. All Rights Reserved. Disclaimer | Privacy & Policies", above a 1px `--border` top rule.

> **Open item:** the brochure address (Ward No. 25, Devendra Nagar, Sector 4, Raipur 492001) differs from the current footer (Mandi Gate, Devendra Nagar, Raipur 492001). Confirm with the client and use one address everywhere.

### 3.6 Eyebrow + heading stack

Eyebrow (13px 700 `--blue-1`, no decorative dash, which the client removed), then H2, then an optional lead/body. Gap 14–22px. Centre it for full-width grid sections; left-align it inside two-column sections.

### 3.7 Soft card `.soft`

White, 1px `--border`, radius 24px, transition `background-color .45s, border-color .45s`.
Hover tint alternates by position: odd children get `--beige-hover` with `--beige-border`, even children get `--sky-hover` with `--sky-border`. Use `!important` on the hover background so inline backgrounds don't block it.
Icon bubble `.bub`: 56px circle (48 or 44px in compact rows), `--sky-hover` background, `--blue-1` stroke icon. On card hover the bubble turns white.
Used for: Why Choose, Approach steps, Facilities, Advantages, Painless Delivery benefits, Facility lists, doctor cards.

### 3.8 Static tinted card `.cond` (no hover)

Background alternates `--beige` and `--sky` in a checkerboard. For a grid with N columns: `((i % N) + floor(i / N)) % 2`. Border 1.5px transparent, radius 22px, padding 20px 18px, min-height 108px (150px with an icon). Content is centred horizontally and vertically, with the title at 17px 700 `--ink`.
Optional icon: the hand-and-heart illustration (`care-hand.webp`) at 32px inside a 52px white circle, above the title (Maternity and Paediatrics "What we look after").
Filter states: filtered-out cards get `.dim` (opacity .32, scale .98); filtered-in cards get `.hl` (1.5px `#9FC2E3` border).
Optional small tag `.ltag` (orange-soft pill, `#93500A` 12.5px 700), for example "Laparoscopy" on the Gynaecology page.

### 3.9 Filter chips `.chips` / `.chip`

Pill container (white or `--bg-alt`, 1px `--border`, padding 6px). Each chip is 42px tall, 14.5px 700 `--text`. Active chip: `--blue-1` background, white text. Use `aria-pressed`. Container radius becomes 22px on mobile so chips can wrap.

### 3.10 Pill tabs `.tabs` / `.tab` (two options)

White pill container, 1px `--border`. Tabs flex 1, 44px tall. Active: `--blue-1` background, white text. Hover: `--bg-alt` background. The panel below fades up. Stacks vertically on mobile.
Four-option variant `.tabs4`: a 4-column grid (2×2 on mobile), radius 22px, inner tabs radius 16px, 14px text.

### 3.11 Tab panel container

Beige panel: `--beige` background, 1px `--beige-border`, radius 28px, padding 28–40px (24px on mobile). Panel content uses white sub-cards (`.tx` rows: white, radius 18px, padding 16px 18px, 44px icon bubble beside the text) or a 2-column bullet grid (`.risk`: white items, radius 16px, 8px `--blue-1` dot).

### 3.12 Vertical step tabs `.jr` (Maternity "How we care for you")

Grid `360px 1fr` (300px ≤1199px, stacked ≤991px).
- **Left list:** buttons `.jt` (radius 20px, padding 16px 18px, 16.5px 700) with a numbered 34px circle `.jn` ("01"…). Hover: `--sky-hover`. Active: `--blue-1` background with white text, and the number circle turns white with blue text.
- **Right:** the beige panel (3.11) showing the active stage.

### 3.13 Accordion rows `.sg-item` (warning signs, "When to see…")

- **Closed row:** white, 1px `--border`, radius 22px. The button row (padding 18px 22px, 17px 700 `--ink`) ends in a 34px circle with a chevron (`--sky-hover` background, `--blue-1` icon).
- **Hover:** row `--sky-hover`, chevron circle white and nudged 3px right.
- **Open:** row `--beige-hover` with `--beige-border`, title `--blue-2`, chevron circle `--orange` with a white icon rotated 90°.
- **Revealed action** (fades up):
  - Medical warning signs (Maternity, Paediatrics): "Call Emergency 0771 6515000" as `.btn-b` with a phone icon, `href="tel:07716515000"`.
  - Non-urgent lists (IVF "When should you consider", Gynaecology "When to see"): a primary booking button linking to the hero form.
- One row open at a time. Clicking the open row closes it. The first row is open on load. Use `aria-expanded`.

### 3.14 FAQ `.faq`

Native `<details>/<summary>`, so it works without JavaScript.
- **Item:** white, 1px `--border`, radius 20px. Hover border `--sky-line`. Open: border `--sky-line` plus `--shadow-open`.
- **Summary:** flex row, question 17px 700 `--blue-2` (16px on mobile), padding 22px 26px (18px on mobile).
- **Icon `.fq-ic`:** 42px tile, radius 12px, `--orange-soft` background. Inside is the "stacked squares with plus" SVG:
  ```html
  <svg viewBox="0 0 24 24"><path d="M8.5 4H17a3 3 0 0 1 3 3v8.5"/><rect x="4" y="8" width="12" height="12" rx="3"/><path class="v" d="M10 11v6"/><path d="M7 14h6"/></svg>
  ```
  It has an orange 2px stroke. On hover the tile becomes `--orange-soft-hover`. When open, the tile is `--orange`, the stroke is white, and `.v` has opacity 0 so the plus becomes a minus.
- **Layout:** single centred column, max-width 900px, first item open by default, answer padding 0 26px 24px.

### 3.15 Doctor card

`.soft` card in a 3-column grid (2 or 1 column on smaller screens).
- **Image area** (4:3, top corners rounded 22px):
  - With no photo, use the placeholder avatar: a pale tint background (`--sky-hover` or `--beige-hover`, alternating), and a 132px white circle containing a person silhouette in `--sky-line` with a small `--blue-1` stethoscope. The circle scales to 1.05 on card hover.
  - Once real photos exist, swap the placeholder for `<img object-fit:cover>`.
- **Body** (padding 24px, gap 8px):
  - Name (19px 700 link `--blue-2`, underline on hover).
  - Role · qualifications (14.5px 700 `--blue-1`).
  - OPD strip (14.5px `--text-2` on `--bg-alt`, radius 14px, clock icon), e.g. "OPD Timings: 10 AM to 5 PM".
  - Full-width "Book Appointment" button pinned to the bottom (`margin-top: auto`).
- Section header row: eyebrow "Our specialists" with H2 "Our doctors in Raipur" on the left, "View all doctors →" on the right.

### 3.16 Photo frames and blobs

- **Intro photo:** `<img>` with radius 32px, `--shadow-photo`, aspect ratio matched to the photo (5:4, 9:8 or 7:5). Behind it sits a blob: absolute, about 82% size, offset −24px, `--sky-hover`.
- **Secondary photo:** large single corner, e.g. `32px 32px 32px 120px` or `32px 32px 120px 32px`, with a `--beige-hover` or `--sky` blob behind.
- **Blob `.blob`:** `position: absolute; border-radius: 48% 52% 46% 54% / 55% 45% 55% 45%; pointer-events: none`. A 380–420px blob in `--beige-hover` peeks from a section corner. The section needs `overflow: hidden`.
- **No photo available:** do not leave an empty frame on a live page. Redesign the section without media (see the Paediatrics ward block).

### 3.17 Soft feature banner

Rounded 32px panel, `--sky-hover` background, padding 52px 56px (36px 24px on mobile), two corner blobs (beige top-right, `#DCEAF6` bottom-left). H2 sits left, primary button right, and they wrap on small screens. (IVF: "Your journey deserves the right care, guidance, and expertise.")

---

## 4. About Us page components (unique to About; do not reuse on service pages)

The About page has its own visual language based on the print brochure: angled panels, skewed orange accents, a bold display hero.

- **Kicker `.kick`:** 13px 700 uppercase, letter-spacing .08em, `--blue-1` (white on blue), preceded by a 28×3px orange bar skewed −30°.
- **Hero `.ab-hero`** (min-height 640px, white):
  - Blue panel `--blue-2`, absolute, 58% wide (62% ≤1199px), `clip-path: polygon(0 0,100% 0,82% 100%,0 100%)`.
  - Orange panel, absolute right, from top 140px, 20% wide, `clip-path: polygon(55% 0,100% 0,100% 100%,0 100%)`.
  - Thin diagonal white line (35% opacity) with a short orange stroke, as an SVG.
  - Left copy (max 520px, vertically centred): breadcrumb in white 85%; kicker "About Neotia Bhagirathi"; H1 in white across three lines with "Khaas Care," in orange; lead "Neotia Bhagirathi Woman and Child Care Centre, Raipur" in white; buttons "Book An Appointment" (primary) and "Our story" (`.btn-w`, anchors to the story section).
  - Right: the building cut-out (`about-building.webp`, transparent), max-width 660px, bottom-aligned, `filter: drop-shadow(0 30px 40px rgba(9,49,83,.18))`. It rises 6px on hero hover.
  - **≤991px:** blue panel becomes full-width across the top 62% with `clip-path: polygon(0 0,100% 0,100% 82%,0 100%)`, orange panel hidden, building below the copy.
- **Journey "How we grew up" `.jy`** (grid .8fr / 1.2fr):
  - **Left:** kicker, H2 (36px), a large "2002" (88px 700 `--blue-2`) with a small caption, and a 140×6 skewed orange bar.
  - **Right:** an ordered list `.road` with a dashed vertical connector (`--sky-line`). Each `.stop` is a 64px rounded-square pin icon plus a `--bg-alt` card (radius 24px) holding a small uppercase `.when` label (13px 700 `--blue-1`) and one sentence.
  - **Hover:** pin turns `--blue-1` and rotates −6°; card turns `--sky-hover` with `--sky-border`.
  - **Current stop `.now`** (Raipur): orange pin, beige card, `#B5650A` label.
- **Promise band `.promise`:** full-width mother-and-baby photo (`about-mother.webp`) anchored bottom-left at full section height (min 560px), white section background (the photo's right edge is pure white). The right column holds a white 88% glass card (radius 32px, padding 44px 48px, `backdrop-filter: blur(6px)`) with a large orange opening quote mark, the quote as a lead paragraph at 22px, and a skewed orange bar. ≤991px: photo full width on top, card overlapping it by −60px.
- **"Here is what we do well" `.wwd`** (grid .75fr / 1.25fr):
  - **Left:** blue panel (radius 32px) with a white kicker, H2 and a big count (72px) for the selected group, plus an orange angled corner shape.
  - **Right:** segmented switch `.seg` (two 52px buttons with count badges; active is `--blue-2` with an orange badge), then a 2-column list `.svc` of link rows. Each row has a skewed orange square bullet and 17px 700 text; on hover the row turns `--beige-hover`, the bullet rotates 45° and a "→" fades in. Rows animate in with a staggered `rise` (0.04s steps).
- **Bento "What we have built for better care" `.bento`:**
  - Layout: 4 columns (3 ≤1199px, 2 ≤991px, 1 ≤640px). The first tile `.head` spans 2 columns (`--bg-alt`) and holds the kicker and H2. The last tile `.wide` spans 2 columns.
  - Tiles: white, 1px `--border`, radius 26px, padding 26px, min-height 200px, with a 54px rounded icon square.
  - **Hover:** a 4px orange underline grows from the left, the icon fills `--blue-1` and rotates −6°, and the tile tints `#F9FBFE`.
- **CTA `.cta`:** radius 32px with a large shadow. Blue top block (`--blue-2`, padding 48px 56px, faint diagonal line) holding "For appointments and enquiries" and the number at 40px 700 white as a `tel:` link, plus a primary button. A 14px orange strip runs along the bottom.

---

## 5. Page blueprints (section order)

All pages: Header → Hero → Facts band → … → Footer. Doctors use 3.15, FAQ uses 3.14.

### 5.1 IVF & Reproductive Medicine (copy from the Guwahati page)
1. Service hero (H1 "Fertility care", couple photo).
2. Intro: photo left, eyebrow plus H2 "A Trusted Start to Your Parenthood Journey", body, "Take the First Step with Confidence" button.
3. Comprehensive IVF & Fertility Services: heading, intro and closing note on the left; 5 slide-on-hover rows on the right (`.row`: translateX 6px on hover, bubble fills blue).
4. Why Choose Our Fertility Care: 5 `.soft` cards with centred icons.
5. Our Approach: 4 numbered `.soft` step cards joined by a dashed `--sky-line` connector.
6. Soft feature banner (3.17).
7. When Should You Consider: photo plus a 5-row accordion (3.13) revealing "Book Your IVF Consultation Today".
8. Advanced Facilities & Clinical Support: 4 `.soft` cards plus a centred booking button.
9. FAQ: 6 items.

### 5.2 Gynaecology
1. Service hero (H1 "Gynaecology").
2. Introduction: three-generations photo plus lead and body.
3. What we look after: 10 `.cond` cards (5 columns), chips "All conditions / Viewed by laparoscopy", "Laparoscopy" tag on 4 cards, caption shown when filtered.
4. Laparoscopy and hysteroscopy: text left; beige panel right with pill tabs "To find a cause / To treat"; below, "Advantages of Laparoscopic Surgery" in 5 `.soft` cards.
5. Facility & technology (3 `.soft` rows) beside When to see a gynaecologist (4-row accordion revealing "Book an appointment").
6. Our doctors in Raipur: 3 placeholder cards.
7. FAQ: 7 items.

### 5.3 Maternity & Obstetrics
1. Service hero (H1 "Maternity & Obstetrics").
2. Introduction: photo, "khushkhabri" lead, department text, commitment line in a beige callout.
3. What we look after: 8 `.cond` cards with the hand icon; chips All services / Pregnancy / Delivery / After birth.
4. How we care for you: vertical step tabs (3.12) with 5 stages; the PC&PNDT notice sits in a bordered white callout inside the foetal stage.
5. Painless Delivery: text with 5 benefit `.soft` rows, plus a photo with a large rounded corner.
6. Facility & technology beside When to come to hospital without waiting (accordion revealing the emergency call button).
7. Doctors: 3 placeholder cards.
8. FAQ.

### 5.4 Paediatrics & Neonatology
1. Service hero (H1 "Paediatrics & Neonatology").
2. Introduction: photo plus lead, body and department paragraph.
3. What we look after: 7 `.cond` cards with the hand icon; chips All / Newborns / Children; a "Vaccination and growth" `--sky` note below the grid.
4. NICU and SCBU: text plus a Level III box with 4 white pill labels on the left; beige panel with 4-option tabs (Admissions · Equipment · Treatments · Team & support) on the right.
5. Merged two-column section on `--bg-alt`:
   - Left: "A child-friendly paediatric ward", with 3 tinted feature rows (84/56px white icon circle that fills blue and tilts on hover; a soft blue border on hover) and a white closing box.
   - Right: "When to see a paediatrician promptly" accordion revealing the emergency call button.
6. Doctors: Dr. Anuj Gautam (1 PM to 4 PM, Mon to Sat) and Dr. Nikita Agarwal (10 AM to 6 PM, Mon to Sat).
7. FAQ: 6 items.

### 5.5 About Us
Header → About hero → How we grew up → Promise band → Here is what we do well → What we have built for better care → CTA → Footer. No facts band and no service hero on this page.

---

## 6. Interaction state (implementation notes)

All state is local UI state with no persistence.

| Widget | State |
|---|---|
| Hero booking form | `step: 1 \| 2` |
| Condition filter chips | `filter: 'all' \| <group>` |
| Pill tabs / 4-tabs / step tabs | `active index` |
| Accordion rows | `openIndex` (default 0, −1 when all closed) |
| About "what we do well" switch | `'women' \| 'children'` |
| FAQ | native `<details>` (first open) |

In React/Next.js, build each as a small client component (`'use client'`) and keep the content as plain arrays in the page file so editors can update copy in one place. Map `aria-pressed` (chips), `aria-selected`/`role="tab"` (tabs) and `aria-expanded` (accordions).

---

## 7. Images

- Format WebP at quality 84–90, longest side ≤1400px (the building cut-out keeps its alpha channel).
- Always set `alt`, `width`/`height` or `aspect-ratio`, and a `--photo-fallback` background.
- Hero photos: `object-fit: cover` with `object-position` tuned so faces stay in frame (e.g. `center 38–40%` for tall portraits).
- Do not stretch or upscale. Change the frame's aspect ratio to suit the photo, rather than cropping faces.

| File | Where |
|---|---|
| `ivf-hero.webp` (transparent) | IVF hero |
| `mother-doctor.webp` | IVF intro (5:4) |
| `couple-consult.webp` | IVF "When should you consider" (1:1) |
| `gyn-hero.webp` | Gynaecology hero |
| `gyn-intro.webp` | Gynaecology intro (5:4) |
| `mat-hero.webp` | Maternity hero |
| `mat-intro.webp` | Maternity intro (9:8) |
| `mat-painless.webp` | Painless Delivery (4:3) |
| `paed-hero.webp` | Paediatrics hero |
| `paed-intro.webp` | Paediatrics intro (7:5) |
| `care-hand.webp` | Hand-and-heart icon for condition cards |
| `about-building.webp` / `about-building.png` (transparent cut-out) | About hero |
| `about-mother.webp` | About promise band |

Logos (Neotia Bhagirathi Raipur and Ambuja Neotia) come from the existing site: `/img/neotia-raipur-logo.svg` and `/img/footer-logo.png`.

---

## 8. Content rules for editors and implementers

1. Each fact appears once per page. Before adding a section, list its points and remove any already present elsewhere on the page.
2. List labels and short headings may echo body copy only when they replace it (e.g. the About timeline splits the paragraph into stops rather than repeating it).
3. Legal notices (PC&PNDT) stay visible in the foetal-medicine content and are not repeated in the FAQ.
4. Doctor timings come from the client. Until confirmed, show the client's own wording (e.g. "OPD: To be confirmed …").
5. Never add filler, statistics, testimonials or credentials that the client has not supplied.
