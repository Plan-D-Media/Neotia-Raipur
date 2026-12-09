"""Round 22 visual fidelity: screenshot the built page and its approved design at the
same widths, and measure the things that must match.

  python compare.py <slug> <design-url-path> <built-url-path> <out-dir>
"""
import os, sys, json
from playwright.sync_api import sync_playwright

SLUG, DESIGN, BUILT, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
WIDTHS = [375, 768, 1024, 1440]
os.makedirs(OUT, exist_ok=True)

# What to measure on both sides. Design class -> built class.
PAIRS = [
    ('h1',            '.h1',            '.rd-h1'),
    ('h2 (first)',    '.h2',            '.rd-h2'),
    ('lead',          '.lead',          '.rd-lead'),
    ('body para',     '.bp',            '.rd-bp'),
    ('eyebrow',       '.eyebrow',       '.rd-eyebrow'),
    ('card title',    '.ct',            '.rd-ct'),
    ('condition card','.cond',          '.rd-cond'),
    ('chip',          '.chip',          '.rd-chip'),
    ('soft card',     '.soft',          '.rd-soft'),
    ('bubble',        '.bub',           '.rd-bub'),
    ('tab',           '.tab',           '.rd-tab'),
    ('accordion row', '.sg-item',       '.rd-sg-item'),
    ('accordion icon','.sg-ic',         '.rd-sg-ic'),
    ('faq summary',   '.faq summary',   '.rd-faq summary'),
    ('faq icon',      '.fq-ic',         '.rd-fq-ic'),
    ('doctor avatar', '.doc-av',        '.rd-doc-av'),
    ('primary button','.btn',           '.rd-btn'),
    ('facts title',   '.facts b',       '.rd-band-title'),
    # Maternity's components. A pair whose selector is absent on a page is skipped.
    ('care tab',      '.jt',            '.rd-care-tab'),
    ('care number',   '.jn',            '.rd-care-n'),
    ('care panel',    '.jpanel',        '.rd-care-panel'),
    ('risk row',      '.risk li',       '.rd-risk li'),
    ('benefit row',   '.ben li',        '.rd-ben li'),
    ('notice',        '.notice',        '.rd-notice'),
    ('service icon',  '.cond-ic',       '.rd-cond-ic'),
    ('secondary btn', '.btn-b',         '.rd-btn-b'),
    # Paediatrics' components.
    ('nicu tab',      '.ntab',          '.rd-ntab'),
    ('level pill',    '.lvl li',        '.rd-lvl li'),
    ('tx row',        '.tx',            '.rd-tx'),
    ('ward row',      '.wrow',          '.rd-wrow'),
    ('ward icon',     '.wic',           '.rd-wic'),
    ('vac note',      '.vac',           '.rd-vac'),
    # About Us' components (unique to that page).
    ('kicker',        '.kick',          '.rd-kick'),
    ('white button',  '.btn-w',         '.rd-btn-w'),
    ('journey pin',   '.pin',           '.rd-pin'),
    ('journey card',  '.stop-card',     '.rd-stop-card'),
    ('dated label',   '.when',          '.rd-when'),
    ('promise card',  '.promise-card',  '.rd-promise-card'),
    ('segment tab',   '.seg button',    '.rd-seg button'),
    ('speciality row','.svc a',         '.rd-svc a'),
    ('side panel',    '.wwd-side',      '.rd-wwd-side'),
    ('facility tile', '.tile',          '.rd-tile'),
    ('tile icon',     '.tic',           '.rd-tic'),
    ('cta band',      '.cta-top',       '.rd-cta-top'),
    # The icon inside a component whose counterpart is known, so the two sides compare the same
    # element. An icon's size is set per use rather than by the stylesheet, so a size that fails
    # to apply shows up nowhere else: it was lost to HTML-escaping once and nothing caught it.
    ('icon in bubble',  '.bub .ic',          '.rd-bub .rd-ic'),
    ('icon in svc card','.cond-ic .ic',      '.rd-cond-ic .rd-ic'),
    ('icon on pin',     '.pin .ic',          '.rd-pin .rd-ic'),
    ('icon on tile',    '.tile .tic .ic',    '.rd-tile .rd-tic .rd-ic'),
]

PROBE = """(sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  return { fontSize: cs.fontSize, fontWeight: cs.fontWeight, color: cs.color,
           background: cs.backgroundColor, borderRadius: cs.borderTopLeftRadius,
           lineHeight: cs.lineHeight, w: Math.round(r.width), h: Math.round(r.height),
           count: document.querySelectorAll(sel).length };
}"""

OVER = """() => ({ docW: document.documentElement.scrollWidth, winW: window.innerWidth,
  offenders: [...document.querySelectorAll('body *')]
    .filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0,6)
    .map(e => e.tagName.toLowerCase() + (typeof e.className==='string' && e.className
         ? '.' + e.className.trim().split(/\\s+/).slice(0,3).join('.') : '')) })"""

out = {}
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for w in WIDTHS:
        side = {}
        for label, url, selkey in (('design', DESIGN, 1), ('built', BUILT, 2)):
            ctx = b.new_context(viewport={'width': w, 'height': 1000}, device_scale_factor=1)
            pg = ctx.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(url, wait_until='networkidle', timeout=90000)
            pg.wait_for_timeout(900)
            pg.screenshot(path=os.path.join(OUT, f'{SLUG}-{label}-{w}.png'), full_page=True)
            metrics = {}
            for name, dsel, bsel in PAIRS:
                metrics[name] = pg.evaluate(PROBE, dsel if selkey == 1 else bsel)
            ov = pg.evaluate(OVER)
            body = pg.evaluate("() => document.body.scrollHeight")
            side[label] = {'metrics': metrics, 'overflow': ov, 'pageHeight': body, 'jsErrors': errs}
            ctx.close()
        out[w] = side
    b.close()

with open(os.path.join(OUT, f'{SLUG}-compare.json'), 'w', encoding='utf-8') as fh:
    json.dump(out, fh, indent=2)

KEYS = ['fontSize', 'fontWeight', 'color', 'background', 'borderRadius', 'lineHeight']
for w in WIDTHS:
    d, bl = out[w]['design'], out[w]['built']
    print(f'\n=== {w}px ===')
    print(f'  page height  design {d["pageHeight"]}  built {bl["pageHeight"]}')
    for lbl in ('design', 'built'):
        o = out[w][lbl]['overflow']
        bad = o['docW'] > o['winW'] + 1
        print(f'  overflow {lbl:<7} {"YES " + str(o["offenders"]) if bad else "none"}   js errors: {len(out[w][lbl]["jsErrors"])}')
    diffs = []
    for name, _, _ in PAIRS:
        dm, bm = d['metrics'][name], bl['metrics'][name]
        if dm is None or bm is None:
            diffs.append(f'    {name}: design={"found" if dm else "MISSING"} built={"found" if bm else "MISSING"}')
            continue
        bad = [f'{k} {dm[k]} vs {bm[k]}' for k in KEYS if dm[k] != bm[k]]
        # The icon's own box is compared too: its size is set per use, not by the stylesheet,
        # so a size that silently fails to apply shows up nowhere else.
        if name.startswith('icon'):
            bad += [f'{k} {dm[k]} vs {bm[k]}' for k in ('w', 'h') if dm[k] != bm[k]]
        if dm['count'] != bm['count']:
            bad.append(f'count {dm["count"]} vs {bm["count"]}')
        if bad:
            diffs.append(f'    {name}: ' + '; '.join(bad))
    print('  matches: %d/%d' % (len(PAIRS) - len(diffs), len(PAIRS)))
    for x in diffs: print(x)
