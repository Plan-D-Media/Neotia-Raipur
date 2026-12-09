# Round 22 verification scripts

The browser checks for the rebuilt speciality pages. They need a Python Playwright with
Chromium (the same one `tools/checks/*.py` use) and, for the visual ones, the approved design
served locally alongside the site.

Start both servers first:

    node server.js                              # the site on :3000
    node tools/round22/checks/serve-design.js   # the approved design on :3200

| Script | What it proves |
|---|---|
| `baseline.py <before|after> <repo-root> [base-url]` | Captures the "before" rendered HTML + screenshots of every page, for the unchanged check |
| `compare.py <slug> <design-path> <built-path> <out-dir>` | Screenshots the built page and its design at 375/768/1024/1440 and compares the computed styles of each component |
| `attribute.py <design-url> <built-url>` | For every element count that differs, says which section the difference is in, counting only elements that are actually visible (set `W` for the width, default 1440) |
| `behaviour.py <url>` | Clicks through the filters, tabs, accordion and FAQ, and checks the ARIA state and the keyboard order |
| `a11y.py <url...>` | Runs axe on the page and checks every text style for WCAG AA contrast |
| `unchanged.py <repo-root> <base-url>` | Proves the pages this round must not touch are byte-identical to the baseline |

`compare.py` counts every matching node, including ones that are hidden (a closed tab panel, for
example). `attribute.py` counts only visible nodes, so use it to read any count difference
`compare.py` reports.

Screenshots land in `reports/round-22/` and are git-ignored, like the other rounds' sets.
