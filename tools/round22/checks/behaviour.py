"""Round 22 behaviour check for the Gynaecology page: chips, tabs, accordion, keyboard, form."""
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1]
ok = fail = 0


def check(name, cond, extra=''):
    global ok, fail
    if cond:
        ok += 1
        print('  PASS  ' + name)
    else:
        fail += 1
        print('  FAIL  ' + name + ('   ' + str(extra) if extra else ''))


with sync_playwright() as pw:
    b = pw.chromium.launch()
    pg = b.new_context(viewport={'width': 1440, 'height': 1000}).new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until='networkidle', timeout=90000)
    pg.wait_for_timeout(600)

    print('--- filter chips ---')
    check('two filter chips', pg.locator('[data-rd-chip]').count() == 2)
    check('"All conditions" starts pressed', pg.get_attribute('[data-rd-chip="all"]', 'aria-pressed') == 'true')
    check('caption hidden while unfiltered', pg.locator('[data-rd-filter-note]').is_hidden())

    pg.click('[data-rd-chip="lap"]')
    pg.wait_for_timeout(500)
    check('lap chip pressed after click', pg.get_attribute('[data-rd-chip="lap"]', 'aria-pressed') == 'true')
    check('all chip released', pg.get_attribute('[data-rd-chip="all"]', 'aria-pressed') == 'false')
    check('caption shown while filtered', pg.locator('[data-rd-filter-note]').is_visible())
    check('4 cards highlighted', pg.locator('.rd-cond--hl').count() == 4, pg.locator('.rd-cond--hl').count())
    check('6 cards dimmed', pg.locator('.rd-cond--dim').count() == 6, pg.locator('.rd-cond--dim').count())
    check('all 10 cards still present (grid never reflows)', pg.locator('.rd-cond').count() == 10)
    hl = pg.eval_on_selector_all('.rd-cond--hl', "els => els.map(e => e.querySelector('.rd-ltag') !== null)")
    check('every highlighted card carries the Laparoscopy tag', all(hl) and len(hl) == 4, hl)

    pg.click('[data-rd-chip="all"]')
    pg.wait_for_timeout(400)
    check('filter clears', pg.locator('.rd-cond--dim').count() == 0 and pg.locator('[data-rd-filter-note]').is_hidden())

    print('--- tab panels ---')
    check('"To find a cause" selected first', pg.get_attribute('#rd-tab-dx', 'aria-selected') == 'true')
    check('dx panel visible, tx hidden', pg.locator('#rd-panel-dx').is_visible() and pg.locator('#rd-panel-tx').is_hidden())
    pg.click('#rd-tab-tx')
    pg.wait_for_timeout(400)
    check('tx selected after click', pg.get_attribute('#rd-tab-tx', 'aria-selected') == 'true')
    check('tx panel visible, dx hidden', pg.locator('#rd-panel-tx').is_visible() and pg.locator('#rd-panel-dx').is_hidden())
    check('"Operative" heading shown', 'Operative' in pg.inner_text('#rd-panel-tx'))
    pg.focus('#rd-tab-tx')
    pg.keyboard.press('ArrowLeft')
    pg.wait_for_timeout(300)
    check('ArrowLeft selects the previous tab', pg.get_attribute('#rd-tab-dx', 'aria-selected') == 'true')
    check('focus follows the arrow key', pg.evaluate("() => document.activeElement.id") == 'rd-tab-dx')
    pg.keyboard.press('End')
    pg.wait_for_timeout(300)
    check('End selects the last tab', pg.get_attribute('#rd-tab-tx', 'aria-selected') == 'true')
    check('exactly one tab selected', pg.locator('[role=tab][aria-selected="true"]').count() == 1)
    check('exactly one panel visible', pg.locator('[role=tabpanel]:not([hidden])').count() == 1)

    print('--- when-to-see accordion ---')
    check('four rows', pg.locator('.rd-sg-item').count() == 4, pg.locator('.rd-sg-item').count())
    check('first row open', pg.get_attribute('.rd-sg-item:nth-child(1) .rd-sg-btn', 'aria-expanded') == 'true')
    check('its CTA visible', pg.locator('.rd-sg-item:nth-child(1) .rd-sg-more').is_visible())
    check('other CTAs hidden', pg.locator('.rd-sg-item:nth-child(2) .rd-sg-more').is_hidden())
    pg.click('.rd-sg-item:nth-child(3) .rd-sg-btn')
    pg.wait_for_timeout(400)
    check('clicking row 3 opens it', pg.get_attribute('.rd-sg-item:nth-child(3) .rd-sg-btn', 'aria-expanded') == 'true')
    check('row 1 closes (one open at a time)', pg.get_attribute('.rd-sg-item:nth-child(1) .rd-sg-btn', 'aria-expanded') == 'false')
    check('only one CTA visible', pg.locator('.rd-sg-more:not([hidden])').count() == 1)
    pg.click('.rd-sg-item:nth-child(3) .rd-sg-btn')
    pg.wait_for_timeout(400)
    check('clicking the open row closes it', pg.get_attribute('.rd-sg-item:nth-child(3) .rd-sg-btn', 'aria-expanded') == 'false')
    check('no row open now', pg.locator('.rd-sg-item[data-rd-open="true"]').count() == 0)

    print('--- FAQ (native details, needs no JavaScript) ---')
    check('7 FAQ items', pg.locator('.rd-faq details').count() == 7, pg.locator('.rd-faq details').count())
    check('first FAQ open', pg.eval_on_selector('.rd-faq details', 'e => e.open'))
    pg.click('.rd-faq details:nth-of-type(2) summary')
    pg.wait_for_timeout(300)
    check('second FAQ opens on click', pg.eval_on_selector('.rd-faq details:nth-of-type(2)', 'e => e.open'))

    print('--- the booking form is the site\'s own, backend intact ---')
    check('CSRF token present in step 1', (pg.get_attribute('#book-appointment-form-step-1 input[name=csrf_token]', 'value') or '') != '')
    check('CSRF token present in step 2', (pg.get_attribute('#book-appointment-form-step-2 input[name=csrf_token]', 'value') or '') != '')
    check('field names unchanged (fname, mobile)', pg.locator('#fname').count() == 1 and pg.locator('#mobile').count() == 1)
    check('hlink carries the page path', pg.get_attribute('#book-appointment-form-step-1 input[name=hlink]', 'value') == '/gynaecology')
    check('step 2 keeps department, consultant, preffered_date',
          all(pg.locator('#' + i).count() == 1 for i in ('department', 'consultant', 'preffered_date')))
    check('mobile validation kept (10 digits)', pg.get_attribute('#mobile', 'pattern') == '[0-9]{10}')
    check('step indicator 1 active', 'active' in (pg.get_attribute('#step-indicator-1', 'class') or ''))
    check('Next and Submit buttons present',
          pg.locator('#appointsubmitTriger').count() == 1 and pg.locator('#appointsubmitTriger_2').count() == 1)
    check('speciality pre-selected to Gynaecology',
          'Gynaecology' in (pg.eval_on_selector('#department', 'e => e.selectedOptions[0] ? e.selectedOptions[0].text : ""') or ''))

    print('--- general ---')
    check('one H1 only', pg.locator('h1').count() == 1, pg.locator('h1').count())
    check('H1 text is "Gynaecology"', pg.inner_text('h1').strip() == 'Gynaecology')
    check('no JavaScript errors', not errs, errs)
    b.close()

print('\n%d passed, %d failed' % (ok, fail))
sys.exit(1 if fail else 0)
