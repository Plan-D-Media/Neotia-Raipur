/*
 * Phase 1 (21 Dec 2026): the content store.
 *
 * The suite that proves the point of the whole phase: a CMS edit survives a restart. Before
 * Phase 1 the content document lived in data/database.json on Render's ephemeral filesystem, so
 * every edit the SEO team made was discarded at the next restart or redeploy (audit finding C1).
 *
 * Also covers the parts that keep that true: the file fallback for a machine with no database,
 * the CONTENT_STORE=file rollback switch, optimistic concurrency, the version rows behind the
 * history screen, and failing closed when the store is unreachable.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const fs = require('fs');
const path = require('path');
const {
    migrateAndWipeTestDb, testDb, testDbUrl, readContentDocument, seedContentDocument,
    adminSession, startServer, makeChecker, backupJsonDb, restoreJsonDb
} = require('./helpers/test-harness');

const ROOT = path.join(__dirname, '..');
const PORT = 3220;
const { check, summary } = makeChecker();

/** Save one SEO field through the real admin page editor. */
async function saveHomepageSeoTitle(session, title) {
    return session('/admin/pages/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            id: '1', title: 'Homepage', slug: 'homepage', url: '/',
            status: 'published', seoTitle: title,
            metaDescription: 'Unchanged description for the restart test.',
            canonicalUrl: '/', indexing: 'index, follow'
        }).toString()
    });
}

(async () => {
    console.log('CONTENT STORE (Phase 1, 21 Dec 2026)\n');
    const db = await migrateAndWipeTestDb();

    // ------------------------------------------------------------------ 1. survives a restart
    {
        const marker = 'Restart survival check ' + Date.now();
        let server = startServer({ port: PORT });
        await server.ready;
        check('first boot loads the content document from PostgreSQL',
            /Content store: PostgreSQL/.test(server.logs()), server.logs().split('\n')[0]);

        const session = await adminSession(server.base);
        const res = await saveHomepageSeoTitle(session, marker);
        check('the admin save is accepted', res.status === 302, 'status ' + res.status);

        const afterSave = await readContentDocument(db);
        check('the edit is committed to PostgreSQL before the redirect is sent',
            afterSave.doc.pages.find(p => p.id === 1).seoTitle === marker,
            JSON.stringify(afterSave.doc.pages.find(p => p.id === 1).seoTitle));

        // the whole point: kill the process, start a new one, the edit is still there
        await server.stop();
        server = startServer({ port: PORT });
        await server.ready;
        const session2 = await adminSession(server.base);
        const editor = await session2('/admin/pages/edit/1');
        const html = await editor.text();
        check('THE HEADLINE: the edit is still there after a full restart',
            html.includes(marker), html.includes(marker) ? '' : 'marker missing from the editor');

        const reloaded = await readContentDocument(db);
        check('the restarted server did not reseed over the edit',
            reloaded.doc.pages.find(p => p.id === 1).seoTitle === marker);
        check('restarting did not write a new version',
            reloaded.version === afterSave.version,
            `version ${afterSave.version} -> ${reloaded.version}`);

        await server.stop();
    }

    // -------------------------------------------------------- 2. the version rows and author
    {
        await migrateAndWipeTestDb();
        const server = startServer({ port: PORT });
        await server.ready;
        const session = await adminSession(server.base);
        await saveHomepageSeoTitle(session, 'Version row check');
        await server.stop();

        const { rows } = await db.query(
            `SELECT version, updated_by, note, changed FROM content.document_versions
              WHERE key = 'site' ORDER BY version DESC LIMIT 1`);
        const latest = rows[0];
        check('a version row is written for the save', !!latest);
        check('the version row records who saved it',
            latest && latest.updated_by && latest.updated_by !== '',
            latest && latest.updated_by);
        check('the version row records why', latest && /page saved/i.test(latest.note), latest && latest.note);
        check('the version row names only the key that changed',
            latest && latest.changed.length === 1 && latest.changed[0] === 'pages',
            latest && latest.changed.join(','));
    }

    // ------------------------------------------------------- 3. optimistic concurrency guard
    {
        await migrateAndWipeTestDb();
        const contentStore = require('../backend/lib/content-store');
        process.env.DATABASE_URL = testDbUrl();
        delete require.cache[require.resolve('../crm/db/client')];

        const current = await contentStore.load();
        const doc = JSON.parse(JSON.stringify(current.doc));
        doc.siteInfo.hospitalName = 'Writer A';
        await contentStore.write(doc, { expectVersion: current.version, by: 'A', note: 'first' });

        // a second writer still holding the old version must be rejected, not merged
        const stale = JSON.parse(JSON.stringify(current.doc));
        stale.siteInfo.hospitalName = 'Writer B';
        let conflict = null;
        try {
            await contentStore.write(stale, { expectVersion: current.version, by: 'B', note: 'second' });
        } catch (e) { conflict = e; }
        check('a save against a stale version is rejected',
            conflict && conflict.name === 'ContentConflict', conflict && conflict.name);

        const after = await contentStore.load();
        check('the rejected save did not overwrite the first writer',
            after.doc.siteInfo.hospitalName === 'Writer A', after.doc.siteInfo.hospitalName);
        check('the rejected save wrote no version row',
            (await contentStore.countVersions()) === 2, String(await contentStore.countVersions()));
    }

    // ------------------------------------------------- 4. the file fallback (no DATABASE_URL)
    {
        backupJsonDb();
        try {
            const marker = 'File store check ' + Date.now();
            // DATABASE_URL empty: a fresh clone with no database must still run
            let server = startServer({ port: PORT, extraEnv: { DATABASE_URL: '', CONTENT_STORE: '' } });
            await server.ready;
            check('with no DATABASE_URL the file store is used',
                /Content store: file/.test(server.logs()),
                (server.logs().match(/Content store: .*/) || [''])[0]);

            const session = await adminSession(server.base);
            await saveHomepageSeoTitle(session, marker);
            await server.stop();

            const onDisk = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.json'), 'utf8'));
            check('the file store saved the edit to data/database.json',
                onDisk.pages.find(p => p.id === 1).seoTitle === marker);

            server = startServer({ port: PORT, extraEnv: { DATABASE_URL: '', CONTENT_STORE: '' } });
            await server.ready;
            const session2 = await adminSession(server.base);
            const html = await (await session2('/admin/pages/edit/1')).text();
            check('the file store reloads the edit after a restart', html.includes(marker));
            await server.stop();
        } finally {
            restoreJsonDb();
        }
    }

    // ------------------------------------------------- 5. CONTENT_STORE=file rollback switch
    {
        backupJsonDb();
        try {
            // database configured, but the switch forces the old behaviour: the Phase 1 panic button
            const server = startServer({ port: PORT, extraEnv: { CONTENT_STORE: 'file' } });
            await server.ready;
            check('CONTENT_STORE=file overrides a configured database',
                /Content store: file/.test(server.logs()),
                (server.logs().match(/Content store: .*/) || [''])[0]);
            await server.stop();
        } finally {
            restoreJsonDb();
        }
    }

    // ----------------------------------------------------- 6. fails closed when unmigrated
    {
        /*
         * Hide the schema by renaming it, rather than dropping it.
         *
         * Dropping it and letting the migration runner rebuild it looks tidier and is a trap: the
         * runner only replays files the ledger does not list, so a later migration that ALTERs
         * these tables (004 adds document_versions.summary) would not be replayed, and the schema
         * would come back subtly incomplete for every suite that runs after this one. That is
         * exactly what happened. A rename needs no rebuild and puts back precisely what was here.
         */
        await db.query('ALTER SCHEMA content RENAME TO content_hidden_by_test');
        try {
            const server = startServer({ port: PORT });
            const exited = await new Promise(resolve => {
                server.child.on('exit', code => resolve(code));
                setTimeout(() => resolve('still running'), 20000).unref();
            });
            check('an unmigrated content store stops the server rather than serving the seed',
                exited === 1, 'exit code ' + exited);
            check('and says what to do about it',
                /content schema is missing|npm run db:migrate/.test(server.logs()),
                server.logs().slice(-200).replace(/\n/g, ' '));
            await server.stop();
        } finally {
            await db.query('ALTER SCHEMA content_hidden_by_test RENAME TO content');
        }
        const rebuilt = await db.query(
            `SELECT count(*)::int AS n FROM information_schema.columns
              WHERE table_schema='content' AND table_name='document_versions' AND column_name='summary'`);
        check('the content schema is intact for the suites that follow',
            rebuilt.rows[0].n === 1, 'summary column present: ' + rebuilt.rows[0].n);
        await migrateAndWipeTestDb();
    }

    summary('CONTENT STORE');
    process.exit(process.exitCode || 0);
})().catch(e => {
    try { restoreJsonDb(); } catch (x) { /* best effort */ }
    console.error(e);
    process.exit(1);
});
