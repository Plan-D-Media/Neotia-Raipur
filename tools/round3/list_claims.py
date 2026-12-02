"""Round 3 (brief 2e): list, without changing, the lines in the restored copy that make claims.

python tools/round3/list_claims.py  -> reports/claims-to-review.md
"""
import html
import json
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SLUGS = ['obstetrics-gynaecology', 'foetal-medicine', 'paediatrics', 'neonatal-intensive-care', 'paediatric-surgery', 'vaccination', 'diagnostics']
PATTERNS = [
    ('superlative', r"\b(best|finest|top|leading|highest|world-class|state-of-the-art|cutting-edge|high-tech|high-end|superior|exceptional|excellence|premier|unmatched|utmost)\b"),
    ('advanced / latest', r"\b(advanced|latest|modern|pioneering|innovative|comprehensive)\b"),
    ('first / only', r"\b(first|only|pioneer)\b"),
    ('numbers', r"\b\d[\d,.]*\s*(\+|%|bedded|beds?|years?|hours?|patients?|doctors?|specialists?)\b|\b\d{2,}\b"),
    ('24/7', r"24\s*/\s*7|24x7|round[- ]the[- ]clock|around the clock"),
    ('accreditation / proof', r"\bNABH\b|\bJCI\b|\baccredit|\bproven\b|\bguarantee|\bsuccess(ful)?\b|\bsafe(st)?\b|\bensur(e|es|ing)\b|\bworldwide\b|\binternational(ly)?\b"),
]
rows = []
for slug in SLUGS:
    data = json.load(open(os.path.join(ROOT, 'tools', 'round3', 'content', slug + '.json'), encoding='utf-8'))
    segs = [('lead', data.get('lead', ''))]
    for s in data['sections']:
        if s.get('heading'):
            segs.append(('heading', s['heading']))
        for b in s['blocks']:
            if b['type'] == 'p':
                segs.append(('paragraph', b['html']))
            elif b['type'] == 'items':
                for it in b['items']:
                    if it.get('title'):
                        segs.append(('card title', it['title']))
                    for p in it.get('paras', []):
                        segs.append(('card text', p))
            elif b['type'] in ('list', 'chips'):
                for it in b['items']:
                    segs.append((b['type'], it))
    for kind, raw in segs:
        text = html.unescape(re.sub(r'<[^>]+>', ' ', raw))
        text = re.sub(r'\s+', ' ', text).strip()
        if not text:
            continue
        hits = []
        for label, pat in PATTERNS:
            for m in re.finditer(pat, text, flags=re.I):
                hits.append((label, m.group(0)))
        if hits:
            rows.append((slug, kind, text, hits))

lines = ['# Claims to review (Round 3, brief 2e)', '',
         'Lines in the restored speciality copy that contain claim-type words. Nothing here was changed; the client decides.',
         'Found by `tools/round3/list_claims.py` with simple word patterns (superlatives, "advanced", numbers, 24/7, accreditation,',
         'success/safety/"ensure" wording), so some hits are harmless (for example "first trimester", "11 to 13 weeks").', '',
         'Also for the client: the "We have dedicated clinic for" strips on Paediatrics and Diagnostics list gastroenterology clinics',
         '(IBD, coeliac disease, constipation, liver, intestinal failure) that came from the Gastroenterology template of the old site.', '']
for slug in SLUGS:
    page_rows = [r for r in rows if r[0] == slug]
    if not page_rows:
        continue
    lines.append('## /%s' % slug)
    lines.append('')
    lines.append('| Where | Text | Flagged words |')
    lines.append('|---|---|---|')
    for _, kind, text, hits in page_rows:
        words = ', '.join(sorted(set('%s (%s)' % (w, l) for l, w in hits)))
        lines.append('| %s | %s | %s |' % (kind, text.replace('|', '\|'), words))
    lines.append('')
with open(os.path.join(ROOT, 'reports', 'claims-to-review.md'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')
print('claims rows:', len(rows), 'pages:', len(set(r[0] for r in rows)))
