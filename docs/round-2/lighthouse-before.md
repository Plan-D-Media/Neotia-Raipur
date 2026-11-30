# Lighthouse before Round 2 (mobile, local server)

Lighthouse 12.8 via `npx lighthouse`, default mobile emulation and throttling, headless Chrome, server on localhost:3000, taken 2026-11-15 before any change.

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| `/` | 37 | 95 | 100 | 82 | 30.8 s | 0 | 810 ms |
| `/obstetrics-gynaecology` | 43 | 90 | 96 | 82 | 15.4 s | 0 | 540 ms |
| `/doctor/dr-chandrani-pal` | 56 | 98 | 96 | 82 | 13.0 s | 0 | 120 ms |

Main causes before: the autoplaying hero video (6+ MB) on the homepage, render-blocking third-party CSS/JS, no `width`/`height` or lazy loading on below-the-fold images, 72 doctor cards rendered on the homepage carousel, missing meta descriptions within limits and no robots/sitemap.

After-figures: `docs/round-2/lighthouse-after.md`.
