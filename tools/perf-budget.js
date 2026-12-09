/**
 * Performance budget check (Round 16).
 *   npm run perf -- --base=https://<preview>.vercel.app
 * Runs Lighthouse (mobile, performance only) on the key pages and FAILS if any page has
 * Performance < 90, LCP > 2.5 s, CLS > 0.1, or total transferred weight over its budget.
 * Budgets were set from the Round 16 post-optimisation measurements, with ~20% headroom.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = (process.argv.find(a => a.startsWith('--base=')) || '--base=http://localhost:3000')
    .slice('--base='.length).replace(/\/+$/, '');

// page -> transfer budget in KiB (set from measured weight + headroom)
// home: Round 21 replaced the hero film with the Woman/Child Care images
// (~1.07 MB measured), so the film-sized 3300 budget tightened to 1500.
const PAGES = {
    '/': 1500,
    '/maternity-and-obstetrics': 1500,
    '/gynaecology': 1500,
    '/ivf-and-reproductive-medicine': 1500,
    '/about': 1200,
    '/find-a-doctor': 1200,
    /* ROUND-22 HIDDEN: doctor profile pages (restore by uncommenting) — the URL 301s now, and
       Lighthouse cannot measure a redirect.
    '/doctor/dr-veronica-yuel': 1200, */
    '/paediatrics-and-neonatology': 1500,
    '/contact': 1200
};

let failures = 0;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-budget-'));
for (const [page, budgetKiB] of Object.entries(PAGES)) {
    const out = path.join(tmp, page.replace(/[^a-z0-9]+/gi, '_') + '.json');
    try {
        execFileSync('npx', ['--yes', 'lighthouse', BASE + page, '--only-categories=performance',
            '--output=json', `--output-path=${out}`, '--chrome-flags=--headless=new', '--quiet'],
            { stdio: 'inherit', shell: process.platform === 'win32' });
    } catch (e) {
        console.log(`[FAIL] ${page} lighthouse run failed`); failures++; continue;
    }
    const r = JSON.parse(fs.readFileSync(out, 'utf8'));
    const perf = Math.round(r.categories.performance.score * 100);
    const lcp = r.audits['largest-contentful-paint'].numericValue / 1000;
    const cls = r.audits['cumulative-layout-shift'].numericValue;
    const kib = r.audits['total-byte-weight'].numericValue / 1024;
    const rows = [
        [`performance ${perf} >= 90`, perf >= 90],
        [`LCP ${lcp.toFixed(2)}s <= 2.5s`, lcp <= 2.5],
        [`CLS ${cls.toFixed(3)} <= 0.1`, cls <= 0.1],
        [`weight ${Math.round(kib)} KiB <= ${budgetKiB} KiB`, kib <= budgetKiB]
    ];
    for (const [label, ok] of rows) {
        if (!ok) failures++;
        console.log(`[${ok ? 'PASS' : 'FAIL'}] ${page} ${label}`);
    }
}
console.log(failures ? `\nPERF BUDGET: ${failures} check(s) failed` : '\nPERF BUDGET: all checks passed');
process.exit(failures ? 1 : 0);
