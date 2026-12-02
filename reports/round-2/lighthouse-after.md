# Lighthouse after Round 2 (mobile, local server)

Same setup as the baseline (`lighthouse-before.md`): Lighthouse 12.8 via `npx lighthouse`, default mobile emulation and throttling, headless Chrome, server on localhost:3000, 2026-11-15.

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT | FCP |
|---|---|---|---|---|---|---|---|---|
| `/` | 37 → **58** | 95 → **100** | 100 → **100** | 82 → **100** | 30.8 s → 9.4 s | 0 → 0 | 810 → 90 ms | 6.7 s |
| `/obstetrics-gynaecology` | 43 → **59** | 90 → **100** | 96 → **100** | 82 → **100** | 15.4 s → 8.4 s | 0 → 0 | 540 → 30 ms | 6.9 s |
| `/doctor/dr-chandrani-pal` | 56 → **60** | 98 → **100** | 96 → **100** | 82 → **100** | 13.0 s → 7.7 s | 0 → 0 | 120 → 60 ms | 6.4 s |

What changed: hero video replaced by a 30 KB WebP cut-out with `fetchpriority="high"`; explicit `width`/`height` and `loading="lazy"` on below-the-fold images; WebP twins for 81 large images served through `<picture>`; non-critical scripts deferred; the Google Translate bridge (about 200 KB) now loads only when Hindi is active; gzip/brotli compression and one-week caching for static files; valid absolute `hreflang`, crawlable language controls, heading order and named links; meta titles/descriptions within limits; JSON-LD; sitemap and robots.

What still holds performance in the 50s under mobile throttling (all pre-existing, structural): render-blocking CSS from four CDNs (Bootstrap 197 KB, Font Awesome 78 KB, Google Fonts CSS, Owl, Fancybox) plus the site's own unminified stylesheets (`style.css` alone is 5,000 lines with large unused portions), and jQuery/Bootstrap/Owl JS. Next steps if the client wants green performance scores: self-host and subset the fonts and icons, split and minify the CSS (drop unused rules from `style.css`), inline the critical CSS, and load Bootstrap's JS only where a component needs it. None of this changes how the pages look.
