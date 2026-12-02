"""Round-2 screenshots: python tools/checks/screenshots.py before|after [base_url]

Takes the Part K set at 1440 / 1024 / 768 / 390 (top of page, plus a scrolled shot of the
homepage) and saves them under reports/round-2/<before|after>/. Uses the installed Chrome through
Python Playwright (pip install playwright). The server must be running (default localhost:3000).
"""
import os
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
PHASE = sys.argv[1] if len(sys.argv) > 1 else 'before'
BASE = sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:3000'
OUT = os.path.join(ROOT, 'reports', 'round-2', PHASE)
os.makedirs(OUT, exist_ok=True)

PAGES = [
    ('home', '/'),
    ('book', '/book-an-appointment'),
    ('specialities', '/specialities'),
    ('obstetrics', '/obstetrics-gynaecology'),
    ('obstetrics-alt', '/obstetrics-gynaecology?layout=alt'),
    ('paediatrics', '/paediatrics'),
    ('emergency', '/emergency'),
    ('doctor', '/doctor/dr-chandrani-pal'),
    ('about', '/about'),
    ('events', '/events'),
    ('search', '/search?q=gynacology'),
    ('contact', '/contact'),
]
WIDTHS = [1440, 1024, 768, 390]


def shoot(page, name, width):
    page.screenshot(path=os.path.join(OUT, f'{name}_{width}.png'), full_page=False)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    for width in WIDTHS:
        height = 900 if width >= 1024 else (1024 if width == 768 else 844)
        ctx = browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1,
                                  is_mobile=width < 768, has_touch=width < 768)
        page = ctx.new_page()
        for name, path in PAGES:
            try:
                page.goto(BASE + path, wait_until='networkidle', timeout=45000)
            except Exception as e:  # keep going: a slow CDN must not stop the set
                print('warn', name, width, e)
            time.sleep(0.6)
            shoot(page, name, width)
            if name == 'home':
                page.evaluate('window.scrollTo(0, Math.round(document.body.scrollHeight * 0.45))')
                time.sleep(0.8)
                shoot(page, 'home-scrolled', width)
            print('ok', name, width)
        ctx.close()
    browser.close()
print('saved to', OUT)
