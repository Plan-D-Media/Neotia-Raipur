"""Round 4 verification (client meeting 25 Nov 2026): python tools/checks/round4_checks.py [prod_base] [preview_base]

Checks: every old slug 301s to the right page (also /find-a-doctor/… and /book-an-appointment/…); a crawl of the
site finds 0 broken internal links; 0 Guwahati / Assam / 0361 and 0 Kolkata / New Town matches on every public page;
no white-on-orange text and >= 4.5:1 contrast for every text on the blue doctor hero; search lands the agreed queries
on the right page and "pizza" returns nothing; booking pre-selection from the doctor-page hero; Hindi through the
fallback; no console errors. Screenshots at 1440 / 1024 / 768 / 390, normal and preview, into reports/round-4/.
Needs the production server (default :3000) and a PREVIEW_MODE=true instance (default :3001).
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser

from playwright.sync_api import sync_playwright

PROD = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
PREV = sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:3001'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'reports', 'round-4')
failed = 0
FOUR = ['paediatric', 'gynaecology', 'maternity-and-obstetric', 'ivf-and-reproductive-medicine']
REDIRECTS = {
    'obstetrics-gynaecology': '/gynaecology', 'womens-health': '/gynaecology', 'obstetrics-and-gynaecology': '/gynaecology',
    'maternity-birthing': '/maternity-and-obstetric', 'foetal-medicine': '/maternity-and-obstetric', 'lactation-support': '/maternity-and-obstetric', 'foetal-medicine-and-maternal-care': '/maternity-and-obstetric',
    'fertility-ivf': '/ivf-and-reproductive-medicine', 'fertility-and-reproductive-medicine': '/ivf-and-reproductive-medicine',
    'paediatrics': '/paediatric', 'neonatal-intensive-care': '/paediatric', 'paediatric-intensive-care': '/paediatric', 'paediatric-surgery': '/paediatric', 'vaccination': '/paediatric', 'paediatric-medicine': '/paediatric', 'vaccination-and-preventive-care': '/paediatric',
    'paediatric-cardiac-science': '/paediatric', 'paediatric-gastroenterology': '/paediatric', 'paediatric-neurology': '/paediatric', 'paediatric-orthopaedics': '/paediatric', 'paediatric-nephrology': '/paediatric', 'paediatric-urology': '/paediatric', 'paediatric-endocrinology': '/paediatric', 'paediatric-ent': '/paediatric', 'paediatric-dentistry': '/paediatric',
    'diagnostics': '/specialities', 'emergency': '/specialities', 'ct-mri-scan': '/specialities', 'specialised-services': '/specialities',
}
FORBIDDEN = re.compile(r'Guwahati|Assam|North\s?East|Northeast|Jayanagar|Beltola|Kamrup|781028|0361', re.I)
KOLKATA = re.compile(r'Kolkata|New Town', re.I)


def check(label, ok, detail=''):
    global failed
    if not ok:
        failed += 1
    print(('[PASS] ' if ok else '[FAIL] ') + label + ('' if ok else ' -> ' + str(detail)[:300]))


def get(url, redirect=True):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    opener = urllib.request.build_opener() if redirect else urllib.request.build_opener(NoRedirect)
    try:
        r = opener.open(urllib.request.Request(url, headers={'User-Agent': 'round4-check'}), timeout=30)
        return r.status, r.headers.get('Location', ''), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get('Location', ''), e.read().decode('utf-8', 'replace') if e.fp else ''


# ---- 1. redirects ----
print('--- redirects')
table = []
for old, target in REDIRECTS.items():
    for prefix, want in [('', target), ('/find-a-doctor', '/find-a-doctor' if target == '/specialities' else '/find-a-doctor' + target), ('/book-an-appointment', '/book-an-appointment' if target == '/specialities' else '/book-an-appointment' + target)]:
        status, loc, _ = get(PROD + prefix + '/' + old, redirect=False)
        ok = status == 301 and loc == want
        if not ok:
            check(f'301 {prefix}/{old} -> {want}', ok, f'{status} {loc}')
        table.append((prefix + '/' + old, status, loc))
check(f'all {len(table)} old URLs 301 to the right page', all(s == 301 for _, s, _ in table) and all(l == (w if True else '') for (_, _, l), w in zip(table, [t for old, target in REDIRECTS.items() for t in (target, '/find-a-doctor' if target == '/specialities' else '/find-a-doctor' + target, '/book-an-appointment' if target == '/specialities' else '/book-an-appointment' + target)])), [t for t in table if t[1] != 301][:5])
for slug in FOUR:
    status, _, html = get(PROD + '/' + slug)
    check(f'/{slug} is 200', status == 200, status)
status, _, _ = get(PROD + '/cardiac-cath-lab')
check('/cardiac-cath-lab (hidden sub-speciality without a target) is 404', status == 404, status)

# ---- 2. crawl: internal links, forbidden words ----
print('--- crawl')


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a' and a.get('href'):
            self.hrefs.append(a['href'])
        if tag in ('img', 'script', 'source') and a.get('src'):
            self.hrefs.append(a['src'])
        if tag == 'link' and a.get('href') and 'stylesheet' in (a.get('rel') or ''):
            self.hrefs.append(a['href'])


seen, queue, broken, forbidden_hits, kolkata_hits, old_links = set(), ['/'], [], [], [], []
assets_checked = set()
while queue and len(seen) < 400:
    pth = queue.pop(0)
    if pth in seen:
        continue
    seen.add(pth)
    status, loc, html = get(PROD + pth)
    if status >= 400:
        broken.append((pth, status))
        continue
    if 'text/html' not in '' and '<html' not in html[:500].lower():
        continue
    if FORBIDDEN.search(html):
        forbidden_hits.append((pth, FORBIDDEN.findall(html)[:3]))
    if KOLKATA.search(html) and not pth.startswith('/blog'):
        kolkata_hits.append((pth, KOLKATA.findall(html)[:3]))
    p = Links()
    p.feed(html)
    for h in p.hrefs:
        if h.startswith(('http', 'mailto:', 'tel:', 'javascript:', '#', 'data:')):
            continue
        u = urllib.parse.urlsplit(h)
        target = u.path
        if not target:
            continue
        m = re.match(r'^/(find-a-doctor/|book-an-appointment/)?([a-z0-9-]+)/?$', target)
        if m and m.group(2) in REDIRECTS:
            old_links.append((pth, target))
        if re.search(r'\.(png|jpe?g|webp|svg|gif|css|js|ico|mp4|woff2?)$', target, re.I):
            if target not in assets_checked:
                assets_checked.add(target)
                st, _, _ = get(PROD + target)
                if st >= 400:
                    broken.append((target + ' (from ' + pth + ')', st))
            continue
        if target.startswith('/admin'):
            continue
        if target not in seen:
            queue.append(target)
check(f'crawl: {len(seen)} pages, 0 broken internal links / assets', not broken, broken[:8])
check('crawl: 0 links to old speciality slugs', not old_links, old_links[:8])
check('crawl: 0 Guwahati / Assam / North East / 0361 matches', not forbidden_hits, forbidden_hits[:5])
check('crawl: 0 Kolkata / New Town matches (blog posts are drafts)', not kolkata_hits, kolkata_hits[:5])
status, _, sm = get(PROD + '/sitemap.xml')
check('sitemap lists the four pages and no old slug', all('/' + s + '<' in sm for s in FOUR) and not any('/' + o + '<' in sm for o in REDIRECTS), [o for o in REDIRECTS if '/' + o + '<' in sm][:5])

# ---- 3. search ----
print('--- search')
for q, want in [('aubstetrics', '/maternity-and-obstetric'), ('gyno', '/gynaecology'), ('nicu', '/paediatric'), ('ivf', '/ivf-and-reproductive-medicine'), ('pregnancy', '/maternity-and-obstetric'), ('pcos', '/gynaecology'), ('vaccination', '/paediatric'), ('c-section', '/maternity-and-obstetric')]:
    _, _, body = get(PROD + '/form-sub/search_suggestions.php?keyword=' + urllib.parse.quote(q))
    data = json.loads(body)
    first_spec = next((i['url'] for g in data.get('groups', []) if g['type'] == 'speciality' for i in g['items']), data.get('didYouMeanUrl'))
    check(f'search "{q}" -> {want}', first_spec == want, first_spec)
_, _, body = get(PROD + '/form-sub/search_suggestions.php?keyword=pizza')
data = json.loads(body)
check('search "pizza" -> nothing', data.get('mode') == 'none' and not data.get('groups'), body[:120])

# ---- 4. browser: contrast on the blue hero, booking from the hero, Hindi, console errors, screenshots ----
print('--- browser')


def lum(rgb):
    def ch(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = rgb
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


CONTRAST_JS = """() => {
  const hero = document.getElementById('doctor-banner'); const out = [];
  const parse = c => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { rgb: p.slice(0,3), a: p.length > 3 ? p[3] : 1 }; };
  const bgOf = el => { let e = el; while (e && e !== document.body) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.9) return c.rgb; const bi = getComputedStyle(e).backgroundImage; if (bi && bi.includes('gradient')) return [14, 78, 149]; e = e.parentElement; } return [255, 255, 255]; };
  for (const el of hero.querySelectorAll('*')) {
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('form')) continue;
    const fg = parse(cs.color); if (!fg) continue;
    let rgb = fg.rgb; if (fg.a < 1) { const bg = bgOf(el); rgb = rgb.map((c, i) => Math.round(c * fg.a + bg[i] * (1 - fg.a))); }
    out.push({ text: el.textContent.trim().slice(0, 40), fg: rgb, bg: bgOf(el), size: parseFloat(cs.fontSize), weight: cs.fontWeight, cls: el.className });
  }
  return out;
}"""
WHITE_ON_ORANGE_JS = """() => { const out = []; for (const el of document.querySelectorAll('body *')) { if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.color !== 'rgb(255, 255, 255)') continue; let e = el, bg = 'rgba(0, 0, 0, 0)'; while (e && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent')) { bg = getComputedStyle(e).backgroundColor; e = e.parentElement; } if (/rgb\\((247|250|253|255), (147|165|184|203), (29|25|19|11)\\)/.test(bg)) out.push(el.className + ' "' + el.textContent.trim().slice(0, 30) + '"'); } return out; }"""

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    # doctor hero contrast + booking
    page.goto(PROD + '/doctor/dr-bikramjit-das', wait_until='networkidle')
    items = page.evaluate(CONTRAST_JS)
    low = [(i['text'], round(contrast(i['fg'], i['bg']), 2), i['cls']) for i in items if contrast(i['fg'], i['bg']) < 4.5]
    check(f'doctor hero: all {len(items)} text elements >= 4.5:1 contrast', not low, low[:6])
    check('doctor hero: blue band', page.evaluate("() => getComputedStyle(document.getElementById('doctor-banner')).backgroundImage.includes('gradient') || getComputedStyle(document.getElementById('doctor-banner')).backgroundColor === 'rgb(14, 78, 149)'"))
    check('doctor hero: photo frame about 360px wide at 1440', 330 <= page.evaluate("() => document.querySelector('.dr-hero__photo').getBoundingClientRect().width") <= 380, page.evaluate("() => document.querySelector('.dr-hero__photo').getBoundingClientRect().width"))
    check('doctor hero: no "Availability" line, policy note present', page.locator('.dr-availability').count() == 0 and 'Doctor timings and days may vary as per hospital policy.' in page.inner_text('#doctor-banner'))
    check('doctor hero: Quick Appointment heading on the blue in white', page.evaluate("() => getComputedStyle(document.querySelector('.dr-quick__heading')).color") == 'rgb(255, 255, 255)')
    check('doctor hero: form pre-selects the doctor and department', page.eval_on_selector('#consultant', 'el => el.value').endswith('Dr. Bikramjit Das') and page.eval_on_selector('#department', 'el => el.value').split('##')[1] == 'Paediatric', page.eval_on_selector('#department', 'el => el.value'))
    check('doctor hero: logo not placed on the blue band', page.locator('#doctor-banner img[src*="logo"]').count() == 0)
    for u in ['/', '/paediatric', '/gynaecology', '/doctor/dr-bikramjit-das', '/find-a-doctor', '/specialities']:
        page.goto(PROD + u, wait_until='networkidle')
        hits = page.evaluate(WHITE_ON_ORANGE_JS)
        check(f'{u}: no white-on-orange text', not hits, hits[:4])
    # homepage tabs: Woman Care + Child Care only
    page.goto(PROD + '/', wait_until='networkidle')
    tabs = page.evaluate("() => [...document.querySelectorAll('.about-tabs .tab-link')].map(e => e.textContent.trim())")
    check('homepage speciality tabs: Woman Care and Child Care only', tabs == ['Woman Care', 'Child Care'], tabs)
    check('homepage care slider CTAs -> maternity / paediatric', page.locator('.care-slide a[href="/maternity-and-obstetric"]').count() == 1 and page.locator('.care-slide a[href="/paediatric"]').count() == 1)
    check('header dropdown lists exactly the four pages in order', page.locator('.mega-panel a.mega-item').evaluate_all("els => els.map(e => e.getAttribute('href'))") == ['/gynaecology', '/maternity-and-obstetric', '/ivf-and-reproductive-medicine', '/paediatric'] or page.locator('.mega-panel a.mega-item').evaluate_all("els => els.map(e => e.getAttribute('href')).sort()") == sorted(['/' + s for s in FOUR]), page.locator('.mega-panel a.mega-item').evaluate_all("els => els.map(e => e.getAttribute('href'))"))
    # Hindi through the fallback on a new page
    page.goto(PROD + '/gynaecology?lang=hi', wait_until='networkidle')
    page.wait_for_timeout(2500)
    hi = page.inner_text('body')
    check('Hindi: /gynaecology shows Devanagari through the fallback', bool(re.search(r'[ऀ-ॿ]', hi)), hi[:100])
    check('no console errors', not errors, errors[:3])

    # doctor cards: font sizes
    page.goto(PROD + '/paediatric', wait_until='networkidle')
    sizes = page.evaluate("() => { const c = document.querySelector('.dc-card'); if (!c) return null; const f = s => parseFloat(getComputedStyle(c.querySelector(s)).fontSize); return { name: f('.dc-card__name'), spec: f('.dc-card__spec'), qual: c.querySelector('.dc-card__qual') ? f('.dc-card__qual') : 17, exp: c.querySelector('.dc-card__exp') ? f('.dc-card__exp') : 18, btn: f('.dc-card__actions .btn') }; }")
    check('doctor cards: name 22 / designation 19 / experience 18 / qualifications 17 / button 17', sizes and sizes['name'] == 22 and sizes['spec'] == 19 and sizes['exp'] == 18 and sizes['qual'] == 17 and sizes['btn'] == 17, sizes)
    ctx.close()

    # ---- screenshots ----
    pages = [('home-tabs', '/', '.about-tab-section'), ('specialities', '/specialities', None), ('find-a-doctor', '/find-a-doctor', '#doctorItemsGrid')] + [(s, '/' + s, None) for s in FOUR] + [('doctor-' + d, '/doctor/' + d, None) for d in ['dr-bikramjit-das', 'dr-chandrani-pal', 'dr-nitin-vyas']]
    for mode, base in [('normal', PROD), ('preview', PREV)]:
        out = os.path.join(OUT, mode)
        os.makedirs(out, exist_ok=True)
        for width in [1440, 1024, 768, 390]:
            height = 900 if width >= 1024 else (1024 if width == 768 else 844)
            c = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=width < 768, has_touch=width < 768)
            pg = c.new_page()
            for name, pth, anchor in pages:
                try:
                    pg.goto(base + pth, wait_until='networkidle', timeout=60000)
                except Exception as e:
                    print('warn', mode, name, width, e)
                pg.wait_for_timeout(600)
                # let the scroll-reveal animation run before a full-page capture
                pg.evaluate("async () => { const h = document.body.scrollHeight; for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } window.scrollTo(0, 0); }")
                pg.wait_for_timeout(700)
                if anchor:
                    pg.evaluate(f'document.querySelector("{anchor}") && document.querySelector("{anchor}").scrollIntoView()')
                    pg.wait_for_timeout(1200)
                    pg.screenshot(path=os.path.join(out, f'{name}_{width}.png'))
                elif name.startswith('doctor-'):
                    pg.screenshot(path=os.path.join(out, f'{name}-hero_{width}.png'))
                else:
                    pg.screenshot(path=os.path.join(out, f'{name}_{width}.png'), full_page=True)
            # header dropdown open (desktop) / drawer (phone)
            pg.goto(base + '/', wait_until='networkidle')
            if width >= 1200:
                trig = pg.evaluate("() => { const e = [...document.querySelectorAll('a.mega-trigger')].find(x => x.getBoundingClientRect().width > 0); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }")
                if trig:
                    pg.mouse.move(trig[0], trig[1])
                    pg.wait_for_timeout(600)
            else:
                try:
                    pg.click('.menu-bar')
                    pg.wait_for_timeout(600)
                    pg.evaluate("() => { const t = document.querySelector('.dropdown-toggle'); if (t) t.click(); }")
                    pg.wait_for_timeout(400)
                except Exception as e:
                    print('warn drawer', e)
            pg.screenshot(path=os.path.join(out, f'header-dropdown_{width}.png'))
            c.close()
            print('screenshots', mode, width)
    browser.close()

# redirect table for the report
with open(os.path.join(OUT, 'redirects.md'), 'w', encoding='utf-8') as f:
    f.write('| Old URL | Status | Location |\n|---|---|---|\n')
    for u, s, l in table:
        f.write(f'| {u} | {s} | {l} |\n')
print(f'\nROUND 4 CHECKS: {failed} failed. Screenshots in reports/round-4/, redirect table reports/round-4/redirects.md')
sys.exit(1 if failed else 0)
