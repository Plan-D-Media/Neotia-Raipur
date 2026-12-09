"""For each measured class, list where its elements sit (nearest section) on the
rendered design and on the built page, so every count delta is attributed."""
import sys, json
from playwright.sync_api import sync_playwright

# python attribute.py <design-url> <built-url>      (set W for the viewport width)
DESIGN = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3200/gynaecology/Gynaecology.dc.html"
BUILT  = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:3000/gynaecology"

PAIRS = [
    ('body para',      '.bp',           '.rd-bp'),
    ('card title',     '.ct',           '.rd-ct'),
    ('soft card',      '.soft',         '.rd-soft'),
    ('bubble',         '.bub',          '.rd-bub'),
    ('doctor avatar',  '.doc-av',       '.rd-doc-av'),
    ('primary button', '.btn',          '.rd-btn'),
    ('secondary btn',  '.btn-b',        '.rd-btn-b'),
    ('care panel',     '.jpanel',       '.rd-care-panel'),
    ('risk row',       '.risk li',      '.rd-risk li'),
    ('notice',         '.notice',       '.rd-notice'),
    ('tx row',         '.tx',           '.rd-tx'),
    ('ward row',       '.wrow',         '.rd-wrow'),
]

JS = """(sel) => {
  const out = {};
  for (const el of document.querySelectorAll(sel)) {
    if (!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) continue;
    let s = el.closest('section');
    let key = s ? (s.id || s.getAttribute('aria-label') || s.className) : '(outside a section)';
    key = String(key).trim().slice(0, 44) || '(unnamed section)';
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}"""

import os
WIDTH = int(os.environ.get('W', '1440'))
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': WIDTH, 'height': 900})
    res = {}
    for label, url in (('design', DESIGN), ('built', BUILT)):
        pg.goto(url, wait_until='networkidle')
        pg.wait_for_timeout(500)
        res[label] = {name: pg.evaluate(JS, (dsel if label == 'design' else bsel))
                      for name, dsel, bsel in PAIRS}
    b.close()

for name, _, _ in PAIRS:
    d, bu = res['design'][name], res['built'][name]
    td, tb = sum(d.values()), sum(bu.values())
    if td == tb:
        print("%-16s %d = %d  (match)" % (name, td, tb))
        continue
    print("%-16s design %d  built %d  (%+d)" % (name, td, tb, tb - td))
    keys = sorted(set(d) | set(bu))
    for k in keys:
        a, c = d.get(k, 0), bu.get(k, 0)
        mark = '' if a == c else '   <-- %+d' % (c - a)
        print("    %-46s design %-3d built %-3d%s" % (k, a, c, mark))
    print()
