"""Round 5: read the client's draft department pages (brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx,
Part 1 English / Part 2 Hindi) word for word into the speciality content model (version 3, EN + HI side by side).

    python tools/round5/extract_docx.py

Outputs
  tools/round5/content/<slug>.json   -> tools/round5/migrate.js
  reports/tbc-register.md               every [TBC: ...] gap, page / section / English + Hindi (client checklist)

Document structure (both parts): Heading 2 = page; bold lines "SEO title:", "Meta description:", "URL:"; Heading 3 in
this order: Hero, Introduction, What we look after, <highlight>, <when to see>, FAQs, Our doctors, Book a consultation;
a final "Footer:" line. Nothing is reworded here.
"""
import json
import os
import re

import docx
from docx.text.paragraph import Paragraph

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
DOC = os.path.join(ROOT, 'brand-assets', 'NBWCCC_Raipur_Department_Pages_EN_HI.docx')
OUT = os.path.join(ROOT, 'tools', 'round5', 'content')
os.makedirs(OUT, exist_ok=True)

SLUG_BY_URL = {'/paediatrics-and-neonatology': 'paediatrics-and-neonatology', '/gynaecology': 'gynaecology', '/maternity-and-obstetrics': 'maternity-and-obstetrics', '/ivf-and-reproductive-medicine': 'ivf-and-reproductive-medicine'}
HI_PAGE_ORDER = ['paediatrics-and-neonatology', 'gynaecology', 'maternity-and-obstetrics', 'ivf-and-reproductive-medicine']
GROUP = {'paediatrics-and-neonatology': 'child', 'gynaecology': 'woman', 'maternity-and-obstetrics': 'woman', 'ivf-and-reproductive-medicine': 'woman'}
ORDER = {'paediatrics-and-neonatology': 1, 'gynaecology': 2, 'maternity-and-obstetrics': 3, 'ivf-and-reproductive-medicine': 4}

# stored service icons that fit a bullet (keyword -> icon); anything else gets the plus mnemonic
ICONS = [
    (r'\bnicu\b|intensive care unit', '/img/nicu.png'), (r'jaundice|phototherapy', '/upload/service-icons/Neonatal-care.png'),
    (r'low birth weight|before term|premature', '/upload/service-icons/low-birth.png'), (r'kangaroo|breastfeeding|lactation', '/upload/service-icons/lactation.png'),
    (r'healthy newborns|newborn screening|newborn examination', '/upload/service-icons/Neonatal-care.png'),
    (r'fever|cough|common childhood', '/upload/service-icons/general-paediatric.png'), (r'vaccination|immunisation', '/img/vaccination.png'),
    (r'growth|nutrition and developmental', '/upload/service-icons/Paediatrics-care.png'), (r'asthma|allergy', '/upload/service-icons/pulmonology.png'),
    (r'emergency care', '/upload/service-icons/physiotherapy.png'), (r'specialist clinics|surgery, neurology', '/img/surgery.png'),
    (r'periods', '/upload/service-icons/about-icon-3.webp'), (r'pcos|hormonal', '/upload/service-icons/ovarian-cyst.png'),
    (r'fibroids|endometriosis|blocked tubes', '/upload/service-icons/endometriosis.png'), (r'discharge|infections and pelvic', '/upload/service-icons/about-icon-2.webp'),
    (r'adolescent', '/upload/service-icons/about-icon-1.webp'), (r'contraception|family[- ]planning', '/upload/service-icons/about-icon-7.webp'),
    (r'menopause', '/upload/service-icons/about-icon-5.webp'), (r'cervical|pap smear', '/upload/service-icons/about-icon-2.webp'),
    (r'difficult to conceive|fertility evaluation|evaluation for couples', '/upload/service-icons/infertility.png'),
    (r'laparoscopic|hysteroscopic', '/upload/service-icons/laparoscopy.png'), (r'pelvic floor|urinary', '/upload/service-icons/abdominal-surgery.png'),
    (r'pre-pregnancy', '/upload/service-icons/about-icon-8.webp'), (r'antenatal check', '/upload/service-icons/high-risk-service.webp'),
    (r'scans', '/upload/service-icons/about-icon-10.webp'), (r'screening for diabetes', '/upload/service-icons/about-icon-4.webp'),
    (r'high-risk pregnancy', '/upload/service-icons/high-risk-service.webp'), (r'birth-preparation|exercise', '/upload/service-icons/Lamaze-Class.png'),
    (r'normal \(vaginal\)', '/upload/service-icons/nl-dl-service.webp'), (r'assisted delivery', '/upload/service-icons/Assisted-service.webp'),
    (r'caesarean delivery', '/upload/service-icons/Cesarean-sevice.webp'), (r'epidural', '/upload/service-icons/about-icon-4.webp'),
    (r'care for the mother|postnatal', '/upload/service-icons/about-icon-8.webp'),
    (r'ovulation', '/upload/service-icons/ovarian-cyst.png'), (r'\biui\b|\bivf\b|icsi|embryo', '/img/IVF.png'), (r'counselling', '/upload/service-icons/about-icon-1.webp'),
    (r'pregnancy care after', '/upload/service-icons/high-risk-service.webp'),
]


def icon_for(text):
    t = text.lower()
    for pat, icon in ICONS:
        if re.search(pat, t):
            return icon
    return ''


def paragraphs():
    d = docx.Document(DOC)
    out = []
    for child in d.element.body.iterchildren():
        if child.tag.split('}')[1] != 'p':
            continue
        p = Paragraph(child, d)
        t = ' '.join(p.text.split())
        if not t:
            continue
        style = p.style.name if p.style is not None else ''
        numbered = child.find('.//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}numPr') is not None
        bold = any(r.bold for r in p.runs if r.text.strip())
        out.append({'text': t, 'style': style, 'list': numbered or style.startswith('List'), 'bold': bool(bold)})
    return out


def split_pages(paras):
    """-> [(lang, [paragraph dicts])] for every Heading 2 page, in order"""
    pages, lang, cur = [], None, None
    for p in paras:
        if p['style'] == 'Heading 1':
            lang = 'hi' if 'हिंदी' in p['text'] or 'Part 2' in p['text'] else 'en'
            continue
        if p['style'] == 'Heading 2':
            cur = {'lang': lang, 'title': p['text'], 'paras': []}
            pages.append(cur)
            continue
        if cur is not None:
            cur['paras'].append(p)
    return pages


def parse_page(page):
    ps = page['paras']
    meta = {'seoTitle': '', 'seoDescription': '', 'url': ''}
    body = []
    for p in ps:
        m = re.match(r'^(SEO title|SEO टाइटल)\s*:\s*(.*)$', p['text'])
        if m: meta['seoTitle'] = m.group(2).strip(); continue
        m = re.match(r'^(Meta description|मेटा विवरण)\s*:\s*(.*)$', p['text'])
        if m: meta['seoDescription'] = m.group(2).strip(); continue
        m = re.match(r'^URL\s*:\s*(.*)$', p['text'])
        if m: meta['url'] = m.group(1).strip(); continue
        body.append(p)
    # split by Heading 3
    h3 = []
    for p in body:
        if p['style'] == 'Heading 3':
            h3.append({'heading': p['text'], 'paras': []})
        elif h3:
            h3[-1]['paras'].append(p)
        else:
            h3.append({'heading': '', 'paras': [p]})
    assert len(h3) >= 8, (page['title'], [h['heading'] for h in h3])
    hero, intro, services, highlight, alert, faqs, doctors, book = h3[:8]
    footer_text = ''
    # the footer line sits in the last section
    for h in h3:
        for p in h['paras']:
            m = re.match(r'^(Footer|फ़ुटर)\s*:\s*(.*)$', p['text'])
            if m:
                footer_text = m.group(2).strip()
                p['_footer'] = True
    sections = []
    # hero
    hero_line = next((p['text'] for p in hero['paras'] if p['bold']), hero['paras'][0]['text'] if hero['paras'] else '')
    hero_support = next((p['text'] for p in hero['paras'] if not p['bold']), '')
    # intro
    sections.append({'kind': 'intro', 'heading': intro['heading'], 'paras': [p['text'] for p in intro['paras']]})
    # services: bold = group title, list = items
    groups, cur = [], None
    for p in services['paras']:
        if p['list']:
            if cur is None:
                cur = {'title': '', 'items': []}
                groups.append(cur)
            cur['items'].append({'text': p['text'], 'icon': icon_for(p['text'])})
        elif p['bold']:
            cur = {'title': p['text'], 'items': []}
            groups.append(cur)
    sections.append({'kind': 'services', 'heading': services['heading'], 'groups': groups})
    # highlight
    sections.append({'kind': 'highlight', 'heading': highlight['heading'], 'paras': [p['text'] for p in highlight['paras']]})
    # alert: lead (before list), items, tail (after)
    lead, items, tail = [], [], []
    for p in alert['paras']:
        if p['list']:
            items.append(p['text'])
        elif not items:
            lead.append(p['text'])
        else:
            tail.append(p['text'])
    sections.append({'kind': 'alert', 'heading': alert['heading'], 'lead': ' '.join(lead), 'items': items, 'tail': ' '.join(tail)})
    # faqs: "Question? Answer"
    qa = []
    for p in faqs['paras']:
        t = p['text']
        i = t.find('?')
        if i == -1:
            qa.append({'question': t, 'answer': ''})
        else:
            qa.append({'question': t[:i + 1].strip(), 'answer': t[i + 1:].strip()})
    # faqs heading (the questions themselves go to departments[].faqs)
    sections.append({'kind': 'faqs', 'heading': faqs['heading']})
    # doctors: the directory placeholder is an instruction (our cards render), but a registration gap is kept
    doc_note = ''
    for p in doctors['paras']:
        m = re.search(r'·\s*(ART[^·]*)$', p['text'])
        if m:
            doc_note = m.group(1).strip()
    sections.append({'kind': 'doctors', 'heading': doctors['heading'], 'placeholder': ' '.join(p['text'] for p in doctors['paras']), 'note': doc_note})
    # book
    book_text = next((p['text'] for p in book['paras'] if not p.get('_footer')), '')
    sections.append({'kind': 'book', 'heading': book['heading'], 'text': book_text})
    sections.append({'kind': 'footer', 'heading': '', 'text': footer_text})
    return {'title': page['title'], 'lang': page['lang'], 'meta': meta, 'hero': {'line': hero_line, 'support': hero_support}, 'sections': sections, 'faqs': qa}


def strip_tbc(text):
    """production SEO value: the [TBC …] fragment and the sentence piece that only carries it are removed"""
    t = re.sub(r'\s*ART (?:registration no\.|रजिस्ट्रेशन नं\.)\s*\[TBC[^\]]*\][.।]?', '', text)
    t = re.sub(r'\s*\[TBC[^\]]*\]', '', t)
    return re.sub(r'\s{2,}', ' ', t).strip()


def tbcs(obj, path, out, lang):
    if isinstance(obj, str):
        for m in re.finditer(r'\[TBC[^\]]*\]', obj):
            out.append({'lang': lang, 'where': path, 'tbc': m.group(0), 'context': obj})
    elif isinstance(obj, dict):
        for k, v in obj.items():
            tbcs(v, path + '.' + k if path else k, out, lang)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            tbcs(v, f'{path}[{i}]', out, lang)


def _texts(rec):
    """every visible text of a parsed page (word count / completeness checks)"""
    out = [rec['hero']['line'], rec['hero']['support']]
    for s in rec['sections']:
        out.append(s.get('heading', ''))
        out += s.get('paras', [])
        for g in s.get('groups', []):
            out.append(g.get('title', ''))
            out += [i['text'] for i in g['items']]
        out += [s.get('lead', ''), s.get('tail', ''), s.get('text', ''), s.get('note', '')] + s.get('items', [])
    for f in rec['faqs']:
        out += [f['question'], f['answer']]
    return [t for t in out if t]


if __name__ == '__main__':
    paras = paragraphs()
    pages = split_pages(paras)
    en = [parse_page(p) for p in pages if p['lang'] == 'en']
    hi = [parse_page(p) for p in pages if p['lang'] == 'hi']
    assert len(en) == 4 and len(hi) == 4, (len(en), len(hi))
    register = []
    for i, e in enumerate(en):
        slug = SLUG_BY_URL[e['meta']['url']]
        h = hi[i]
        # Hindi page title: "शिशु एवं नवजात रोग विभाग (Paediatrics & Neonatology)" -> the Hindi name before the bracket
        hi_name = re.sub(r'\s*\(.*\)\s*$', '', h['title']).strip()
        # English services icons carry over to the Hindi items by position
        for gi, g in enumerate(e['sections'][1]['groups']):
            hg = h['sections'][1]['groups'][gi] if gi < len(h['sections'][1]['groups']) else None
            if hg:
                for ii, it in enumerate(g['items']):
                    if ii < len(hg['items']):
                        hg['items'][ii]['icon'] = it['icon']
        rec = {
            'slug': slug, 'name': e['title'], 'group': GROUP[slug], 'order': ORDER[slug],
            'seoTitle': e['meta']['seoTitle'], 'seoDescription': strip_tbc(e['meta']['seoDescription']), 'seoDescriptionDraft': e['meta']['seoDescription'],
            'hero': e['hero'], 'sections': e['sections'], 'faqs': e['faqs'],
            'hi': {'name': hi_name, 'title': h['title'], 'seoTitle': h['meta']['seoTitle'], 'seoDescription': strip_tbc(h['meta']['seoDescription']), 'seoDescriptionDraft': h['meta']['seoDescription'],
                   'hero': h['hero'], 'sections': h['sections'], 'faqs': h['faqs']},
        }
        # pairing check: every English block has a Hindi pair (same section kinds, same counts)
        pairs = []
        for si, s in enumerate(e['sections']):
            hs = h['sections'][si]
            if s['kind'] != hs['kind']:
                pairs.append(f'section {si} kind {s["kind"]} vs {hs["kind"]}')
            if s['kind'] == 'services':
                for gi, g in enumerate(s['groups']):
                    hg = hs['groups'][gi] if gi < len(hs['groups']) else {'items': []}
                    if len(g['items']) != len(hg['items']):
                        pairs.append(f'services group {gi}: {len(g["items"])} EN vs {len(hg["items"])} HI items')
            if s['kind'] in ('intro', 'highlight') and len(s['paras']) != len(hs['paras']):
                pairs.append(f'{s["kind"]}: {len(s["paras"])} EN vs {len(hs["paras"])} HI paragraphs')
            if s['kind'] == 'alert' and len(s['items']) != len(hs['items']):
                pairs.append(f'alert: {len(s["items"])} EN vs {len(hs["items"])} HI items')
        if len(e['faqs']) != len(h['faqs']):
            pairs.append(f'faqs: {len(e["faqs"])} EN vs {len(h["faqs"])} HI')
        rec['pairing'] = pairs
        rec['wordCount'] = len(re.sub(r'[^A-Za-z0-9\' -]', ' ', ' '.join(_texts(e))).split())
        json.dump(rec, open(os.path.join(OUT, slug + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(slug, 'EN sections', len(e['sections']), 'faqs', len(e['faqs']), 'words', rec['wordCount'], 'pairing issues:', pairs or 'none')
        # TBC register
        for lang, rec_part in (('en', {'seo': e['meta'], 'hero': e['hero'], 'sections': e['sections'], 'faqs': e['faqs']}), ('hi', {'seo': h['meta'], 'hero': h['hero'], 'sections': h['sections'], 'faqs': h['faqs']})):
            found = []
            tbcs(rec_part, '', found, lang)
            for f in found:
                f['slug'] = slug
                register.append(f)

    # ---- reports/tbc-register.md ----
    def section_label(where, rec):
        m = re.match(r'sections\[(\d+)\]', where)
        if m:
            return rec['sections'][int(m.group(1))]['heading'] or rec['sections'][int(m.group(1))]['kind']
        if where.startswith('faqs'):
            return 'FAQs'
        if where.startswith('seo'):
            return 'SEO'
        return where.split('.')[0]
    lines = ['# [TBC] register: facts the client still has to confirm (Round 5)', '',
             'Every `[TBC: …]` in brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx, kept as a gap on the pages (preview mode shows a "To be confirmed" chip; production fails `npm run test:tbc` and warns at start-up until each one is resolved). Nothing was filled in. The IVF meta description\'s "ART registration no. [TBC]" is removed from the production value and kept as a draft field.', '',
             '| # | Page | Section | English | Hindi |', '|---|---|---|---|---|']
    by_slug = {}
    for r in register:
        by_slug.setdefault(r['slug'], {'en': [], 'hi': []})[r['lang']].append(r)
    n = 0
    for slug in HI_PAGE_ORDER:
        parts = by_slug.get(slug, {'en': [], 'hi': []})
        en_rec = json.load(open(os.path.join(OUT, slug + '.json'), encoding='utf-8'))
        for i, r in enumerate(parts['en']):
            n += 1
            hi_r = parts['hi'][i] if i < len(parts['hi']) else None
            sec = section_label(r['where'], en_rec)
            ctx = r['context'].replace('|', '／')
            hctx = hi_r['context'].replace('|', '／') if hi_r else '—'
            lines.append(f'| {n} | /{slug} | {sec} | {ctx} | {hctx} |')
        extra = parts['hi'][len(parts['en']):]
        for r in extra:
            n += 1
            lines.append(f'| {n} | /{slug} | {section_label(r["where"], en_rec)} | — | {r["context"].replace("|", "／")} |')
    lines += ['', '## Other gaps from the document', '',
              '- Emergency number: `[TBC: emergency number]` on the Paediatrics and Maternity pages; the emergency pills stay hidden and 0771 6515000 is never labelled "Emergency".',
              '- Pin code of the address (Mandi Gate, Devendra Nagar, Raipur): not in the document.',
              '- "Our doctors": the document says "[Directory to be populated …]"; our doctor cards from the data render there until the Raipur roster arrives.',
              '- Scope: 10 December vs January (which services open when) is not stated on the pages; the dated items are the `[TBC: 24x7 …]` entries above.']
    open(os.path.join(ROOT, 'reports', 'tbc-register.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('TBC entries:', n, '-> reports/tbc-register.md')
