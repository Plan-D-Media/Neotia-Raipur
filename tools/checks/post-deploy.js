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

    // 9. the live site answers and serves content from the document
    if (urlArg) {
        const base = urlArg.replace(/\/$/, '');
        try {
            const res = await fetch(base + '/', { redirect: 'follow' });
            const html = await res.text();
            record(res.ok, 'The live site answers', `${base} → ${res.status}`);

            const expected = current && (current.doc.pages.find(p => p.id === 1) || {}).seoTitle;
            if (expected) {
                const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
                record(title.trim() === expected.trim(),
                    'The homepage title matches the stored document',
                    title.trim() === expected.trim() ? '' : `page says "${title.trim()}"`);
            }
            const admin = await fetch(base + '/admin', { redirect: 'manual' });
            record(admin.status === 302 || admin.status === 200, 'The admin CMS responds',
                'status ' + admin.status);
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
    process.exit(failed.length ? 1 : 0);
})().catch(err => {
    console.error('Post-deploy checks could not run:', err.message);
    process.exit(1);
});
