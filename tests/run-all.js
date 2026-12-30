/*
 * `npm test` — run every suite in order, print a summary, exit with the right code.
 *
 *     npm test                 run all, report, exit 1 if anything failed
 *     npm test -- --bail       stop at the first failing suite
 *     npm test -- --only=seo,tbc   run just those suites
 *
 * Why this exists (Round 8): `npm test` used to be fourteen `npm run test:x` calls chained with
 * `&&`. On Windows every link spawns another npm, and npm spawns a shell, so one `npm test` built
 * a tower of ~28 extra processes. That chain stalled here with no output and no test process
 * alive, while each suite passed when run directly. It is also slow and it hides which suite
 * failed behind npm's own error noise.
 *
 * This runner spawns each suite as a plain `node tests/<file>.js` child, one at a time, with the
 * output going straight to the terminal. No shell, no nested npm, nothing to quote — so it
 * behaves the same on Windows, macOS and Linux — and the exit code is this file's own.
 *
 * A suite is "expected to fail" when failing is its job: test:tbc fails in production mode by
 * design, while [TBC] gaps are open, and passes in preview. It is still run and still reported;
 * it just does not by itself make the run red. Anything else failing does.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const SUITES = [
    // isolation runs first: if a test could reach a live Apps Script, nothing else should start
    { name: 'content', file: 'test_content_store.js', what: 'Content store: a CMS edit survives a restart; file fallback; CONTENT_STORE=file; concurrency; fails closed' },
    { name: 'content-migrations', file: 'test_content_migrations.js', what: 'Content migrations: applied once, field-level, a deploy never overwrites a CMS edit' },
    { name: 'page-seo', file: 'test_page_seo_fields.js', what: 'The three blocking bugs stay fixed: C2 SEO wipe, H1 canonical input, H5 redirect(back)' },
    { name: 'seo-panels', file: 'test_seo_panels.js', what: 'Phase 3: the shared SEO & Hero panels, Health Articles, and the site-wide Open Graph / Twitter tags' },
    { name: 'speciality-seo', file: 'test_speciality_seo.js', what: 'Phase 3: Clinical Services hero + SEO panels, the v4/v5 hero mapping, and a fifth speciality from the CMS' },
    { name: 'seo-sitewide', file: 'test_seo_sitewide.js', what: 'Phase 3: Doctors + Website Pages panels, site-wide OG/Twitter, BlogPosting schema, M9 and the draft switch for specialities' },
    { name: 'history', file: 'test_content_history.js', what: 'Content history and restore at /admin/history: plain-English changes, IST times, a restore never rolls back enquiries or logins' },
    { name: 'snapshot', file: 'test_content_snapshot.js', what: 'Nightly snapshots, and the rule that no history row or snapshot holds appointments, enquiries, admin accounts or a password hash' },
    { name: 'deploy', file: 'test_deploy_safety.js', what: 'Deploy safety: the seed runs once and never again, a failed migration stops the deploy, a second instance is detected' },
    { name: 'isolation', file: 'test_delivery_isolation.js', what: 'no test can call a live Apps Script / CRM / email' },
    { name: 'sheet', file: 'test_sheet_layout.js', what: 'the 22-column Google Sheet layout, the Preferred Booking Date and the Referrer labels' },
    { name: 'routes', file: 'test_routes.js', what: 'every public route, the redirects, the enquiry endpoint' },
    { name: 'admin', file: 'test_admin.js', what: 'the admin CMS' },
    { name: 'cms', file: 'test_cms_pages.js', what: 'the page manager' },
    { name: 'i18n', file: 'test_i18n.js', what: 'the language matrix' },
    { name: 'booking', file: 'test_booking_flow.js', what: 'the booking forms end to end' },
    { name: 'leads', file: 'test_lead_flow.js', what: 'lead capture into PostgreSQL' },
    { name: 'pipeline', file: 'test_lead_pipeline.js', what: 'save-first delivery, retries, fallback' },
    { name: 'partial', file: 'test_partial_leads.js', what: 'Partial lead capture: step 1 saves the lead, step 2 completes it days later and updates its Sheet row, one email per lead, tokens, no duplicates, no conversion on Next' },
    { name: 'points', file: 'test_client_points_dec30.js', what: 'Client audit 30 Dec 2026, points 1-11: the /book redirect, the Call button, the consent checkbox on and off, the callback wording, the service-page and doctor-list titles and H1s, sitemap lastmod, the Hospital JSON-LD, one main, one H1, no skipped heading levels, no meta keywords' },
    { name: 'unit-sheet', file: 'test_unit_sheet_sync.js', what: 'Unit sheet sync (mock): a lead copied while partial is refreshed when completed, A-P only, found by Lead ID, never the unit team columns' },
    { name: 'post-deploy', file: 'test_post_deploy_checks.js', what: 'Post-deploy check helpers: the homepage title is compared after decoding HTML entities (no false FAIL on &amp;)' },
    { name: 'concurrency', file: 'test_lead_concurrency.js', what: '200 concurrent leads, no duplicates' },
    { name: 'leads-security', file: 'test_lead_security.js', what: 'CSRF, spam, lockout, no PII in logs' },
    { name: 'admin-dates', file: 'test_admin_dates.js', what: 'the preferred date in the admin: lists, detail, dashboard, CSV ("22 Dec 2026")' },
    { name: 'search', file: 'test_search.js', what: 'search behaviour and synonyms' },
    { name: 'search:fuzzy', file: 'test_search_fuzzy.js', what: 'fuzzy-search accuracy targets' },
    { name: 'seo', file: 'test_seo.js', what: 'titles, JSON-LD, section order, content rules' },
    { name: 'round17', file: 'test_round17.js', what: 'brochure content, contact-cards band, numbers, address' },
    { name: 'round19', file: 'test_round19.js', what: 'IVF page: Guwahati content with Raipur details only' },
    { name: 'round20', file: 'test_round20.js', what: 'About page: Guwahati content with Raipur details only' },
    { name: 'round21', file: 'test_round21.js', what: 'Design uniformity: campaigns, no dashes, cards, chips, contacts' },
    { name: 'doctors-dec18', file: 'test_doctor_update_dec18.js', what: 'Doctor update 18 Dec: three doctors hidden everywhere, two new photos load' },
    { name: 'address-dec21', file: 'test_address_dec21.js', what: 'Standardised address and phone (21 Dec): exact values, no old address or phone format anywhere' },
    { name: 'round22', file: 'test_round22.js', what: 'Approved redesign (content version 5): copy, order, ARIA, images, form backend' },
    { name: 'cache', file: 'test_cache.js', what: 'Asset cache: dev recomputes ?v= + no-cache, production immutable' },
    { name: 'gtm-dec21', file: 'test_gtm_homepage_dec21.js', what: 'Exactly two GTM containers (GTM-TZ3VGLNS paid, GTM-K2MQDSR9 SEO) on every public page, never on /admin; Ads conversion + Meta Pixel intact; exact homepage title and description' },
    {
        name: 'tbc', file: 'test_tbc.js', what: '[TBC] gaps render as chips; production must not ship with any',
        expectedToFail: true,
        note: 'fails in production mode by design while gaps are open (see reports/tbc-register.md); passes in preview'
    }
];

const args = process.argv.slice(2);
const bail = args.includes('--bail');
const onlyArg = args.find(a => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length).split(',').map(s => s.trim()).filter(Boolean) : null;
const suites = only ? SUITES.filter(s => only.includes(s.name)) : SUITES;

if (only && suites.length !== only.length) {
    const missing = only.filter(n => !SUITES.some(s => s.name === n));
    console.error(`Unknown suite(s): ${missing.join(', ')}`);
    console.error(`Available: ${SUITES.map(s => s.name).join(', ')}`);
    process.exit(2);
}

const started = Date.now();
const results = [];

for (const suite of suites) {
    const line = `  ${suite.name} — ${suite.what}`;
    console.log(`\n${'='.repeat(78)}\n${line}\n${'='.repeat(78)}`);
    const t0 = Date.now();
    const run = spawnSync(process.execPath, [path.join(__dirname, suite.file)], {
        cwd: path.join(__dirname, '..'),
        stdio: 'inherit',
        env: process.env
    });
    const seconds = ((Date.now() - t0) / 1000).toFixed(1);
    const code = run.status === null ? 1 : run.status;
    const ok = code === 0;
    results.push({ ...suite, ok, code, seconds, signal: run.signal });
    if (run.error) console.error(`  (could not start: ${run.error.message})`);
    if (!ok && bail && !suite.expectedToFail) break;
}

const pad = n => String(n).padEnd(16);
console.log(`\n${'='.repeat(78)}\n  SUMMARY  (${((Date.now() - started) / 1000).toFixed(1)}s)\n${'='.repeat(78)}`);
for (const r of results) {
    const state = r.ok ? 'PASS' : (r.expectedToFail ? 'FAIL (expected)' : 'FAIL');
    console.log(`  ${pad(r.name)} ${state.padEnd(16)} ${r.seconds}s${r.ok || !r.note ? '' : '   ' + r.note}`);
}
const skipped = suites.length - results.length;
if (skipped) console.log(`  ${skipped} suite(s) not run (--bail stopped the run)`);

const realFailures = results.filter(r => !r.ok && !r.expectedToFail);
const expectedFailures = results.filter(r => !r.ok && r.expectedToFail);
console.log();
if (realFailures.length) {
    console.log(`FAILED: ${realFailures.map(r => r.name).join(', ')}`);
} else {
    console.log(`All ${results.filter(r => r.ok).length} suite(s) passed` +
        (expectedFailures.length ? `; ${expectedFailures.map(r => r.name).join(', ')} failed as designed` : ''));
}
process.exit(realFailures.length ? 1 : 0);
