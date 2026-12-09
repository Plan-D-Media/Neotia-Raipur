"""
Shared scaffolding for the Round 22 per-page behaviour checks.

Each page has its own interactions, so each page has its own behaviour script; what every one of
them repeats is the pass/fail tally, the browser setup, and the two blocks that must hold on every
rebuilt page: the booking form still being the site's own, and the page basics. Those live here.

tools/round22/checks/behaviour.py (Gynaecology) predates this module and still carries its own
copies; the later pages use these helpers.
"""
import sys
from contextlib import contextmanager
from playwright.sync_api import sync_playwright


class Tally:
    def __init__(self):
        self.ok = 0
        self.fail = 0

    def __call__(self, name, cond, extra=''):
        if cond:
            self.ok += 1
            print('  PASS  ' + name)
        else:
            self.fail += 1
            print('  FAIL  ' + name + ('   ' + str(extra) if extra else ''))


@contextmanager
def page(url, width=1440, height=1000):
    """Open `url` in a fresh Chromium page and yield (page, check, js_errors)."""
    check = Tally()
    errs = []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_context(viewport={'width': width, 'height': height}).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url, wait_until='networkidle', timeout=90000)
        pg.wait_for_timeout(600)
        try:
            yield pg, check, errs
        finally:
            b.close()
    print('\n%d passed, %d failed' % (check.ok, check.fail))
    sys.exit(1 if check.fail else 0)


def check_booking_form(pg, check, slug, speciality):
    """The form on the page is partials/booking-form.ejs with its backend untouched."""
    print("--- the booking form is the site's own, backend intact ---")
    check('CSRF token present in step 1',
          (pg.get_attribute('#book-appointment-form-step-1 input[name=csrf_token]', 'value') or '') != '')
    check('CSRF token present in step 2',
          (pg.get_attribute('#book-appointment-form-step-2 input[name=csrf_token]', 'value') or '') != '')
    check('field names unchanged (fname, mobile)',
          pg.locator('#fname').count() == 1 and pg.locator('#mobile').count() == 1)
    check('hlink carries the page path',
          pg.get_attribute('#book-appointment-form-step-1 input[name=hlink]', 'value') == '/' + slug)
    check('step 2 keeps department, consultant, preffered_date',
          all(pg.locator('#' + i).count() == 1 for i in ('department', 'consultant', 'preffered_date')))
    check('mobile validation kept (10 digits)', pg.get_attribute('#mobile', 'pattern') == '[0-9]{10}')
    check('step indicator 1 active', 'active' in (pg.get_attribute('#step-indicator-1', 'class') or ''))
    check('Next and Submit buttons present',
          pg.locator('#appointsubmitTriger').count() == 1 and pg.locator('#appointsubmitTriger_2').count() == 1)
    check('speciality pre-selected to ' + speciality,
          speciality in (pg.eval_on_selector(
              '#department', 'e => e.selectedOptions[0] ? e.selectedOptions[0].text : ""') or ''))


def check_basics(pg, check, h1, errs):
    print('--- general ---')
    check('one H1 only', pg.locator('h1').count() == 1, pg.locator('h1').count())
    check('H1 text is "%s"' % h1, pg.inner_text('h1').strip() == h1)
    check('no JavaScript errors', not errs, errs)
