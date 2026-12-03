"""Round 8 browser checks for the four rebuilt speciality pages.

    python tools/round8/checks.py [base]        (default http://localhost:3000)

Checks, per page:
  - no console errors and no failed requests
  - every "On this page" link scrolls to its own section, clear of the sticky header
  - every FAQ opens and closes, by mouse and by keyboard (Enter on the button)
  - the booking band: labelled fields, the consent box is not pre-ticked
  - AA contrast (>= 4.5:1, or >= 3:1 for large text) for every text node in the new sections
  - every internal link resolves (no 404s)
  - screenshots at 1440, 768 and 390 into reports/round-8/

Needs a server on :3000 and Playwright (pip install playwright && playwright install chromium).
"""
import os
import re
import sys
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SHOTS = os.path.join(ROOT, 'reports', 'round-8')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
SLUGS = ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology', 'ivf-and-reproductive-medicine']
WIDTHS = [1440, 768, 390]

failures = []
passes = 0


def check(label, ok, detail=''):
    global passes
    if ok:
        passes += 1
    else:
        failures.append(f'{label} -> {detail}')
    print(f'[{"PASS" if ok else "FAIL"}] {label}' + ('' if ok else f' -> {detail}'))


CONTRAST_JS = """
() => {
  const srgb = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
  const parse = s => (s.match(/[\\d.]+/g) || []).slice(0, 4).map(Number);
  const opaqueBg = el => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c.length >= 3 && (c[3] === undefined || c[3] >= 0.95)) return c.slice(0, 3);
    }
    return [255, 255, 255];
  };
  const blend = (fg, a, bg) => fg.map((v, i) => v * a + bg[i] * (1 - a));
  const out = [];
  const scope = document.querySelectorAll('[class*="v4-"]');
  scope.forEach(el => {
    const text = Array.from(el.childNodes).filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    if (!text) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const fg = parse(cs.color);
    const bg = opaqueBg(el);
    const a = fg[3] === undefined ? 1 : fg[3];
    const f = lum(blend(fg.slice(0, 3), a, bg)), b = lum(bg);
    const ratio = (Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    out.push({ text: text.slice(0, 60), ratio: Math.round(ratio * 100) / 100, need: large ? 3 : 4.5, cls: el.className });
  });
  return out;
}
"""


def run_page(pw, slug):
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1440, 'height': 1000})
    page = ctx.new_page()
    errors, failed = [], []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda r: failed.append(f'{r.url} {r.failure}'))
    page.goto(f'{BASE}/{slug}', wait_until='networkidle')
    page.wait_for_timeout(900)

    check(f'/{slug} no console errors', not errors, '; '.join(errors[:3]))
    real_failed = [f for f in failed if 'favicon' not in f]
    check(f'/{slug} no failed requests', not real_failed, '; '.join(real_failed[:3]))

    # --- jump links
    links = page.eval_on_selector_all('.v4-jump__link', 'els => els.map(e => e.getAttribute("href"))')
    if links:
        bad = []
        for href in links:
            target = page.query_selector(href)
            if not target:
                bad.append(f'{href} has no target')
                continue
            page.evaluate('window.scrollTo(0, 0)')
            page.click(f'.v4-jump__link[href="{href}"]')
            page.wait_for_timeout(700)
            box = target.bounding_box()
            # the heading must be visible and clear of the sticky header
            top = page.evaluate('() => { const h = document.getElementById("mainHeader"); return h ? h.getBoundingClientRect().bottom : 0; }')
            # the heading must sit below the sticky header, and near the top of the viewport
            if box is None or box['y'] < top - 2 or box['y'] > 320:
                bad.append(f'{href} landed at y={None if box is None else round(box["y"])} (header bottom {round(top)})')
        check(f'/{slug} {len(links)} jump link(s) scroll to their section clear of the header', not bad, '; '.join(bad[:3]))
    else:
        check(f'/{slug} no jump-link row (fewer than 3 sections)', True)

    # --- FAQs
    buttons = page.query_selector_all('.faq-accordion-button')
    if buttons:
        bad = []
        for i, btn in enumerate(buttons):
            panel = page.query_selector(f'#{btn.get_attribute("aria-controls")}')
            btn.scroll_into_view_if_needed()
            btn.click()
            page.wait_for_timeout(120)
            if btn.get_attribute('aria-expanded') != 'true' or panel.get_attribute('hidden') is not None:
                bad.append(f'FAQ {i + 1} did not open')
            btn.click()
            page.wait_for_timeout(120)
            if btn.get_attribute('aria-expanded') != 'false' or panel.get_attribute('hidden') is None:
                bad.append(f'FAQ {i + 1} did not close')
            # keyboard
            btn.focus()
            page.keyboard.press('Enter')
            page.wait_for_timeout(120)
            if btn.get_attribute('aria-expanded') != 'true':
                bad.append(f'FAQ {i + 1} did not open with Enter')
            page.keyboard.press('Enter')
            page.wait_for_timeout(120)
        check(f'/{slug} {len(buttons)} FAQ(s) open and close, mouse and keyboard', not bad, '; '.join(bad[:3]))
    else:
        check(f'/{slug} no FAQ section (none in the document)', True)

    # --- booking band
    band = page.query_selector('#bookingBandForm')
    check(f'/{slug} booking band present', band is not None)
    if band:
        # The lead client adds an aria-hidden, off-screen honeypot input ("website") to every lead
        # form; assistive tech never sees it, so it needs no label.
        unlabelled = page.evaluate("""() => {
            const f = document.getElementById('bookingBandForm');
            return [...f.querySelectorAll('input:not([type=hidden]), select')]
              .filter(el => el.getAttribute('aria-hidden') !== 'true')
              .filter(el => !(el.id && document.querySelector(`label[for="${el.id}"]`)) && !el.getAttribute('aria-label'))
              .map(el => el.name || el.id);
        }""")
        check(f'/{slug} every booking-band field has a label', not unlabelled, ', '.join(unlabelled))
        ticked = page.eval_on_selector('#band_consent', 'el => el.checked')
        check(f'/{slug} consent box is not pre-ticked', ticked is False)
    # one H1
    h1s = page.eval_on_selector_all('h1', 'els => els.length')
    check(f'/{slug} exactly one H1 ({h1s})', h1s == 1)
    # images have alt
    noalt = page.eval_on_selector_all('main img, .v4-hero img', 'els => els.filter(e => e.getAttribute("alt") === null).map(e => e.getAttribute("src"))')
    check(f'/{slug} every image has an alt attribute', not noalt, ', '.join(noalt[:3]))

    # --- contrast
    rows = page.evaluate(CONTRAST_JS)
    low = [r for r in rows if r['ratio'] < r['need']]
    check(f'/{slug} AA contrast on {len(rows)} text node(s) in the new sections', not low,
          '; '.join(f'{r["ratio"]}:1 (needs {r["need"]}) "{r["text"]}"' for r in low[:3]))

    # --- screenshots
    # A full-page screenshot repeats position:fixed furniture (the sticky header, the go-top button)
    # wherever the page happened to be scrolled, so those are pinned to the top for the capture only.
    os.makedirs(SHOTS, exist_ok=True)
    page.add_style_tag(content="""
        #mainHeader { position: absolute !important; top: 0 !important; }
        .go-top, [data-action-bar], .action-bar, .mobile-bar { position: absolute !important; }
    """)
    for w in WIDTHS:
        page.set_viewport_size({'width': w, 'height': 1000})
        page.evaluate('window.scrollTo(0, 0)')
        page.wait_for_timeout(600)
        page.screenshot(path=os.path.join(SHOTS, f'{slug}-{w}.png'), full_page=True)
    print(f'        screenshots: {slug}-' + ', '.join(str(w) for w in WIDTHS) + '.png')

    hrefs = page.eval_on_selector_all(
        'a[href]', 'els => [...new Set(els.map(e => e.getAttribute("href")))]')
    ctx.close()
    browser.close()
    return hrefs


def check_links(all_hrefs):
    seen, bad = set(), []
    for href in sorted(all_hrefs):
        if not href or href.startswith(('#', 'mailto:', 'tel:', 'javascript:')) or re.match(r'^https?://', href):
            continue
        url = BASE + href if href.startswith('/') else BASE + '/' + href
        if url in seen:
            continue
        seen.add(url)
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'round8-link-check'}, method='HEAD')
            code = urllib.request.urlopen(req, timeout=30).status
        except urllib.error.HTTPError as e:
            code = e.code
        except Exception as e:  # noqa: BLE001
            code = str(e)
        if code != 200:
            bad.append(f'{href} -> {code}')
    check(f'internal links resolve ({len(seen)} checked)', not bad, '; '.join(bad[:5]))


def main():
    all_hrefs = set()
    with sync_playwright() as pw:
        for slug in SLUGS:
            print(f'--- /{slug}')
            all_hrefs |= set(run_page(pw, slug))
    print('--- links')
    check_links(all_hrefs)
    print()
    print(f'ROUND 8 CHECKS: {passes} passed, {len(failures)} failed')
    for f in failures:
        print('  ! ' + f)
    if failures:
        sys.exit(1)


if __name__ == '__main__':
    main()
