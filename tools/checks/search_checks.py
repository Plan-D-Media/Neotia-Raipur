"""Search UI checks + screenshots (reports/search.md): python tools/checks/search_checks.py [base]

Drives every search box through the one dropdown component: the homepage hero, the action bar on
/book-an-appointment, the mobile search panel at 390, and the /search page box. Checks the ARIA combobox wiring,
keyboard navigation, grouping, "Did you mean", stale-request ordering, Hindi, and for the hero: results visible,
height under the cap, bottom edge not clipped (elementFromPoint), layered above the next section, Esc / outside
click / clear behaviour.

Screenshots: reports/search/ (the Round-4 set) and reports/search/dropdown/ (hero, action bar and mobile panel at
1440 / 1024 / 768 / 390 for aubstetrics, obeste, das bikramjit, tika and pizza, plus the hero scrolled so the
search box sits near the bottom of the viewport).
"""
import os
import sys
import time

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'reports', 'search')
OUT_DD = os.path.join(OUT, 'dropdown')
os.makedirs(OUT_DD, exist_ok=True)
QUERIES = ['aubstetrics', 'obeste', 'das bikramjit', 'tika', 'pizza']
WIDTHS = [1440, 1024, 768, 390]
failed = 0


def check(label, ok, detail=''):
    global failed
    if not ok:
        failed += 1
    print(('[PASS] ' if ok else '[FAIL] ') + label + ('' if ok else ' -> ' + str(detail)))


def type_query(page, inp, q, wait=800):
    inp.fill('')
    inp.type(q, delay=40)
    page.wait_for_timeout(wait)


GEOM = """(sel) => {
  const box = document.querySelector(sel); const r = box.getBoundingClientRect();
  const inp = document.querySelector(sel).closest('form').querySelector('[data-search-input]'); const ir = inp.getBoundingClientRect();
  const bare = getComputedStyle(inp).backgroundColor === 'rgba(0, 0, 0, 0)'; const ar = (bare ? inp.closest('form') : inp).getBoundingClientRect();
  const by = Math.min(r.bottom - 6, window.innerHeight - 2);   // probe the lowest visible part of the panel
  const pts = [[r.left + 20, by], [r.left + r.width / 2, by], [r.right - 20, by], [r.left + r.width / 2, r.top + 6]];
  const inside = pts.map(([x, y]) => { const e = document.elementFromPoint(x, y); return !!(e && box.contains(e)); });
  const cs = getComputedStyle(box);
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, scrollH: box.scrollHeight, clientH: box.clientHeight,
           inputBottom: ar.bottom, inputLeft: ar.left, inputRight: ar.right, inside, z: cs.zIndex, position: cs.position, maxHeight: cs.maxHeight,
           viewportH: window.innerHeight, viewportW: window.innerWidth, display: cs.display,
           barTop: (() => { const b = document.querySelector('.mobile-action-bar'); if (!b) return null; const s = getComputedStyle(b); if (s.display === 'none' || s.visibility === 'hidden') return null; return b.getBoundingClientRect().top; })() };
}"""


def dropdown_checks(page, label, sel, phone=False):
    g = page.evaluate(GEOM, sel)
    check(label + ': results visible (options rendered, panel displayed)', g['display'] == 'block' and page.locator(sel + ' a[role=option]').count() >= 1, g)
    check(label + ': height fits content and stays under 420px', g['height'] <= 421 and g['height'] >= 40, g['height'])
    check(label + ': bottom edge not clipped (elementFromPoint hits the panel)', all(g['inside']), g['inside'])
    check(label + ': 8px below the input', 6 <= g['top'] - g['inputBottom'] <= 10, g['top'] - g['inputBottom'])
    if phone:
        check(label + ': 16px side margins on the phone', abs(g['left'] - 16) <= 1 and abs(g['viewportW'] - g['right'] - 16) <= 1, (g['left'], g['right'], g['viewportW']))
        check(label + ': clear of the bottom button bar', g['barTop'] is None or g['bottom'] <= g['barTop'] + 1, (g['bottom'], g['barTop']))
    else:
        check(label + ': same width as the input, aligned left', abs(g['left'] - g['inputLeft']) <= 2 and abs(g['right'] - g['inputRight']) <= 2, (g['left'], g['inputLeft'], g['right'], g['inputRight']))
    check(label + ': z-index above sections and sticky bars, below modals', 1030 <= int(g['z'] or 0) < 1050, g['z'])
    tallest = page.evaluate("(sel) => Math.max(...[...document.querySelectorAll(sel + ' a[role=option]')].map(a => a.getBoundingClientRect().height))", sel)
    check(label + ': every row is a compact row (tallest under 80px)', tallest < 80, tallest)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)

    # ---- 1. homepage HERO (the reported bug) at 1440 ----
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    page.goto(BASE + '/', wait_until='networkidle')
    inp = page.locator('#searchInput')
    box = page.locator('#suggestions')
    check('hero: input is an ARIA combobox bound to the shared panel', inp.get_attribute('role') == 'combobox' and inp.get_attribute('aria-controls') == 'suggestions' and box.get_attribute('role') == 'listbox' and 'search-suggestions' in (box.get_attribute('class') or ''))
    inp.click()
    page.wait_for_timeout(200)
    check('hero: popular list shows on focus while empty', page.locator('#trendingBox').is_visible())
    type_query(page, inp, 'a', 300)
    check('hero: fewer than 2 characters -> no dropdown', not box.is_visible())
    type_query(page, inp, 'aubstetrics')
    text = box.inner_text()
    check('hero "aubstetrics": Obstetrics & Gynaecology first + See all row', box.locator('a[role=option]').first.get_attribute('href') == '/maternity-and-obstetrics' and 'See all results for' in text, text[:200])
    check('hero: popular list hidden while results show', not page.locator('#trendingBox').is_visible())
    dropdown_checks(page, 'hero 1440', '#suggestions')
    # above the next section: a point just below the hero's bottom edge, inside the panel, must hit the panel
    g = page.evaluate(GEOM, '#suggestions')
    page.evaluate("() => window.scrollTo(0, document.querySelector('#searchInput').getBoundingClientRect().top + window.scrollY - window.innerHeight + 140)")
    page.wait_for_timeout(400)
    hero_bottom = page.evaluate("() => document.getElementById('home-banner').getBoundingClientRect().bottom")
    g2 = page.evaluate(GEOM, '#suggestions')
    check('hero scrolled near the viewport bottom: panel open and not clipped', g2['display'] == 'block' and all(g2['inside']) and (g2['bottom'] > hero_bottom - 1 or g2['height'] < hero_bottom - g2['top']), (g2, hero_bottom))
    page.screenshot(path=os.path.join(OUT_DD, 'hero-scrolled_aubstetrics_1440.png'))
    page.evaluate('window.scrollTo(0, 0)')
    page.wait_for_timeout(300)
    inp.press('Escape')
    page.wait_for_timeout(100)
    check('hero: Esc closes', not box.is_visible() and inp.get_attribute('aria-expanded') == 'false')
    type_query(page, inp, 'tika')
    page.mouse.click(1400, 850)
    page.wait_for_timeout(200)
    check('hero: click outside closes', not box.is_visible())
    type_query(page, inp, 'tika')
    check('hero: open again before clearing', box.is_visible())
    inp.fill('')
    page.wait_for_timeout(200)
    check('hero: clearing the field closes the dropdown', not box.is_visible())
    type_query(page, inp, 'pizza')
    check('hero "pizza": ONE compact row (No results + See all), no empty panel', page.locator('#suggestions a[role=option]').count() == 1 and 'No results for' in box.inner_text() and page.evaluate(GEOM, '#suggestions')['height'] < 90, box.inner_text())
    type_query(page, inp, 'das bikramjit')
    first = box.locator('a[role=option]').first
    check('hero "das bikramjit": Dr. Bikramjit Das first with photo', 'Bikramjit Das' in first.inner_text() and first.locator('img').count() == 1)
    inp.press('ArrowDown')
    inp.press('Enter')
    page.wait_for_url('**/doctor/dr-bikramjit-das', timeout=10000)
    check('hero: ArrowDown + Enter opens the active option', page.url.endswith('/doctor/dr-bikramjit-das'), page.url)
    check('no console errors (hero)', not errors, errors[:3])
    ctx.close()

    # ---- 2. action bar on /book-an-appointment at 1440 ----
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
    inp = page.locator('#actionSearchInput')
    box = page.locator('#actionSearchSuggestions')
    check('action bar: input is an ARIA combobox', inp.get_attribute('role') == 'combobox' and inp.get_attribute('aria-controls') == 'actionSearchSuggestions' and box.get_attribute('role') == 'listbox')
    type_query(page, inp, 'obeste')
    text = box.inner_text()
    check('action bar "obeste": Maternity and Obstetrics offered, never "No quick matches"', 'No quick matches' not in text and 'No results' not in text and box.locator('a[role=option][href="/maternity-and-obstetrics"]').count() >= 1, text[:160])
    check('action bar: last row is "See all results for"', 'See all results for' in box.locator('a[role=option]').last.inner_text())
    dropdown_checks(page, 'action bar 1440', '#actionSearchSuggestions')
    inp.press('ArrowDown')
    page.wait_for_timeout(100)
    active = inp.get_attribute('aria-activedescendant')
    check('action bar: ArrowDown sets aria-activedescendant', bool(active) and box.locator('#' + active).get_attribute('aria-selected') == 'true', active)
    inp.press('Escape')
    page.wait_for_timeout(100)
    check('action bar: Escape closes the listbox', inp.get_attribute('aria-expanded') == 'false' and not box.is_visible())
    type_query(page, inp, 'aubstetrics')
    check('action bar "aubstetrics": O&G first', box.locator('a[role=option]').first.get_attribute('href') == '/maternity-and-obstetrics', box.inner_text()[:200])
    type_query(page, inp, 'gaynekoloji')
    check('action bar "gaynekoloji": gynaecolog… reading applied or offered + Gynaecology', ('Showing results for' in box.inner_text() or 'Did you mean' in box.inner_text()) and box.locator('a[href="/gynaecology"]').count() >= 1, box.inner_text()[:200])
    page.screenshot(path=os.path.join(OUT, 'dropdown_aubstetrics_1440.png'))
    type_query(page, inp, 'das bikramjit')
    first = box.locator('a[role=option]').first
    check('action bar "das bikramjit": Dr. Bikramjit Das first, photo, speciality, bold match', 'Bikramjit Das' in first.inner_text() and first.locator('img').count() == 1 and first.locator('strong').count() >= 1, first.inner_text())
    check('action bar: grouped under a Doctors heading', box.locator('.ss-group__title', has_text='Doctors').count() == 1)
    page.screenshot(path=os.path.join(OUT, 'dropdown_das-bikramjit_1440.png'))
    type_query(page, inp, 'tika')
    check('action bar "tika": Vaccination & Immunisation', box.locator('a[href="/paediatrics-and-neonatology"]').count() >= 1, box.inner_text()[:160])
    page.screenshot(path=os.path.join(OUT, 'dropdown_tika_1440.png'))
    type_query(page, inp, 'pizza')
    check('action bar "pizza": one compact No-results row, no Did you mean', 'No results for' in box.inner_text() and 'Did you mean' not in box.inner_text() and box.locator('a[role=option]').count() == 1, box.inner_text()[:160])
    page.screenshot(path=os.path.join(OUT, 'dropdown_pizza_1440.png'))
    type_query(page, inp, 'obeste')
    page.screenshot(path=os.path.join(OUT, 'dropdown_obeste_1440.png'))
    type_query(page, inp, 'nicu')
    inp.press('ArrowDown')
    inp.press('Enter')
    page.wait_for_url('**/paediatrics-and-neonatology', timeout=10000)
    check('action bar: Enter on the active option opens the page', page.url.endswith('/paediatrics-and-neonatology'), page.url)
    page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
    inp = page.locator('#actionSearchInput')
    inp.fill('')
    inp.type('obstetr', delay=20)
    inp.fill('bikramjit')
    page.wait_for_timeout(900)
    check('fast typing: dropdown shows the latest query only', 'Bikramjit' in box.inner_text() and 'Obstetrics' not in box.inner_text(), box.inner_text()[:160])
    # results page
    page.goto(BASE + '/search?q=aubstetrics', wait_until='networkidle')
    body = page.inner_text('main')
    check('/search?q=aubstetrics: Maternity and Obstetrics listed with its doctors', 'Specialities' in body and page.locator('main a[href="/maternity-and-obstetrics"]').count() >= 1 and 'doctors in' in body.lower(), body[:200])
    page.goto(BASE + '/search?q=gaynekoloji', wait_until='networkidle')
    body = page.inner_text('main')
    check('/search?q=gaynekoloji: corrected banner or readings row, Gynaecology listed', ('Search instead for' in body or 'Did you mean' in body) and page.locator('main a[href="/gynaecology"]').count() >= 1, body[:200])
    page.screenshot(path=os.path.join(OUT, 'search-page_aubstetrics_1440.png'), full_page=True)
    sp = page.locator('#searchPageInput')
    type_query(page, sp, 'tika')
    check('/search page box uses the same dropdown', page.locator('#searchPageSuggestions a[href="/paediatrics-and-neonatology"]').count() >= 1)
    dropdown_checks(page, 'search page 1440', '#searchPageSuggestions')
    page.goto(BASE + '/search?q=pizza', wait_until='networkidle')
    check('/search?q=pizza: friendly no-results state with links', 'No results found' in page.inner_text('main') and page.locator('main a[href="/find-a-doctor"]').count() == 1 and page.locator('main a[href="/book-an-appointment"]').count() == 1)
    page.goto(BASE + '/search?q=aubstetrics&exact=1', wait_until='networkidle')
    check('/search ?exact=1 skips the correction', 'Showing results for' not in page.inner_text('main') and 'Did you mean' not in page.inner_text('main'))

    # ---- round 2: merged readings, name parts, speciality -> doctors, recall mode ----
    OUT_R2 = os.path.join(OUT, 'round-2')
    os.makedirs(OUT_R2, exist_ok=True)
    page.goto(BASE + '/search?q=gayneko', wait_until='networkidle')
    main = page.inner_text('main')
    check('/search?q=gayneko: heading names the typed query', 'gayneko' in main.split('\n')[0] or 'for \u201cgayneko\u201d' in main, main[:120])
    check("/search?q=gayneko: Gynaecology and Dr. Bimla Goenka listed", page.locator('main a[href="/gynaecology"]').count() >= 1 and page.locator('main a[href="/doctor/dr-bimla-goenka"]').count() >= 1)
    check('/search?q=gayneko: Did-you-mean readings row', 'Did you mean' in main and 'goenka' in main.lower(), main[:300])
    low = main.lower()
    check('/search?q=gayneko: "Doctors in Obstetrics & Gynaecology" block after the name match', 'doctors in gynaecology' in low and low.index('bimla goenka') < low.index('doctors in gynaecology'), main[:400])
    check('/search?q=gayneko: long doctor group folded with Show all', page.locator('main [data-show-all]').count() >= 1 and page.locator('main .result-list .is-folded').count() >= 1)
    page.click('main [data-show-all="results-doctors"]')
    page.wait_for_timeout(200)
    check('/search: Show all unfolds the group', page.locator('main #results-doctors .is-folded').count() == 0)
    page.goto(BASE + '/search?q=vimla%20goenka', wait_until='networkidle')
    check('/search?q=vimla goenka: Dr. Bimla Goenka first', page.locator('main #results-doctors a.result-card__link').first.get_attribute('href') == '/doctor/dr-bimla-goenka')
    page.goto(BASE + '/search?q=mukerji', wait_until='networkidle')
    check('/search?q=mukerji: Mukherji and Mukhopadhyay both listed', page.locator('main a[href="/doctor/dr-aritra-mukherji"]').count() >= 1 and page.locator('main a[href="/doctor/dr-suchandra-mukhopadhyay"]').count() >= 1)
    page.goto(BASE + '/search?q=pizza', wait_until='networkidle')
    check('/search?q=pizza (recall mode): still no results', 'No results found' in page.inner_text('main'))
    # dropdown: best speciality and best doctor both present when both match
    page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
    inp = page.locator('#actionSearchInput')
    box = page.locator('#actionSearchSuggestions')
    type_query(page, inp, 'gayneko')
    check('dropdown "gayneko": best doctor and best speciality both among the 5', box.locator('a[href="/doctor/dr-bimla-goenka"]').count() >= 1 and box.locator('a[href="/gynaecology"]').count() >= 1 and box.locator('a[role=option]').count() <= 7, box.inner_text()[:200])
    check('dropdown "gayneko": readings row with links', box.locator('.ss-spellings a').count() >= 1, box.inner_text()[:200])
    for q in ['gayneko', 'bimla', 'vimla goenka', 'mukerji', 'obste', 'pizza']:
        type_query(page, inp, q)
        page.screenshot(path=os.path.join(OUT_R2, 'dropdown_%s_1440.png' % q.replace(' ', '-')))
        page.goto(BASE + '/search?q=' + q.replace(' ', '%20'), wait_until='networkidle')
        page.screenshot(path=os.path.join(OUT_R2, 'search_%s_1440.png' % q.replace(' ', '-')), full_page=True)
        page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
        inp = page.locator('#actionSearchInput')
        box = page.locator('#actionSearchSuggestions')
    # find-a-doctor hero uses the component too
    page.goto(BASE + '/find-a-doctor', wait_until='networkidle')
    fd = page.locator('#searchInput')
    type_query(page, fd, 'obeste')
    check('find-a-doctor hero: shared dropdown offers O&G', page.locator('#suggestions a[href="/maternity-and-obstetrics"]').count() >= 1, page.locator('#suggestions').inner_text()[:160])
    # Hindi
    page.goto(BASE + '/book-an-appointment?lang=hi', wait_until='networkidle')
    page.wait_for_timeout(1500)
    inp = page.locator('#actionSearchInput')
    type_query(page, inp, 'tika')
    page.wait_for_timeout(800)
    hi_text = box.inner_text()
    check('Hindi: dropdown labels translated', 'विशेषज्ञताएं' in hi_text and 'सभी परिणाम देखें' in hi_text, hi_text[:200])
    type_query(page, inp, 'टीकाकरण')
    check('Hindi query reaches Vaccination', box.locator('a[href="/paediatrics-and-neonatology"]').count() >= 1, box.inner_text()[:160])
    check('no console errors (desktop)', not errors, errors[:3])
    ctx.close()

    # ---- 3. mobile 390: hero + header search icon panel ----
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    merr = []
    page.on('pageerror', lambda e: merr.append(str(e)))
    page.goto(BASE + '/', wait_until='networkidle')
    inp = page.locator('#searchInput')
    inp.scroll_into_view_if_needed()
    type_query(page, inp, 'obeste')
    check('mobile hero "obeste": Maternity and Obstetrics offered', page.locator('#suggestions a[href="/maternity-and-obstetrics"]').count() >= 1, page.locator('#suggestions').inner_text()[:160])
    dropdown_checks(page, 'hero 390', '#suggestions', phone=True)
    page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
    page.click('.header-search-toggle')
    page.wait_for_timeout(400)
    inp = page.locator('#actionSearchInput')
    box = page.locator('#actionSearchSuggestions')
    check('mobile: search panel opens from the header icon', inp.is_visible())
    type_query(page, inp, 'obeste')
    check('mobile panel "obeste": Maternity and Obstetrics offered', box.locator('a[href="/maternity-and-obstetrics"]').count() >= 1, box.inner_text()[:160])
    dropdown_checks(page, 'mobile panel 390', '#actionSearchSuggestions', phone=True)
    for q in QUERIES:
        type_query(page, inp, q)
        page.screenshot(path=os.path.join(OUT, 'dropdown_%s_390.png' % q.replace(' ', '-')))
    page.goto(BASE + '/search?q=aubstetrics', wait_until='networkidle')
    page.screenshot(path=os.path.join(OUT, 'search-page_aubstetrics_390.png'), full_page=True)
    OUT_R2 = os.path.join(OUT, 'round-2')
    for q in ['gayneko', 'bimla', 'vimla goenka', 'mukerji', 'obste', 'pizza']:
        page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
        page.click('.header-search-toggle')
        page.wait_for_timeout(300)
        inp = page.locator('#actionSearchInput')
        type_query(page, inp, q)
        page.screenshot(path=os.path.join(OUT_R2, 'dropdown_%s_390.png' % q.replace(' ', '-')))
        page.goto(BASE + '/search?q=' + q.replace(' ', '%20'), wait_until='networkidle')
        page.screenshot(path=os.path.join(OUT_R2, 'search_%s_390.png' % q.replace(' ', '-')), full_page=True)
    check('no page errors (mobile)', not merr, merr[:3])
    ctx.close()

    # ---- 4. screenshot matrix: hero / action bar / mobile panel x widths x queries -> reports/search/dropdown ----
    for width in WIDTHS:
        height = 900 if width >= 1024 else (1024 if width == 768 else 844)
        ctx = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=width < 768, has_touch=width < 768)
        page = ctx.new_page()
        # hero
        page.goto(BASE + '/', wait_until='networkidle')
        inp = page.locator('#searchInput')
        for q in QUERIES:
            inp.scroll_into_view_if_needed()
            type_query(page, inp, q, 700)
            page.screenshot(path=os.path.join(OUT_DD, 'hero_%s_%d.png' % (q.replace(' ', '-'), width)))
        # hero scrolled so the search box sits near the bottom of the viewport (a short viewport makes that possible)
        short = browser.new_context(viewport={'width': width, 'height': 620}, is_mobile=width < 768, has_touch=width < 768)
        sp = short.new_page()
        sp.goto(BASE + '/', wait_until='networkidle')
        sp.evaluate("() => window.scrollTo(0, document.querySelector('#searchInput').getBoundingClientRect().top + window.scrollY - window.innerHeight + 110)")
        sp.wait_for_timeout(400)
        sinp = sp.locator('#searchInput')
        sinp.fill('')
        sinp.type('aubstetrics', delay=40)
        sp.wait_for_timeout(800)
        sg = sp.evaluate(GEOM, '#suggestions')
        hb = sp.evaluate("() => document.getElementById('home-banner').getBoundingClientRect().bottom")
        # phones cap the panel to the space above the bottom bar, so there it only has to fit and stay unclipped
        beyond_hero = sg['bottom'] > hb + 20 or sg['bottom'] > sg['viewportH']
        fits_inside = sg['height'] < hb - sg['top']   # a short panel need not reach the hero's bottom edge
        check('hero scrolled (%d x 620): panel open, unclipped%s' % (width, '' if width < 768 else ', floating over the next section'), sg['display'] == 'block' and all(sg['inside']) and (width < 768 or beyond_hero or fits_inside), (sg['bottom'], hb, sg['inside']))
        sp.screenshot(path=os.path.join(OUT_DD, 'hero-scrolled_aubstetrics_%d.png' % width))
        short.close()
        # action bar (sticky bar on wide screens; the header icon panel on phones)
        page.goto(BASE + '/book-an-appointment', wait_until='networkidle')
        toggle = page.locator('.header-search-toggle')
        label = 'action-bar'
        if toggle.count() and toggle.is_visible():
            toggle.click()
            page.wait_for_timeout(400)
            label = 'mobile-panel'
        inp = page.locator('#actionSearchInput')
        for q in QUERIES:
            type_query(page, inp, q, 700)
            page.screenshot(path=os.path.join(OUT_DD, '%s_%s_%d.png' % (label, q.replace(' ', '-'), width)))
        ctx.close()
        print('screenshots done for', width)
    browser.close()

print('\nSEARCH UI CHECKS: %d failed. Screenshots in reports/search/ and reports/search/dropdown/' % failed)
sys.exit(1 if failed else 0)
