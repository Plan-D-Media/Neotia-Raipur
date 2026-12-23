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
    record(lc.consentNoticeEnabled !== true, 'The consent-notice switch is OFF (capture is silent)',
        lc.consentNoticeEnabled === true
            ? 'it is ON — expected OFF until the hospital decides otherwise (/admin/settings)' : '');
    record(lc.partialDataLayerEvent !== true, 'The lead_partial dataLayer switch is OFF',
        lc.partialDataLayerEvent === true
            ? 'it is ON — expected OFF until the GTM triggers are checked (/admin/settings)' : '');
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
    try {
        const res = await fetch(base + '/book-an-appointment');
        const page = await res.text();
        record(res.ok && !/data-lead-consent/.test(page), 'No consent notice renders under Next',
            res.ok ? '' : 'status ' + res.status);
    } catch (err) {
        record(false, 'No consent notice renders under Next', err.message);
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
