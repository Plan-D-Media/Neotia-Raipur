"""Round 8 completeness proof: every sentence and bullet of the client's document appears on the
rendered page, word for word, and no Round 5 or design-sample text is left behind. Server up:

    python tools/round8/check_text.py [base]        (default http://localhost:3000)

Checks per page:
  1. every text fragment of tools/round8/content/<slug>.json is on the page
  2. the document's meta title / description are in <head>
  3. the shared contact + heritage blocks are on all four pages
  4. none of the Round 5 copy that these pages used to carry is still rendered
  5. none of the design file's sample text ("Dr. Obstetrician Name", the VERIFY badges, the photo
     slot note, the WhatsApp line, the "Consultations open from 10 December" badge) is rendered

Exit code 1 if anything is missing or anything unwanted is present.
"""
import html as htmlmod
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CONTENT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
SLUGS = ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology', 'ivf-and-reproductive-medicine']

# Text the design file carries as a sample or a placeholder, which must never reach the live page.
DESIGN_SAMPLES = [
    'Dr. Obstetrician Name',
    'Consults in Raipur',
    'VERIFY',
    'Photo slot',
    'NUMBER TO CONFIRM',
    'WhatsApp us',
    'Consultations open from 10 December',
    '100 beds',
    '75% women staff',
    '24x7 obstetric',
    'Come to hospital without waiting if you have',
]


def norm(s):
    s = htmlmod.unescape(s or '')
    s = s.replace(' ', ' ').replace('’', "'").replace('‘', "'")
    s = s.replace('“', '"').replace('”', '"')
    return re.sub(r'\s+', ' ', s).strip()


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'round8-check'})
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8')


def page_parts(slug):
    raw = fetch(f'{BASE}/{slug}')
    head = re.search(r'<head>([\s\S]*?)</head>', raw).group(1)
    title = norm((re.search(r'<title>([\s\S]*?)</title>', head) or [None, ''])[1])
    desc = norm((re.search(r'<meta name="description" content="([^"]*)"', head) or [None, ''])[1])
    # Visible text only: scripts (including the JSON-LD blocks) and styles are not page copy.
    body = re.sub(r'<script[\s\S]*?</script>|<style[\s\S]*?</style>', ' ', raw)
    return title, desc, norm(re.sub(r'<[^>]+>', ' ', body)), raw


def round5_lines(slug):
    """The Round 5 paragraphs now archived on the department — none may still be rendered."""
    db = json.load(open(os.path.join(ROOT, 'data', 'database.json'), encoding='utf-8'))
    dept = next(d for d in db['departments'] if d['slug'] == slug)
    archive = (dept.get('contentArchive') or {}).get('round5') or {}
    out, seen = [], set()

    def walk(v):
        if isinstance(v, str):
            t = norm(v)
            # only sentence-length copy; short labels legitimately recur in the new document
            if len(t) > 60 and '[TBC' not in t and t not in seen:
                seen.add(t)
                out.append(t)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, dict):
            for x in v.values():
                walk(x)

    walk(archive.get('content'))
    walk(archive.get('faqs'))
    walk(archive.get('taglineSupport'))
    return out


def main():
    shared = json.load(open(os.path.join(CONTENT, 'shared.json'), encoding='utf-8'))
    shared_fragments = shared['contact']['items'] + shared['heritage']['paras']

    total_missing = 0
    total_checked = 0
    problems = []

    for slug in SLUGS:
        doc = json.load(open(os.path.join(CONTENT, slug + '.json'), encoding='utf-8'))
        title, desc, text, raw = page_parts(slug)

        fragments = []
        fragments.append(('H1', doc['h1']))
        fragments.append(('hero line', doc['heroLine']))
        if doc['intro']:
            for p in doc['intro']['paras']:
                fragments.append(('introduction', p))
        if doc['lookAfter']:
            fragments.append(('heading', doc['lookAfter']['heading']))
            for b in doc['lookAfter']['items']:
                fragments.append(('what we look after', b))
        for card in doc['cards']:
            fragments.append(('card heading', card['heading']))
            for block in card['blocks']:
                fragments.append((f"card {card['heading']}", block['text']))
        if doc['facility']:
            fragments.append(('heading', doc['facility']['heading']))
            for b in doc['facility']['items']:
                fragments.append(('facility', b))
        if doc['alert']:
            fragments.append(('alert heading', doc['alert']['heading']))
            for b in doc['alert']['items']:
                fragments.append(('alert', b))
        for faq in doc['faqs']:
            fragments.append(('faq question', faq['question']))
            fragments.append(('faq answer', faq['answer']))
        for b in shared_fragments:
            fragments.append(('shared block', b))

        missing = [(where, t) for where, t in fragments if norm(t) and norm(t) not in text]
        total_checked += len(fragments)
        total_missing += len(missing)
        status = 'PASS' if not missing else 'FAIL'
        print(f'[{status}] /{slug}: {len(fragments) - len(missing)} of {len(fragments)} fragments present')
        for where, t in missing:
            print(f'        MISSING ({where}): {t[:110]}')

        # meta values
        for label, want, got in [('meta title', doc['metaTitle'], title), ('meta description', doc['metaDescription'], desc)]:
            ok = norm(want) == got
            print(f'[{"PASS" if ok else "FAIL"}] /{slug} {label} is the document value')
            if not ok:
                problems.append(f'/{slug} {label}: page has "{got}"')

        # No Round 5 copy left. A line the client kept word for word in the new document is not a
        # leftover, so only Round 5 text that the Round 8 document dropped counts.
        kept = {norm(t) for _, t in fragments}
        leftovers = [t for t in round5_lines(slug) if t in text and t not in kept]
        print(f'[{"PASS" if not leftovers else "FAIL"}] /{slug} no Round 5 copy rendered ({len(leftovers)} found)')
        for t in leftovers:
            problems.append(f'/{slug} Round 5 text still on page: {t[:100]}')

        # no design sample text
        samples = [s for s in DESIGN_SAMPLES if s.lower() in text.lower()]
        print(f'[{"PASS" if not samples else "FAIL"}] /{slug} no design-sample text ({len(samples)} found)')
        for s in samples:
            problems.append(f'/{slug} design sample on page: {s}')

        # the PC&PNDT sentence, word for word, on Maternity
        if slug == 'maternity-and-obstetrics':
            line = 'Sex determination of the foetus is not done at this centre. It is prohibited under the PC&PNDT Act.'
            ok = norm(line) in text
            print(f'[{"PASS" if ok else "FAIL"}] /{slug} PC&PNDT line present word for word')
            if not ok:
                problems.append('/maternity-and-obstetrics PC&PNDT line missing')

    print()
    print(f'CONTENT CHECK: {total_checked - total_missing} of {total_checked} fragments present, {total_missing} missing')
    for p in problems:
        print('  ! ' + p)
    if total_missing or problems:
        sys.exit(1)


if __name__ == '__main__':
    main()
