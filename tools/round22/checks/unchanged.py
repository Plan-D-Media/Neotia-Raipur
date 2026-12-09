"""Round 22: prove the pages this round must not touch are byte-identical to the baseline.

Compares the rendered HTML now against import/redesign/baseline/before/html/, after masking the
parts that legitimately differ on every request: CSRF tokens, session ids, asset cache-busting
hashes, dates and the nonce-like values. Anything left is a real change.

  python unchanged.py <repo-root> <base-url>
"""
import os
import re
import sys
import json
import difflib

from playwright.sync_api import sync_playwright

ROOT, BASE = sys.argv[1], sys.argv[2]
BEFORE = os.path.join(ROOT, 'import', 'redesign', 'baseline', 'before', 'html')
INDEX = os.path.join(ROOT, 'import', 'redesign', 'baseline', 'before', 'index.json')

index = json.load(open(INDEX, encoding='utf-8'))

MASKS = [
    (re.compile(r'(name="csrf_token"\s+value=")[^"]*'), r'\1CSRF'),
    (re.compile(r'(csrfToken["\']?\s*[:=]\s*["\'])[^"\']*'), r'\1CSRF'),
    (re.compile(r'\?v=[0-9a-f]{6,}', re.I), '?v=HASH'),
    (re.compile(r'\?v=[\d.]+'), '?v=HASH'),
    (re.compile(r'(min=")\d{4}-\d{2}-\d{2}'), r'\1DATE'),
    (re.compile(r'\d{4}-\d{2}-\d{2}T[\d:.]+Z?'), 'TIMESTAMP'),
    (re.compile(r'nonce="[^"]*"'), 'nonce="N"'),
    # the baseline was captured on a different port, and absolute URLs (hreflang, JSON-LD)
    # embed the origin, so the host:port is environmental and must not count as a change
    (re.compile(r'localhost:\d+'), 'HOST'),
    # per-request anti-spam token and time-to-submit counter
    (re.compile(r'(name="nbr_key"\s+value=")[^"]*'), r'\1KEY'),
    (re.compile(r'(name="nbr_tts"\s+value=")[^"]*'), r'\1TTS'),
    # the baseline was captured from the post-JavaScript DOM, and the site's own scripts add an
    # empty style attribute to some inputs; whether that has happened yet varies between runs
    (re.compile(r'\s+style=""'), ''),
    # Round 22, Phase 3 changed two things the shared footer and booking form put on EVERY page:
    # the footer's Doctors column now points at /find-a-doctor#<slug>, because the individual
    # profile pages are hidden, and the two doctors who are not on the client's final list left
    # the booking dropdowns. Those are the round's own intended changes, so both are masked out
    # on each side and whatever is left must still match the baseline exactly.
    (re.compile(r'<h2 class="footer-title">Doctors</h2>.*?</ul>', re.S), 'DOCTORS_COLUMN'),
    (re.compile(r'(?:<option value="\d+##Dr\.[^"]*"[^>]*>[^<]*</option>\s*)+'), 'DOCTOR_OPTIONS'),
]


def norm(html):
    for rx, rep in MASKS:
        html = rx.sub(rep, html)
    # collapse whitespace between tags so formatting-only noise does not register
    html = re.sub(r'>\s+<', '><', html)
    return html.strip()


changed, same, missing = [], [], []
with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    pg = ctx.new_page()
    for name, rec in index.items():
        path = os.path.join(BEFORE, name + '.html')
        if not os.path.exists(path):
            missing.append(name)
            continue
        pg.goto(BASE + rec['path'], wait_until='networkidle', timeout=90000)
        pg.wait_for_timeout(300)
        now = norm(pg.content())
        was = norm(open(path, encoding='utf-8').read())
        if now == was:
            same.append((name, rec['kind']))
        else:
            d = list(difflib.unified_diff(was.split('><'), now.split('><'), lineterm='', n=0))
            changed.append((name, rec['kind'], len(d), d))
    b.close()

# Round 22, Phase 3 changed two things that the shared header, footer and booking form put on
# EVERY page: the two doctors who are not on the client's final list left the booking dropdowns,
# and the footer's Doctors column now points at /find-a-doctor#<slug> because the individual
# profile pages are hidden. Those diffs are expected everywhere, so they are recognised and
# allowed here; any other difference on a must-not-change page still fails the check.
EXPECTED = (
    'Dr. Ritu S Haripriya',
    'Dr. Parul Koumarya',
    'dr-ritu-s-haripriya',
    'dr-parul-koumarya',
    'href="/doctor/',
    'href="/find-a-doctor#',
)


def unexpected(diff):
    out = []
    for line in diff:
        if line.startswith(('+++', '---', '@@')):
            continue
        if not line.startswith(('+', '-')):
            continue
        if any(tok in line for tok in EXPECTED):
            continue
        out.append(line)
    return out


print('=== pages that MUST NOT change ===')
unchanged_ok = True
for name, kind, n, d in changed:
    if kind != 'unchanged':
        continue
    rest = unexpected(d)
    if rest:
        unchanged_ok = False
        print('  CHANGED  %-18s (%d diff lines, %d of them unexpected)' % (name, n, len(rest)))
        for line in rest[:14]:
            print('      ' + line[:150])
    else:
        print('  same     %-18s (apart from the Phase 3 doctor changes)' % name)
for name, kind in same:
    if kind == 'unchanged':
        print('  same     %s' % name)

print('\n=== pages Phase 3 changes on purpose (doctor list, hidden profiles) ===')
for name, kind, n, d in changed:
    if kind == 'phase3':
        print('  changed  %-18s (%d diff lines)' % (name, n))
for name, kind in same:
    if kind == 'phase3':
        print('  UNCHANGED, but Phase 3 should have changed it:  %s' % name)

print('\n=== pages this round rebuilds (a change is expected) ===')
for name, kind, n, d in changed:
    if kind == 'redesign':
        print('  rebuilt  %-18s (%d diff lines)' % (name, n))
for name, kind in same:
    if kind == 'redesign':
        print('  NOT YET REBUILT  %s' % name)

if missing:
    print('\nno baseline for: ' + ', '.join(missing))

tot_unchanged = len([1 for n, k in same if k == 'unchanged']) + len([1 for n, k, _, _ in changed if k == 'unchanged'])
print('\n%d of %d must-not-change pages are identical to the baseline.'
      % (len([1 for n, k in same if k == 'unchanged']), tot_unchanged))
sys.exit(0 if unchanged_ok else 1)
