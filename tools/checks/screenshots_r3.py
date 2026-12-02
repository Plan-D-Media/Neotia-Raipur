"""Round 3 screenshot set: python tools/checks/screenshots_r3.py [prod_base] [preview_base]

Home (hero video, care slider, Rainbow Bridge slider) and three doctor pages at 1440 / 1024 / 768 / 390, in normal
and preview mode, into reports/round-3/<mode>/. Needs the production server (default :3000) and a PREVIEW_MODE=true
instance (default :3001).
"""
import os
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
BASES = {'normal': sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000', 'preview': sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:3001'}
PAGES = [('home', '/'), ('doctor-bikramjit-das', '/doctor/dr-bikramjit-das'), ('doctor-chandrani-pal', '/doctor/dr-chandrani-pal'), ('doctor-poonam-guha-vaze', '/doctor/dr-poonam-guha-vaze')]
WIDTHS = [1440, 1024, 768, 390]

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    for mode, base in BASES.items():
        out = os.path.join(ROOT, 'reports', 'round-3', mode)
        os.makedirs(out, exist_ok=True)
        for width in WIDTHS:
            height = 900 if width >= 1024 else (1024 if width == 768 else 844)
            ctx = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=width < 768, has_touch=width < 768)
            page = ctx.new_page()
            for name, path in PAGES:
                try:
                    page.goto(base + path, wait_until='networkidle', timeout=60000)
                except Exception as e:
                    print('warn', mode, name, width, e)
                time.sleep(0.8)
                page.screenshot(path=os.path.join(out, f'{name}_{width}.png'))
                if name == 'home':
                    for anchor, label in [('#care-slider', 'care-slider'), ('.width-banner-sec', 'rainbow')]:
                        page.evaluate(f'document.querySelector("{anchor}").scrollIntoView()')
                        time.sleep(2.2)  # let the entrance animations finish
                        page.screenshot(path=os.path.join(out, f'home-{label}_{width}.png'))
                else:
                    page.screenshot(path=os.path.join(out, f'{name}_{width}_full.png'), full_page=True)
                print('ok', mode, name, width)
            ctx.close()
    browser.close()
print('saved to reports/round-3/<normal|preview>')
