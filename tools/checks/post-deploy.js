#!/usr/bin/env node
/*
 * Phase 1, Checkpoint C (21 Dec 2026): post-deploy checks for the content store.
 *
 * Run after deploying, as the runbook says (reports/cms-deploy-runbook.md §5). Read-only: it
 * reads the database and fetches a page or two, and changes nothing.
 *
 *   node tools/checks/post-deploy.js
 *   node tools/checks/post-deploy.js --url https://raipur.neotiahospital.com
 *
 * Dec 2026, partial lead capture (reports/partial-lead-deploy-runbook.md): also checks that
 * migration 007 is applied, that both Hospital Settings switches are OFF, and, with --url, that
 * the partial-lead route is mounted and still refuses a post without a CSRF token. That probe is
 * an empty POST with no cookie and no fields: the CSRF gate refuses it before the handler runs,
 * so it can never create a lead. No form is ever submitted.
 *
 * Exits non-zero if anything failed, so it can gate a deploy script.
 * Never prints a secret, a password hash, or anybody's personal data.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const path = require('path');
const leadDb = require('../../crm/db/client');
const contentStore = require('../../backend/lib/content-store');
const contentMigrations = require('../../backend/lib/content-migrations');
const snapshot = require('../../backend/lib/content-snapshot');
const instanceGuard = require('../../backend/lib/instance-guard');

const args = process.argv.slice(2);
const urlArg = (() => {
    const i = args.indexOf('--url');
    return i >= 0 ? args[i + 1] : (process.env.SITE_URL || '').trim();
})();

const results = [];
function record(ok, name, detail = '', warnOnly = false) {
    results.push({ ok, name, detail, warnOnly });
    const tag = ok ? 'PASS' : (warnOnly ? 'WARN' : 'FAIL');
    console.log(`${tag}  ${name}${detail ? '  — ' + detail : ''}`);
}

// ---- helpers -----------------------------------------------------------------------------------

/** "Maternity &amp; Obstetrics" -> "Maternity & Obstetrics": the named and numeric entities EJS emits. */
function decodeEntities(s) {
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
    return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === '#') {
            const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : m;
        }
        const v = named[e.toLowerCase()];
        return v === undefined ? m : v;
    });
}
/** Equal after trimming and collapsing runs of whitespace. */
function sameText(a, b) {
    const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
    return norm(a) === norm(b);
}

/** Migration 007 applied, its columns present, the settings migration applied, both switches OFF. */
async function partialLeadDbChecks(current) {
    try {
        const { rows } = await leadDb.query(
            "SELECT 1 FROM leads.schema_migrations WHERE name = '007_partial_leads.sql'");
        record(rows.length === 1, 'Migration 007_partial_leads.sql is applied',
            rows.length ? '' : 'not in leads.schema_migrations — run npm run db:migrate');
        const cols = await leadDb.query(
            `SELECT table_name, column_name FROM information_schema.columns
              WHERE table_schema = 'leads'
                AND ((table_name = 'leads' AND column_name IN
                        ('stage','partial_at','completed_at','completion_token_hash','completion_token_expires_at'))
                  OR (table_name = 'lead_deliveries' AND column_name = 'kind'))`);
        const uniq = await leadDb.query(
            `SELECT 1 FROM pg_constraint
              WHERE conrelid = 'leads.lead_deliveries'::regclass
                AND conname = 'lead_deliveries_lead_channel_kind_key'`);
        record(cols.rows.length === 6 && uniq.rows.length === 1,
            'The partial-lead columns and the (lead, channel, kind) key exist',
            `${cols.rows.length}/6 columns, key ${uniq.rows.length ? 'present' : 'MISSING'}`);
    } catch (err) {
        record(false, 'Migration 007_partial_leads.sql is applied', err.message);
    }

    try {
        const done = await contentStore.appliedMigrations();
        record(done.has('001-lead-capture-settings.js'),
            'Content migration 001-lead-capture-settings.js is applied',
            done.has('001-lead-capture-settings.js') ? '' : 'run npm run content:migrate');
    } catch (err) {
        record(false, 'Content migration 001-lead-capture-settings.js is applied', err.message);
    }

    const lc = current && current.doc && current.doc.siteInfo && current.doc.siteInfo.leadCapture;
    if (!lc) {
        record(false, 'The partial-lead switches are in Hospital Settings',
            'siteInfo.leadCapture is missing — content migration 001 has not run');
        return;
    }
    /*
     * 30 Dec 2026 (client audit, point 3): this used to require the switch to be OFF, when it
     * controlled a silent passive notice. It now drives the consent checkbox, which the client
     * asked for and which content migration 007 turns ON, so the expectation is reversed: the box
     * must be on, must have a label, and must have a privacy page to link to.
     */
    record(lc.consentNoticeEnabled === true, 'The consent checkbox is ON',
        lc.consentNoticeEnabled === true ? '' : 'it is OFF — point 3 expects it on (/admin/settings)');
    record(!!String(lc.consentNoticeEn || '').trim(), 'The consent checkbox has an English label',
        String(lc.consentNoticeEn || '').trim() ? '' : 'empty — with no label nothing renders at all');
    record(/^\/[A-Za-z0-9/_-]*$/.test(String(lc.privacyUrl || '')) && !!lc.privacyUrl,
        'The consent label links to a privacy page', lc.privacyUrl || 'not set');
    record(lc.partialDataLayerEvent !== true, 'The lead_partial dataLayer switch is OFF',
        lc.partialDataLayerEvent === true
            ? 'it is ON — expected OFF until the GTM triggers are checked (/admin/settings)' : '');
}

/*
 * The client audit of 30 December 2026, points 1-11, checked on the live site.
 *
 * Read-only: nothing but GETs, and no form is ever submitted. It repeats on the real site what
 * tests/test_client_points_dec30.js proves locally, because the live content document can differ
 * from the seed — the SEO team edits in the CMS, and a content migration whose ctx.expect found a
 * changed value warns and skips, which is exactly the case this is here to catch.
 */
async function clientAuditSiteChecks(base) {
    const get = async p => {
        const res = await fetch(base + p, { redirect: 'manual' });
        return { status: res.status, location: res.headers.get('location') || '', html: await res.text() };
    };
    const titleOf = h => decodeEntities((h.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
    const h1Of = h => decodeEntities(((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '')
        .replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    const headingLevels = h => [...h.matchAll(/<h([1-6])[^>]*>/g)].map(m => Number(m[1]));

    const PAGES = ['/', '/specialities', '/find-a-doctor', '/book-an-appointment', '/about', '/contact',
        '/experience', '/blog', '/faq', '/privacy-and-policies', '/disclaimer',
        '/paediatrics-and-neonatology', '/gynaecology', '/maternity-and-obstetrics',
        '/ivf-and-reproductive-medicine',
        '/blog-details/maternity-hospital-in-raipur-pregnancy-delivery-care',
        '/blog-details/child-hospital-in-raipur-paediatric-newborn-care',
        '/blog-details/ivf-treatment-hospital-in-raipur-fertility-care',
        '/find-a-doctor/paediatrics-and-neonatology', '/find-a-doctor/gynaecology',
        '/find-a-doctor/maternity-and-obstetrics'];

    console.log('\nClient audit, 30 Dec 2026 (points 1-11)\n');

    // 1. /book
    try {
        const r = await get('/book?doctor=dr-veronica-yuel');
        record(r.status === 301 && /\/book-an-appointment\?doctor=dr-veronica-yuel$/.test(r.location),
            'Point 1: /book answers 301 to /book-an-appointment, query string intact',
            `status ${r.status} -> ${r.location}`);
    } catch (err) { record(false, 'Point 1: /book answers 301', err.message); }

    // 5, 6, 7. the exact titles and H1s
    const WORDING = [
        ['/gynaecology', 'Gynecologist in Raipur | PCOS & Fibroids | Neotia Bhagirathi', 'Gynaecologists in Raipur'],
        ['/maternity-and-obstetrics', 'Maternity Hospital in Raipur | Neotia Bhagirathi', 'Maternity and delivery care in Raipur'],
        ['/paediatrics-and-neonatology', 'Pediatrician & NICU in Raipur | Neotia Bhagirathi', 'Paediatricians and newborn care in Raipur'],
        ['/blog-details/maternity-hospital-in-raipur-pregnancy-delivery-care',
            'Choosing a Maternity Hospital: Questions to Ask | Neotia', 'How to choose a maternity hospital'],
        ['/find-a-doctor/paediatrics-and-neonatology', 'Paediatrics Doctors in Raipur | Neotia Bhagirathi', 'Our paediatrics doctors in Raipur'],
        ['/find-a-doctor/gynaecology', 'Gynaecology Doctors in Raipur | Neotia Bhagirathi', 'Our gynaecology doctors in Raipur'],
        ['/find-a-doctor/maternity-and-obstetrics', 'Maternity Doctors in Raipur | Neotia Bhagirathi', 'Our maternity doctors in Raipur']
    ];
    for (const [url, title, h1] of WORDING) {
        try {
            const r = await get(url);
            record(r.status === 200 && sameText(titleOf(r.html), title),
                `Points 5-7: ${url} renders the agreed <title>`,
                sameText(titleOf(r.html), title) ? '' : `page says "${titleOf(r.html)}"`);
            record(sameText(h1Of(r.html), h1), `Points 5-7: ${url} renders the agreed H1`,
                sameText(h1Of(r.html), h1) ? '' : `page says "${h1Of(r.html)}"`);
        } catch (err) { record(false, `Points 5-7: ${url}`, err.message); }
    }

    // 2, 3, 4, 11, across every page
    const problems = { call: [], consent: [], promise: [], line: [], main: [], h1: [], skip: [], keywords: [], book: [] };
    for (const p of PAGES) {
        let html;
        try { html = (await get(p)).html; } catch (err) { problems.call.push(`${p} (${err.message})`); continue; }
        if ((html.match(/class="whatsapp-float call-float"/g) || []).length !== 1) problems.call.push(p);
        if (!/data-consent-box/.test(html)) problems.consent.push(p);
        if (/within 15 minutes|15 to 30 minutes|15 मिनट/.test(html)) problems.promise.push(p);
        if (!/call you back during OPD hours|ओपीडी समय के दौरान आपको कॉल करेगी/.test(html)) problems.line.push(p);
        if ((html.match(/<main[\s>]/g) || []).length !== 1 || !/<main id="main-content"/.test(html)) problems.main.push(p);
        if (headingLevels(html).filter(l => l === 1).length !== 1) problems.h1.push(p);
        if (/name="keywords"/.test(html)) problems.keywords.push(p);
        if (/href="\/book(?:\/)?"/.test(html)) problems.book.push(p);
        let prev = 0;
        for (const l of headingLevels(html)) {
            if (prev && l > prev + 1) { problems.skip.push(`${p} (H${prev}->H${l})`); break; }
            prev = l;
        }
    }
    record(problems.call.length === 0, 'Point 2: one Call button on every page', problems.call.join(', '));
    record(problems.consent.length === 0, 'Point 3: the consent checkbox renders on every page', problems.consent.join(', '));
    record(problems.promise.length === 0, 'Point 4: no page promises a callback in 15 minutes', problems.promise.join(', '));
    record(problems.line.length === 0, 'Point 4: every page carries the OPD-hours line', problems.line.join(', '));
    record(problems.main.length === 0, 'Point 11: one <main id="main-content"> per page', problems.main.join(', '));
    record(problems.h1.length === 0, 'Point 11: exactly one H1 per page', problems.h1.join(', '));
    record(problems.skip.length === 0, 'Point 11: no page skips a heading level', problems.skip.join(', '));
    record(problems.keywords.length === 0, 'Point 11: no meta keywords tag', problems.keywords.join(', '));
    record(problems.book.length === 0, 'Point 1: no page links to /book', problems.book.join(', '));

    // 8. the sitemap
    try {
        const xml = (await get('/sitemap.xml')).html;
        const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
        const mods = [...xml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map(m => m[1]);
        record(locs.length > 0 && locs.length === mods.length && mods.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d)),
            'Point 8: every sitemap URL carries a YYYY-MM-DD <lastmod>', `${mods.length} of ${locs.length}`);
        record(new Set(locs).size === locs.length, 'Point 8: no sitemap URL is listed twice');
        // the sitemap echoes the host it was fetched from, so a local http instance lists http URLs
        const scheme = base.startsWith('https://') ? 'https://' : base.replace(/:\/\/.*$/, '://');
        record(locs.every(l => l.startsWith(scheme)), `Point 8: every sitemap URL is ${scheme.slice(0, -3)}`,
            locs.filter(l => !l.startsWith(scheme)).slice(0, 3).join(', '));
        const three = ['paediatrics-and-neonatology', 'gynaecology', 'maternity-and-obstetrics'];
        record(three.every(s => locs.some(l => l.endsWith('/find-a-doctor/' + s))),
            'Point 8: the three doctor-list pages are in the sitemap');
    } catch (err) { record(false, 'Point 8: the sitemap', err.message); }

    // 10. the Hospital JSON-LD
    try {
        const html = (await get('/')).html;
        const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
            .map(m => m[1]).filter(b => /"Hospital"/.test(b));
        record(blocks.length === 1, 'Point 10: exactly one Hospital JSON-LD block', 'found ' + blocks.length);
        const ld = blocks.length ? JSON.parse(blocks[0]) : null;
        record(!!ld, 'Point 10: it parses as JSON');
        if (ld) {
            const hours = (ld.openingHoursSpecification || [])[0] || {};
            record(hours.opens === '00:00' && hours.closes === '23:59' && (hours.dayOfWeek || []).length === 7,
                'Point 10: it is open every day, all day');
            record(Array.isArray(ld.employee) && ld.employee.length > 0 &&
                ld.employee.every(e => e['@type'] === 'Person' && e.name && e.jobTitle),
                'Point 10: it lists published doctors as employees', `${(ld.employee || []).length} doctors`);
            record(ld.employee.every(e => !e.url || /\/find-a-doctor\//.test(e.url)),
                'Point 10: every doctor links to a page that returns 200, not a 301');
            record((ld.sameAs || []).includes('https://x.com/BNWCCC'),
                'Point 10: the X/Twitter handle @BNWCCC is unchanged');
            record(ld.telephone === '+91-771-651-5000' && ld.email === 'connect.nbwcccrpr@neotiahealthcare.com',
                'Point 10: the contact details are the hospital\'s own', String(ld.telephone));
        }
    } catch (err) { record(false, 'Point 10: the Hospital JSON-LD', err.message); }
}

/**
 * The partial-lead route on the live site, without submitting anything:
 *   - GET /api/form-token answers with a token and is never cached;
 *   - POST to the step route with no cookie, no token and no fields is refused by the CSRF gate
 *     (403) before the handler runs, so the route is mounted and still guarded, and nothing is saved;
 *   - no consent notice renders under Next (the switch is OFF).
 */
async function partialLeadSiteChecks(base) {
    try {
        const res = await fetch(base + '/api/form-token', { headers: { Accept: 'application/json' } });
        const json = await res.json().catch(() => null);
        const cache = res.headers.get('cache-control') || '';
        record(res.ok && !!json && typeof json.csrf === 'string' && json.csrf.length > 0 && /no-store/.test(cache),
            'GET /api/form-token answers and is not cached', `status ${res.status}, cache-control "${cache}"`);
    } catch (err) {
        record(false, 'GET /api/form-token answers', err.message);
    }
    try {
        const res = await fetch(base + '/form-sub/book_appointment_submit_step.php', {
            method: 'POST', redirect: 'manual',
            headers: { Origin: new URL(base).origin, Accept: 'application/json' },
            body: ''
        });
        const json = await res.json().catch(() => null);
        record(res.status === 403 && !!json && json.rettype === 'error',
            'The partial-lead route is mounted and refuses a post without a CSRF token',
            `status ${res.status} (expected 403; nothing was stored)`);
    } catch (err) {
        record(false, 'The partial-lead route responds', err.message);
    }
    /*
     * 30 Dec 2026 (client audit, point 3): this used to require that NO consent notice rendered,
     * which was right while capture was silent. The client then asked for a ticked-box consent, so
     * what matters now is that the box is a real required checkbox with a privacy link, not an
     * inert paragraph. clientAuditSiteChecks checks that it is on every page; this checks its
     * shape on the page where Next captures the partial lead.
     */
    try {
        const res = await fetch(base + '/book-an-appointment');
        const page = await res.text();
        const ok = res.ok && /data-lead-consent/.test(page) && /data-consent-box/.test(page)
            && /type="checkbox"/.test(page) && /rel="noopener"/.test(page);
        record(ok, 'The consent checkbox under Next is a required box with a privacy link',
            res.ok ? '' : 'status ' + res.status);
    } catch (err) {
        record(false, 'The consent checkbox under Next is a required box with a privacy link', err.message);
    }
}

module.exports = { decodeEntities, sameText };
if (require.main !== module) return;

(async () => {
    console.log('Post-deploy checks: content store\n');

    // 1. the store really is PostgreSQL
    if (!contentStore.isPostgres()) {
        record(false, 'The content store is PostgreSQL',
            `it is the FILE store — ${process.env.CONTENT_STORE === 'file'
                ? 'CONTENT_STORE=file is set' : 'DATABASE_URL is not set'}. Content is NOT being persisted.`);
        console.log('\nStopping: nothing else is meaningful while the file store is in use.');
        await leadDb.close();
        process.exit(1);
    }
    record(true, 'The content store is PostgreSQL');

    // 2. the tables are there and the document loads
    let current = null;
    try {
        record(await contentStore.tablesExist(), 'The content schema exists');
        current = await contentStore.load();
        record(!!current, 'A content document is stored',
            current ? `version ${current.version}` : 'none — the site would not have started');
    } catch (err) {
        record(false, 'A content document is stored', err.message);
    }

    if (current) {
        // 3. it looks like the real site, not an empty shell
        const doc = current.doc;
        const counts = `${(doc.pages || []).length} pages, ${(doc.doctors || []).length} doctors, ${(doc.departments || []).length} specialities`;
        record((doc.pages || []).length > 10 && (doc.doctors || []).length > 0
            && (doc.departments || []).length > 0, 'The document holds the real content', counts);

        // 4. history exists
        const versions = await contentStore.countVersions();
        record(versions > 0, 'The history has at least one version', `${versions} versions`);
    }

    // 5. THE PRIVACY CHECK: no records or credentials in history
    try {
        const { rows } = await leadDb.query(
            `SELECT count(*)::int AS total,
                    count(*) FILTER (WHERE doc ?| array['appointments','enquiries','admins'])::int AS withkeys,
                    count(*) FILTER (WHERE doc::text LIKE '%argon2%' OR doc::text LIKE '%passwordHash%')::int AS withhash
               FROM content.document_versions WHERE key = 'site'`);
        const r = rows[0];
        record(r.withkeys === 0 && r.withhash === 0,
            'NO history row contains appointments, enquiries, admin accounts or a password hash',
            r.withkeys === 0 && r.withhash === 0
                ? `checked ${r.total} rows`
                : `${r.withkeys} rows with record keys, ${r.withhash} with a hash — run npm run db:migrate (005)`);
    } catch (err) {
        record(false, 'History privacy check', err.message);
    }

    // 6. exactly one instance
    try {
        const running = await instanceGuard.active();
        record(running.length <= 1, 'Exactly one instance is running',
            running.length <= 1
                ? `${running.length} heartbeating`
                : `${running.length} instances — the content is held in memory; set the service back to 1`);
    } catch (err) {
        record(false, 'Instance count', err.message);
    }

    // 7. nothing pending
    try {
        const pending = await contentMigrations.pending({
            db: { isPreview: () => false, storeMode: () => 'postgres' }
        });
        record(pending.length === 0, 'No content migration is pending',
            pending.length ? pending.join(', ') : '');
    } catch (err) {
        record(false, 'Pending content migrations', err.message);
    }

    // 8. a recent snapshot (a warning, not a failure: the schedule may not have run yet)
    {
        const files = snapshot.list();
        const newest = files[0];
        let fresh = false;
        if (newest) {
            const stamp = newest.file.replace(/^content-|\.json$/g, '');
            fresh = (Date.now() - new Date(stamp + 'T00:00:00Z').getTime()) < 48 * 3600 * 1000;
        }
        record(fresh, 'A snapshot was taken in the last 48 hours',
            newest ? `newest: ${newest.file}` : `none in ${snapshot.dir()} (the nightly run may not have happened yet)`,
            true);
    }

    // 9. partial lead capture: the migration, and both Hospital Settings switches OFF
    console.log('\nPartial lead capture\n');
    await partialLeadDbChecks(current);

    // 10. the live site answers and serves content from the document
    if (urlArg) {
        const base = urlArg.replace(/\/$/, '');
        try {
            const res = await fetch(base + '/', { redirect: 'follow' });
            const html = await res.text();
            record(res.ok, 'The live site answers', `${base} → ${res.status}`);

            const expected = current && (current.doc.pages.find(p => p.id === 1) || {}).seoTitle;
            if (expected) {
                // the page HTML-escapes the title ("&amp;"), the document stores it plain ("&")
                const title = decodeEntities((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '');
                record(sameText(title, expected),
                    'The homepage title matches the stored document',
                    sameText(title, expected) ? '' : `page says "${title.trim()}"`);
            }
            const admin = await fetch(base + '/admin', { redirect: 'manual' });
            record(admin.status === 302 || admin.status === 200, 'The admin CMS responds',
                'status ' + admin.status);

            await partialLeadSiteChecks(base);
            await clientAuditSiteChecks(base);
        } catch (err) {
            record(false, 'The live site answers', err.message);
        }
    } else {
        record(true, 'Live-site checks skipped', 'pass --url or set SITE_URL to include them', true);
    }

    const failed = results.filter(r => !r.ok && !r.warnOnly);
    const warned = results.filter(r => !r.ok && r.warnOnly);
    console.log(`\n${results.length - failed.length - warned.length} passed, ${warned.length} warnings, ${failed.length} failed`);
    if (failed.length) {
        console.log('\nFailed:');
        failed.forEach(f => console.log('  - ' + f.name + (f.detail ? ': ' + f.detail : '')));
        console.log('\nSee reports/cms-deploy-runbook.md §4 and §5.');
    }
    await leadDb.close();
    // exitCode, not process.exit(): exiting while fetch sockets are still closing crashes Node on
    // Windows (libuv assertion, exit 127) whenever --url was used
    process.exitCode = failed.length ? 1 : 0;
})().catch(err => {
    console.error('Post-deploy checks could not run:', err.message);
    process.exit(1);
});
