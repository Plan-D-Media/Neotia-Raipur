"""
Round 21 (design uniformity) browser checks - Playwright + Chromium.

  1. Jump-chip row: one line at 1440px (every chip shares one offsetTop), a
     sideways-scrolling single row below 1280px, 44px touch targets, orange
     hover fill with no layout shift.
  2. "How we care for you" cards: equal body height at rest, "Read more" only
     on overflowing cards, aria-expanded toggles, only the opened card grows.
  3. "What we look after" items: orange hover fill, white text and dot.
  4. No decorative heading dashes anywhere.
  5. No horizontal overflow at 18 widths, 320-2560px.
  6. Contrast ratios of the orange hover states (reported, see the round report:
     white on brand orange is below WCAG AA - flagged for the client).
  7. axe-core scan (import/round21/axe.min.js; skipped with a note if absent)
     on home + the four service pages.

Needs the production server on PORT (default 3000).
Usage: python tools/checks/round21_checks.py
"""
import json
import os
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:' + os.environ.get('PORT', '3000')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
AXE = os.path.join(ROOT, 'import', 'round21', 'axe.min.js')

SERVICE = ['/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology', '/ivf-and-reproductive-medicine']
CHIP_PAGES = [p for p in SERVICE]

passed = failed = 0
def check(name, ok, info=''):
    global passed, failed
    if ok:
        passed += 1
        print('[PASS]', name)
    else:
        failed += 1
        print('[FAIL]', name, '->', str(info)[:220])

def contrast(rgb1, rgb2):
    def lum(rgb):
        c = [v / 255 for v in rgb]
        c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    l1, l2 = sorted([lum(rgb1), lum(rgb2)], reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)

with sync_playwright() as pw:
    browser = pw.chromium.launch()

    # ---- 1. chips
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for path in CHIP_PAGES:
        pg.goto(BASE + path, wait_until='load')
        info = pg.evaluate("""() => {
            const chips = [...document.querySelectorAll('.v4-jump__link')];
            if (!chips.length) return null;
            return { lines: new Set(chips.map(c => c.offsetTop)).size,
                     minH: Math.min(...chips.map(c => c.getBoundingClientRect().height)) };
        }""")
        if info is None:
            print('[NOTE] no chip row on', path, '(fewer than 3 jump links)')
            continue
        check(f'chips {path}: one line at 1440', info['lines'] == 1, info)
        check(f'chips {path}: touch target >= 44px', info['minH'] >= 44, info)
    # hover: orange fill, no size change
    pg.goto(BASE + '/maternity-and-obstetrics', wait_until='load')
    chip = pg.locator('.v4-jump__link').first
    rect_before = chip.bounding_box()
    chip.hover()
    pg.wait_for_timeout(350)
    rect_after = chip.bounding_box()
    style = pg.evaluate("""() => { const c = document.querySelector('.v4-jump__link'); const s = getComputedStyle(c); return { bg: s.backgroundColor, color: s.color, fw: s.fontWeight }; }""")
    check('chips: hover fills with brand orange', style['bg'] == 'rgb(247, 147, 29)', style)
    check('chips: white text on hover', style['color'] == 'rgb(255, 255, 255)', style)
    check('chips: no layout shift on hover', abs(rect_before['width'] - rect_after['width']) < 0.5 and abs(rect_before['height'] - rect_after['height']) < 0.5)
    print(f"[NOTE] chip hover contrast (white on #F7931D): {contrast((255, 255, 255), (247, 147, 29)):.2f}:1 - below WCAG AA 4.5:1, client decision pending")
    # below 1280: single scrollable row
    pg.set_viewport_size({'width': 768, 'height': 900})
    pg.goto(BASE + '/maternity-and-obstetrics', wait_until='load')
    rows = pg.evaluate("""() => { const chips = [...document.querySelectorAll('.v4-jump__link')]; const row = document.querySelector('.v4-jump__row'); return { lines: new Set(chips.map(c => c.offsetTop)).size, overflow: getComputedStyle(row).overflowX }; }""")
    check('chips at 768: still a single row that scrolls inside itself', rows['lines'] == 1 and rows['overflow'] == 'auto', rows)
    pg.close()

    # ---- 2 + 3. cards and look-after items
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for path in SERVICE:
        pg.goto(BASE + path, wait_until='networkidle')
        pg.wait_for_timeout(600)
        m = pg.evaluate("""() => {
            const bodies = [...document.querySelectorAll('.v4-card .v4-card__body')];
            const buttons = [...document.querySelectorAll('.v4-card__more')];
            const heights = bodies.map(b => Math.round(b.getBoundingClientRect().height));
            const overflowing = bodies.filter(b => b.scrollHeight > b.clientHeight + 1).length;
            return { heights, buttons: buttons.length, overflowing,
                     ariaOk: buttons.every(b => b.getAttribute('aria-expanded') === 'false' && b.getAttribute('aria-controls')) };
        }""")
        check(f'cards {path}: equal resting body heights', len(set(m['heights'])) <= 1, m['heights'])
        check(f'cards {path}: Read more only on overflowing cards', m['buttons'] == m['overflowing'], m)
        check(f'cards {path}: buttons carry aria-expanded + aria-controls', m['ariaOk'])
    # expansion isolation
    pg.goto(BASE + '/gynaecology', wait_until='networkidle')
    pg.wait_for_timeout(600)
    heights_before = pg.evaluate("[...document.querySelectorAll('.v4-card')].map(c => Math.round(c.getBoundingClientRect().height))")
    pg.locator('.v4-card__more').first.click()
    pg.wait_for_timeout(250)
    heights_after = pg.evaluate("[...document.querySelectorAll('.v4-card')].map(c => Math.round(c.getBoundingClientRect().height))")
    others_same = heights_before[1:] == heights_after[1:]
    check('cards: expanding one card leaves the others at their height', others_same and heights_after[0] > heights_before[0], (heights_before, heights_after))
    # look-after hover
    item = pg.locator('.v4-check__item').first
    item.scroll_into_view_if_needed()
    item.hover()
    pg.wait_for_timeout(350)
    st = pg.evaluate("""() => { const i = document.querySelector('.v4-check__item'); const d = i.querySelector('.v4-dot'); const s = getComputedStyle(i); return { bg: s.backgroundColor, color: s.color, dot: getComputedStyle(d).backgroundColor }; }""")
    check('look-after: hover fills orange, text and dot white', st['bg'] == 'rgb(247, 147, 29)' and st['color'] == 'rgb(255, 255, 255)' and st['dot'] == 'rgb(255, 255, 255)', st)
    pg.close()

    # ---- Round 21 fix: FAQ left / doctors right at >=1024, stacked at 375
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for width, expect_side_by_side in [(1440, True), (1024, True), (375, False)]:
        pg.set_viewport_size({'width': width, 'height': 900})
        for path in SERVICE:
            pg.goto(BASE + path, wait_until='load')
            m = pg.evaluate("""() => { const f = document.getElementById('faqs'), d = document.getElementById('doctors');
                if (!f) return 'no-faqs'; if (!d) return 'no-doctors';
                const fr = f.getBoundingClientRect(), dr = d.getBoundingClientRect();
                return { fLeft: fr.left, dLeft: dr.left, fTop: fr.top, dTop: dr.top, fBottom: fr.bottom }; }""")
            if m == 'no-faqs':
                check(f'faq+doctors {path}: FAQ section present at {width}', False, m)
                continue
            if m == 'no-doctors':
                # IVF: no Raipur doctor assigned to the department (pre-existing, Round 19)
                print(f'[NOTE] {path}: FAQs render full width at {width} - no doctors assigned to this department')
                continue
            if expect_side_by_side:
                ok = m['fLeft'] < m['dLeft'] and abs(m['fTop'] - m['dTop']) < 8
                check(f'faq+doctors {path}: FAQ left of doctors, same top row at {width}', ok, m)
            else:
                ok = abs(m['fLeft'] - m['dLeft']) < 2 and m['dTop'] >= m['fBottom'] - 1
                check(f'faq+doctors {path}: stacked at {width}, FAQs first', ok, m)
    # accordion behaviour on a restored page
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.goto(BASE + '/maternity-and-obstetrics', wait_until='load')
    btn = pg.locator('#faqButton0')
    btn.click()
    check('faq accordion: click opens (aria-expanded true, panel shown)',
          btn.get_attribute('aria-expanded') == 'true' and pg.locator('#faqPanel0').is_visible())
    btn.press('Enter')
    check('faq accordion: keyboard toggles closed', btn.get_attribute('aria-expanded') == 'false')
    pg.close()

    # ---- Round 21 fix: key-facts band — centred cells, inset dividers, container alignment
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for width in (375, 768, 1024, 1440):
        pg.set_viewport_size({'width': width, 'height': 900})
        for path in SERVICE:
            pg.goto(BASE + path, wait_until='load')
            m = pg.evaluate("""() => {
                const grid = document.querySelector('.v4-facts__grid');
                if (!grid) return null;
                const items = [...grid.querySelectorAll('.v4-facts__item')];
                const rows = new Set(items.map(i => Math.round(i.getBoundingClientRect().top))).size;
                const cont = document.querySelector('.v4-facts .container').getBoundingClientRect();
                const ref = document.querySelector('#overview .container, .v4-section .container');
                const offCentre = [];
                let touches = false;
                for (const it of items) {
                    const cell = it.getBoundingClientRect();
                    for (const el of it.children) {
                        const r = el.getBoundingClientRect();
                        const d = Math.abs((r.left + r.right) / 2 - (cell.left + cell.right) / 2);
                        if (d > 2) offCentre.push(el.textContent.trim().slice(0, 14) + ':' + d.toFixed(1));
                        // dividers sit on the cell edges; text must keep clear padding on both sides
                        if (r.left - cell.left < 6 || cell.right - r.right < 6) touches = true;
                    }
                }
                return { n: items.length, rows, offCentre, touches,
                         widths: [...new Set(items.map(i => Math.round(i.getBoundingClientRect().width)))].length,
                         aligned: ref ? Math.abs(cont.left - ref.getBoundingClientRect().left) < 1 : true };
            }""")
            if m is None:
                check(f'facts {path}: band present at {width}', False)
                continue
            expect_rows = 1 if width >= 1024 else 2
            check(f'facts {path} at {width}: {expect_rows} row(s) of equal cells', m['rows'] == expect_rows and m['widths'] == 1, m)
            check(f'facts {path} at {width}: heading + sub-line centred in cell (<=2px)', not m['offCentre'], m['offCentre'])
            check(f'facts {path} at {width}: text clear of the dividers', not m['touches'])
            if path == SERVICE[0]:
                check(f'facts at {width}: band content aligned with the page container', m['aligned'])
    pg.close()

    # ---- Round 21 fix: campaign carousel — autoplay, pause states, keys/swipe,
    # equal slide heights, reduced motion; no cross badge (removed), slides clip cleanly
    OUT21 = os.path.join(ROOT, 'reports', 'round-21')
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    pg.locator('#campaignCarousel').scroll_into_view_if_needed()
    pg.wait_for_timeout(400)
    IDX = "[...document.querySelectorAll('#campaignCarousel .carousel-item')].findIndex(i => i.classList.contains('active'))"
    idx = lambda: pg.evaluate(IDX)
    live = lambda: pg.eval_on_selector('#campaignCarousel .carousel-inner', 'el => el.getAttribute("aria-live")')
    check('carousel: two slides, one active', pg.locator('#campaignCarousel .carousel-item').count() == 2 and idx() in (0, 1))
    pg.mouse.move(10, 10)  # keep the pointer off the carousel
    i0 = idx()
    pg.wait_for_timeout(6900)
    check('carousel: auto-advances within 6 s', idx() != i0, idx())
    check('carousel: live region off while auto-playing', live() == 'off', live())
    box = pg.locator('#campaignCarousel').bounding_box()
    pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    pg.wait_for_timeout(300)
    check('carousel: hover pauses (live region polite)', live() == 'polite', live())
    i0 = idx()
    pg.wait_for_timeout(6700)
    check('carousel: no advance while hovered for 6.7 s', idx() == i0, idx())
    pg.mouse.move(10, 10)
    pg.wait_for_timeout(300)
    check('carousel: leaving the carousel resumes (live region off)', live() == 'off', live())
    # Round 21 fix: the pause/play button is gone; arrows + dots stay, centred
    check('carousel: no pause/play button', pg.locator('#campaignCarousel [data-camp-pause], #campaignCarousel .hero__pause').count() == 0)
    check('carousel: prev/next arrows and dots still present',
          pg.locator('[data-camp-prev]').count() == 1 and pg.locator('[data-camp-next]').count() == 1
          and pg.locator('[data-camp-dot]').count() == 2)
    check('carousel: controls centred under the card (<=2px)', pg.evaluate("""() => {
        const c = document.querySelector('#campaignCarousel .campaigns-controls');
        const kids = [...c.children].map(k => k.getBoundingClientRect());
        const left = Math.min(...kids.map(k => k.left)), right = Math.max(...kids.map(k => k.right));
        const box = c.getBoundingClientRect();
        return Math.abs((left - box.left) - (box.right - right)) <= 2; }"""))
    pg.mouse.move(10, 10)
    pg.wait_for_timeout(200)
    pg.locator('[data-camp-next]').focus()
    pg.wait_for_timeout(200)
    check('carousel: keyboard focus inside pauses (live region polite)', live() == 'polite', live())
    i0 = idx()
    pg.keyboard.press('ArrowRight')
    pg.wait_for_timeout(1100)
    check('carousel: Right arrow moves to the next slide', idx() == (i0 + 1) % 2, idx())
    pg.keyboard.press('ArrowLeft')
    pg.wait_for_timeout(1100)
    check('carousel: Left arrow moves back', idx() == i0, idx())
    hs = pg.evaluate("[...document.querySelectorAll('#campaignCarousel .campaign')].map(c => c.style.minHeight)")
    check('carousel: equal slide heights locked in', len(set(hs)) == 1 and hs[0].endswith('px'), hs)
    check('carousel: controls sit below the card, never over its text', pg.evaluate("""() => {
        const card = document.querySelector('#campaignCarousel .carousel-item.active .campaign').getBoundingClientRect();
        const ctr = document.querySelector('#campaignCarousel .campaigns-controls').getBoundingClientRect();
        return ctr.top >= card.bottom - 1; }"""))
    sizes = pg.evaluate("[...document.querySelectorAll('.campaigns-controls button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })")
    check('carousel: every control at least 44x44', all(w >= 44 and h >= 44 for w, h in sizes), sizes)
    inert_ok = pg.evaluate("[...document.querySelectorAll('#campaignCarousel .carousel-item')].every(it => it.classList.contains('active') ? !it.hasAttribute('inert') : it.hasAttribute('inert'))")
    check('carousel: hidden slide is inert, active slide is not', inert_ok)
    pg.close()

    # reduced motion: no autoplay, no transition, buttons still work
    ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 1440, 'height': 900})
    pg = ctx.new_page()
    pg.goto(BASE + '/', wait_until='load')
    pg.locator('#campaignCarousel').scroll_into_view_if_needed()
    pg.mouse.move(10, 10)
    i0 = pg.evaluate(IDX)
    pg.wait_for_timeout(6700)
    check('carousel: reduced motion — no autoplay', pg.evaluate(IDX) == i0, pg.evaluate(IDX))
    check('carousel: reduced motion — no slide transition', pg.eval_on_selector(
        '#campaignCarousel .carousel-item.active', "el => getComputedStyle(el).transitionDuration.startsWith('0s')"))
    pg.locator('[data-camp-next]').click()
    pg.wait_for_timeout(400)
    check('carousel: reduced motion — next button still changes the slide (instantly)', pg.evaluate(IDX) != i0, pg.evaluate(IDX))
    ctx.close()

    # swipe needs a touch device (Bootstrap only binds swipe handlers when touch exists)
    ctx = browser.new_context(has_touch=True, viewport={'width': 412, 'height': 900})
    pg = ctx.new_page()
    pg.goto(BASE + '/', wait_until='load')
    pg.locator('#campaignCarousel').scroll_into_view_if_needed()
    pg.wait_for_timeout(300)
    i0 = pg.evaluate(IDX)
    pg.eval_on_selector('#campaignCarousel', """el => {
        const r = el.getBoundingClientRect();
        const opts = { bubbles: true, pointerId: 7, pointerType: 'touch' };
        el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: r.left + r.width * 0.8, clientY: r.top + 60 }, opts)));
        el.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: r.left + r.width * 0.2, clientY: r.top + 60 }, opts)));
    }""")
    pg.wait_for_timeout(1100)
    check('carousel: swipe left moves to the next slide', pg.evaluate(IDX) == (i0 + 1) % 2, pg.evaluate(IDX))
    ctx.close()

    # overflow at the brief's device widths (640 stands in for 1280 at 200% zoom,
    # which reflows to the same 640px layout)
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    bad = []
    for w in (320, 360, 375, 390, 412, 430, 568, 640, 667, 740, 768, 820, 834, 844, 1024, 1280, 1366, 1440, 1920, 2560):
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.wait_for_timeout(120)
        sw = pg.evaluate('Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)')
        if sw > w + 1:
            bad.append((w, sw))
    check('home: no horizontal overflow at the device widths incl. 200% zoom', not bad, bad)
    # Round 21 fix (campaign cross removed): no cross badge in any campaign slide at any
    # width, no room left where it sat, controls centred under the card; at rest the
    # active slide's text box is fully inside the carousel's visible area and the other
    # slide fully outside it (both slides checked, before and after a slide change)
    CAMP = """() => {
        const sec = document.querySelector('#campaigns');
        const inner = document.querySelector('#campaignCarousel .carousel-inner').getBoundingClientRect();
        const items = [...document.querySelectorAll('#campaignCarousel .carousel-item')];
        const a = items.findIndex(i => i.classList.contains('active'));
        const body = items[a].querySelector('.campaign__body').getBoundingClientRect();
        const nx = items[(a + 1) % items.length], nr = nx.getBoundingClientRect();
        const ctr = document.querySelector('.campaigns-controls'), cb = ctr.getBoundingClientRect();
        const kids = [...ctr.children].map(k => k.getBoundingClientRect());
        const card = items[a].querySelector('.campaign').getBoundingClientRect();
        const crossImgs = [...sec.querySelectorAll('img')].filter(i => /big-plus|plus-mnemonic|cross/i.test(i.getAttribute('src') + ' ' + i.className));
        return { a, badges: sec.querySelectorAll('.campaign__badge').length + crossImgs.length,
            padB: items.map(i => getComputedStyle(i).paddingBottom),
            bodyIn: body.left >= inner.left - 0.5 && body.right <= inner.right + 0.5 && body.top >= inner.top - 0.5 && body.bottom <= inner.bottom + 0.5
                && body.left >= 0 && body.right <= innerWidth,
            nextOut: getComputedStyle(nx).display === 'none' || nr.width === 0 || nr.right <= inner.left + 0.5 || nr.left >= inner.right - 0.5,
            ctrSym: Math.abs((Math.min(...kids.map(k => k.left)) - cb.left) - (cb.right - Math.max(...kids.map(k => k.right)))),
            ctrMid: Math.abs((cb.left + cb.right) / 2 - (inner.left + inner.right) / 2),
            gap: Math.round(cb.top - card.bottom) }; }"""
    for w in (320, 375, 768, 991, 992, 1024, 1200, 1440, 1920, 2560):
        pg.set_viewport_size({'width': w, 'height': 800})
        pg.wait_for_timeout(200)
        m = pg.evaluate(CAMP)
        check(f'campaign cross removed at {w}: no cross badge in either slide, no reserved room below the slides', m['badges'] == 0 and all(x == '0px' for x in m['padB']), m)
        if w in (375, 768, 1024, 1440):
            check(f'campaign controls at {w}: centred under the card (<=2px), {m["gap"]}px below it (20 phones / 28)',
                  m['ctrSym'] <= 2 and m['ctrMid'] <= 2 and m['gap'] == (20 if w < 768 else 28), m)
    for w in (375, 768, 1024, 1440):
        cp = browser.new_page(viewport={'width': w, 'height': 900})
        cp.goto(BASE + '/', wait_until='load')
        cp.locator('#campaignCarousel').scroll_into_view_if_needed()
        cp.mouse.move(2, 2)
        cp.wait_for_timeout(500)
        for step in range(2):
            m = cp.evaluate(CAMP)
            check(f'campaign slide {m["a"] + 1} at rest, {w}: text box fully inside the visible area, the next slide fully outside it',
                  m['bodyIn'] and m['nextOut'], m)
            cp.locator('[data-camp-next]').click()
            cp.wait_for_timeout(1300)  # 0.7s glide, then at rest
            cp.mouse.move(2, 2)
        cp.close()
    check('old cross (img.abs-1) removed from the about section', pg.locator('img.abs-1').count() == 0)
    pg.close()

    # screenshots: both campaign slides at the four report widths
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        sec = pg.locator('#campaigns')
        sec.scroll_into_view_if_needed()
        pg.wait_for_timeout(500)
        sec.screenshot(path=os.path.join(OUT21, f'campaigns-slide1-{w}.png'))
        pg.locator('[data-camp-next]').click()
        pg.wait_for_timeout(1100)
        sec.screenshot(path=os.path.join(OUT21, f'campaigns-slide2-{w}.png'))
        pg.close()

    # ---- Round 21 fix (IVF FAQs): a service page without doctors starts its FAQ accordion
    # at the heading's left edge, at the FAQ column width of the two-column pages; the
    # two-column pages keep FAQs left of the doctors in one row (1024px up, stacked below)
    FAQ = """() => { const R = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, r: r.right }; };
        const b = document.querySelector('#faqButton0');
        return { h: R('#specialityFaqsTitle'), acc: R('#faqs .faq-accordion'), docs: R('#doctors'), faqs: R('#faqs'), sw: document.documentElement.scrollWidth,
                 aria: b && b.getAttribute('aria-expanded'), ld: [...document.querySelectorAll('script[type="application/ld+json"]')].some(x => /"FAQPage"/.test(x.textContent)) }; }"""
    ref = {}
    for path in SERVICE[:3]:
        for w in (375, 768, 1024, 1440):
            pg = browser.new_page(viewport={'width': w, 'height': 900})
            pg.goto(BASE + path, wait_until='load')
            m = pg.evaluate(FAQ)
            ref[w] = round(m['acc']['w'])
            if w >= 1024:
                check(f'FAQ {path} at {w}: FAQs left of the doctors, same row; accordion at the heading edge',
                      m['faqs']['r'] <= m['docs']['l'] and abs(m['faqs']['t'] - m['docs']['t']) <= 1 and abs(m['acc']['l'] - m['h']['l']) <= 2, m)
            else:
                check(f'FAQ {path} at {w}: stacked, FAQs above the doctors (unchanged); accordion at the heading edge',
                      m['faqs']['t'] < m['docs']['t'] and abs(m['acc']['l'] - m['h']['l']) <= 2, m)
            pg.close()
    # Round 21 fix (IVF FAQs in two columns): no doctors column, so from 1024px FAQs 1-3 sit
    # in a left stack and 4-6 in a right one (each the width of the FAQ column above), the
    # heading over the left column; below 1024px one column, 1-6. Opening a question in one
    # column never moves the other; arrow keys, aria-expanded and the JSON-LD are unchanged.
    IVF_PATH = '/ivf-and-reproductive-medicine'
    IVF_QS = ['What is IVF and how does it work?', 'When should I consult a fertility specialist?', 'Is IVF suitable for everyone?',
              'How long does the IVF process take?', 'Do both partners need evaluation?', 'How can I book a consultation?']
    FAQ2 = """() => { const R = e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, t: Math.round((r.top + scrollY) * 10) / 10, w: Math.round(r.width * 10) / 10 }; };
        const items = [...document.querySelectorAll('#faqs .faq-accordion-item')];
        const cols = [...document.querySelectorAll('#faqs .v4-faqs__col')];
        const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map(x => { try { return JSON.parse(x.textContent); } catch (e) { return null; } })
            .find(x => x && x['@type'] === 'FAQPage');
        return { h: R(document.getElementById('specialityFaqsTitle')), cols: cols.map(R), items: items.map(it => Object.assign(R(it), { q: it.querySelector('span').textContent })),
                 colOf: items.map(it => cols.indexOf(it.closest('.v4-faqs__col'))), docs: !!document.getElementById('doctors'),
                 ld: ld ? ld.mainEntity.map(q => q.name) : null, sw: document.documentElement.scrollWidth }; }"""
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + IVF_PATH, wait_until='load')
        m = pg.evaluate(FAQ2)
        it = m['items']
        check(f'IVF FAQ at {w}: six questions in order 1-6 (wording unchanged), no doctors column, JSON-LD lists all six in order 1-6',
              [x['q'] for x in it] == IVF_QS and not m['docs'] and m['ld'] == IVF_QS, ([x['q'] for x in it], m['ld']))
        if w >= 1024:
            L, Rt = m['cols']
            check(f'IVF FAQ at {w}: FAQs 1-3 in the left column, 4-6 in the right, side by side and top-aligned',
                  m['colOf'] == [0, 0, 0, 1, 1, 1] and abs(L['t'] - Rt['t']) <= 1 and Rt['l'] > L['l'] + L['w']
                  and all(abs(x['l'] - L['l']) <= 1 for x in it[:3]) and all(abs(x['l'] - Rt['l']) <= 1 for x in it[3:])
                  and abs(it[0]['t'] - it[3]['t']) <= 1, m)
            check(f'IVF FAQ at {w}: heading left edge = left column left edge (+/-2px)', abs(m['h']['l'] - L['l']) <= 2, (m['h'], L))
            check(f'IVF FAQ at {w}: columns {L["w"]}/{Rt["w"]}px with a {round(Rt["l"] - L["l"] - L["w"])}px gap = the FAQ + doctors columns ({ref[w]}px, 48px gap)',
                  abs(L['w'] - ref[w]) <= 1 and abs(Rt['w'] - ref[w]) <= 1 and abs((Rt['l'] - L['l'] - L['w']) - 48) <= 1, (L, Rt, ref[w]))
            # open a question in each column: the other column does not move
            for opener, other in ((0, range(3, 6)), (4, range(0, 3))):
                before = [(it[k]['l'], it[k]['t']) for k in other]
                pg.locator(f'#faqButton{opener}').click()
                pg.wait_for_timeout(350)
                after_m = pg.evaluate(FAQ2)
                after = [(after_m['items'][k]['l'], after_m['items'][k]['t']) for k in other]
                check(f'IVF FAQ at {w}: opening question {opener + 1} leaves the other column where it was',
                      before == after and pg.evaluate(f"document.querySelector('#faqButton{opener}').getAttribute('aria-expanded')") == 'true', (before, after))
                pg.locator(f'#faqButton{opener}').click()
                pg.wait_for_timeout(350)
        else:
            check(f'IVF FAQ at {w}: one column, 1-6 top to bottom, every item at the heading edge (+/-2px)',
                  all(abs(x['l'] - m['h']['l']) <= 2 for x in it) and all(it[k]['t'] < it[k + 1]['t'] for k in range(5))
                  and len(set(round(x['w']) for x in it)) == 1, m)
        check(f'IVF FAQ at {w}: no horizontal overflow', m['sw'] <= w, m['sw'])
        pg.locator('#faqButton2').focus()
        pg.keyboard.press('ArrowDown')
        down = pg.evaluate("document.activeElement.id")
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(350)
        opened = pg.evaluate("[document.querySelector('#faqButton3').getAttribute('aria-expanded'), document.querySelector('#faqPanel3').hidden]")
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(350)
        closed = pg.evaluate("[document.querySelector('#faqButton3').getAttribute('aria-expanded'), document.querySelector('#faqPanel3').hidden]")
        check(f'IVF FAQ at {w}: arrow key moves from question 3 to 4 (across the columns); Enter opens and closes (aria-expanded)',
              down == 'faqButton3' and opened == ['true', False] and closed == ['false', True], (down, opened, closed))
        pg.evaluate("document.activeElement && document.activeElement.blur()")  # screenshot at rest, no focus ring
        top = pg.evaluate("document.getElementById('faqs').getBoundingClientRect().top + scrollY")
        pg.evaluate(f"window.scrollTo({{ top: {top} - 320, behavior: 'instant' }})")  # clear of the sticky header
        pg.wait_for_timeout(1200)
        box = pg.locator('#faqs').bounding_box()
        pg.screenshot(path=os.path.join(OUT21, f'ivf-faq-{w}.png'), full_page=True,
                      clip={'x': 0, 'y': pg.evaluate('scrollY') + box['y'] - 30, 'width': w, 'height': box['height'] + 60})
        pg.close()

    # ---- Round 21 fix: explore links (line never over the label) + What's New spacing
    EXP = """(sel) => {
        const a = document.querySelector(sel);
        if (!a) return null;
        const cs = getComputedStyle(a, '::before');
        const ar = a.getBoundingClientRect();
        const lineW = parseFloat(cs.width) || 0;
        const rng = document.createRange(); rng.selectNodeContents(a);
        const tr = rng.getBoundingClientRect();
        return { gap: Math.round(tr.left - (ar.left + lineW)), aH: Math.round(ar.height),
                 tH: Math.round(tr.height), lineW: Math.round(lineW),
                 overflow: Math.max(document.documentElement.scrollWidth - innerWidth, 0) };
    }"""
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    pg.wait_for_timeout(700)
    for w in (320, 375, 768, 1024, 1440, 2560):
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.wait_for_timeout(250)
        for label, sel, hover_sel in (
                ('Rainbow Bridge link', '.rb-slide.is-active .explore-link', '.rb-slide.is-active .full-banner'),
                ("What's New card link", '.whats-new .owl-item.active .explore-link', '.whats-new .owl-item.active .custom-card')):
            m = pg.evaluate(EXP, sel)
            if m is None:
                check(f'{label} present at {w}', False)
                continue
            check(f'{label} at {w}: line clear of the label at rest (gap {m["gap"]}px)', m['gap'] >= 14 and m['overflow'] == 0, m)
            check(f'{label} at {w}: one-line label, 44px target', m['tH'] <= 30 and m['aH'] >= 44, m)
            pg.hover(hover_sel)
            pg.wait_for_timeout(450)
            mh = pg.evaluate(EXP, sel)
            check(f'{label} at {w}: line clear of the label on hover (gap {mh["gap"]}px)', mh['gap'] >= 14 and mh['overflow'] == 0, mh)
            pg.mouse.move(2, 2)
            pg.wait_for_timeout(350)
        sp = pg.evaluate("""() => {
            const h = document.querySelector('.whats-new .section-heading');
            const p = document.querySelector('.whats-new .text-center > p');
            const cards = document.querySelector('.whats-new-area');
            return { h2p: Math.round(p.getBoundingClientRect().top - h.getBoundingClientRect().bottom),
                     pc: Math.round(cards.getBoundingClientRect().top - p.getBoundingClientRect().bottom) };
        }""")
        check(f"What's New at {w}: heading->sub-line {sp['h2p']}px (token), sub-line->cards {sp['pc']}px (token)",
              12 <= sp['h2p'] <= 20 and sp['pc'] >= 20, sp)
    pg.close()

    # screenshots: Rainbow Bridge card (rest + hover) and What's New at the report widths
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        rb = pg.locator('.rb-slide.is-active .full-banner')
        rb.scroll_into_view_if_needed()
        pg.wait_for_timeout(500)
        rb.screenshot(path=os.path.join(OUT21, f'rb-link-rest-{w}.png'))
        rb.hover()
        pg.wait_for_timeout(500)
        rb.screenshot(path=os.path.join(OUT21, f'rb-link-hover-{w}.png'))
        wn = pg.locator('.whats-new')
        wn.scroll_into_view_if_needed()
        pg.wait_for_timeout(400)
        wn.screenshot(path=os.path.join(OUT21, f'whats-new-{w}.png'))
        pg.close()

    # ---- Round 21 fix: contact-band gaps on the section token; hero pause button
    # removed with hover/focus pause kept; events hidden with no layout holes
    BAND = """() => {
        const band = document.querySelector('.contact-cards');
        if (!band) return null;
        const row = band.querySelector('.contact-cards__row').getBoundingClientRect();
        let prev = band.previousElementSibling, next = band.nextElementSibling;
        while (prev && !prev.getBoundingClientRect().height) prev = prev.previousElementSibling;
        while (next && !next.getBoundingClientRect().height) next = next.nextElementSibling;
        const prevContent = [...prev.querySelectorAll('*')].reduce((m, el) => {
            const r = el.getBoundingClientRect(); return r.height && r.bottom > m ? r.bottom : m; }, 0);
        const nextContent = [...next.querySelectorAll('*')].reduce((m, el) => {
            const r = el.getBoundingClientRect(); return r.height && r.top < m && r.top > 0 ? r.top : m; }, 1e9);
        const tok = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-section'));
        return { above: Math.round(row.top - prevContent), below: Math.round(nextContent - row.bottom), token: tok };
    }"""
    for path in ('/', '/about'):
        for w in (375, 768, 1024, 1440):
            pg = browser.new_page(viewport={'width': w, 'height': 900})
            pg.goto(BASE + path, wait_until='load')
            pg.wait_for_timeout(400)
            g = pg.evaluate(BAND)
            check(f'contact band {path} at {w}: gap above/below = section token ({g["above"]}/{g["below"]} vs {g["token"]})',
                  abs(g['above'] - g['token']) <= 2 and abs(g['below'] - g['token']) <= 2, g)
            pg.close()

    pg = browser.new_page(viewport={'width': 1280, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    check('hero: no pause/play button rendered', pg.locator('#home-banner [data-hero-pause], #home-banner .banner-pauseplay').count() == 0)
    check('events: hidden from the menus, Rainbow Bridge banner kept, no event slides',
          pg.locator('a[href="/events"]').count() == 0 and pg.locator('[data-rb-slider]').count() == 1
          and pg.locator('.rb-slide--event').count() == 0)
    HIDX = "[...document.querySelectorAll('#home-banner .carousel-item')].findIndex(i => i.classList.contains('active'))"
    pg.mouse.move(5, 5)  # over the header, off the hero
    i0 = pg.evaluate(HIDX)
    pg.wait_for_timeout(6900)
    check('hero: still auto-advances without the button', pg.evaluate(HIDX) != i0, pg.evaluate(HIDX))
    pg.mouse.move(640, 500)  # over the hero
    pg.wait_for_timeout(300)
    i0 = pg.evaluate(HIDX)
    pg.wait_for_timeout(6700)
    check('hero: hover still pauses the slideshow', pg.evaluate(HIDX) == i0, pg.evaluate(HIDX))
    pg.mouse.move(5, 5)
    pg.evaluate("document.querySelector('#home-banner input, #home-banner a, #home-banner button').focus()")
    pg.wait_for_timeout(300)
    i0 = pg.evaluate(HIDX)
    pg.wait_for_timeout(6700)
    check('hero: keyboard focus inside still pauses the slideshow', pg.evaluate(HIDX) == i0, pg.evaluate(HIDX))
    pg.evaluate("document.activeElement.blur()")
    pg.wait_for_timeout(6900)
    check('hero: resumes after focus leaves', pg.evaluate(HIDX) != i0, pg.evaluate(HIDX))
    pg.close()

    # screenshots: menu, contact band and hero at the report widths
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(OUT21, f'home-hero-{w}.png'))
        pg.locator('#mainHeader').screenshot(path=os.path.join(OUT21, f'home-menu-{w}.png'))
        band = pg.locator('.contact-cards')
        band.scroll_into_view_if_needed()
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(OUT21, f'home-contact-band-{w}.png'))
        pg.close()

    # ---- Round 21 fix: floating buttons, campaign pause removed, doctor card
    # buttons, What's New contained
    WA = """() => {
        const b = document.querySelector('.whatsapp-float');
        const r = b.getBoundingClientRect();
        const bar = document.querySelector('.mobile-action-bar');
        const barH = bar && getComputedStyle(bar).display !== 'none' ? bar.offsetHeight : 0;
        return { right: innerWidth - r.right, bottom: innerHeight - r.bottom - barH, barH, size: Math.round(r.width),
                 href: b.getAttribute('href'), label: b.getAttribute('aria-label'),
                 goTop: document.querySelectorAll('.go-top, #goTopBtn').length }; }"""
    for w, off, size in ((375, 16, 40), (1440, 24, 48)):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.evaluate("window.scrollTo({ top: 2000, behavior: 'instant' })")
        pg.wait_for_timeout(500)
        m = pg.evaluate(WA)
        where = 'above the bottom bar' if m['barH'] else 'from the corner'
        check(f'WhatsApp at {w}: {off}px right and {off}px bottom {where} (+/-2px)',
              abs(m['right'] - off) <= 2 and abs(m['bottom'] - off) <= 2, m)
        check(f'WhatsApp at {w}: size, link and label unchanged',
              m['size'] == size and m['href'].startswith('https://wa.me/919147246111') and m['label'] == 'Chat on WhatsApp', m)
        check(f'no back-to-top button at {w}', m['goTop'] == 0, m['goTop'])
        pg.close()

    # the button never covers the footer's last line or the booking submit buttons
    pg = browser.new_page(viewport={'width': 320, 'height': 700})
    HITS = """(sel) => {
        const wa = document.querySelector('.whatsapp-float');
        if (wa.classList.contains('is-yielding')) return 'clear';  // faded out while the target passes
        const b = wa.getBoundingClientRect();
        const t = document.querySelector(sel); if (!t) return 'missing';
        let rects = [t.getBoundingClientRect()];
        if (sel === 'footer .copyright') { const rg = document.createRange(); rg.selectNodeContents(t); rects = [...rg.getClientRects()]; }
        return rects.some(c => c.width && c.left < b.right && c.right > b.left && c.top < b.bottom && c.bottom > b.top) ? 'overlap' : 'clear'; }"""
    hits = []
    for w in (320, 360, 375, 414, 480, 576, 600, 768, 800, 991, 1024, 1440, 1920, 2560):
        pg.set_viewport_size({'width': w, 'height': 700})
        pg.goto(BASE + '/contact', wait_until='load')
        pg.evaluate("window.scrollTo({ top: 1e7, behavior: 'instant' })")
        pg.wait_for_timeout(350)
        pg.evaluate("window.scrollTo({ top: 1e7, behavior: 'instant' })")
        pg.wait_for_timeout(150)
        if pg.evaluate(HITS, 'footer .copyright') != 'clear': hits.append(('footer', w))
        for url in ('/book-an-appointment', '/gynaecology'):
            pg.goto(BASE + url, wait_until='load')
            for block in ('center', 'end'):
                pg.evaluate(f"() => document.querySelector('form button[type=submit]').scrollIntoView({{ block: '{block}', behavior: 'instant' }})")
                pg.wait_for_timeout(250)
                if pg.evaluate(HITS, 'form button[type=submit]') != 'clear': hits.append((url, block, w))
    check('WhatsApp clear of the footer last line and the booking submit buttons, 320-2560px', not hits, hits)
    # step through the booking page on a short phone: at every scroll position the
    # button is faded out exactly while a visible submit is under it, visible
    # otherwise, and it never moves
    pg.set_viewport_size({'width': 375, 'height': 700})
    pg.goto(BASE + '/book-an-appointment', wait_until='load')
    pg.wait_for_timeout(300)
    STATE = """() => {
        const wa = document.querySelector('.whatsapp-float'), w = wa.getBoundingClientRect(), pad = 8;
        const under = [...document.querySelectorAll('form button[type="submit"]')].some(b => {
            if (!b.offsetParent) return false; const r = b.getBoundingClientRect();
            return r.left < w.right + pad && r.right > w.left - pad && r.top < w.bottom + pad && r.bottom > w.top - pad; });
        return [under, wa.classList.contains('is-yielding'), Math.round(w.bottom)]; }"""
    maxy = pg.evaluate('document.documentElement.scrollHeight - innerHeight')
    states, wrong = [], []
    for y in list(range(0, maxy, 40)) + [maxy]:
        pg.evaluate(f"window.scrollTo({{ top: {y}, behavior: 'instant' }})")
        pg.wait_for_timeout(90)
        under, yielding, bottom = pg.evaluate(STATE)
        states.append((under, bottom))
        if under != yielding: wrong.append((y, under, yielding))
    check('WhatsApp fades out exactly while a submit is under it (375x700 booking page, every 40px)',
          not wrong and any(u for u, _ in states) and any(not u for u, _ in states), wrong[:5])
    check('WhatsApp never moves while yielding', len({b for _, b in states}) == 1, sorted({b for _, b in states}))
    pg.close()

    # doctor cards: buttons inside the card, one row (same top, ~8px gap) or
    # stacked full-width with View Profile first, and the same top on every
    # card in a grid row (homepage, Find a Doctor, related doctors)
    DOCS = """() => {
        const rows = new Map(), out = { outside: [], badRow: [], rowTops: [] };
        [...document.querySelectorAll('.dc-card__actions')].filter(a => a.offsetParent).forEach(a => {
            const card = a.parentElement.getBoundingClientRect();
            const [v, q] = [...a.children].map(b => b.getBoundingClientRect());
            const name = a.children[0].textContent.trim() + '|' + a.children[1].textContent.trim();
            if (name !== 'View Profile|Quick Booking') out.badRow.push(name);
            [v, q].forEach(r => { if (r.left < card.left - 0.5 || r.right > card.right + 0.5) out.outside.push(Math.round(r.right - card.right)); });
            const oneRow = Math.abs(v.top - q.top) < 1 && Math.abs(v.height - q.height) < 1 && Math.abs((q.left - v.right) - 8) <= 1;
            const stacked = q.top >= v.bottom - 0.5 && Math.abs(v.width - q.width) < 1 && Math.abs(v.left - q.left) < 1;
            if (!oneRow && !stacked) out.badRow.push([Math.round(v.top), Math.round(q.top), Math.round(q.left - v.right)]);
            if (oneRow) { const gl = (v.left - card.left) - (card.right - q.right); if (Math.abs(gl) > 1) out.badRow.push('off-centre ' + Math.round(gl)); }
            const key = Math.round(card.top + scrollY);
            if (!rows.has(key)) rows.set(key, new Set());
            rows.get(key).add(Math.round(v.top + scrollY));
        });
        rows.forEach(s => out.rowTops.push(s.size));
        out.count = [...document.querySelectorAll('.dc-card__actions')].filter(a => a.offsetParent).length;
        return out; }"""
    for path in ('/', '/find-a-doctor'):
        for w in (375, 768, 1024, 1440):
            pg = browser.new_page(viewport={'width': w, 'height': 900})
            pg.goto(BASE + path, wait_until='load')
            pg.wait_for_timeout(500)
            d = pg.evaluate(DOCS)
            check(f'doctor buttons {path} at {w}: inside the card, one centred row (8px gap) or stacked, same top per card row',
                  d['count'] > 0 and not d['outside'] and not d['badRow'] and all(n == 1 for n in d['rowTops']), d)
            pg.close()

    # What's New: the section contains its cards; the next section starts one
    # section token below its last content (the View More link under the cards)
    WNM = """() => {
        const sec = document.querySelector('.whats-new'), next = sec.nextElementSibling;
        const cards = sec.querySelector('.whats-new-area').getBoundingClientRect();
        const last = sec.querySelector('.blog_view_more').getBoundingClientRect();
        const nt = next.getBoundingClientRect().top, sb = sec.getBoundingClientRect().bottom;
        let poke = 0;
        sec.querySelectorAll('*').forEach(el => { const r = el.getBoundingClientRect(); if (r.height && getComputedStyle(el).visibility !== 'hidden') poke = Math.max(poke, r.bottom - sb); });
        return { cardsAboveNext: Math.round(nt - cards.bottom), lastToNext: Math.round(nt - last.bottom), poke: Math.round(poke),
                 tok: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-section')),
                 strip: getComputedStyle(sec, '::before').content }; }"""
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.wait_for_timeout(500)
        m = pg.evaluate(WNM)
        check(f"What's New at {w}: cards inside the section, next section one token below ({m['lastToNext']} vs {m['tok']})",
              m['cardsAboveNext'] > m['tok'] and m['poke'] <= 0 and abs(m['lastToNext'] - m['tok']) <= 2
              and m['strip'] in ('none', 'normal'), m)
        pg.close()

    # every homepage section contains its own content (no run-over into the next)
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    over = []
    for w in (375, 768, 1024, 1440):
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.wait_for_timeout(500)
        over += [(w, o) for o in pg.evaluate("""() => {
            const out = [];
            [...document.querySelectorAll('section')].filter(s => !s.parentElement.closest('section')).forEach(s => {
                const sb = s.getBoundingClientRect().bottom;
                s.querySelectorAll('*').forEach(el => {
                    const st = getComputedStyle(el);
                    if (st.display === 'none' || st.visibility === 'hidden' || st.position === 'fixed') return;
                    const r = el.getBoundingClientRect();
                    if (!r.width || !r.height || r.bottom <= sb + 0.5) return;
                    let p = el.parentElement;
                    while (p && p !== s) { const o = getComputedStyle(p).overflowY; if ((o === 'hidden' || o === 'clip') && p.getBoundingClientRect().bottom <= sb + 0.5) return; p = p.parentElement; }
                    out.push((s.className || s.id) + ' > ' + el.className);
                });
            });
            return [...new Set(out)]; }""")]
    check('homepage: no section content runs over into the next section', not over, over[:6])

    # no horizontal overflow 320-2560 on the pages these fixes touch
    bad = []
    for path in ('/', '/find-a-doctor', '/contact', '/about'):
        for w in (320, 360, 375, 414, 768, 1024, 1280, 1440, 1920, 2560):
            pg.set_viewport_size({'width': w, 'height': 900})
            pg.goto(BASE + path, wait_until='load')
            sw = pg.evaluate('document.documentElement.scrollWidth')
            if sw > w: bad.append((path, w, sw))
    check('no horizontal overflow 320-2560 (home, Find a Doctor, contact, about)', not bad, bad)
    pg.close()

    # screenshots: floating button, campaign controls, doctor cards, What's New
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.evaluate("window.scrollTo({ top: 2000, behavior: 'instant' })")
        pg.wait_for_timeout(500)
        cw = min(w, 420)
        pg.screenshot(path=os.path.join(OUT21, f'floating-button-{w}.png'),
                      clip={'x': w - cw, 'y': 900 - 300, 'width': cw, 'height': 300})
        for sel, name in (('#campaignCarousel .campaigns-controls', 'campaign-controls'), ('.home-doctors', 'doctor-cards'), ('.whats-new', 'whats-new-contained')):
            el = pg.locator(sel).first
            el.scroll_into_view_if_needed()
            pg.wait_for_timeout(1200)  # let the fade-in reveal finish before the shot
            if name == 'campaign-controls':
                box = el.bounding_box()
                pg.screenshot(path=os.path.join(OUT21, f'{name}-{w}.png'), clip={'x': 0, 'y': max(0, box['y'] - 120), 'width': w, 'height': box['height'] + 160})
            elif name == 'whats-new-contained':
                box = el.bounding_box()
                pg.screenshot(path=os.path.join(OUT21, f'{name}-{w}.png'), full_page=True,
                              clip={'x': 0, 'y': pg.evaluate('scrollY') + box['y'], 'width': w, 'height': box['height'] + 140})
            else:
                el.screenshot(path=os.path.join(OUT21, f'{name}-{w}.png'))
        pg.goto(BASE + '/find-a-doctor', wait_until='load')
        el = pg.locator('#doctorItemsGrid')
        el.scroll_into_view_if_needed()
        pg.wait_for_timeout(1200)
        pg.screenshot(path=os.path.join(OUT21, f'doctor-cards-find-a-doctor-{w}.png'))
        pg.close()

    # ---- Round 21 fix: WhatsApp green, Rainbow Bridge card, mobile speciality row,
    # mobile hero gap
    import io
    from PIL import Image

    # WhatsApp: brand green, white glyph, darker on hover/focus, visible focus ring
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    WAC = "() => { const b = document.querySelector('.whatsapp-float'), s = getComputedStyle(b); return [s.backgroundColor, s.color, s.outlineStyle, s.outlineWidth, s.outlineColor]; }"
    rest = pg.evaluate(WAC)
    check('WhatsApp background #25D366 with a white glyph', rest[0] == 'rgb(37, 211, 102)' and rest[1] == 'rgb(255, 255, 255)', rest)
    pg.hover('.whatsapp-float')
    pg.wait_for_timeout(350)
    hov = pg.evaluate(WAC)
    check('WhatsApp hover #1EBE5D', hov[0] == 'rgb(30, 190, 93)', hov)
    pg.mouse.move(5, 5)
    pg.wait_for_timeout(300)
    pg.keyboard.press('Tab')  # keyboard modality, so a scripted focus matches :focus-visible
    pg.evaluate("document.querySelector('.whatsapp-float').focus()")
    pg.wait_for_timeout(350)
    foc = pg.evaluate(WAC)
    check('WhatsApp keyboard focus: #1EBE5D and a visible 3px ring', foc[0] == 'rgb(30, 190, 93)' and foc[2] == 'solid' and foc[3] == '3px', foc)
    pg.close()

    # Rainbow Bridge. Text contrast is measured on pixels: the text is hidden, the
    # card area behind it is captured, and the brightest pixel there is the worst case.
    RBM = """() => {
        const card = document.querySelector('.full-banner--rb'), ov = card.querySelector('.full-banner-overley');
        const img = card.querySelector('.full-banner__img'), c = card.getBoundingClientRect();
        const kids = [...ov.children], first = kids[0].getBoundingClientRect(), last = kids[kids.length - 1].getBoundingClientRect();
        const s = getComputedStyle(ov);
        return { pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat),
                 topGap: Math.round(first.top - c.top), botGap: Math.round(c.bottom - last.bottom), h: Math.round(c.height),
                 overlay: getComputedStyle(card, '::after').backgroundImage, src: img.currentSrc.split('/').pop(),
                 lazy: img.loading, wh: [img.getAttribute('width'), img.getAttribute('height')], fit: getComputedStyle(img).objectFit,
                 text: [Math.round(Math.min(...kids.map(k => k.getBoundingClientRect().left))), Math.round(first.top),
                        Math.round(Math.max(...kids.map(k => k.getBoundingClientRect().right))), Math.round(last.bottom)] }; }"""
    def lum(rgb):
        c = [v / 255 for v in rgb]
        c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    heights = {}
    for w in (375, 768, 1024, 1440, 1920):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        # centred in the viewport, so the sticky header (193px on desktop) never covers it
        pg.evaluate("document.querySelector('.full-banner--rb').scrollIntoView({ block: 'center', behavior: 'instant' })")
        pg.wait_for_timeout(1300)
        m = pg.evaluate(RBM)
        top_el = pg.evaluate("(() => { const [x0, y0, x1, y1] = %s; return document.elementFromPoint((x0 + x1) / 2, y0 + 2).closest('.full-banner--rb') !== null; })()" % json.dumps(m['text']))
        check(f'Rainbow Bridge at {w}: nothing covers the text area during the contrast capture', top_el)
        if w >= 992:
            heights[w] = m['h']
            check(f'Rainbow Bridge at {w}: even padding 48-56px on all sides, text vertically centred',
                  all(48 <= p <= 56 for p in m['pad']) and len(set(m['pad'])) == 1 and abs(m['topGap'] - m['botGap']) <= 2, m)
            check(f'Rainbow Bridge at {w}: composite photo behind a soft gradient edge', m['src'] == 'rainbow-bridge-1039.avif'
                  and 'linear-gradient' in m['overlay'] and m['fit'] == 'cover', m)
        else:
            check(f'Rainbow Bridge at {w}: photo crop as the card background (AVIF, lazy, width/height set) under a brand-blue overlay',
                  m['src'].startswith('rainbow-bridge-m-') and m['src'].endswith('.avif') and m['lazy'] == 'lazy' and all(m['wh'])
                  and m['fit'] == 'cover' and 'linear-gradient' in m['overlay'], m)
        # contrast: hide the text, capture the card behind it, brightest pixel = worst case
        pg.add_style_tag(content='.full-banner--rb .full-banner-overley > * { visibility: hidden !important; }')
        pg.mouse.move(2, 2)
        pg.wait_for_timeout(700)
        x0, y0, x1, y1 = m['text']
        shot = Image.open(io.BytesIO(pg.screenshot(clip={'x': x0, 'y': y0, 'width': x1 - x0, 'height': y1 - y0}))).convert('RGB')
        worst = max(lum(p) for p in shot.getdata())
        cw_ = (1.05) / (worst + 0.05)
        cy_ = (lum((255, 203, 11)) + 0.05) / (worst + 0.05)
        check(f'Rainbow Bridge at {w}: text contrast on the measured background (white {cw_:.2f}, yellow {cy_:.2f}) >= 4.5',
              cw_ >= 4.5 and cy_ >= 4.5, round(worst, 4))
        pg.close()
    check('Rainbow Bridge: one card height across desktop widths', len(set(heights.values())) == 1, heights)
    # hover zoom 1.03 on hover-capable pointers, none under reduced motion
    for rm in ('no-preference', 'reduce'):
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion=rm)
        pg = ctx.new_page()
        pg.goto(BASE + '/', wait_until='load')
        pg.locator('.full-banner--rb').scroll_into_view_if_needed()
        pg.hover('.full-banner--rb')
        pg.wait_for_timeout(900)
        tf = pg.evaluate("getComputedStyle(document.querySelector('.full-banner--rb .full-banner__img')).transform")
        want = 'matrix(1.03, 0, 0, 1.03, 0, 0)' if rm == 'no-preference' else 'none'
        check(f'Rainbow Bridge hover zoom ({rm}): {tf}', tf == want, tf)
        ctx.close()

    # homepage speciality cards: phones = swipe row, tablet = 2x2 grid, desktop unchanged
    SPL = """() => {
        const row = document.querySelector('#home-page .about-tab-section #women .about-cards');
        const links = [...row.querySelectorAll('a.spl')], cards = [...row.querySelectorAll('.about-card')];
        const R = e => e.getBoundingClientRect();
        const pseudoOk = cards.every(c => ['::before', '::after'].every(p => { const s = getComputedStyle(c, p);
            const bw = parseFloat(getComputedStyle(c).borderTopWidth);
            return ['left', 'right', 'top', 'bottom'].every(k => s[k] === 'auto' || parseFloat(s[k]) >= -bw - 0.01) && s.transform === 'none'; }));
        const dots = row.parentNode.querySelector('.spl-dots');
        const rs = getComputedStyle(row);
        return { disp: rs.display, ox: rs.overflowX, snap: rs.scrollSnapType, sbw: rs.scrollbarWidth, gap: rs.columnGap,
                 sw: row.scrollWidth, cw: row.clientWidth,
                 cards: links.map(a => { const r = R(a); return [Math.round(r.left + row.scrollLeft), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }),
                 minLinkH: Math.min(...links.map(a => R(a).height)), pseudoOk,
                 dots: dots && getComputedStyle(dots).display !== 'none' ? [...dots.children].map(d => d.classList.contains('is-active') ? 1 : 0).join('') : null }; }"""
    for w in (360, 375, 390, 412, 480, 600, 767):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.evaluate("window.scrollTo({top: document.querySelector('#home-page .about-tab-section').getBoundingClientRect().top + scrollY - 100, behavior: 'instant'})")
        pg.wait_for_timeout(900)
        m = pg.evaluate(SPL)
        cs = m['cards']
        no_overlap = all(cs[i + 1][0] >= cs[i][0] + cs[i][2] + 15 for i in range(len(cs) - 1))
        check(f'specialities at {w}: horizontal swipe row (snap, 16px gap, no scrollbar), no card overlap, equal heights',
              m['disp'] == 'flex' and m['ox'] == 'auto' and m['sw'] > m['cw'] and m['snap'].startswith('x') and m['sbw'] == 'none'
              and m['gap'] == '16px' and no_overlap and len({c[3] for c in cs}) == 1 and len({c[1] for c in cs}) == 1, m)
        check(f'specialities at {w}: cards ~80% of the screen, next card peeks, whole-card link >= 44px, lines inside the border',
              all(c[2] <= 0.8 * w + 1 and c[2] >= 0.6 * min(w, 564) for c in cs) and m['minLinkH'] >= 44 and m['pseudoOk'], m)
        check(f'specialities at {w}: dots follow the scroll', m['dots'] == '100', m['dots'])
        pg.evaluate("document.querySelector('#women .about-cards').scrollTo({ left: 1e5, behavior: 'instant' })")
        pg.wait_for_timeout(300)
        d_end = pg.evaluate(SPL)['dots']
        pg.evaluate("document.querySelector('#women .about-cards').scrollTo({ left: 0, behavior: 'instant' })")
        pg.wait_for_timeout(300)
        check(f'specialities at {w}: last dot active at the end of the row', d_end == '001', d_end)
        # keyboard: focus the third card -> it is scrolled fully into the row's view, focus ring shows
        pg.evaluate("document.querySelectorAll('#women .about-cards a.spl')[1].focus()")
        pg.keyboard.press('Tab')
        pg.wait_for_timeout(900)
        k = pg.evaluate("""() => { const row = document.querySelector('#women .about-cards'), a = document.activeElement;
            const r = a.getBoundingClientRect(), rr = row.getBoundingClientRect(), s = getComputedStyle(a);
            return { isThird: a === row.querySelectorAll('a.spl')[2], inView: r.left >= rr.left - 1 && r.right <= rr.right + 1,
                     ring: s.outlineStyle + ' ' + s.outlineWidth }; }""")
        check(f'specialities at {w}: keyboard focus scrolls the card into view with a focus ring', k['isThird'] and k['inView'] and k['ring'] == 'solid 3px', k)
        pg.close()
    for w in (768, 900, 1023):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.wait_for_timeout(600)
        m = pg.evaluate(SPL)
        cs = m['cards']
        check(f'specialities at {w}: 2-column grid, 24px gap, odd last card centred, no overlap',
              m['disp'] == 'grid' and m['sw'] <= m['cw'] and cs[0][1] == cs[1][1] and abs(cs[1][0] - (cs[0][0] + cs[0][2]) - 24) <= 1
              and cs[2][1] >= cs[0][1] + cs[0][3] + 23 and abs((cs[2][0] + cs[2][2] / 2) - (cs[0][0] + cs[1][0] + cs[1][2]) / 2) <= 1
              and m['pseudoOk'] and m['dots'] is None, m)
        pg.close()
    for w, wd in ((1024, 216), (1440, 276)):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.wait_for_timeout(600)
        m = pg.evaluate(SPL)
        check(f'specialities at {w}: desktop unchanged (one row of 3, {wd}px cards)',
              m['disp'] == 'flex' and m['ox'] == 'visible' and len({c[1] for c in m['cards']}) == 1 and all(c[2] == wd for c in m['cards']), m)
        pg.close()

    # mobile hero -> campaign gap: no navy strip, heading padding only; desktop unchanged
    GAPM = """() => {
        const hero = document.getElementById('home-banner'), img = hero.querySelector('.carousel-item.active img');
        const h2 = document.querySelector('#campaigns h2');
        return { strip: Math.round(hero.getBoundingClientRect().bottom - img.getBoundingClientRect().bottom),
                 gap: Math.round(h2.getBoundingClientRect().top - hero.getBoundingClientRect().bottom),
                 heroH: Math.round(hero.getBoundingClientRect().height) }; }"""
    for w in (320, 360, 375, 390, 412, 767, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 800})
        pg.goto(BASE + '/', wait_until='load')
        pg.wait_for_timeout(400)
        g = pg.evaluate(GAPM)
        if w < 768:
            check(f'hero->campaigns at {w}: no navy strip, {g["gap"]}px to the heading (24-32)', g['strip'] == 0 and 24 <= g['gap'] <= 32, g)
        elif w < 992:
            check(f'hero->campaigns at {w}: no navy strip, tablet section token ({g["gap"]}px)', g['strip'] == 0 and g['gap'] == 72, g)
        else:
            check(f'hero->campaigns at {w}: desktop unchanged (hero 800px, 96px to the heading)', g['heroH'] == 800 and g['gap'] == 96 and g['strip'] == 0, g)
        pg.close()

    # no horizontal overflow on the homepage, 320-2560 (incl. the swipe-row breakpoints)
    bad = []
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    for w in (320, 360, 375, 390, 412, 480, 576, 600, 767, 768, 991, 992, 1023, 1024, 1199, 1200, 1440, 1920, 2560):
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.wait_for_timeout(150)
        sw = pg.evaluate('document.documentElement.scrollWidth')
        if sw > w: bad.append((w, sw))
    check('home: no horizontal overflow 320-2560 after the badge / RB / swipe-row changes', not bad, bad)
    pg.close()

    # screenshots of each fix at the report widths
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        def shoot(sel, name, pad_top=0, pad_bot=0):
            el = pg.locator(sel).first
            pg.evaluate(f"window.scrollTo({{top: document.querySelector({json.dumps(sel)}).getBoundingClientRect().top + scrollY - 100 - {pad_top}, behavior: 'instant'}})")
            pg.wait_for_timeout(1300)
            pg.mouse.move(2, 2)
            box = el.bounding_box()
            pg.screenshot(path=os.path.join(OUT21, f'{name}-{w}.png'), full_page=True,
                          clip={'x': 0, 'y': pg.evaluate('scrollY') + box['y'] - pad_top, 'width': w, 'height': box['height'] + pad_top + pad_bot})
        shoot('.width-banner-sec', 'fix-rainbow-bridge')
        shoot('#home-page .about-tab-section', 'fix-specialities')
        pg.evaluate("window.scrollTo({top: document.getElementById('home-banner').getBoundingClientRect().bottom + scrollY - 450, behavior: 'instant'})")
        pg.wait_for_timeout(900)
        pg.screenshot(path=os.path.join(OUT21, f'fix-hero-gap-{w}.png'))
        pg.evaluate("window.scrollTo({top: 2000, behavior: 'instant'})")
        pg.wait_for_timeout(400)
        cw = min(w, 420)
        pg.screenshot(path=os.path.join(OUT21, f'fix-whatsapp-green-{w}.png'), clip={'x': w - cw, 'y': 900 - 260, 'width': cw, 'height': 260})
        pg.close()

    # ---- Round 21 fix: footer links left-aligned, mobile hero order on speciality pages
    FOOT = """() => {
        const f = document.querySelector('footer'), out = { off: [], centred: [], rowH: [], pitch: [] };
        f.querySelectorAll('.row > [class*="col-"]').forEach(c => {
            const h = c.querySelector('.footer-title');
            const edge = h ? h.getBoundingClientRect().left : c.getBoundingClientRect().left + parseFloat(getComputedStyle(c).paddingLeft);
            // the logo keeps the brand manual's clear-space inset (brand.css: max(0, 20px - gutter/2));
            // social icons: the first one starts on the edge, the rest follow at their own spacing
            const gutter = parseFloat(getComputedStyle(c).paddingLeft);
            c.querySelectorAll('ul.list-unstyled > li > a, p, .footer-logo img, .social-icons > li:first-child > a').forEach(e => {
                if (e.closest('.copyright')) return;
                const rg = document.createRange(); rg.selectNodeContents(e);
                const l = e.tagName === 'IMG' || e.closest('.social-icons') ? e.getBoundingClientRect().left : rg.getBoundingClientRect().left;
                const want = e.tagName === 'IMG' ? edge + Math.max(0, 20 - gutter) : edge;
                if (Math.abs(l - want) > 2) out.off.push((h ? h.textContent : 'contact') + ': ' + e.textContent.trim().slice(0, 30) + ' ' + Math.round(l - edge));
            });
            const lis = [...c.querySelectorAll('ul.list-unstyled > li')].map(li => li.getBoundingClientRect());
            out.rowH.push(...lis.map(r => Math.round(r.height)));
            out.pitch.push(...lis.slice(1).map((r, i) => Math.round(r.top - lis[i].top)));
        });
        f.querySelectorAll('*').forEach(e => { if (e.getBoundingClientRect().height && getComputedStyle(e).textAlign === 'center' && !e.closest('.copyright')) out.centred.push(e.tagName + '.' + e.className); });
        out.copyright = getComputedStyle(f.querySelector('.copyright')).textAlign;
        out.rowH = [...new Set(out.rowH)]; out.pitch = [...new Set(out.pitch)];
        return out; }"""
    for path in ('/', '/about', '/gynaecology'):
        for w in (375, 768, 1024, 1440):
            pg = browser.new_page(viewport={'width': w, 'height': 900})
            pg.goto(BASE + path, wait_until='load')
            m = pg.evaluate(FOOT)
            check(f'footer {path} at {w}: every link/line starts on its heading\'s left edge (+/-2px), nothing centred',
                  not m['off'] and not m['centred'], m)
            check(f'footer {path} at {w}: copyright {"centred (desktop, on purpose)" if w >= 992 else "left-aligned"}',
                  m['copyright'] == ('center' if w >= 992 else 'left'), m['copyright'])
            if w < 768:
                check(f'footer {path} at {w}: link rows >= 44px tap targets at one even pitch',
                      min(m['rowH']) >= 44 and len(m['pitch']) == 1, m)
            pg.close()

    HERO = """() => {
        const R = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top + scrollY, r: r.right, b: r.bottom + scrollY, w: r.width, h: r.height }; };
        const img = document.querySelector('.v4-hero__photo img');
        const hero = document.getElementById('specialityHero');
        const tabbables = [...hero.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].filter(e => e.tabIndex >= 0 && e.offsetParent);
        return { crumbs: R('#specialityHero .crumbs'), title: R('.v4-hero__title'), media: R('.v4-hero__photo img') || R('.v4-hero__panel'),
                 badge: R('.v4-hero__badge'), card: R('.v4-hero__card'), field: R('.v4-hero__card input, .v4-hero__card select'),
                 call: R('.v4-hero__call'), chips: R('.v4-jump'), vw: innerWidth, sw: document.documentElement.scrollWidth,
                 focusInVisual: tabbables.filter(e => e.closest('.v4-hero__visual')).length,
                 firstAfterCrumbs: (tabbables.find(e => !e.closest('.crumbs')) || {}).closest ? !!tabbables.find(e => !e.closest('.crumbs')).closest('.v4-hero__card') : null,
                 img: img ? { lazy: img.loading === 'lazy', fp: img.getAttribute('fetchpriority'), w: img.getAttribute('width'), h: img.getAttribute('height'),
                              src: img.currentSrc.split('/').pop() } : null }; }"""
    # 1440 / 992 baseline measured before the change (same on all four pages)
    BASE1440 = {'title': (132, 240), 'media': (780, 274, 488, 424), 'card': (132, 310, 520, 420), 'badge': (1164, 594), 'chipsTop': 815}
    for path in SERVICE:
        for w in (360, 375, 390, 412, 768):
            pg = browser.new_page(viewport={'width': w, 'height': 800})
            pg.goto(BASE + path, wait_until='load')
            pg.wait_for_timeout(300)
            m = pg.evaluate(HERO)
            order = m['title']['b'] <= m['media']['t'] and m['media']['t'] < m['card']['t'] and m['card']['t'] < m['call']['t'] \
                and (m['chips'] is None or m['card']['t'] < m['chips']['t'])
            check(f'hero order {path} at {w}: H1 -> image -> form -> call line -> chips' + ('' if m['chips'] else ' (page has no chips row)'), order,
                  {k: m[k] and round(m[k]['t']) for k in ('title', 'media', 'card', 'call', 'chips')})
            check(f'hero {path} at {w}: image {round(m["media"]["h"])}px tall (260-320), badge inside the screen and clear of the form',
                  260 <= m['media']['h'] <= 320 and m['badge']['l'] >= 0 and m['badge']['r'] <= m['vw'] and m['badge']['b'] < m['card']['t'], m['badge'])
            check(f'hero {path} at {w}: focus order unchanged (form first after the breadcrumb, nothing focusable in the image)',
                  m['focusInVisual'] == 0 and m['firstAfterCrumbs'] is True, m['firstAfterCrumbs'])
            if m['img']:
                check(f'hero {path} at {w}: LCP image eager, fetchpriority=high, width/height set, AVIF chosen',
                      not m['img']['lazy'] and m['img']['fp'] == 'high' and m['img']['w'] and m['img']['h'] and m['img']['src'].endswith('.avif'), m['img'])
            pg.close()
        for w in (992, 1440):
            pg = browser.new_page(viewport={'width': w, 'height': 800})
            pg.goto(BASE + path, wait_until='load')
            pg.wait_for_timeout(300)
            m = pg.evaluate(HERO)
            if w == 1440:
                got = {'title': (round(m['title']['l']), round(m['title']['t'])),
                       'media': (round(m['media']['l']), round(m['media']['t']), round(m['media']['w']), round(m['media']['h'])),
                       'card': (round(m['card']['l']), round(m['card']['t']), round(m['card']['w']), round(m['card']['h'])),
                       'badge': (round(m['badge']['l']), round(m['badge']['t'])), 'chipsTop': m['chips'] and round(m['chips']['t'])}
                exp = dict(BASE1440, chipsTop=BASE1440['chipsTop'] if m['chips'] else None)
                check(f'hero {path} at 1440: image and form exactly where they were before the change', got == exp, got)
            else:
                # 992-1015px was already a single stacked column (the auto-fit grid needs 960px of
                # content); the brief keeps >= 992 unchanged, so it must match the pre-change baseline
                got = (round(m['media']['l']), round(m['media']['t']), round(m['card']['l']), round(m['card']['t']))
                check(f'hero {path} at 992: image and form exactly where they were before the change', got == (236, 791, 28, 280), got)
            pg.close()

    # no horizontal overflow 320-2560 on the four speciality pages and the footer pages
    bad = []
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for path in SERVICE + ['/about']:
        pg.goto(BASE + path, wait_until='load')
        for w in (320, 360, 375, 390, 412, 480, 576, 767, 768, 991, 992, 1024, 1440, 1920, 2560):
            pg.set_viewport_size({'width': w, 'height': 900})
            pg.wait_for_timeout(120)
            sw = pg.evaluate('document.documentElement.scrollWidth')
            if sw > w: bad.append((path, w, sw))
    check('no horizontal overflow 320-2560 (four speciality pages + /about) after the footer / hero-order fix', not bad, bad)
    pg.close()

    # screenshots: footer and the four speciality heroes at 375 / 768 / 1440
    for w in (375, 768, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/about', wait_until='load')
        foot = pg.locator('footer')
        box = foot.bounding_box()
        pg.screenshot(path=os.path.join(OUT21, f'fix-footer-{w}.png'), full_page=True,
                      clip={'x': 0, 'y': box['y'], 'width': w, 'height': box['height']})
        for path in SERVICE:
            pg.goto(BASE + path, wait_until='load')
            pg.wait_for_timeout(600)
            hb = pg.locator('#specialityHero').bounding_box()
            chips = pg.locator('.v4-jump')
            bottom = (chips.bounding_box()['y'] + chips.bounding_box()['height']) if chips.count() else hb['y'] + hb['height']
            pg.screenshot(path=os.path.join(OUT21, f'fix-hero-order{path.replace("/", "-")}-{w}.png'), full_page=True,
                          clip={'x': 0, 'y': 0, 'width': w, 'height': bottom + 8})
        pg.close()

    # ---- Round 21 (Awards): three brand-level awards below Rainbow Bridge. 3 across from
    # 1024px, centred 2 + 1 at 768-1023px, a swipe row with dots below 768px; equal card
    # heights; no carousel controls; one gap above and below; no overflow 320-2560.
    AW_JS = """() => {
      const s = document.querySelector('.awards-section'); if (!s) return null;
      const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top + scrollY, r: b.right, b: b.bottom + scrollY, w: b.width, h: b.height }; };
      const row = s.querySelector('.awards-row'), rcs = getComputedStyle(row), scs = getComputedStyle(s);
      const dots = [...s.querySelectorAll('.spl-dots__dot')];
      const dotsBox = s.querySelector('.spl-dots');
      const banner = document.querySelector('.width-banner-sec .full-banner'), rb = document.querySelector('.width-banner-sec');
      const foot = document.querySelector('footer .row');
      return { cards: [...s.querySelectorAll('.award-card')].map(box), row: box(row), padL: parseFloat(rcs.paddingLeft), padR: parseFloat(rcs.paddingRight),
        scroll: [row.scrollWidth, row.clientWidth], overflowX: rcs.overflowX, snap: rcs.scrollSnapType, gap: parseFloat(rcs.columnGap),
        dotsShown: dotsBox ? dotsBox.offsetHeight > 0 : false, dots: dots.length, dotActive: dots.findIndex(d => d.classList.contains('is-active')),
        dotsBottom: dotsBox && dotsBox.offsetHeight ? box(dotsBox).b : null,
        owl: s.querySelectorAll('.owl-carousel, .owl-dots, .owl-nav, [class*="arrow"], button').length,
        h2: box(s.querySelector('#awardsTitle')), intro: box(s.querySelector('.awards-section__intro')),
        container: box(s.querySelector('.container')), contPad: parseFloat(getComputedStyle(s.querySelector('.container')).paddingLeft), padTop: parseFloat(scs.paddingTop), padBottom: parseFloat(scs.paddingBottom),
        bannerBottom: box(banner).b, rbPadBottom: parseFloat(getComputedStyle(rb).paddingBottom), rbBottom: box(rb).b, secTop: box(s).t,
        spaceSection: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-section')),
        footContent: box(foot).t, footPad: parseFloat(getComputedStyle(document.querySelector('footer')).paddingTop),
        next: (() => { let n = s.nextElementSibling; while (n && (n.tagName === 'SCRIPT' || !n.offsetHeight)) n = n.nextElementSibling; return n ? n.tagName : ''; })(), vw: innerWidth, sw: document.documentElement.scrollWidth };
    }"""
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    for w in (1440, 1280, 1024, 1023, 900, 768, 767, 412, 390, 375, 360, 320):
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.wait_for_timeout(250)
        m = pg.evaluate(AW_JS)
        if not m:
            check(f'awards at {w}: section rendered', False); continue
        c = m['cards']
        heights = sorted(round(x['h']) for x in c)
        check(f'awards at {w}: three cards, equal heights, no carousel controls', len(c) == 3 and heights[-1] - heights[0] <= 1 and m['owl'] == 0, (heights, m['owl']))
        if w >= 1024:
            one_row = max(x['t'] for x in c) - min(x['t'] for x in c) <= 1
            left, right = c[0]['l'] - m['container']['l'] - m['contPad'], m['container']['r'] - m['contPad'] - c[2]['r']
            check(f'awards at {w}: 3 across in one row, centred in the container, no dots', one_row and abs(left - right) <= 2 and not m['dotsShown']
                  and m['scroll'][0] <= m['scroll'][1], (one_row, left, right, m['dotsShown']))
        elif w >= 768:
            top2 = abs(c[0]['t'] - c[1]['t']) <= 1 and c[2]['t'] > c[0]['b']
            mid = (m['row']['l'] + m['row']['r']) / 2
            check(f'awards at {w}: 2 + 1 with the last card centred, no dots, no carousel', top2 and abs((c[2]['l'] + c[2]['r']) / 2 - mid) <= 2
                  and abs(c[2]['w'] - c[0]['w']) <= 1 and not m['dotsShown'], (top2, (c[2]['l'] + c[2]['r']) / 2, mid))
        else:
            want_w = min(0.8 * w, m['row']['w'] - m['padL'] - m['padR'] - 40)
            one_row = max(x['t'] for x in c) - min(x['t'] for x in c) <= 1
            check(f'awards at {w}: swipe row (~80% cards, scroll-snap, 16px gap, 3 dots)', one_row and m['scroll'][0] > m['scroll'][1]
                  and m['overflowX'] == 'auto' and m['snap'].startswith('x mandatory') and abs(c[0]['w'] - want_w) <= 1.5
                  and abs(c[1]['l'] - c[0]['r'] - 16) <= 1 and m['dotsShown'] and m['dots'] == 3 and m['dotActive'] == 0,
                  (one_row, m['scroll'], m['snap'], round(c[0]['w']), round(want_w), m['dots'], m['dotActive']))
        # one gap above: Rainbow Bridge's own bottom padding + this section's top padding (no extra margins),
        # the same rhythm as every grey -> white change on the homepage
        above = m['h2']['t'] - m['bannerBottom']
        check(f'awards at {w}: right below Rainbow Bridge, gap above = the two section paddings only', abs(m['rbBottom'] - m['secTop']) <= 1
              and abs(above - (m['rbPadBottom'] + m['padTop'])) <= 2 and m['padTop'] == m['spaceSection'], (above, m['rbPadBottom'], m['padTop']))
        # one gap below: the white footer opens with its own 60px, this section closes with max(40px, block gap)
        end = m['dotsBottom'] or (m['row']['b'] - (12 if w < 768 else 0))
        below = m['footContent'] - end
        check(f'awards at {w}: one gap down to the footer (no doubled padding)', m['next'] == 'FOOTER' and m['padBottom'] == 40 and abs(below - (40 + m['footPad'])) <= 2, (below, m['padBottom'], m['footPad']))
        check(f'awards at {w}: no horizontal overflow', m['sw'] <= w, m['sw'])
    # swipe: scrolling the row moves the active dot to the last card
    pg.set_viewport_size({'width': 375, 'height': 900})
    pg.wait_for_timeout(250)
    pg.evaluate("(() => { const r = document.querySelector('.awards-row'); r.scrollTo({ left: r.scrollWidth, behavior: 'instant' }); })()")
    pg.wait_for_timeout(300)
    check('awards at 375: swiping to the end activates the last dot', pg.evaluate("[...document.querySelectorAll('.awards-section .spl-dots__dot')].findIndex(d => d.classList.contains('is-active'))") == 2)
    # hover: the doctor cards' lift and shadow
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.wait_for_timeout(250)
    card = pg.locator('.awards-section .award-card').first
    card.scroll_into_view_if_needed()
    pg.wait_for_timeout(800)  # let the scroll and the lazy award photos settle before hovering
    rest = pg.evaluate("(() => { const c = getComputedStyle(document.querySelector('.awards-section .award-card')); return [c.transform, c.boxShadow, c.borderTopStyle, c.borderTopWidth, c.borderRadius]; })()")
    card.hover(force=True)
    pg.wait_for_timeout(450)
    hov = pg.evaluate("(() => { const c = getComputedStyle(document.querySelector('.awards-section .award-card')); return [c.transform, c.boxShadow]; })()")
    dc = pg.evaluate("(() => { const d = document.querySelector('.dc-card'); return d ? [getComputedStyle(d).borderRadius, getComputedStyle(d).boxShadow] : null; })()")
    check('awards: solid 1px border, card radius and shadow as the doctor cards; hover lifts 3px with the hover shadow',
          rest[2] == 'solid' and rest[3] == '1px' and dc and rest[4] == dc[0] and rest[1] == dc[1]
          and hov[0].replace(' ', '') == 'matrix(1,0,0,1,0,-3)' and hov[1] != rest[1], (rest, hov, dc))
    pg.close()
    bad = []
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE + '/', wait_until='load')
    for w in (320, 360, 375, 390, 412, 480, 576, 767, 768, 991, 1023, 1024, 1280, 1440, 1920, 2560):
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.wait_for_timeout(120)
        sw = pg.evaluate('document.documentElement.scrollWidth')
        if sw > w: bad.append((w, sw))
    check('awards: no horizontal overflow on the homepage, 320-2560', not bad, bad)
    pg.close()
    # screenshots: the section with the end of Rainbow Bridge above and the footer edge below,
    # in a tall viewport with the section placed just under the sticky header
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 1600})
        pg.goto(BASE + '/', wait_until='load')
        top = pg.evaluate("document.querySelector('.awards-section').getBoundingClientRect().top + scrollY")
        pg.evaluate(f"window.scrollTo({{ top: {top} - 320, behavior: 'instant' }})")
        pg.wait_for_timeout(1200)
        hdr = pg.evaluate("Math.max(...[...document.querySelectorAll('header, #mainHeader, .action-bar')].map(e => { const b = e.getBoundingClientRect(); return getComputedStyle(e).position === 'sticky' || getComputedStyle(e).position === 'fixed' ? b.bottom : 0; }), 0)")
        sec = pg.locator('.awards-section').bounding_box()
        y0 = max(hdr, sec['y'] - 120)
        pg.screenshot(path=os.path.join(OUT21, f'awards-{w}.png'), clip={'x': 0, 'y': y0, 'width': w, 'height': min(1600 - y0, sec['y'] + sec['height'] + 80 - y0)})
        pg.close()

    # ---- Round 21 (award images + IVF hero image)
    def wait_true(pg, js, timeout=10000):  # wait_for_function is blocked by the site's CSP (no unsafe-eval)
        for _ in range(timeout // 100):
            if pg.evaluate(js): return True
            pg.wait_for_timeout(100)
        return False
    AWI_JS = """() => [...document.querySelectorAll('.awards-section .award-card')].map(c => {
        const m = c.querySelector('.award-card__media').getBoundingClientRect(), i = c.querySelector('.award-card__img');
        const ib = i && i.getBoundingClientRect();
        return { h: c.getBoundingClientRect().height, mw: m.width, mh: m.height, img: i ? { ok: i.complete && i.naturalWidth > 0, alt: i.alt,
          fit: getComputedStyle(i).objectFit, src: i.currentSrc.split('/').pop(), inFrame: Math.abs(ib.width - m.width) < 1 && Math.abs(ib.height - m.height) < 1 } : null,
          icon: !!c.querySelector('.award-card__icon') }; })"""
    for w in (1440, 1024, 768, 375):
        pg = browser.new_page(viewport={'width': w, 'height': 900})
        pg.goto(BASE + '/', wait_until='load')
        pg.evaluate("document.querySelector('.awards-section').scrollIntoView({ behavior: 'instant' })")
        if w < 768:  # bring every card of the swipe row into view once so the lazy images load
            for k in range(3):
                pg.evaluate(f"(() => {{ const c = document.querySelectorAll('.awards-section .award-card')[{k}]; c.parentNode.scrollTo({{ left: c.offsetLeft, behavior: 'instant' }}); }})()")
                pg.wait_for_timeout(300)
        wait_true(pg, "[...document.querySelectorAll('.award-card__img')].every(i => i.complete && i.naturalWidth > 0)")
        cs = pg.evaluate(AWI_JS)
        imgs = [c['img'] for c in cs]
        ALTS = ['Times Brand Icon 2021 award', 'Top Rated Healthcare Destination in Eastern India for women & children 2022 award',
                'JOYEE 2026 award, Recognition of Excellence for Caregivers']
        check(f'award images at {w}: all three photos (Times Brand Icon, Times Health Survey, JOYEE 2026) loaded (AVIF), alt text, contained whole in the frame, no icon',
              len(cs) == 3 and all(i and i['ok'] and i['fit'] == 'contain' and i['inFrame'] and i['src'].endswith('.avif') for i in imgs)
              and [i['alt'] for i in imgs] == ALTS and not any(c['icon'] for c in cs) and imgs[2]['src'].startswith('joyee-2026-'), imgs)
        check(f'award images at {w}: every frame 4:3 and the same size; equal card heights',
              all(abs(c['mw'] * 3 / 4 - c['mh']) <= 1 for c in cs)
              and max(c['mh'] for c in cs) - min(c['mh'] for c in cs) <= 1 and max(c['h'] for c in cs) - min(c['h'] for c in cs) <= 1,
              [(round(c['mw']), round(c['mh']), round(c['h'])) for c in cs])
        pg.close()

    IVF = '/ivf-and-reproductive-medicine'
    HB = """() => { const R = s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)]; };
        const i = document.querySelector('.v4-hero__photo img');
        return { media: R('.v4-hero__photo'), block1: R('.v4-hero__block--blue'), block2: R('.v4-hero__block--sand'), badge: R('.v4-hero__badge'), card: R('.v4-hero__card'),
          img: i ? { src: i.currentSrc.split('/').pop(), ok: i.complete && i.naturalWidth > 0, ratio: i.getBoundingClientRect().width / i.getBoundingClientRect().height,
                     alt: i.alt, lazy: i.loading === 'lazy', fp: i.getAttribute('fetchpriority') } : null,
          vw: innerWidth, sw: document.documentElement.scrollWidth }; }"""
    for w in (375, 768, 1024, 1440):
        pg = browser.new_page(viewport={'width': w, 'height': 1000})
        pg.goto(BASE + '/maternity-and-obstetrics', wait_until='load')
        mat = pg.evaluate(HB)
        pg.goto(BASE + IVF, wait_until='load')
        wait_true(pg, "(() => { const i = document.querySelector('.v4-hero__photo img'); return !!(i && i.complete && i.naturalWidth > 0); })()")
        m = pg.evaluate(HB)
        i = m['img'] or {}
        check(f'IVF hero at {w}: the new image (AVIF), alt, eager + fetchpriority high',
              i.get('ok') and i.get('src', '').startswith('ivf-hero') and i['src'].endswith('.avif')
              and i.get('alt') == 'Couple smiling together while holding a pregnancy test' and not i.get('lazy') and i.get('fp') == 'high', i)
        # the image is composed at the frame's own ratio, so object-fit: cover crops nothing (heads and faces whole)
        check(f'IVF hero at {w}: shown at its own 620:538 ratio, nothing cropped', abs(i.get('ratio', 0) - 620 / 538) < 0.01, i.get('ratio'))
        check(f'IVF hero at {w}: same frame, shapes, badge and form position as Maternity & Obstetrics',
              all(m[k] == mat[k] for k in ('media', 'block1', 'block2', 'badge', 'card')), {k: (m[k], mat[k]) for k in ('media', 'block1', 'block2', 'badge', 'card') if m[k] != mat[k]})
        check(f'IVF hero at {w}: badge inside the screen, no overflow', m['badge'][0] >= 0 and m['badge'][0] + m['badge'][2] <= w and m['sw'] <= w, (m['badge'], m['sw']))
        pg.wait_for_timeout(600)
        hb = pg.locator('#specialityHero').bounding_box()
        pg.screenshot(path=os.path.join(OUT21, f'ivf-hero-{w}.png'), full_page=True, clip={'x': 0, 'y': 0, 'width': w, 'height': hb['y'] + hb['height']})
        pg.close()

    # ---- 4. dashes
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for path in ['/'] + SERVICE + ['/about', '/contact', '/events', '/doctor/dr-veronica-yuel']:
        pg.goto(BASE + path, wait_until='load')
        d = pg.evaluate("""() => { const eb = document.querySelector('.hero__eyebrow'); let bar = false; if (eb) { const b = getComputedStyle(eb, '::before'); bar = b.content !== 'none' && parseFloat(b.width) > 0; } return { rules: document.querySelectorAll('.v4-rule').length, bar }; }""")
        check(f'no heading dash on {path}', d['rules'] == 0 and not d['bar'], d)
    pg.close()

    # ---- 5. overflow
    bad = []
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    for w in [320, 360, 375, 390, 412, 430, 568, 667, 740, 768, 820, 834, 1024, 1280, 1366, 1440, 1920, 2560]:
        pg.set_viewport_size({'width': w, 'height': 900})
        for path in ['/'] + SERVICE:
            pg.goto(BASE + path, wait_until='load')
            over = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            if over > 0:
                bad.append((w, path, over))
    check('no horizontal overflow, 18 widths x 5 pages', not bad, bad)
    pg.close()

    # ---- 7. axe
    if os.path.exists(AXE):
        axe_src = open(AXE, encoding='utf-8').read()
        pg = browser.new_page(viewport={'width': 1440, 'height': 900})
        for path in ['/'] + SERVICE:
            pg.goto(BASE + path, wait_until='networkidle')
            pg.add_script_tag(content=axe_src)
            res = pg.evaluate("async () => { const r = await axe.run(document, { resultTypes: ['violations'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })); }")
            serious = [v for v in res if v['impact'] in ('critical', 'serious')]
            print(f'[AXE] {path}: {len(res)} violation type(s): {json.dumps(res)}')
            check(f'axe {path}: no critical violations', not [v for v in res if v['impact'] == 'critical'], serious)
        pg.close()
    else:
        print('[NOTE] axe-core not found at import/round21/axe.min.js - axe scan skipped')

    browser.close()

print(f'\nROUND 21 BROWSER CHECKS: {passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
