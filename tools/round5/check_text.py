"""Round 5 completeness proof: every paragraph, bullet, heading, FAQ and SEO value of the client's document (EN Part 1,
HI Part 2) appears on the rendered page, word for word. Run with the server up:

    python tools/round5/check_text.py [base]        (default http://localhost:3000)

Instruction lines of the document are not page text and are skipped: "URL: /…", "[Directory …]" and the
"Book online [link]" marker (rendered as the Book online button). The SEO title / meta description are checked in <head>;
the IVF meta description is checked without its "ART registration no. [TBC]" fragment (removed from the production value).
Every "[TBC: …]" is checked as its chip (title attribute carries the note).
"""
import html as htmlmod
import os
import re
import sys
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extract_docx import paragraphs, split_pages, SLUG_BY_URL, HI_PAGE_ORDER  # noqa: E402

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
TBC = re.compile(r'\[TBC[^\]]*\]')


def norm(s):
    s = htmlmod.unescape(s)
    s = s.replace(' ', ' ').replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    return re.sub(r'\s+', ' ', s).strip()


def page_text(url):
    r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'round5-check'}), timeout=60)
    h = r.read().decode('utf-8')
    head = re.search(r'<head>([\s\S]*?)</head>', h).group(1)
    title = norm(re.search(r'<title>([\s\S]*?)</title>', head).group(1))
    desc = norm((re.search(r'<meta name="description" content="([^"]*)"', head) or [None, ''])[1])
    body = re.sub(r'<script[\s\S]*?</script>|<style[\s\S]*?</style>', ' ', h)
    # chips -> their note so "[TBC: x]" in the document matches "To be confirmed" + note on the page
    chips = re.findall(r'<span class="tbc-chip" data-tbc="([^"]*)"', body)
    text = norm(re.sub(r'<[^>]+>', ' ', body))
    return title, desc, text, [norm(c) for c in chips]


def pieces(doc_line):
    """document line -> list of text fragments that must all appear on the page (TBC parts become chip notes)"""
    out = []
    for frag in TBC.split(doc_line):
        frag = norm(frag).strip(' .·')
        if frag:
            out.append(frag)
    notes = [norm(m.group(0)[1:-1].replace('TBC:', '', 1).replace('TBC', '', 1)) for m in TBC.finditer(doc_line)]
    return out, notes


pages = split_pages(paragraphs())
total_missing = 0
for pg in pages:
    lang = pg['lang']
    url_line = next((p['text'] for p in pg['paras'] if p['text'].startswith('URL:')), None)
    # Hindi pages carry no URL line; same order as the English part
    slug = SLUG_BY_URL[url_line.split(':', 1)[1].strip()] if url_line else HI_PAGE_ORDER[[p for p in pages if p['lang'] == 'hi'].index(pg)]
    title, desc, text, chips = page_text(f'{BASE}/{slug}?lang={lang}')
    missing = []
    checked = 0
    for p in pg['paras']:
        t = p['text']
        if p['style'] == 'Heading 3' and t in ('Hero', 'हीरो लाइन'):
            continue  # document label, not page text
        if t.startswith('URL:') or t.startswith('[') or t.startswith('[डायरेक्टरी') or t.startswith('[Directory'):
            if 'ART' in t:  # the registration gap after the directory placeholder is page text
                t = t.split('·')[-1].strip()
            else:
                continue
        m = re.match(r'^(SEO title|SEO टाइटल)\s*:\s*(.*)$', t)
        if m:
            checked += 1
            if norm(m.group(2)) != title:
                missing.append(('title', m.group(2), title))
            continue
        m = re.match(r'^(Meta description|मेटा विवरण)\s*:\s*(.*)$', t)
        if m:
            checked += 1
            want = re.sub(r'\s*ART (?:registration no\.|रजिस्ट्रेशन नं\.)\s*\[TBC[^\]]*\][.।]?', '', m.group(2))
            if norm(want) != desc:
                missing.append(('description', want, desc))
            continue
        t = re.sub(r'^(Footer|फ़ुटर)\s*:\s*', '', t)
        t = re.sub(r'\s*\[(link|लिंक)\]', '', t)
        if re.match(r'^(Call|कॉल करें) 0771', t):
            frags, notes = [], []
            for part in t.split(' · '):
                f, n = pieces(part)
                frags += f
                notes += n
        else:
            frags, notes = pieces(t)
        for f in frags:
            checked += 1
            if f not in text:
                missing.append(('text', f, ''))
        for n in notes:
            checked += 1
            if n and not any(n == c for c in chips):
                missing.append(('tbc-chip', n, ''))
    total_missing += len(missing)
    print(f'/{slug} [{lang}]: {checked} fragments checked, {len(missing)} missing')
    for kind, want, got in missing:
        print(f'   MISSING {kind}: {want[:140]}' + (f'\n      page has: {got[:140]}' if got else ''))
print('\nTEXT CHECK:', 'all document text present' if not total_missing else f'{total_missing} fragment(s) missing')
sys.exit(1 if total_missing else 0)
