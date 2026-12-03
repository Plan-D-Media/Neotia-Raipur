"""Round 8: read the client's department-page document and write one JSON per page.

    python tools/round8/extract_docx.py

Source : brand-assets/Raipur_Department_Pages_Content.docx (English only, 2 Dec 2026)
Writes : tools/round8/content/<slug>.json   one file per page
         tools/round8/content/shared.json   the contact + heritage blocks
         tools/round8/content/fragments.json  every sentence / bullet, for the content check

Nothing here rewrites the client's words. Paragraphs and list items are copied exactly as the
document has them; the only transformation is splitting the document into the sections the page
renders (intro, what we look after, cards, facility, alert box, FAQs).

Document shape this relies on:
  Heading 1  = a page ("Maternity & Obstetrics" ... ) or "Shared blocks"
  preamble   = "URL:", "Meta title:", "Meta description:", "H1:", "Hero line:", "Buttons:" lines
  Heading 2  = a section; an optional "URL: ...#anchor" line under it gives the section's anchor id
  list items = bullets; other paragraphs = prose, in document order
"""
import json
import os
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
DOCX = os.path.join(ROOT, 'brand-assets', 'Raipur_Department_Pages_Content.docx')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content')

# Page heading in the document -> the slug it is published at.
PAGES = {
    'Maternity & Obstetrics': 'maternity-and-obstetrics',
    'Gynaecology': 'gynaecology',
    'Paediatrics & Neonatology': 'paediatrics-and-neonatology',
    'Fertility care': 'ivf-and-reproductive-medicine',
}
# Sections that are not cards. Everything else on a page becomes a "How we care for you" card.
INTRO = 'Introduction'
LOOK_AFTER = ('What we look after', 'How we start')
FACILITY = 'Facility & technology'
FAQS = 'Frequently asked questions'
DOCTORS = 'Our doctors in Raipur'
ALERT_RE = re.compile(r'^When to |^When to see|^When to come', re.I)


def paragraphs(path):
    """[(style, is_list, text)] for every paragraph in the document, in order."""
    root = ET.fromstring(zipfile.ZipFile(path).read('word/document.xml'))
    rows = []
    for p in root.iter(W + 'p'):
        style, is_list = '', False
        pPr = p.find(W + 'pPr')
        if pPr is not None:
            ps = pPr.find(W + 'pStyle')
            if ps is not None:
                style = ps.get(W + 'val') or ''
            is_list = pPr.find(W + 'numPr') is not None
        text = ''.join(t.text or '' for t in p.iter(W + 't')).strip()
        rows.append((style, is_list, text))
    return rows


def split_pages(rows):
    """-> [(page heading, [(section heading, [(is_list, text)])])], preamble under heading ''."""
    pages, page, section = [], None, None
    for style, is_list, text in rows:
        if style == 'Heading1':
            section = ('', [])
            page = (text, [section])
            pages.append(page)
            continue
        if page is None:
            continue
        if style == 'Heading2':
            section = (text, [])
            page[1].append(section)
            continue
        if text:
            section[1].append((is_list, text))
    return pages


def labelled(lines, label):
    """The value of a "Label: value" preamble line, or ''."""
    for _, text in lines:
        if text.lower().startswith(label.lower() + ':'):
            return text[len(label) + 1:].strip()
    return ''


def anchor_of(lines):
    """The "#anchor" of a section's URL line, or ''."""
    url = labelled(lines, 'URL')
    return url.split('#', 1)[1].strip() if '#' in url else ''


def body(lines):
    """A section's content with its URL line removed: (paras, bullets_in_order)."""
    return [(is_list, text) for is_list, text in lines
            if not text.lower().startswith('url:')]


def build_page(heading, sections):
    pre = dict(sections[0][1] and {} or {})
    pre_lines = sections[0][1]
    page = {
        'slug': PAGES[heading],
        'documentHeading': heading,
        'h1': labelled(pre_lines, 'H1'),
        'heroLine': labelled(pre_lines, 'Hero line'),
        'metaTitle': labelled(pre_lines, 'Meta title'),
        'metaDescription': labelled(pre_lines, 'Meta description'),
        'buttons': [b.strip() for b in labelled(pre_lines, 'Buttons').split('|') if b.strip()],
        'intro': None,
        'lookAfter': None,
        'cards': [],
        'facility': None,
        'alert': None,
        'faqs': [],
        'doctorsHeading': '',
    }
    for title, lines in sections[1:]:
        rows = body(lines)
        paras = [t for is_list, t in rows if not is_list]
        bullets = [t for is_list, t in rows if is_list]
        anchor = anchor_of(lines)
        if title == INTRO:
            page['intro'] = {'heading': title, 'paras': paras}
        elif title in LOOK_AFTER:
            page['lookAfter'] = {'heading': title, 'anchor': anchor, 'items': bullets, 'paras': paras}
        elif title == FACILITY:
            page['facility'] = {'heading': title, 'items': bullets}
        elif ALERT_RE.match(title):
            page['alert'] = {'heading': title, 'items': bullets}
        elif title == FAQS:
            page['faqs'] = [{'question': paras[i], 'answer': paras[i + 1]}
                            for i in range(0, len(paras) - 1, 2)]
        elif title == DOCTORS:
            page['doctorsHeading'] = title
        else:
            # A "How we care for you" card, in document order. Prose and bullets keep their order.
            page['cards'].append({
                'id': anchor,
                'heading': title,
                'blocks': [{'type': 'list' if is_list else 'para', 'text': t} for is_list, t in rows],
            })
    return page


def build_shared(sections):
    shared = {'contact': {'heading': '', 'items': []}, 'heritage': {'heading': '', 'paras': []}}
    for title, lines in sections[1:]:
        rows = body(lines)
        if title.lower().startswith('contact block'):
            shared['contact'] = {'heading': title, 'items': [t for is_list, t in rows if is_list]}
        elif 'heritage' in title.lower():
            shared['heritage'] = {'heading': title, 'paras': [t for is_list, t in rows if not is_list]}
    return shared


def fragments_of(page):
    """Every piece of the client's text that must appear on the rendered page."""
    out = [page['h1'], page['heroLine']]
    if page['intro']:
        out += page['intro']['paras']
    if page['lookAfter']:
        out += page['lookAfter']['paras'] + page['lookAfter']['items']
    for card in page['cards']:
        out.append(card['heading'])
        out += [b['text'] for b in card['blocks']]
    if page['facility']:
        out += page['facility']['items']
    if page['alert']:
        out = out + [page['alert']['heading']] + page['alert']['items']
    for faq in page['faqs']:
        out += [faq['question'], faq['answer']]
    return [t for t in out if t]


def main():
    if not os.path.exists(DOCX):
        sys.exit(f'Source document not found: {DOCX}')
    os.makedirs(OUT, exist_ok=True)
    pages = split_pages(paragraphs(DOCX))
    fragments, written = {}, []
    shared = None
    for heading, sections in pages:
        if heading in PAGES:
            page = build_page(heading, sections)
            path = os.path.join(OUT, page['slug'] + '.json')
            with open(path, 'w', encoding='utf-8') as fh:
                json.dump(page, fh, ensure_ascii=False, indent=2)
            fragments[page['slug']] = fragments_of(page)
            written.append((page['slug'], len(fragments[page['slug']])))
        elif heading.lower().startswith('shared'):
            shared = build_shared(sections)
            with open(os.path.join(OUT, 'shared.json'), 'w', encoding='utf-8') as fh:
                json.dump(shared, fh, ensure_ascii=False, indent=2)
    if shared:
        fragments['shared'] = shared['contact']['items'] + shared['heritage']['paras']
    with open(os.path.join(OUT, 'fragments.json'), 'w', encoding='utf-8') as fh:
        json.dump(fragments, fh, ensure_ascii=False, indent=2)

    for slug, count in written:
        print(f'  {slug}: {count} text fragments')
    print(f'  shared: {len(fragments.get("shared", []))} fragments')
    print(f'Wrote {len(written)} page files + shared.json + fragments.json to {OUT}')


if __name__ == '__main__':
    main()
