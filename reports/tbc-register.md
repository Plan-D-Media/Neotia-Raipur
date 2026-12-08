# [TBC] register: facts the client still has to confirm

Gaps are kept as gaps: nothing is ever filled in or guessed. A gap written `[TBC: …]` in the data renders as a
"To be confirmed" chip, start-up warns, and `npm run test:tbc` fails in production until it is resolved.

## Resolved by the client's brochure deliverables, 6 Dec 2026 (Round 17)

- **Emergency, Appointment, OPD and Diagnostic numbers**: one number for all four,
  0771 6515000 (client confirmed). Shown on the contact-cards band
  (`partials/contact-cards.ejs`, `siteInfo.contactCards`).
- **Address**: the one-fold brochure address, "Mandi Gate, Devendra Nagar, Raipur,
  Chhattisgarh - 492001" (client confirmed), is now `siteInfo.address` site-wide.
- **WhatsApp**: +91 9147246111 confirmed 5 Dec, unchanged; link `https://wa.me/919147246111`.
- **"24×7 Obstetric & Anaesthesia Support"** (was R8-3's hidden facility line): printed in
  the client's Obstetrics & Gynaecology brochure, so it now renders on
  /maternity-and-obstetrics under "What we have built for better care".

## Still open after the client's confirmations of 5 Dec 2026 (Round 14)

- Consultation start date (R8-6) — the hero badge stays hidden.
- Hindi content for the four speciality pages (R8-7).
- Facility photographs (R8-8) and the hero images for Gynaecology, Paediatrics and Fertility care (R8-9, R8-10).
- "Fertility care" vs "IVF & Reproductive Medicine" naming — not yet settled by the client.
- Doctor photographs: Dr. Ritu S Haripriya's is live (Round 8); the other six still render the neutral placeholder.

Everything else below that is marked resolved was confirmed by the client on 5 Dec 2026.

## Round 8 — open items on the four rebuilt speciality pages

These come from the approved design and the client's final document
(brand-assets/Raipur_Department_Pages_Content.docx, 2 Dec 2026). They are **not** on the pages: each one is
hidden until the client confirms it, so nothing unverified is published.

| # | Item | Where it would go | Why it is not on the page |
|---|---|---|---|
| R8-1 | **100 beds / 7 storeys** | Key-facts band | **Resolved (client, 5 Dec 2026)**: "100 beds / Woman and Child Care Centre" is confirmed and on the band. "7 storeys" stays unused. |
| R8-2 | **75% women staff** | Key-facts band | **Closed (client, 5 Dec 2026)**: removed permanently — not to be used anywhere. |
| R8-3 | **24x7 obstetric & anaesthesia cover** | Maternity "Facility & technology" | **Partly resolved (client, 5 Dec 2026)**: "24x7 / Emergency cover" is confirmed on the band. The facility-list line "24x7 obstetric & anaesthesia support" stays hidden (not confirmed). |
| R8-4 | **Emergency number** | Alert box on every page | The design has "Emergency: NUMBER TO CONFIRM". No number supplied, so the emergency line is hidden and 0771 6515000 is never labelled "Emergency". **Still open.** |
| R8-5 | **WhatsApp number** | Hero, "Prefer to talk?" line | **Resolved (client, 5 Dec 2026)**: +91 9147246111 in `siteInfo`; the "or WhatsApp us" link is live. |
| R8-6 | **Consultation start date** | Hero badge | The design shows "Consultations open from 10 December". Not in the document, so the badge is hidden. |
| R8-7 | **Hindi content for these four pages** | Whole page, `?lang=hi` | The Round 8 document is English only. The Round 5 Hindi is archived in `departments[].contentArchive.round5`; Hindi now comes from the site's translation fallback. Needs a Hindi version of the new document, or sign-off on the fallback. |
| R8-8 | **Facility photographs** | Maternity "Facility & technology" | The design keeps a photo slot for real Raipur labour-suite and NICU photographs. None supplied, so the slot is hidden (no placeholder). |
| R8-9 | **Hero images, Gynaecology & Paediatrics** | Hero | Each page keeps the hero image it already had until the designer's images arrive. `departments[].heroImage` is editable at `/admin/services`, so they can be swapped without code. |
| R8-10 | **Hero image, Fertility care** | Hero | No image supplied, so the hero shows a neutral brand-colour panel. |

The address is closed: `siteInfo.address` (footer, /contact, Hospital JSON-LD) and the pages' shared contact
block both read "Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001" (Rounds 13–14).

## Round 5 — superseded

The Round 5 items below came from brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx. **Items 1–23 are
superseded**: Round 8 replaced the content of all four pages with the client's final document, and none of those
`[TBC]` gaps is rendered any more (the Round 5 copy is archived in `departments[].contentArchive.round5`).
They are kept here as a record of what the client was asked. The doctor gaps (D1–D9) are **still open** and still
render as chips.

| # | Page | Section | English | Hindi |
|---|---|---|---|---|
| 1 | /paediatrics-and-neonatology | What we look after | Neonatal Intensive Care Unit (NICU) [TBC: level and number of beds] for premature and unwell newborns | समय से पहले जन्मे और बीमार नवजात शिशुओं के लिए नवजात गहन चिकित्सा इकाई (NICU) [TBC: लेवल और बेड की संख्या] |
| 2 | /paediatrics-and-neonatology | What we look after | Newborn screening [TBC: which screens — e.g. hearing, metabolic] | नवजात स्क्रीनिंग [TBC: कौन-सी जाँचें — जैसे सुनने की जाँच, मेटाबॉलिक जाँच] |
| 3 | /paediatrics-and-neonatology | What we look after | Paediatric emergency care [TBC: 24x7 from which date] | बच्चों की इमरजेंसी देखभाल [TBC: 24x7 किस तारीख़ से] |
| 4 | /paediatrics-and-neonatology | What we look after | Specialist clinics [TBC: e.g. paediatric surgery, neurology — list only those with a doctor on the panel] | विशेष क्लिनिक [TBC: जैसे बाल शल्य चिकित्सा, न्यूरोलॉजी — केवल वही जिनके डॉक्टर पैनल पर हों] |
| 5 | /paediatrics-and-neonatology | When to see a paediatrician promptly | For any emergency, call [TBC: emergency number] or come to the hospital. | — तो बिना देर किए डॉक्टर को दिखाएँ। इमरजेंसी में [TBC: इमरजेंसी नंबर] पर कॉल करें या सीधे अस्पताल आएँ। |
| 6 | /paediatrics-and-neonatology | FAQs | Yes. We encourage parents to be part of their baby's care, including skin-to-skin care when the baby is stable. [TBC: visiting and stay arrangements.] | हाँ। हम चाहते हैं कि माता-पिता शिशु की देखभाल का हिस्सा बनें — शिशु की हालत स्थिर होने पर कंगारू मदर केयर भी। [TBC: मिलने और रुकने की व्यवस्था] |
| 7 | /paediatrics-and-neonatology | FAQs | Newborns delivered at the hospital are examined by our paediatric team. [TBC: confirm process.] | अस्पताल में जन्मे हर नवजात की जाँच हमारी शिशु रोग टीम करती है। [TBC: प्रक्रिया की पुष्टि करें] |
| 8 | /gynaecology | What we look after | Laparoscopic (keyhole) and hysteroscopic surgery [TBC: confirm availability and surgeons] | लेप्रोस्कोपिक (दूरबीन से) और हिस्टेरोस्कोपिक सर्जरी [TBC: सुविधा और सर्जन की पुष्टि] |
| 9 | /gynaecology | What we look after | Urinary leakage and pelvic floor problems [TBC] | पेशाब रिसना और पेल्विक फ़्लोर की समस्याएँ [TBC] |
| 10 | /gynaecology | What a visit here feels like | You will be seen in a closed room, not behind a curtain. You can bring your mother, your sister or no one at all. If a scan or a blood test is needed, it is done in the same building, often the same day [TBC], so you are not sent across the city with a slip of paper. And if you need surgery, the doctor who examined you will usually be the one who operates, and the one you see afterwards. | आपकी जाँच पर्दे के पीछे नहीं, बंद कमरे में होगी। साथ में माँ, बहन या किसी को भी लाना आपकी मर्ज़ी है। अगर स्कैन या ख़ून की जाँच चाहिए, तो वह इसी भवन में, अक्सर उसी दिन हो जाती है [TBC] — आपको पर्ची लेकर शहर के दूसरे कोने में नहीं जाना पड़ता। और अगर ऑपरेशन की ज़रूरत हो, तो आमतौर पर जिन डॉक्टर ने आपकी जाँच की, वही ऑपरेशन करेंगे और बाद में वही आपसे मिलेंगे। |
| 11 | /gynaecology | FAQs | [TBC: confirm panel.] | [TBC: पैनल की पुष्टि करें] |
| 12 | /maternity-and-obstetrics | Introduction | Mother and baby are cared for in the same building: obstetricians, anaesthetists, paediatricians and the NICU [TBC: level] work together, so if either of you needs extra care, it is close at hand. | माँ और बच्चे दोनों की देखभाल एक ही भवन में होती है। स्त्री रोग विशेषज्ञ, एनेस्थेटिस्ट, शिशु रोग विशेषज्ञ और NICU [TBC: लेवल] यहीं हैं — अगर किसी को अतिरिक्त देखभाल चाहिए, तो वह पास में ही है। |
| 13 | /maternity-and-obstetrics | What we look after | Nutrition, exercise and birth-preparation sessions [TBC: format] | खान-पान, व्यायाम और डिलीवरी की तैयारी पर बातचीत [TBC: फ़ॉर्मेट] |
| 14 | /maternity-and-obstetrics | What we look after | Labour pain relief, including epidural [TBC: 24x7 anaesthetist availability] | प्रसव पीड़ा कम करने के विकल्प, एपिड्यूरल सहित [TBC: 24x7 एनेस्थेटिस्ट] |
| 15 | /maternity-and-obstetrics | What we look after | Birth companion — a family member of your choice with you in labour [TBC: policy] | लेबर के दौरान परिवार की एक सदस्य आपके साथ [TBC: नीति] |
| 16 | /maternity-and-obstetrics | When to come to hospital without waiting | Emergency: [TBC: number] · Hospital: 0771 6515000 | इमरजेंसी: [TBC: नंबर] · अस्पताल: 0771 6515000 |
| 17 | /maternity-and-obstetrics | FAQs | [TBC: birth companion and attendant policy.] | [TBC: बर्थ कम्पैनियन और अटेंडेंट की नीति] |
| 18 | /ivf-and-reproductive-medicine | SEO | Fertility evaluation for both partners, IUI, IVF and counselling at Neotia Bhagirathi, Devendra Nagar, Raipur. ART registration no. [TBC]. Book on 0771 6515000. | पति-पत्नी दोनों की फ़र्टिलिटी जाँच, IUI, IVF और काउंसलिंग — नेओटिया भागीरथी, देवेंद्र नगर, रायपुर। ART रजिस्ट्रेशन नं. [TBC]। 0771 6515000 |
| 19 | /ivf-and-reproductive-medicine | What we look after | In vitro fertilisation (IVF) [TBC: only if Level 2 registration] | इन विट्रो फ़र्टिलाइज़ेशन (IVF) [TBC: केवल लेवल 2 रजिस्ट्रेशन होने पर] |
| 20 | /ivf-and-reproductive-medicine | What we look after | ICSI [TBC: only if Level 2 registration] | ICSI [TBC: केवल लेवल 2 रजिस्ट्रेशन होने पर] |
| 21 | /ivf-and-reproductive-medicine | What we look after | Embryo freezing [TBC] | भ्रूण संरक्षण (एम्ब्रियो फ़्रीज़िंग) [TBC] |
| 22 | /ivf-and-reproductive-medicine | Our doctors | [Directory: Name · Qualification · Specialty · Registration No. · OPD days] · ART Clinic Registration No.: [TBC] | [डायरेक्टरी: नाम · योग्यता · विशेषज्ञता · रजिस्ट्रेशन नंबर · OPD दिन] · ART क्लिनिक रजिस्ट्रेशन नं.: [TBC] |
| 23 | /ivf-and-reproductive-medicine | Our doctors | ART Clinic Registration No.: [TBC] | ART क्लिनिक रजिस्ट्रेशन नं.: [TBC] |

## Doctors (Round 7 roster, Attachments_sent_by_client/Raipur_Doctor_Pages_Content.html)

**All nine gaps below were resolved by the client on 5 Dec 2026 (Round 14)**: OPD days are "All days" for the six
consultants; Dr. Parul Koumarya's radiology timings are Monday – Saturday 11:00 AM – 2:00 PM and 6:00 PM – 8:00 PM
with Sunday closed; Dr. Ritu S Haripriya's registration number is MP-3669; Dr. Nikita Agarwal's experience is
10 years. No doctor "To be confirmed" chips remain. The table is kept as the record of what was asked.

| # | Doctor | Field | Gap |
|---|---|---|---|
| D1 | Dr. Veronica Yuel | OPD days | `[TBC: OPD days to confirm]` (timing 10 AM to 5 PM is confirmed) |
| D2 | Dr. Ritu S Haripriya | OPD days | `[TBC: OPD days to confirm]` (timing 10 AM to 6 PM is confirmed) |
| D3 | Dr. Ritu S Haripriya | Registration No. | `MP [TBC: registration number to confirm]` |
| D4 | Dr. Geeta Agrawal | OPD days | `[TBC: OPD days to confirm]` (timing 10 AM to 5 PM is confirmed) |
| D5 | Dr. Aanchal Agrawal | OPD days | `[TBC: OPD days to confirm]` (timing 10 AM to 5 PM is confirmed) |
| D6 | Dr. Anuj Gautam | OPD days | `[TBC: OPD days to confirm]` (timing 4 PM to 6 PM is confirmed) |
| D7 | Dr. Nikita Agarwal | OPD days | `[TBC: OPD days to confirm]` (timing 10 AM to 6 PM is confirmed) |
| D8 | Dr. Nikita Agarwal | Experience | `6 years [TBC: the form also says 10 years; to confirm]` |
| D9 | Dr. Parul Koumarya | OPD days | `[TBC: OPD days to confirm]` (timing 10 AM to 6 PM is confirmed) |

Also outstanding for the doctor pages, not shown as chips: six of the seven photos (a shared neutral placeholder
renders until each photo arrives). Dr. Ritu S Haripriya's real photo is live since Round 8.

## Other gaps from the Round 5 document (superseded by Round 8 where noted)

- Emergency number: still open — see R8-4 above.
- Pin code of the address: **closed** by the Round 8 document (Chhattisgarh 492001).
- "Our doctors": **closed** — the Raipur roster is in the data and the cards render real doctors with their OPD timings.
- Scope: 10 December vs January (which services open when) is not stated on the pages — see R8-6.
