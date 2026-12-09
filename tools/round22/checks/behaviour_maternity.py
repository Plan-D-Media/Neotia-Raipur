"""Round 22 behaviour check for Maternity & Obstetrics: chips, care journey, accordion, form."""
import sys
from _common import page, check_booking_form, check_basics

URL = sys.argv[1]

with page(URL) as (pg, check, errs):
    print('--- service filter chips ---')
    check('four filter chips', pg.locator('[data-rd-chip]').count() == 4, pg.locator('[data-rd-chip]').count())
    check('"All services" starts pressed', pg.get_attribute('[data-rd-chip="all"]', 'aria-pressed') == 'true')
    check('nothing highlighted or dimmed while unfiltered',
          pg.locator('.rd-cond--hl').count() == 0 and pg.locator('.rd-cond--dim').count() == 0)
    check('eight service cards', pg.locator('.rd-cond').count() == 8, pg.locator('.rd-cond').count())

    for chip, hits in (('preg', 4), ('del', 2), ('after', 2)):
        pg.click('[data-rd-chip="%s"]' % chip)
        pg.wait_for_timeout(450)
        check('%s chip pressed' % chip, pg.get_attribute('[data-rd-chip="%s"]' % chip, 'aria-pressed') == 'true')
        check('only that chip is pressed', pg.locator('[data-rd-chip][aria-pressed="true"]').count() == 1)
        check('%s highlights %d card(s)' % (chip, hits), pg.locator('.rd-cond--hl').count() == hits,
              pg.locator('.rd-cond--hl').count())
        check('%s dims the other %d' % (chip, 8 - hits), pg.locator('.rd-cond--dim').count() == 8 - hits,
              pg.locator('.rd-cond--dim').count())
        check('all eight cards still present (grid never reflows)', pg.locator('.rd-cond').count() == 8)

    pg.click('[data-rd-chip="all"]')
    pg.wait_for_timeout(400)
    check('filter clears', pg.locator('.rd-cond--dim').count() == 0 and pg.locator('.rd-cond--hl').count() == 0)

    print('--- care journey (vertical tablist) ---')
    STAGES = ['j0', 'j1', 'j2', 'j3', 'j4']
    check('five stage tabs', pg.locator('.rd-care-tab').count() == 5, pg.locator('.rd-care-tab').count())
    check('stage numbers 01-05 in order',
          pg.eval_on_selector_all('.rd-care-n', 'els => els.map(e => e.textContent.trim())')
          == ['01', '02', '03', '04', '05'])
    check('first stage selected', pg.get_attribute('#rd-tab-j0', 'aria-selected') == 'true')
    check('its panel visible, the rest hidden',
          pg.locator('#rd-panel-j0').is_visible()
          and all(pg.locator('#rd-panel-' + s).is_hidden() for s in STAGES[1:]))

    pg.click('#rd-tab-j1')
    pg.wait_for_timeout(400)
    check('clicking stage 2 selects it', pg.get_attribute('#rd-tab-j1', 'aria-selected') == 'true')
    check('its panel shows the high-risk list', pg.locator('#rd-panel-j1 .rd-risk li').count() == 5,
          pg.locator('#rd-panel-j1 .rd-risk li').count())
    pg.click('#rd-tab-j2')
    pg.wait_for_timeout(400)
    check('stage 3 carries the PC&PNDT notice',
          'PC&PNDT' in pg.inner_text('#rd-panel-j2 .rd-notice'))

    pg.focus('#rd-tab-j2')
    pg.keyboard.press('ArrowDown')
    pg.wait_for_timeout(300)
    check('ArrowDown moves to the next stage (vertical list)',
          pg.get_attribute('#rd-tab-j3', 'aria-selected') == 'true')
    check('focus follows the arrow key', pg.evaluate('() => document.activeElement.id') == 'rd-tab-j3')
    pg.keyboard.press('ArrowUp')
    pg.wait_for_timeout(300)
    check('ArrowUp moves back', pg.get_attribute('#rd-tab-j2', 'aria-selected') == 'true')
    pg.keyboard.press('Home')
    pg.wait_for_timeout(300)
    check('Home selects the first stage', pg.get_attribute('#rd-tab-j0', 'aria-selected') == 'true')
    pg.keyboard.press('End')
    pg.wait_for_timeout(300)
    check('End selects the last stage', pg.get_attribute('#rd-tab-j4', 'aria-selected') == 'true')
    check('exactly one tab selected', pg.locator('[role=tab][aria-selected="true"]').count() == 1)
    check('exactly one panel visible', pg.locator('[role=tabpanel]:not([hidden])').count() == 1)

    print('--- painless delivery ---')
    check('five benefit rows', pg.locator('.rd-ben li').count() == 5, pg.locator('.rd-ben li').count())
    check('four facility rows', pg.locator('.rd-fac').count() == 4, pg.locator('.rd-fac').count())

    print('--- when-to-come accordion ---')
    check('four rows', pg.locator('.rd-sg-item').count() == 4, pg.locator('.rd-sg-item').count())
    check('first row open', pg.get_attribute('.rd-sg-item:nth-child(1) .rd-sg-btn', 'aria-expanded') == 'true')
    cta = pg.locator('.rd-sg-item:nth-child(1) .rd-sg-more a')
    check('its CTA visible', cta.is_visible())
    check('CTA dials the hospital number',
          (cta.get_attribute('href') or '') == 'tel:+917716515000', cta.get_attribute('href'))
    check('CTA keeps the design wording',
          cta.inner_text().strip() == 'Call Emergency 0771 6515000', cta.inner_text().strip())
    pg.click('.rd-sg-item:nth-child(3) .rd-sg-btn')
    pg.wait_for_timeout(400)
    check('clicking row 3 opens it', pg.get_attribute('.rd-sg-item:nth-child(3) .rd-sg-btn', 'aria-expanded') == 'true')
    check('row 1 closes (one open at a time)',
          pg.get_attribute('.rd-sg-item:nth-child(1) .rd-sg-btn', 'aria-expanded') == 'false')
    check('only one CTA visible', pg.locator('.rd-sg-more:not([hidden])').count() == 1)
    pg.click('.rd-sg-item:nth-child(3) .rd-sg-btn')
    pg.wait_for_timeout(400)
    check('clicking the open row closes it',
          pg.get_attribute('.rd-sg-item:nth-child(3) .rd-sg-btn', 'aria-expanded') == 'false')

    print('--- FAQ (native details, needs no JavaScript) ---')
    check('6 FAQ items', pg.locator('.rd-faq details').count() == 6, pg.locator('.rd-faq details').count())
    check('first FAQ open', pg.eval_on_selector('.rd-faq details', 'e => e.open'))
    pg.click('.rd-faq details:nth-of-type(2) summary')
    pg.wait_for_timeout(300)
    check('second FAQ opens on click', pg.eval_on_selector('.rd-faq details:nth-of-type(2)', 'e => e.open'))

    check_booking_form(pg, check, 'maternity-and-obstetrics', 'Maternity')
    check_basics(pg, check, 'Maternity & Obstetrics', errs)
