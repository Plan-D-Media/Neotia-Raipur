import re
"""Browser-level checks for Round 2 (Part K): python tools/checks/browser_checks.py [prod_base] [preview_base]

Needs the production-mode server (default localhost:3000) and a preview-mode instance
(PREVIEW_MODE=true PORT=3001, default localhost:3001). Uses Python Playwright + the installed Chrome.
Form submissions are sent to the PREVIEW instance only, so nothing is written to data/database.json.
"""
import sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')

PROD = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
PREV = sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:3001'
fails = 0

def check(label, ok, detail=''):
    global fails
    if not ok:
        fails += 1
    print(('[PASS] ' if ok else '[FAIL] ') + label + ('' if ok else ' -> ' + str(detail)))

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)

    # ---- 1. Booking flow on a speciality page (preview instance): step 1 -> step 2 keeps the department, submit -> thank-you
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    page.goto(PREV + '/gynaecology', wait_until='networkidle')
    page.fill('#fname', 'Test Patient')
    page.fill('#mobile', '9000000014')
    page.click('#appointsubmitTriger')
    page.wait_for_selector('#booking-step-2', state='visible', timeout=10000)
    dept = page.eval_on_selector('#department', 'el => el.value')
    check('speciality page: step 2 shows with the department pre-selected', dept.startswith('25##'), dept)
    # (The Quick Booking card button left the speciality pages with the v4 layouts;
    # doctor pre-selection is covered by the ?doctor= and doctor-page checks below.)
    page.fill('#preffered_date', '2026-12-01')
    page.click('#appointsubmitTriger_2')
    page.wait_for_url('**/thank-you-for-appointment', timeout=15000)
    check('speciality booking submits to the thank-you page', '/thank-you-for-appointment' in page.url, page.url)

    # ---- 2. /book-an-appointment?doctor= keeps doctor + department through step 2
    page.goto(PREV + '/book-an-appointment?doctor=dr-veronica-yuel', wait_until='networkidle')
    page.fill('#fname', 'Test Patient')
    page.fill('#mobile', '9000000014')
    page.click('#appointsubmitTriger')
    page.wait_for_selector('#booking-step-2', state='visible', timeout=10000)
    check('booking page: doctor kept in step 2', page.eval_on_selector('#consultant', 'el => el.value') == '1##Dr. Veronica Yuel')
    check('booking page: department kept in step 2', page.eval_on_selector('#department', 'el => el.value').startswith('26##'))
    # Changing the department reloads the doctor list via AJAX
    page.select_option('#department', value='24##Paediatrics & Neonatology')
    page.wait_for_timeout(1200)
    opts = page.eval_on_selector_all('#consultant option', 'els => els.map(e => e.textContent)')
    check('changing the department reloads the doctor list', any('Dr. Anuj Gautam' in o for o in opts) and not any('Veronica' in o for o in opts), opts[:5])

    # ---- 3. Doctor page: Quick Booking button scrolls to the form with the doctor selected
    page.goto(PROD + '/doctor/dr-veronica-yuel', wait_until='networkidle')
    check('doctor page: form pre-selects the doctor', page.eval_on_selector('#consultant', 'el => el.value') == '1##Dr. Veronica Yuel')
    check('doctor page: no time slots', page.locator('text=Time Slot').count() == 0)
    check('doctor page: policy line present', page.locator('text=Doctor timings and days may vary as per hospital policy.').count() >= 1)

    # ---- 4. Hindi: dictionary strings + the Google Translate fallback on the Round-4 pages, and the booking page
    # (IVF is the only speciality with drafted FAQs, so the FAQ heading check runs there)
    page.goto(PROD + '/ivf-and-reproductive-medicine?lang=hi', wait_until='networkidle')
    page.wait_for_timeout(2500)
    body = page.inner_text('body')
    check('Hindi: speciality page shows Devanagari (dictionary + fallback)', bool(re.search(r'[\u0900-\u097F]', body)) and 'अक्सर पूछे जाने वाले प्रश्न' in body, body[:200])
    page.goto(PROD + '/paediatrics-and-neonatology?lang=hi', wait_until='networkidle')
    page.wait_for_timeout(2500)
    body = page.inner_text('body')
    check('Hindi: Paediatric page translated through the fallback', len(re.findall(r'[\u0900-\u097F]{3,}', body)) > 40, len(re.findall(r'[\u0900-\u097F]{3,}', body)))
    page.goto(PROD + '/gynaecology?lang=hi', wait_until='networkidle')
    page.wait_for_timeout(1200)
    body = page.inner_text('body')
    check('Hindi: form labels translated', 'रोगी का नाम' in body and 'मोबाइल' in body)
    check('Hindi: html lang=hi', page.eval_on_selector('html', 'el => el.lang') == 'hi')
    fonts = page.evaluate("Array.from(document.fonts).filter(f => f.status === 'loaded').map(f => f.family)")
    check('Hindi: Noto Sans Devanagari loaded', any('Devanagari' in f for f in fonts), sorted(set(fonts)))
    page.goto(PROD + '/book-an-appointment?lang=hi', wait_until='networkidle')
    page.wait_for_timeout(1200)
    body = page.inner_text('body')
    check('Hindi: booking page translated', 'अपॉइंटमेंट बुक करें' in body and 'विशेषज्ञता के अनुसार देखभाल खोजें' in body)
    # ROUND-21 HIDDEN: Events & Outreach (restore by uncommenting)
    # check('Hindi: events nav translated', 'कार्यक्रम और आउटरीच' in body)
    # ROUND-21 HIDDEN: Events & Outreach — end
    check('Hindi: hidden events item absent from the nav', 'कार्यक्रम और आउटरीच' not in body)
    page.goto(PROD + '/?lang=en', wait_until='networkidle')  # back to English for the rest

    # ---- 5. Keyboard: FAQ accordion, nav, hero slider (preview has placeholder slides)
    # (IVF is the only speciality with drafted FAQs at the moment, so the accordion check runs there)
    page.goto(PROD + '/ivf-and-reproductive-medicine', wait_until='networkidle')
    page.focus('#faqButton0')
    page.keyboard.press('Enter')
    check('keyboard: Enter opens FAQ', page.eval_on_selector('#faqButton0', 'el => el.getAttribute("aria-expanded")') == 'true' and page.eval_on_selector('#faqPanel0', 'el => !el.hidden'))
    page.keyboard.press('ArrowDown')
    check('keyboard: ArrowDown moves to next FAQ', page.evaluate('document.activeElement.id') == 'faqButton1')
    page.goto(PROD + '/gynaecology', wait_until='networkidle')
    page.wait_for_timeout(1200)  # let the Google Translate bridge finish injecting its hidden elements
    page.keyboard.press('Tab')
    first = page.evaluate('document.activeElement.tagName + " " + (document.activeElement.textContent || "").trim().slice(0, 30)')
    check('keyboard: first Tab lands on a link in the header', first.startswith('A '), first)
    # Homepage "Ongoing Campaigns" (Round 21 design uniformity): the care slider became
    # a static, CMS-driven campaign section — only active campaigns render.
    page.goto(PROD + '/', wait_until='networkidle')
    page.wait_for_timeout(800)
    # Round 21: the hero film was replaced by the Woman Care / Child Care image slides (Bootstrap carousel)
    check('home: image hero (two slides, first active)', page.locator('#home-banner .banner-slide').count() == 2
          and page.locator('#home-banner .banner-slide.active').count() >= 1)
    check('home: H1 kept', page.locator('h1').first.inner_text().strip() == 'Woman and Child Care Centre in Raipur')
    check('campaigns: section with heading', page.locator('#campaigns h2').inner_text().strip() == 'Ongoing Campaigns')
    # Round 21 fix: both campaigns active again, auto-sliding in the Round 21 card design
    check('campaigns: two campaign slides in the carousel', page.locator('#campaigns .campaign').count() == 2)
    check('campaigns: Mother Care slide first, active', page.eval_on_selector('#campaignCarousel .carousel-item.active h3', 'h => h.textContent.trim()') == 'Care for Mothers, at Every Stage')
    check('campaigns: button label + URL (active slide)', page.eval_on_selector('#campaignCarousel .carousel-item.active a.btn', 'a => a.textContent.trim() + "|" + a.getAttribute("href")') == 'Explore Woman Care|/maternity-and-obstetrics')
    check('campaigns: text beside the image, never over it', page.evaluate("""() => { const s = document.querySelector('#campaignCarousel .carousel-item.active .campaign'); const m = s.querySelector('.campaign__media').getBoundingClientRect(); const b = s.querySelector('.campaign__body').getBoundingClientRect(); return b.right <= m.left + 1 || b.left >= m.right - 1; }"""))
    # Round 21 fix: pause/play removed -> prev, 2 dots, next
    check('campaigns: controls centred below the card (no pause button)', page.locator('#campaignCarousel .campaigns-controls button').count() == 4
          and page.locator('#campaignCarousel [data-camp-pause]').count() == 0)
    page.goto(PREV + '/', wait_until='networkidle')
    # Round 21 (Awards): the three real awards in preview too; no placeholder card or label anywhere
    check('preview: three award cards, no placeholders', page.locator('.awards-section .award-card').count() == 3
          and page.locator('.award-card--placeholder').count() == 0, page.locator('.awards-section .award-card').count())
    check('preview: no placeholder label on the homepage', page.locator('text=Placeholder – content to be provided').count() == 0
          and page.locator('text=to be provided').count() == 0)

    # Reduced motion: revealed content still visible
    rm = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
    rp = rm.new_page()
    rp.goto(PROD + '/', wait_until='networkidle')
    rp.wait_for_timeout(2000)
    check('reduced motion: reveal content visible', rp.eval_on_selector_all('.reveal', 'els => els.every(e => getComputedStyle(e).opacity === "1")'))
    rm.close()

    # ---- 5b. v4 speciality page (Round 17 layouts): section order, one booking form, FAQ JSON-LD, mobile cards
    page.goto(PROD + '/paediatrics-and-neonatology', wait_until='networkidle')
    pos = page.evaluate("""() => ['#specialityHero', '#overview', '#care', '#facility', '#book'].map(s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + window.scrollY) : -1; })""")
    check('v4 page: every section present (hero, overview, how we care, facility, booking band)', all(p >= 0 for p in pos), pos)
    check('v4 page: sections in the document order', pos == sorted(pos), pos)
    check('v4 page: one booking form, booking band links to it', page.locator('form[data-booking-form], .bk-form').count() == 1 and page.locator('a[data-booking-link]').count() >= 1)
    # FAQPage JSON-LD renders only where the department has drafted FAQs (IVF at the moment)
    page.goto(PROD + '/ivf-and-reproductive-medicine', wait_until='networkidle')
    check('v4 page: FAQPage JSON-LD present where FAQs exist', page.locator('script[type="application/ld+json"]').evaluate_all("els => els.some(e => e.textContent.includes('FAQPage'))"))
    m = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    mp = m.new_page()
    mp.goto(PROD + '/paediatrics-and-neonatology', wait_until='networkidle')
    check('v4 page: care cards single column on phones', mp.eval_on_selector_all('.v4-card', 'els => new Set(els.slice(0, 3).map(e => Math.round(e.getBoundingClientRect().left))).size === 1'))
    m.close()

    # ---- 5c. Doctor page: action bar "Book An Appointment" scrolls to the page form with doctor + department pre-selected
    page.goto(PROD + '/doctor/dr-veronica-yuel', wait_until='networkidle')
    check('doctor page: form pre-selects doctor + department', page.eval_on_selector('#consultant', 'el => el.value') == '1##Dr. Veronica Yuel' and page.eval_on_selector('#department', 'el => el.value').startswith('26##'))
    page.fill('#fname', 'Test Patient')
    page.fill('#mobile', '9000000014')
    page.click('#appointsubmitTriger')
    page.wait_for_selector('#booking-step-2', state='visible', timeout=10000)
    page.select_option('#department', value='24##Paediatrics & Neonatology')
    page.wait_for_timeout(1200)
    page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
    page.wait_for_timeout(400)
    page.click('#actionBar [data-booking-link]')
    page.wait_for_timeout(1500)
    check('doctor page: action bar restores the department', page.eval_on_selector('#department', 'el => el.value').startswith('26##'), page.eval_on_selector('#department', 'el => el.value'))
    check('doctor page: action bar restores the doctor', page.eval_on_selector('#consultant', 'el => el.value') == '1##Dr. Veronica Yuel', page.eval_on_selector('#consultant', 'el => el.value'))
    check('doctor page: form in view after the action bar click', page.evaluate("() => { const r = document.getElementById('book_sectio').getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight; }"))
    check('doctor page: no buttons in the banner', page.locator('.dr-hero__actions').count() == 0)
    check('doctor page: Doctor Overview rendered', page.locator('h2:has-text("Doctor Overview")').count() == 1 and page.locator('.dr-block').count() >= 1)

    # ---- 5d. Rainbow Bridge slider: production = Rainbow alone (no controls); preview = +2 placeholder slides
    page.goto(PROD + '/', wait_until='networkidle')
    check('rainbow: production shows Rainbow Bridge alone, no arrows or dots', page.locator('.rb-slide').count() == 1 and page.locator('.rb-slider__controls').count() == 0)
    # Round 21 fix: What's New now ends with the section token (it used to be
    # flush-bottom over a grey strip its cards overlapped), then the grey section's
    # own top padding: the gap is exactly those two, no more
    g = page.evaluate("""() => { const vm = document.querySelector('.blog_view_more').getBoundingClientRect().bottom; const fb = document.querySelector('.full-banner').getBoundingClientRect().top;
        const tok = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-section'));
        const pt = parseFloat(getComputedStyle(document.querySelector('.width-banner-sec')).paddingTop);
        return { gap: Math.round(fb - vm), expect: Math.round(tok + pt) }; }""")
    check('rainbow: gap above = section token + the grey section top padding (+/-2px)', abs(g['gap'] - g['expect']) <= 2, g)
    sub = page.evaluate("() => { const el = document.querySelector('.rb-subtitle'); const c = getComputedStyle(el).color; return c; }")
    check('rainbow: subtitle uses the brand orange tint (not blue on blue)', sub == 'rgb(255, 203, 11)', sub)
    page.goto(PREV + '/', wait_until='networkidle')
    page.wait_for_timeout(600)
    # ROUND-21 HIDDEN: Events & Outreach (restore by uncommenting) — the event slides
    # (and preview's placeholders) are hidden, so the slider is single-slide with no
    # controls; the multi-slide behaviour checks below come back with the events.
    # check('rainbow preview: 3 slides with 2 labelled placeholders', page.locator('.rb-slide').count() == 3 and page.locator('.rb-slide--placeholder').count() == 2 and page.locator('text=Upcoming event – details to be provided').count() == 2)
    # page.evaluate('document.querySelector(".width-banner-sec").scrollIntoView()')
    # page.click('[data-rb-slider] [data-slider-next]')
    # page.wait_for_timeout(500)
    # check('rainbow preview: next arrow moves to slide 2', page.eval_on_selector_all('.rb-slide', 'els => els.findIndex(e => e.classList.contains("is-active"))') == 1)
    # page.focus('[data-rb-slider] [data-slider-dot="1"]')
    # page.keyboard.press('ArrowRight')
    # page.wait_for_timeout(500)
    # check('rainbow preview: ArrowRight on a dot moves to slide 3', page.eval_on_selector_all('.rb-slide', 'els => els.findIndex(e => e.classList.contains("is-active"))') == 2)
    # page.evaluate(\"\"\"() => { const r = document.querySelector('[data-rb-slider]'); const o = { pointerType: 'touch', bubbles: true, pointerId: 2 }; r.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: 100, clientY: 300 }, o))); r.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: 300, clientY: 302 }, o))); }\"\"\")
    # page.wait_for_timeout(500)
    # check('rainbow preview: swipe right moves back to slide 2', page.eval_on_selector_all('.rb-slide', 'els => els.findIndex(e => e.classList.contains("is-active"))') == 1)
    # check('rainbow preview: inactive slides inert', page.eval_on_selector_all('.rb-slide', 'els => els.filter(e => !e.classList.contains("is-active")).every(e => e.inert)'))
    # rm2 = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
    # rp2 = rm2.new_page()
    # rp2.goto(PREV + '/', wait_until='networkidle')
    # rp2.wait_for_timeout(7500)
    # check('rainbow preview reduced motion: no autoplay', rp2.eval_on_selector_all('.rb-slide', 'els => els.findIndex(e => e.classList.contains("is-active"))') == 0)
    # rm2.close()
    # ROUND-21 HIDDEN: Events & Outreach — end
    check('rainbow preview: Rainbow Bridge alone (events hidden), no controls',
          page.locator('.rb-slide').count() == 1 and page.locator('.rb-slide--event, .rb-slide--placeholder').count() == 0
          and page.locator('[data-rb-slider] [data-slider-next]').count() == 0)

    # ---- 6. Preview mode: placeholders, robots, media placeholder, events placeholders
    # (the v4 layouts render the Facility & technology copy on every speciality page,
    # so the old empty-media placeholder / hidden-section pair no longer applies)
    page.goto(PREV + '/gynaecology', wait_until='networkidle')
    check('preview: facility section rendered', page.locator('#facility').count() == 1)
    page.goto(PREV + '/events', wait_until='networkidle')
    # Round 21: no placeholder events in preview either; the page shows its empty state
    check('preview: events page has no placeholders (empty state)', page.locator('.event-card--placeholder').count() == 0
          and page.locator('text=Placeholder – content to be provided').count() == 0 and page.locator('.empty-state').count() == 1)
    page.goto(PREV + '/robots.txt')
    check('preview: robots disallows all', 'Disallow: /' in page.inner_text('body'))
    page.goto(PROD + '/gynaecology', wait_until='networkidle')
    check('production: facility section rendered', page.locator('#facility').count() == 1)
    page.goto(PROD + '/', wait_until='networkidle')
    check('production: the three awards below Rainbow Bridge (no carousel controls), Rainbow Bridge full width',
          page.locator('.awards-section .award-card').count() == 3 and page.locator('.awards-section .owl-dots, .awards-section .owl-nav').count() == 0
          and page.locator('.awards-block').count() == 0)

    # ---- 7. Lazy doctor photos (v4 "Our doctors in Raipur" list) load once scrolled
    page.goto(PROD + '/gynaecology', wait_until='networkidle')
    page.evaluate('document.getElementById("doctors").scrollIntoView()')
    page.wait_for_timeout(1500)
    loaded = page.eval_on_selector_all('#doctors img', 'els => els.map(e => e.naturalWidth > 0)')
    check('doctor photos load when scrolled into view', bool(loaded) and all(loaded), loaded)

    # ---- 8. Nav fits: drawer below 1200, full nav at 1280 and 1440; logo clear space untouched
    for w, expect_drawer in [(1440, False), (1280, False), (1024, True), (768, True), (390, True)]:
        c = browser.new_context(viewport={'width': w, 'height': 900})
        pg = c.new_page()
        pg.goto(PROD + '/', wait_until='networkidle')
        drawer = pg.eval_on_selector('#mainHeader .menu-bar', 'el => getComputedStyle(el).display !== "none"')
        nav = pg.eval_on_selector('#mainHeader .navbar-nav', 'el => getComputedStyle(el).display !== "none"')
        check(f'nav at {w}: {"drawer" if expect_drawer else "full nav"}', drawer == expect_drawer and nav != expect_drawer, f'drawer={drawer} nav={nav}')
        if not expect_drawer:
            # nav items on one line, not overlapping the logo
            info = pg.evaluate("""() => { const logo = document.querySelector('#mainHeader .site-logo').getBoundingClientRect(); const links = [...document.querySelectorAll('#mainHeader .navbar-nav > li')].map(l => l.getBoundingClientRect()); const tops = new Set(links.map(l => Math.round(l.top))); return { oneLine: tops.size === 1, minLeft: Math.min(...links.map(l => l.left)), logoRight: logo.right, logoClear: logo.width * 0.1078 }; }""")
            check(f'nav at {w}: one line, clear of the logo', info['oneLine'] and info['minLeft'] > info['logoRight'] + info['logoClear'], info)
        c.close()

    # ---- 9. Spacing audit: adjacent sections never touch (sum of bottom + top padding/margins
    # >= 36px — the v4 speciality layouts' phone rhythm is 36px, speciality-v4.css @767px)
    for w in [1440, 1024, 768, 390]:
        c = browser.new_context(viewport={'width': w, 'height': 900})
        pg = c.new_page()
        for path in ['/', '/gynaecology', '/book-an-appointment', '/doctor/dr-veronica-yuel', '/about', '/events', '/contact', '/specialities']:
            pg.goto(PROD + path, wait_until='networkidle')
            tight = pg.evaluate("""() => {
                const secs = [...document.querySelectorAll('body > section, main > section, body > main > section, .bk-page-section, .cta-band, .bk-bar')].filter(s => s.offsetHeight > 0);
                const out = [];
                for (let i = 0; i < secs.length - 1; i++) {
                    const a = secs[i], b = secs[i + 1];
                    const ca = getComputedStyle(a), cb = getComputedStyle(b);
                    const gap = parseFloat(ca.paddingBottom) + parseFloat(ca.marginBottom) + parseFloat(cb.paddingTop) + parseFloat(cb.marginTop) + (b.getBoundingClientRect().top - a.getBoundingClientRect().bottom);
                    // Round 21 fix: on phones the campaigns open right under the full-bleed hero
                    // image with only the heading's own top padding (target 24-32px, asserted below)
                    if (a.id === 'home-banner' && b.id === 'campaigns' && innerWidth < 768) { if (gap < 24 || gap > 32) out.push('home-banner -> campaigns = ' + Math.round(gap) + 'px (phone target 24-32)'); continue; }
                    if (gap < 36) out.push((a.id || a.className.split(' ')[0]) + ' -> ' + (b.id || b.className.split(' ')[0]) + ' = ' + Math.round(gap) + 'px');
                }
                return out;
            }""")
            check(f'spacing {w} {path}: no adjacent sections closer than 36px', len(tight) == 0, tight)
        c.close()

    # ---- 10. Console errors on the Part K pages at 1440 and 390
    for w in [1440, 390]:
        c = browser.new_context(viewport={'width': w, 'height': 900})
        pg = c.new_page()
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        for path in ['/', '/book-an-appointment', '/specialities', '/gynaecology', '/paediatrics-and-neonatology', '/maternity-and-obstetrics', '/ivf-and-reproductive-medicine', '/doctor/dr-veronica-yuel', '/about', '/events', '/search?q=gynacology', '/contact', '/find-a-doctor', '/blog', '/faq']:
            pg.goto(PROD + path, wait_until='networkidle')
            pg.wait_for_timeout(300)
        real = [e for e in errs if 'translate.google' not in e and 'googleapis' not in e]
        check(f'no console errors at {w}', len(real) == 0, real[:5])
        c.close()

    ctx.close()
    browser.close()

print(f"\nBROWSER CHECKS: {'all passed' if not fails else str(fails) + ' failed'}")
sys.exit(1 if fails else 0)
