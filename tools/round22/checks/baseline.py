"""Round 22 Phase 5 baseline / comparison capture.

  python baseline.py before|after <repo-root> [base_url]

Rendered HTML  -> import/redesign/baseline/<phase>/html/<name>.html   (git-ignored)
Screenshots    -> reports/round-22/<phase>/<name>-<width>.png         (git-ignored)

Widths are the five the brief names for visual fidelity. The HTML is what proves the
"other pages unchanged" check in Phase 5.6; the screenshots are the visual record.
"""
import os
import sys
import json

from playwright.sync_api import sync_playwright

PHASE = sys.argv[1]
ROOT = sys.argv[2]
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:3100'
assert PHASE in ('before', 'after'), PHASE

WIDTHS = [375, 768, 1024, 1280, 1440]

# The five pages this round rebuilds.
REDESIGN = [
    ('gynaecology', '/gynaecology'),
    ('maternity', '/maternity-and-obstetrics'),
    ('paediatrics', '/paediatrics-and-neonatology'),
    ('ivf', '/ivf-and-reproductive-medicine'),
    ('about', '/about'),
]
# Pages that must come out of this round unchanged.
UNCHANGED = [
    ('home', '/'),
    ('find-a-doctor', '/find-a-doctor'),
    ('find-a-doctor-gyn', '/find-a-doctor/gynaecology'),
    ('doctor-veronica', '/doctor/dr-veronica-yuel'),
    ('doctor-anuj', '/doctor/dr-anuj-gautam'),
    ('doctor-nikita', '/doctor/dr-nikita-agarwal'),
    ('doctor-geeta', '/doctor/dr-geeta-agrawal'),
    ('doctor-aanchal', '/doctor/dr-aanchal-agrawal'),
    ('contact', '/contact'),
    ('events', '/events'),
    ('specialities', '/specialities'),
    ('book', '/book-an-appointment'),
    ('blog', '/blog'),
    ('search', '/search?q=gynaecology'),
    ('experience', '/experience'),
    ('emergency', '/emergency'),
]
PAGES = [(n, p, 'redesign') for n, p in REDESIGN] + [(n, p, 'unchanged') for n, p in UNCHANGED]

html_dir = os.path.join(ROOT, 'import', 'redesign', 'baseline', PHASE, 'html')
shot_dir = os.path.join(ROOT, 'reports', 'round-22', PHASE)
os.makedirs(html_dir, exist_ok=True)
os.makedirs(shot_dir, exist_ok=True)

index = {}
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for name, path, kind in PAGES:
        url = BASE + path
        rec = {'path': path, 'kind': kind, 'shots': {}}
        # one context per width so media queries and srcset resolve correctly
        for w in WIDTHS:
            ctx = browser.new_context(viewport={'width': w, 'height': 900},
                                      device_scale_factor=1)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            resp = page.goto(url, wait_until='networkidle', timeout=60000)
            page.wait_for_timeout(350)
            status = resp.status if resp else 0
            # horizontal overflow check, which the brief asks for at every width
            overflow = page.evaluate(
                "() => ({docW: document.documentElement.scrollWidth,"
                " winW: window.innerWidth,"
                " offenders: [...document.querySelectorAll('body *')]"
                "   .filter(el => el.getBoundingClientRect().right > window.innerWidth + 1)"
                "   .slice(0, 6)"
                "   .map(el => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string'"
                "        ? '.' + el.className.trim().split(/\\s+/).slice(0,3).join('.') : ''))})")
            page.screenshot(path=os.path.join(shot_dir, f'{name}-{w}.png'), full_page=True)
            rec['shots'][w] = {'status': status,
                               'scrollWidth': overflow['docW'],
                               'innerWidth': overflow['winW'],
                               'overflows': overflow['docW'] > overflow['winW'] + 1,
                               'offenders': overflow['offenders'],
                               'jsErrors': errors}
            if w == 1280:
                html = page.content()
                with open(os.path.join(html_dir, f'{name}.html'), 'w', encoding='utf-8') as fh:
                    fh.write(html)
                rec['htmlBytes'] = len(html.encode('utf-8'))
            ctx.close()
        index[name] = rec
        bad = [w for w, v in rec['shots'].items() if v['overflows']]
        err = sorted({e for v in rec['shots'].values() for e in v['jsErrors']})
        flag = ''
        if bad:
            flag += '  OVERFLOW at ' + ','.join(str(b) for b in bad)
        if err:
            flag += '  JS-ERROR: ' + err[0][:70]
        print(f'  {rec["shots"][1280]["status"]}  {name:<18} {path:<34}{flag}')
    browser.close()

with open(os.path.join(html_dir, '..', 'index.json'), 'w', encoding='utf-8') as fh:
    json.dump(index, fh, indent=2)
print(f'\n{len(PAGES)} pages x {len(WIDTHS)} widths = {len(PAGES)*len(WIDTHS)} screenshots -> reports/round-22/{PHASE}/')
print(f'rendered HTML (1280) -> import/redesign/baseline/{PHASE}/html/')
