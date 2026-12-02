"""Round 4: turn the extracted Guwahati pages (tools/round4/guwahati/<slug>.json, from extract_guwahati.py) into the
Raipur speciality content model (departments[].content, version 2) plus FAQs, and write the review documents.

    python tools/round4/build_content.py

Outputs
  tools/round4/content/<slug>.json       content v2 + faqs + seo for tools/round4/migrate.js
  reports/guwahati-content-notes.md         every copy fix applied (client meeting 25 Nov, item 2d) and oddities left as is
  reports/claims-to-review.md               appended: "Round 4 – four speciality pages" claim lines (item 2e)

Rules (client meeting of 25 November):
  - body copy word for word, same sections in the same order
  - localise: Guwahati -> Raipur, Assam -> Chhattisgarh, "Guwahati and North East India" / "Northeast India" -> "Raipur and
    Chhattisgarh"; no "New Town"
  - only the agreed copy fixes (listed below), each recorded in the notes
  - no Guwahati doctors, phone numbers, email, address, booking form, floating buttons or meta tags
"""
import json
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC = os.path.join(ROOT, 'tools', 'round4', 'guwahati')
OUT = os.path.join(ROOT, 'tools', 'round4', 'content')
os.makedirs(OUT, exist_ok=True)

PAGES = {
    'paediatric': {'name': 'Paediatric', 'group': 'child', 'order': 1, 'seoTitle': 'Paediatric Care in Raipur | Neotia Bhagirathi',
                   'seoDescription': 'Paediatric care in Raipur at Neotia Bhagirathi Woman and Child Care Centre: newborn care, consultations, vaccination and childhood illnesses. Book online.'},
    'gynaecology': {'name': 'Gynaecology', 'group': 'woman', 'order': 2, 'seoTitle': 'Gynaecology in Raipur | Neotia Bhagirathi',
                    'seoDescription': 'Gynaecology in Raipur at Neotia Bhagirathi Woman and Child Care Centre: menstrual health, PCOS, endometriosis, laparoscopy and menopause care. Book online.'},
    'maternity-and-obstetric': {'name': 'Maternity and Obstetrics', 'group': 'woman', 'order': 3, 'seoTitle': 'Maternity and Obstetrics in Raipur | Neotia Bhagirathi',
                                'seoDescription': 'Maternity and obstetric care in Raipur at Neotia Bhagirathi Woman and Child Care Centre: antenatal check-ups, delivery and postnatal care. Book online.'},
    'ivf-and-reproductive-medicine': {'name': 'IVF and Reproductive Medicine', 'group': 'woman', 'order': 4, 'seoTitle': 'IVF and Reproductive Medicine in Raipur | Neotia Bhagirathi',
                                      'seoDescription': 'IVF and reproductive medicine in Raipur at Neotia Bhagirathi Woman and Child Care Centre: fertility consultation, evaluation and treatment planning.'},
}

# icons: ours where one fits, otherwise the downloaded Guwahati icon (public/upload/service-icons/)
OUR_ICONS = {
    'Neonatal Intensive Care Unit (NICU)': '/img/nicu.png',
    'Paediatric Surgery': '/img/surgery.png',
    'Immunisation / Vaccination': '/img/vaccination.png',
    'Infertility Treatment': '/img/IVF.png',
    'Obstetric Care': '/img/foetal.png',
}
CLAIM_WORDS = r"\b(best|trusted|trusted destination|advanced|advance|expert|experienced|modern|radiation-free|complete care under one roof|under one roof|safe|safely|leading|comprehensive)\b"

notes = []      # (slug, section, before, after, reason)
oddities = []   # (slug, section, text, remark)
claims = []     # (slug, section, line)


def localise(text, slug, section):
    before = text
    t = text
    t = re.sub(r'Guwahati and North\s?East India', 'Raipur and Chhattisgarh', t)
    t = re.sub(r'Guwahati and Northeast India', 'Raipur and Chhattisgarh', t)
    t = re.sub(r'North\s?East India|Northeast India', 'Chhattisgarh', t)
    t = t.replace('Guwahati', 'Raipur').replace('Assam', 'Chhattisgarh').replace('New Town', '').replace('  ', ' ')
    if 'Women and Child Care Centre' in t:
        t = t.replace('Neotia Bhagirathi Women and Child Care Centre', 'Neotia Bhagirathi Woman and Child Care Centre')
        notes.append((slug, section, 'Neotia Bhagirathi Women and Child Care Centre', 'Neotia Bhagirathi Woman and Child Care Centre', 'hospital name used consistently (2d)'))
    return t


def collect_claims(slug, section, text):
    for sentence in re.split(r'(?<=[.!?])\s+', text):
        if re.search(CLAIM_WORDS, sentence, re.I):
            claims.append((slug, section, sentence.strip()))


def block_text(b):
    if b['type'] in ('p', 'heading', 'cta'):
        return [b['text']]
    if b['type'] in ('list', 'checklist'):
        return list(b['items'])
    if b['type'] == 'faq':
        return [b['question'], b['answer']]
    out = []
    for it in b.get('items', []):
        out += [it.get('title', ''), it.get('text', '')] + list(it.get('list', []))
    return out


def build(slug):
    src = json.load(open(os.path.join(SRC, slug + '.json'), encoding='utf-8'))
    meta = PAGES[slug]
    sections = []
    faqs = []
    for i, s in enumerate(src['sections']):
        cls = s['class']
        heading = s['heading']
        blocks = []
        kind = 'plain'
        if 'about-tab-section' in cls:
            kind = 'intro'
        elif 'faq_section' in cls:
            kind = 'faqs'
        elif 'why-choose-guwati' in cls:
            kind = 'why'
        elif 'extra_work' in cls:
            kind = 'closing'
        elif 'gynecology-section' in cls:
            kind = 'details'
        elif 'second1' in cls and any(b['type'] == 'feature-cards' for b in s['blocks']):
            kind = 'urgent'
        elif 'second1' in cls:
            kind = 'urgent-list'
        elif 'why-choose' in cls and 'maternal' in cls and 'paediatric' not in cls and i == 1:
            kind = 'symptoms'
        elif 'why-choose' in cls:
            kind = 'approach' if any(b['type'] == 'feature-cards' for b in s['blocks']) else 'facilities'
        sec_label = heading or kind

        # ---- agreed copy fixes (2d) ----
        if kind == 'details' and heading == 'Expert Maternity & Obstetric Services' and slug == 'paediatric':
            notes.append((slug, sec_label, heading, 'Expert Paediatric Services', 'heading sat over paediatric content (2d)'))
            heading = 'Expert Paediatric Services'
        if kind == 'details' and heading == 'Expert Maternity & Obstetric Services' and slug == 'gynaecology':
            notes.append((slug, sec_label, heading, 'Expert Gynaecology Services', 'heading sat over gynaecology services (2d)'))
            heading = 'Expert Gynaecology Services'

        for b in s['blocks']:
            if b['type'] == 'faq':
                faqs.append({'question': localise(b['question'], slug, sec_label), 'answer': localise(b['answer'], slug, sec_label)})
                continue
            if b['type'] == 'heading':
                # the "Our … Services" heading inside the intro section opens the services section
                sections.append({'kind': kind, 'heading': localise(heading, slug, sec_label), 'blocks': blocks})
                kind, heading, blocks = 'services', b['text'], []
                continue
            if b['type'] == 'p':
                text = b['text']
                if kind == 'details' and slug in ('paediatric', 'gynaecology') and text.startswith('Advanced maternity and obstetric services'):
                    fixed = text.replace('maternity and obstetric services', 'paediatric services' if slug == 'paediatric' else 'gynaecology services')
                    notes.append((slug, heading, text, fixed, 'the line under the renamed heading still said "maternity and obstetric"; changed with the heading (2d) – please confirm'))
                    text = fixed
                blocks.append({'type': 'p', 'text': localise(text, slug, sec_label)})
            elif b['type'] == 'cta':
                blocks.append({'type': 'cta', 'text': localise(b['text'], slug, sec_label)})
            elif b['type'] in ('list', 'checklist'):
                items = []
                for it in b['items']:
                    if it.strip() == 'Need another here':
                        notes.append((slug, sec_label, it, '(removed)', 'placeholder bullet (2d)'))
                        continue
                    items.append(localise(it, slug, sec_label))
                blocks.append({'type': 'checklist', 'items': items})
            elif b['type'] == 'cards':
                items = []
                for it in b['items']:
                    icon = OUR_ICONS.get(it['title']) or ('/upload/service-icons/' + os.path.basename(it['icon']) if it.get('icon') else '')
                    if icon.startswith('/upload/service-icons/') and not os.path.exists(os.path.join(ROOT, 'frontend', 'public', icon.lstrip('/'))):
                        icon = ''
                    items.append({'title': localise(it['title'], slug, sec_label), 'text': localise(it['text'], slug, sec_label), 'icon': icon})
                blocks.append({'type': 'cards', 'items': items})
            elif b['type'] in ('detail-cards', 'feature-cards'):
                items = []
                for it in b['items']:
                    if it['title'].strip() == 'Treatment & Procedures' and not it.get('list'):
                        # orphan heading: keep the sentence as a paragraph (2d)
                        notes.append((slug, sec_label, 'Treatment & Procedures (card heading with no list)', '(heading removed, sentence kept as a paragraph)', 'orphan heading (2d)'))
                        if items:
                            blocks.append({'type': 'detail-cards' if b['type'] == 'detail-cards' else 'feature-cards', 'items': items})
                            items = []
                        blocks.append({'type': 'p', 'text': localise(it['text'], slug, sec_label)})
                        continue
                    items.append({'title': localise(it['title'], slug, sec_label), 'text': localise(it['text'], slug, sec_label), 'list': [localise(x, slug, sec_label) for x in it.get('list', [])]})
                if items:
                    blocks.append({'type': b['type'], 'items': items})
        if kind != 'faqs':
            sections.append({'kind': kind, 'heading': localise(heading, slug, sec_label), 'blocks': blocks})

    # the Why Choose section and anything after it render after "Our doctors"
    seen_why = False
    for sec in sections:
        if sec['kind'] == 'why':
            seen_why = True
        if seen_why:
            sec['placement'] = 'after-doctors'

    # claims (2e), on the final localised text
    for sec in sections:
        for b in sec['blocks']:
            for t in block_text(b):
                collect_claims(slug, sec['heading'] or sec['kind'], t)
        if sec['heading']:
            collect_claims(slug, sec['heading'], sec['heading'])
    for f in faqs:
        collect_claims(slug, 'FAQs', f['question'] + ' ' + f['answer'])

    words = sum(len(t.split()) for sec in sections for b in sec['blocks'] for t in block_text(b)) + sum(len(f['question'].split()) + len(f['answer'].split()) for f in faqs)
    return {
        'slug': slug, 'name': meta['name'], 'group': meta['group'], 'order': meta['order'],
        'seoTitle': meta['seoTitle'], 'seoDescription': meta['seoDescription'],
        'content': {
            'version': 2,
            'source': 'Client sister site https://guwahati.neotiahospital.com/' + slug + ', copied word for word and localised for Raipur (Round 4, client meeting 25 Nov 2026). Copy fixes: reports/guwahati-content-notes.md.',
            'sections': sections,
        },
        'faqs': faqs,
        'wordCount': words,
    }


# oddities left unchanged (for the client)
ODDITIES = [
    ('paediatric', 'Our Paediatric Services', 'Pulmonology (Allergy and Asthma )', 'stray space before the closing bracket; left as is'),
    ('paediatric', 'Our Paediatric Services', 'Expert for care and respiratory & lung conditions, ensuring healthy breathing & lung development.', 'wording ("Expert for care and") reads oddly; left as is'),
    ('paediatric', 'Our Paediatric Services', 'Paediatric Care: "Ensuring health and wellbeing at every stage for infants, children and adolescents"', 'no full stop; left as is'),
    ('gynaecology', 'Our Gynaecology Services', 'Ovarian Cyst Disorder ( PCOD/PCOS)', 'stray space after the opening bracket; left as is'),
    ('gynaecology', 'Women’s Health & Gynaecology Care', 'intro paragraph ends without a full stop ("…supported by modern diagnostics")', 'left as is'),
    ('gynaecology', 'Expert Gynaecology Services', 'Advance Abdominal Surgical Management', '"Advance" (not "Advanced"); left as is'),
    ('maternity-and-obstetric', 'Expert Maternity & Obstetric Services', 'foetal Medicine & Advanced Ultrasound', 'lower-case "foetal"; left as is'),
    ('maternity-and-obstetric', 'Expert Maternity & Obstetric Services', 'Foetal Viability Scans , followed by an NT scan', 'space before the comma; left as is'),
    ('maternity-and-obstetric', 'Our Maternity & Obstetric Services', 'High-risk Maternity: "(Hypertension, Diabetes, Obesity etc...)"', 'left as is'),
    ('ivf-and-reproductive-medicine', 'Comprehensive IVF & Fertility Services', 'Our goal is to provide a safe, comfortable and reassuring pregnancy journey supported by experienced obstetricians and modern medical facilities.', 'this closing line is copied from the Maternity page (mentions obstetricians on the IVF page); left as is'),
    ('ivf-and-reproductive-medicine', 'Your journey deserves the right care, guidance, and expertise.', 'closing section is a heading with no paragraph', 'left as is'),
    ('ivf-and-reproductive-medicine', 'When Should You Consider an IVF Consultation?', 'five cards with a title and no text', 'rendered as a checklist'),
    ('all pages', 'intro / symptoms / urgent / why choose', 'Guwahati CTA buttons ("Book a Paediatric Consultation", "Consult Our Paediatric Specialists", …)', 'kept with their labels; each scrolls to the booking form in the hero instead of the Guwahati booking form'),
]

if __name__ == '__main__':
    results = {}
    for slug in PAGES:
        results[slug] = build(slug)
        json.dump(results[slug], open(os.path.join(OUT, slug + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(slug, 'sections', len(results[slug]['content']['sections']), 'faqs', len(results[slug]['faqs']), 'words', results[slug]['wordCount'])

    # ---- reports/guwahati-content-notes.md ----
    lines = ['# Guwahati content: what was changed (Round 4, client meeting 25 Nov 2026)', '',
             'Source pages: https://guwahati.neotiahospital.com/{paediatric, gynaecology, maternity-and-obstetric, ivf-and-reproductive-medicine}. The body copy was taken word for word (tools/round4/extract_guwahati.py) and localised by tools/round4/build_content.py. Nothing else was reworded. Please confirm the items below.', '',
             '## Localisation (applied everywhere)', '',
             '- Guwahati → Raipur; Assam → Chhattisgarh; "Guwahati and North East India" / "Northeast India" → "Raipur and Chhattisgarh"; "New Town" removed (it did not occur).',
             '- Not imported: Guwahati doctors and doctor cards, phone numbers, WhatsApp, email, address, the Guwahati booking form, floating buttons, modals, meta tags.', '',
             '## Copy fixes applied (item 2d)', '', '| Page | Section | Before | After | Reason |', '|---|---|---|---|---|']
    seen = set()
    for slug, section, before, after, reason in notes:
        key = (slug, section, before, after)
        if key in seen:
            continue
        seen.add(key)
        lines.append(f'| {slug} | {section} | {before} | {after} | {reason} |')
    lines += ['', '## Noted but left as is (for the client to decide)', '', '| Page | Section | Text | Remark |', '|---|---|---|---|']
    for slug, section, text, remark in ODDITIES:
        lines.append(f'| {slug} | {section} | {text} | {remark} |')
    lines += ['', '## SEO (item 2e exception)', '',
              'Page titles and meta descriptions are neutral Raipur texts written for this site (no "best", "leading", "No.1", "24/7"); the Guwahati meta tags were not imported:', '']
    for slug, r in results.items():
        lines.append(f'- /{slug}: "{r["seoTitle"]}" ({len(r["seoTitle"])} chars) – "{r["seoDescription"]}" ({len(r["seoDescription"])} chars)')
    lines += ['', '## Word counts (layout variant, item 3c)', '']
    for slug, r in results.items():
        lines.append(f'- /{slug}: {r["wordCount"]} words → {"standard" if r["wordCount"] <= 1500 else "extended"} (auto; override with departments[].layoutVariant)')
    open(os.path.join(ROOT, 'reports', 'guwahati-content-notes.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')

    # ---- reports/claims-to-review.md (append) ----
    path = os.path.join(ROOT, 'reports', 'claims-to-review.md')
    existing = open(path, encoding='utf-8').read() if os.path.exists(path) else '# Claims to review\n'
    marker = '## Round 4 – four speciality pages'
    if marker in existing:
        existing = existing[:existing.index(marker)].rstrip('\n') + '\n'
    out = [existing.rstrip('\n'), '', marker, '',
           'Lines from the four Guwahati-sourced pages (localised) that contain a claim word (best, trusted, advanced, expert, experienced, modern, radiation-free, complete care under one roof, safe, comprehensive, leading). Body copy was not changed; the client decides. Page titles, meta descriptions and JSON-LD carry none of these words.', '',
           '| Page | Section | Line |', '|---|---|---|']
    seen = set()
    for slug, section, line in claims:
        if (slug, line) in seen:
            continue
        seen.add((slug, line))
        out.append(f'| /{slug} | {section} | {line.replace("|", "／")} |')
    open(path, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print('notes:', len(seen_notes := {(a, b, c, d) for a, b, c, d, _ in notes}), 'claim lines:', len(seen))
    # leftovers check
    bad = re.compile(r'Guwahati|Assam|North\s?East|Northeast|Jayanagar|Beltola|Kamrup|781028|0361|New Town|Kolkata', re.I)
    for slug, r in results.items():
        blob = json.dumps(r, ensure_ascii=False)
        blob = blob.replace(r['content']['source'], '')
        hits = bad.findall(blob)
        print(slug, 'forbidden matches:', len(hits), hits[:5])
