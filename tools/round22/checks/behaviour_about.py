"""Round 22 behaviour: About Us.

About has one interaction of its own, the For Women / For Children segmented control. It is a
tablist, so it must behave like one: arrow keys move the selection, only the selected panel is in
the accessibility tree, and the count beside it follows the tab (data-rd-also).

The page carries no booking form, so check_booking_form does not apply here.

    python tools/round22/checks/behaviour_about.py [base-url]
"""
import sys
from _common import page, check_basics

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'

with page(BASE + '/about') as (pg, check, errs):
    # The design breaks the H1 over three lines with <br>, so the text carries those breaks.
    check_basics(pg, check, 'Khaas Care,\nSabse Khaas\nKe Liye', errs)

    tabs = pg.query_selector_all('.rd-seg button[role="tab"]')
    check('two tabs in one tablist', len(tabs) == 2)
    check('the tablist is labelled', bool(pg.get_attribute('.rd-seg', 'aria-label')))

    def state():
        return pg.evaluate("""() => {
            const t = [...document.querySelectorAll('.rd-seg button[role=tab]')];
            return t.map(b => ({
                sel: b.getAttribute('aria-selected'),
                tabindex: b.tabIndex,
                panelHidden: document.getElementById(b.getAttribute('aria-controls')).hidden,
                countHidden: document.getElementById(b.getAttribute('data-rd-also')).hidden,
                focused: b === document.activeElement
            }));
        }""")

    s = state()
    check('on load the first tab is selected and the second panel hidden',
          s[0]['sel'] == 'true' and not s[0]['panelHidden'] and s[1]['sel'] == 'false' and s[1]['panelHidden'])
    check('on load the second count is hidden with its panel',
          not s[0]['countHidden'] and s[1]['countHidden'])
    check('only the selected tab is in the tab order', s[0]['tabindex'] == 0 and s[1]['tabindex'] == -1)

    tabs[1].click()
    s = state()
    check('clicking For Children selects it and shows its panel',
          s[1]['sel'] == 'true' and not s[1]['panelHidden'] and s[0]['sel'] == 'false' and s[0]['panelHidden'])
    check('its count comes with it', not s[1]['countHidden'] and s[0]['countHidden'])
    check('the tab order follows the selection', s[1]['tabindex'] == 0 and s[0]['tabindex'] == -1)
    check('six items show for children',
          len(pg.query_selector_all('#ab-panel-children li')) == 6)

    pg.focus('.rd-seg button[aria-selected="true"]')
    pg.keyboard.press('ArrowLeft')
    s = state()
    check('ArrowLeft moves the selection back and takes the focus with it',
          s[0]['sel'] == 'true' and s[0]['focused'])
    pg.keyboard.press('End')
    s = state()
    check('End selects the last tab', s[1]['sel'] == 'true' and s[1]['focused'])
    pg.keyboard.press('Home')
    s = state()
    check('Home selects the first tab', s[0]['sel'] == 'true' and s[0]['focused'])
    check('eight items show for women',
          len(pg.query_selector_all('#ab-panel-women li')) == 8)

    # the journey and the closing band
    check('three journey stops, the last one marked',
          len(pg.query_selector_all('.rd-stop')) == 3
          and pg.query_selector_all('.rd-stop')[2].get_attribute('class').find('rd-stop--now') >= 0)
    check('eight facility tiles', len(pg.query_selector_all('.rd-tile')) == 8)
    check('the closing number dials the hospital',
          pg.get_attribute('.rd-cta-tel', 'href') == 'tel:+917716515000')
    check('both booking buttons keep the site booking hook',
          len(pg.query_selector_all('.rd-btn[data-booking-link]')) == 2)
