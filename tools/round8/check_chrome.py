"""Round 8: prove the site header and footer are unchanged on the rebuilt speciality pages.

    python tools/round8/check_chrome.py [base]      (default http://localhost:3000)

The header and footer come from partials/header.ejs and partials/footer.ejs, which Round 8 does
not touch. This compares the rendered <header>…</header> and <footer>…</footer> of each rebuilt
speciality page against the same blocks on /about — a page Round 8 does not touch at all — so any
difference in the shared chrome shows up as a byte difference here.

The <head> is compared too, except for the <title>, the meta description, the canonical/alternate
links and the page's own JSON-LD, which are per-page by design.
"""
import difflib
import re
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
SLUGS = ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology', 'ivf-and-reproductive-medicine']
REFERENCE = '/about'


def fetch(path):
    req = urllib.request.Request(BASE + path, headers={'User-Agent': 'round8-chrome-check'})
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8')


def block(html, tag):
    m = re.search(r'<%s[\s>][\s\S]*?</%s>' % (tag, tag), html)
    return m.group(0) if m else ''


def head_shared(html):
    """<head> with the parts that are page-specific by design removed."""
    head = re.search(r'<head>([\s\S]*?)</head>', html).group(1)
    head = re.sub(r'<title>[\s\S]*?</title>', '<title/>', head)
    head = re.sub(r'<meta name="description"[^>]*>', '<meta description/>', head)
    head = re.sub(r'<link rel="canonical"[^>]*>', '<canonical/>', head)
    head = re.sub(r'<link rel="alternate"[^>]*>', '<alternate/>', head)
    head = re.sub(r'<meta property="og:[^"]*" content="[^"]*"\s*/?>', '<og/>', head)
    head = re.sub(r'<meta name="twitter:[^"]*" content="[^"]*"\s*/?>', '<tw/>', head)
    head = re.sub(r'<script type="application/ld\+json">[\s\S]*?</script>', '<ld/>', head)
    return head


def main():
    ref = fetch(REFERENCE)
    want = {'header': block(ref, 'header'), 'footer': block(ref, 'footer'), 'head': head_shared(ref)}
    for name, value in want.items():
        if not value:
            print(f'[FAIL] could not read the {name} block from {REFERENCE}')
            sys.exit(1)

    failures = 0
    for slug in SLUGS:
        html = fetch('/' + slug)
        got = {'header': block(html, 'header'), 'footer': block(html, 'footer'), 'head': head_shared(html)}
        for name in ('header', 'footer', 'head'):
            same = got[name] == want[name]
            label = 'identical to /about' if same else 'DIFFERS from /about'
            print(f'[{"PASS" if same else "FAIL"}] /{slug} {name}: {label} ({len(got[name])} bytes)')
            if not same:
                failures += 1
                diff = difflib.unified_diff(want[name].splitlines(), got[name].splitlines(),
                                            REFERENCE, '/' + slug, lineterm='', n=1)
                for line in list(diff)[:24]:
                    print('        ' + line)

    print()
    print(f'CHROME CHECK: {"PASS — header, footer and shared <head> unchanged" if not failures else f"FAIL — {failures} difference(s)"}')
    if failures:
        sys.exit(1)


if __name__ == '__main__':
    main()
