# Guwahati content: what was changed (Round 4, client meeting 25 Nov 2026)

> **Superseded by the client's Raipur content (Round 5, 2026-11-27).** The Guwahati copy described here is no longer rendered: `departments[].content` now holds the client's own draft (`brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx`, English + Hindi) and the Round-4 content, FAQs, taglines and SEO fields sit in `departments[].contentArchive`. The copy fixes, oddities and SEO notes below apply to the archive only. Round 5 notes: `docs/round-5-progress.md`, gaps: `docs/tbc-register.md`, claims: "Round 5" in `docs/claims-to-review.md`.

Source pages: https://guwahati.neotiahospital.com/{paediatric, gynaecology, maternity-and-obstetric, ivf-and-reproductive-medicine}. The body copy was taken word for word (tools/round4/extract_guwahati.py) and localised by tools/round4/build_content.py. Nothing else was reworded. Please confirm the items below.

## Localisation (applied everywhere)

- Guwahati → Raipur; Assam → Chhattisgarh; "Guwahati and North East India" / "Northeast India" → "Raipur and Chhattisgarh"; "New Town" removed (it did not occur).
- Not imported: Guwahati doctors and doctor cards, phone numbers, WhatsApp, email, address, the Guwahati booking form, floating buttons, modals, meta tags.

## Copy fixes applied (item 2d)

| Page | Section | Before | After | Reason |
|---|---|---|---|---|
| paediatric | Symptoms That Require a Paediatric Consultation | Need another here | (removed) | placeholder bullet (2d) |
| paediatric | Expert Maternity & Obstetric Services | Expert Maternity & Obstetric Services | Expert Paediatric Services | heading sat over paediatric content (2d) |
| paediatric | Expert Paediatric Services | Advanced maternity and obstetric services delivered by experienced specialists, combining safety, comfort, and compassionate care. | Advanced paediatric services delivered by experienced specialists, combining safety, comfort, and compassionate care. | the line under the renamed heading still said "maternity and obstetric"; changed with the heading (2d) – please confirm |
| paediatric | Why Choose Neotia Bhagirathi for Paediatric Care | Treatment & Procedures (card heading with no list) | (heading removed, sentence kept as a paragraph) | orphan heading (2d) |
| gynaecology | Expert Maternity & Obstetric Services | Expert Maternity & Obstetric Services | Expert Gynaecology Services | heading sat over gynaecology services (2d) |
| gynaecology | Expert Gynaecology Services | Advanced maternity and obstetric services delivered by experienced specialists, combining safety, comfort, and compassionate care. | Advanced gynaecology services delivered by experienced specialists, combining safety, comfort, and compassionate care. | the line under the renamed heading still said "maternity and obstetric"; changed with the heading (2d) – please confirm |
| gynaecology | Why Choose Neotia Bhagirathi for Women’s Healthcare | Treatment & Procedures (card heading with no list) | (heading removed, sentence kept as a paragraph) | orphan heading (2d) |
| maternity-and-obstetric | Expert Maternity & Obstetric Services | Treatment & Procedures (card heading with no list) | (heading removed, sentence kept as a paragraph) | orphan heading (2d) |
| maternity-and-obstetric | Why Choose Neotia Bhagirathi for Maternity Care | Treatment & Procedures (card heading with no list) | (heading removed, sentence kept as a paragraph) | orphan heading (2d) |
| ivf-and-reproductive-medicine | A Trusted Start to Your Parenthood Journey | Neotia Bhagirathi Women and Child Care Centre | Neotia Bhagirathi Woman and Child Care Centre | hospital name used consistently (2d) |

## Noted but left as is (for the client to decide)

| Page | Section | Text | Remark |
|---|---|---|---|
| paediatric | Our Paediatric Services | Pulmonology (Allergy and Asthma ) | stray space before the closing bracket; left as is |
| paediatric | Our Paediatric Services | Expert for care and respiratory & lung conditions, ensuring healthy breathing & lung development. | wording ("Expert for care and") reads oddly; left as is |
| paediatric | Our Paediatric Services | Paediatric Care: "Ensuring health and wellbeing at every stage for infants, children and adolescents" | no full stop; left as is |
| gynaecology | Our Gynaecology Services | Ovarian Cyst Disorder ( PCOD/PCOS) | stray space after the opening bracket; left as is |
| gynaecology | Women’s Health & Gynaecology Care | intro paragraph ends without a full stop ("…supported by modern diagnostics") | left as is |
| gynaecology | Expert Gynaecology Services | Advance Abdominal Surgical Management | "Advance" (not "Advanced"); left as is |
| maternity-and-obstetric | Expert Maternity & Obstetric Services | foetal Medicine & Advanced Ultrasound | lower-case "foetal"; left as is |
| maternity-and-obstetric | Expert Maternity & Obstetric Services | Foetal Viability Scans , followed by an NT scan | space before the comma; left as is |
| maternity-and-obstetric | Our Maternity & Obstetric Services | High-risk Maternity: "(Hypertension, Diabetes, Obesity etc...)" | left as is |
| ivf-and-reproductive-medicine | Comprehensive IVF & Fertility Services | Our goal is to provide a safe, comfortable and reassuring pregnancy journey supported by experienced obstetricians and modern medical facilities. | this closing line is copied from the Maternity page (mentions obstetricians on the IVF page); left as is |
| ivf-and-reproductive-medicine | Your journey deserves the right care, guidance, and expertise. | closing section is a heading with no paragraph | left as is |
| ivf-and-reproductive-medicine | When Should You Consider an IVF Consultation? | five cards with a title and no text | rendered as a checklist |
| all pages | intro / symptoms / urgent / why choose | Guwahati CTA buttons ("Book a Paediatric Consultation", "Consult Our Paediatric Specialists", …) | kept with their labels; each scrolls to the booking form in the hero instead of the Guwahati booking form |

## SEO (item 2e exception)

Page titles and meta descriptions are neutral Raipur texts written for this site (no "best", "leading", "No.1", "24/7"); the Guwahati meta tags were not imported:

- /paediatric: "Paediatric Care in Raipur | Neotia Bhagirathi" (45 chars) – "Paediatric care in Raipur at Neotia Bhagirathi Woman and Child Care Centre: newborn care, consultations, vaccination and childhood illnesses. Book online." (154 chars)
- /gynaecology: "Gynaecology in Raipur | Neotia Bhagirathi" (41 chars) – "Gynaecology in Raipur at Neotia Bhagirathi Woman and Child Care Centre: menstrual health, PCOS, endometriosis, laparoscopy and menopause care. Book online." (155 chars)
- /maternity-and-obstetric: "Maternity and Obstetrics in Raipur | Neotia Bhagirathi" (54 chars) – "Maternity and obstetric care in Raipur at Neotia Bhagirathi Woman and Child Care Centre: antenatal check-ups, delivery and postnatal care. Book online." (151 chars)
- /ivf-and-reproductive-medicine: "IVF and Reproductive Medicine in Raipur | Neotia Bhagirathi" (59 chars) – "IVF and reproductive medicine in Raipur at Neotia Bhagirathi Woman and Child Care Centre: fertility consultation, evaluation and treatment planning." (148 chars)

## Word counts (layout variant, item 3c)

- /paediatric: 681 words → standard (auto; override with departments[].layoutVariant)
- /gynaecology: 719 words → standard (auto; override with departments[].layoutVariant)
- /maternity-and-obstetric: 716 words → standard (auto; override with departments[].layoutVariant)
- /ivf-and-reproductive-medicine: 379 words → standard (auto; override with departments[].layoutVariant)
