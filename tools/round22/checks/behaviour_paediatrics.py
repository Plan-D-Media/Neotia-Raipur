"""Round 22 behaviour check for Paediatrics & Neonatology: chips, NICU tabs, ward, accordion, form."""
import sys
from _common import page, check_booking_form, check_basics

URL = sys.argv[1]

with page(URL) as (pg, check, errs):
    print('--- service filter chips (a card may be in two categories) ---')
    check('three filter chips', pg.locator('[data-rd-chip]').count() == 3, pg.locator('[data-rd-chip]').count())
    check('"All services" starts pressed', pg.get_attribute('[data-rd-chip="all"]', 'aria-pressed') == 'true')
    check('seven service cards', pg.locator('.rd-cond').count() == 7, pg.locator('.rd-cond').count())
    check('nothing highlighted or dimmed while unfiltered',
          pg.locator('.rd-cond--hl').count() == 0 and pg.locator('.rd-cond--dim').count() == 0)

    # Newborns: cards 1, 2, 3, 5, 7.  Children: cards 3, 4, 5, 6, 7.
    for chip, hits in (('nb', 5), ('ch', 5)):
        pg.click('[data-rd-chip="%s"]' % chip)
        pg.wait_for_timeout(450)
        check('%s chip pressed, and only it' % chip,
              pg.get_attribute('[data-rd-chip="%s"]' % chip, 'aria-pressed') == 'true'
              and pg.locator('[data-rd-chip][aria-pressed="true"]').count() == 1)
        check('%s highlights %d cards' % (chip, hits), pg.locator('.rd-cond--hl').count() == hits,
              pg.locator('.rd-cond--hl').count())
        check('%s dims the other %d' % (chip, 7 - hits), pg.locator('.rd-cond--dim').count() == 7 - hits,
              pg.locator('.rd-cond--dim').count())
        check('all seven cards still present', pg.locator('.rd-cond').count() == 7)

    # the three cards in both categories must be highlighted by either chip
    pg.click('[data-rd-chip="nb"]')
    pg.wait_for_timeout(350)
    nb = pg.eval_on_selector_all('.rd-cond--hl .rd-cond-t', 'els => els.map(e => e.textContent.trim())')
    pg.click('[data-rd-chip="ch"]')
    pg.wait_for_timeout(350)
    ch = pg.eval_on_selector_all('.rd-cond--hl .rd-cond-t', 'els => els.map(e => e.textContent.trim())')
    both = sorted(set(nb) & set(ch))
    check('the 3 both-age cards are highlighted by either chip', len(both) == 3, both)
    check('"Vaccination and growth monitoring" is one of them',
          any('Vaccination and growth monitoring' == x for x in both), both)

    pg.click('[data-rd-chip="all"]')
    pg.wait_for_timeout(400)
    check('filter clears', pg.locator('.rd-cond--dim').count() == 0 and pg.locator('.rd-cond--hl').count() == 0)
    check('the vaccination note is shown below the grid', pg.locator('.rd-vac').is_visible())

    print('--- NICU and SCBU ---')
    check('the Level III box lists 4 levels of care', pg.locator('.rd-lvl li').count() == 4,
          pg.locator('.rd-lvl li').count())
    check('levels in the design order',
          pg.eval_on_selector_all('.rd-lvl li', 'els => els.map(e => e.textContent.trim())')
          == ['Intensive', 'Intermediate', 'Isolation', 'Continuing Care'])
    TABS = ['n0', 'n1', 'n2', 'n3']
    check('four NICU tabs', pg.locator('.rd-ntab').count() == 4, pg.locator('.rd-ntab').count())
    check('tab labels match the design',
          pg.eval_on_selector_all('.rd-ntab', 'els => els.map(e => e.textContent.trim())')
          == ['Admissions', 'Equipment', 'Treatments', 'Team & support'])
    check('Admissions selected first', pg.get_attribute('#rd-tab-n0', 'aria-selected') == 'true')
    check('its panel visible, the rest hidden',
          pg.locator('#rd-panel-n0').is_visible()
          and all(pg.locator('#rd-panel-' + t).is_hidden() for t in TABS[1:]))
    check('Admissions lists 9 reasons', pg.locator('#rd-panel-n0 .rd-risk li').count() == 9,
          pg.locator('#rd-panel-n0 .rd-risk li').count())
    pg.click('#rd-tab-n1')
    pg.wait_for_timeout(400)
    check('Equipment selected on click', pg.get_attribute('#rd-tab-n1', 'aria-selected') == 'true')
    check('Equipment lists 9 items', pg.locator('#rd-panel-n1 .rd-risk li').count() == 9,
          pg.locator('#rd-panel-n1 .rd-risk li').count())
    pg.click('#rd-tab-n2')
    pg.wait_for_timeout(400)
    check('Treatments shows 3 icon rows', pg.locator('#rd-panel-n2 .rd-tx').count() == 3,
          pg.locator('#rd-panel-n2 .rd-tx').count())
    pg.click('#rd-tab-n3')
    pg.wait_for_timeout(400)
    check('Team & support shows 3 icon rows', pg.locator('#rd-panel-n3 .rd-tx').count() == 3,
          pg.locator('#rd-panel-n3 .rd-tx').count())
    check('it names the Neonatal Transport Programme',
          'Neonatal Transport Programme' in pg.inner_text('#rd-panel-n3'))
    pg.focus('#rd-tab-n3')
    pg.keyboard.press('ArrowRight')
    pg.wait_for_timeout(300)
    check('ArrowRight wraps to the first tab', pg.get_attribute('#rd-tab-n0', 'aria-selected') == 'true')
    check('focus follows the arrow key', pg.evaluate('() => document.activeElement.id') == 'rd-tab-n0')
    pg.keyboard.press('End')
    pg.wait_for_timeout(300)
    check('End selects the last tab', pg.get_attribute('#rd-tab-n3', 'aria-selected') == 'true')
    check('exactly one tab selected', pg.locator('[role=tab][aria-selected="true"]').count() == 1)
    check('exactly one panel visible', pg.locator('[role=tabpanel]:not([hidden])').count() == 1)

    print('--- child-friendly ward ---')
    check('three ward rows', pg.locator('.rd-wrow').count() == 3, pg.locator('.rd-wrow').count())
    check('ward rows in the design order',
          pg.eval_on_selector_all('.rd-wrow-t', 'els => els.map(e => e.textContent.trim())')
          == ['Colourful interiors', 'A library', 'Creative activities such as painting'])
    check('the closing note sits at the bottom of the column', pg.locator('.rd-ward-note').is_visible())

    print('--- when-to-see accordion ---')
    check('five rows', pg.locator('.rd-sg-item').count() == 5, pg.locator('.rd-sg-item').count())
    check('first row open', pg.get_attribute('.rd-sg-item:nth-child(1) .rd-sg-btn', 'aria-expanded') == 'true')
    cta = pg.locator('.rd-sg-item:nth-child(1) .rd-sg-more a')
    check('CTA dials the hospital number',
          (cta.get_attribute('href') or '') == 'tel:+917716515000', cta.get_attribute('href'))
    check('CTA keeps the design wording',
          cta.inner_text().strip() == 'Call Emergency 0771 6515000', cta.inner_text().strip())
    pg.click('.rd-sg-item:nth-child(4) .rd-sg-btn')
    pg.wait_for_timeout(400)
    check('clicking row 4 opens it', pg.get_attribute('.rd-sg-item:nth-child(4) .rd-sg-btn', 'aria-expanded') == 'true')
    check('row 1 closes (one open at a time)',
          pg.get_attribute('.rd-sg-item:nth-child(1) .rd-sg-btn', 'aria-expanded') == 'false')
    check('only one CTA visible', pg.locator('.rd-sg-more:not([hidden])').count() == 1)
    pg.click('.rd-sg-item:nth-child(4) .rd-sg-btn')
    pg.wait_for_timeout(400)
    check('clicking the open row closes it',
          pg.get_attribute('.rd-sg-item:nth-child(4) .rd-sg-btn', 'aria-expanded') == 'false')

    print('--- FAQ (native details, needs no JavaScript) ---')
    check('6 FAQ items', pg.locator('.rd-faq details').count() == 6, pg.locator('.rd-faq details').count())
    check('first FAQ open', pg.eval_on_selector('.rd-faq details', 'e => e.open'))
    pg.click('.rd-faq details:nth-of-type(2) summary')
    pg.wait_for_timeout(300)
    check('second FAQ opens on click', pg.eval_on_selector('.rd-faq details:nth-of-type(2)', 'e => e.open'))

    check_booking_form(pg, check, 'paediatrics-and-neonatology', 'Paediatrics')
    check_basics(pg, check, 'Paediatrics & Neonatology', errs)
