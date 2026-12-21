/*
 * Phase 1 (21 Dec 2026): content migrations — how a developer's content change reaches
 * production now that the database, not data/database.seed.json, is the content.
 *
 * This suite proves the second promise of the phase: A DEPLOY DOES NOT OVERWRITE CMS EDITS.
 * Three independent things have to hold, and each is tested here:
 *   1. the seed is not read once a document exists;
 *   2. a migration changes only the fields it names;
 *   3. a migration runs exactly once, so a redeploy cannot reapply it over a later edit.
 *
 * Migrations are loaded from a temporary directory, so the suite never depends on whatever
 * real migrations happen to exist in tools/content-migrations/.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    migrateAndWipeTestDb, testDbUrl, readContentDocument, makeChecker
} = require('./helpers/test-harness');

const { check, summary } = makeChecker();

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nbr-content-migrations-'));

function writeMigration(name, body) {
    fs.writeFileSync(path.join(TMP, name), body, 'utf8');
    // each test rewrites files under the same names; drop the cached module
    delete require.cache[require.resolve(path.join(TMP, name))];
}

(async () => {
    console.log('CONTENT MIGRATIONS (Phase 1, 21 Dec 2026)\n');
    const db = await migrateAndWipeTestDb();

    // the modules under test talk to the test database
    process.env.DATABASE_URL = testDbUrl();
    delete require.cache[require.resolve('../crm/db/client')];
    delete require.cache[require.resolve('../backend/lib/content-store')];
    const contentStore = require('../backend/lib/content-store');
    const contentMigrations = require('../backend/lib/content-migrations');

    // a minimal stand-in for the db singleton: the runner only needs these four members
    const fakeDb = {
        data: null,
        isPreview: () => false,
        storeMode: () => 'postgres',
        reload: async () => { fakeDb.data = (await contentStore.load()).doc; }
    };

    // ------------------------------------------------------- 1. applies once, then never again
    {
        writeMigration('001-set-hospital-tagline.js', `
            module.exports = {
                summary: 'Set the site tagline (developer wins)',
                up(doc) { doc.siteInfo.tagline = 'Set by migration 001'; }
            };`);

        const first = await contentMigrations.runPending({ db: fakeDb, dir: TMP, log: () => {} });
        check('a pending migration is applied', first.includes('001-set-hospital-tagline.js'), first.join(','));

        let doc = (await readContentDocument(db)).doc;
        check('it changed the field it names', doc.siteInfo.tagline === 'Set by migration 001', doc.siteInfo.tagline);

        const { rows: ledger } = await db.query('SELECT name, summary FROM content.content_migrations');
        check('it is recorded in the ledger', ledger.length === 1 && ledger[0].name === '001-set-hospital-tagline.js',
            ledger.map(r => r.name).join(','));
        check('the ledger keeps the summary', /developer wins/.test(ledger[0].summary), ledger[0].summary);

        const versionBefore = (await readContentDocument(db)).version;
        const second = await contentMigrations.runPending({ db: fakeDb, dir: TMP, log: () => {} });
        check('running it again applies nothing', second.length === 0, second.join(','));
        check('and writes no new version',
            (await readContentDocument(db)).version === versionBefore,
            `version ${versionBefore} -> ${(await readContentDocument(db)).version}`);
    }

    // ------------------------- 2. THE KEY ONE: a redeploy does not undo a CMS edit elsewhere
    {
        // The SEO team edits a different field of the same object, after the migration ran.
        let current = await contentStore.load();
        const edited = JSON.parse(JSON.stringify(current.doc));
        edited.siteInfo.hospitalName = 'Edited in the CMS after the migration';
        await contentStore.write(edited, {
            expectVersion: current.version, by: 'SEO team', note: 'Hospital settings updated'
        });

        // a redeploy: the runner runs again, exactly as it does at every boot
        const applied = await contentMigrations.runPending({ db: fakeDb, dir: TMP, log: () => {} });
        check('a redeploy reapplies nothing', applied.length === 0, applied.join(','));

        const doc = (await readContentDocument(db)).doc;
        check('THE KEY ONE: the CMS edit survives the redeploy',
            doc.siteInfo.hospitalName === 'Edited in the CMS after the migration', doc.siteInfo.hospitalName);
        check('and the migration\'s own field is untouched',
            doc.siteInfo.tagline === 'Set by migration 001', doc.siteInfo.tagline);
    }

    // --------------------------------------- 3. a later migration touches only its own fields
    {
        // The SEO team's value is in place; a new migration changes a neighbouring field only.
        writeMigration('002-set-site-cin.js', `
            module.exports = {
                summary: 'Set the CIN in the footer (developer wins)',
                up(doc) { doc.siteInfo.cin = 'U85110CT2026PLC000000'; }
            };`);

        const applied = await contentMigrations.runPending({ db: fakeDb, dir: TMP, log: () => {} });
        check('the new migration is applied', applied.includes('002-set-site-cin.js'), applied.join(','));

        const doc = (await readContentDocument(db)).doc;
        check('it set its own field', doc.siteInfo.cin === 'U85110CT2026PLC000000', doc.siteInfo.cin);
        check('it left the CMS edit alone',
            doc.siteInfo.hospitalName === 'Edited in the CMS after the migration', doc.siteInfo.hospitalName);
        check('it left the earlier migration alone',
            doc.siteInfo.tagline === 'Set by migration 001', doc.siteInfo.tagline);

        const { rows } = await db.query(
            `SELECT note, changed FROM content.document_versions WHERE key = 'site' ORDER BY version DESC LIMIT 1`);
        check('the version note names the migration', /002-set-site-cin/.test(rows[0].note), rows[0].note);
        check('the version names only siteInfo as changed',
            rows[0].changed.length === 1 && rows[0].changed[0] === 'siteInfo', rows[0].changed.join(','));
    }

    // ------------------------------------------ 4. ctx.expect skips instead of clobbering
    {
        writeMigration('003-retitle-with-expect.js', `
            module.exports = {
                summary: 'Replace a speciality SEO title, only if nobody has edited it',
                up(doc, ctx) {
                    const dept = doc.departments.find(d => d.slug === 'gynaecology');
                    if (ctx.expect(dept, 'seoTitle', 'a value that is definitely not stored')) {
                        dept.seoTitle = 'Should never be written';
                    }
                }
            };`);

        const before = (await readContentDocument(db)).doc
            .departments.find(d => d.slug === 'gynaecology').seoTitle;
        const logs = [];
        const applied = await contentMigrations.runPending({ db: fakeDb, dir: TMP, log: m => logs.push(m) });
        check('a migration with a failed expectation still completes',
            applied.includes('003-retitle-with-expect.js'), applied.join(','));

        const after = (await readContentDocument(db)).doc
            .departments.find(d => d.slug === 'gynaecology').seoTitle;
        check('ctx.expect left the stored value alone', after === before, `${before} -> ${after}`);
        check('and warned about it', logs.some(l => /stored value has changed/.test(l)),
            logs.join(' | ').slice(0, 150));
        check('and is recorded, so it will not retry',
            (await contentStore.appliedMigrations()).has('003-retitle-with-expect.js'));
    }

    // ------------------------------------------------- 5. ctx.expect writes when it matches
    {
        const dept0 = (await readContentDocument(db)).doc.departments.find(d => d.slug === 'gynaecology');
        writeMigration('004-retitle-matching.js', `
            module.exports = {
                summary: 'Replace a speciality SEO title that is still the expected one',
                up(doc, ctx) {
                    const dept = doc.departments.find(d => d.slug === 'gynaecology');
                    if (ctx.expect(dept, 'seoTitle', ${JSON.stringify(dept0.seoTitle)})) {
                        dept.seoTitle = 'Written because the expectation held';
                    }
                }
            };`);
        await contentMigrations.runPending({ db: fakeDb, dir: TMP, log: () => {} });
        const after = (await readContentDocument(db)).doc
            .departments.find(d => d.slug === 'gynaecology').seoTitle;
        check('ctx.expect writes when the stored value is the expected one',
            after === 'Written because the expectation held', after);
    }

    // ------------------------------- 6. the seed is not read once a document exists
    {
        // Phase 1's first promise: a deploy no longer replays data/database.seed.json over the
        // live content. Proved by loading the server's own database module against a document
        // that differs from the seed and checking it keeps the document.
        const marker = 'Document value, not the seed';
        const current = await contentStore.load();
        const doc = JSON.parse(JSON.stringify(current.doc));
        doc.siteInfo.hospitalName = marker;
        await contentStore.write(doc, { expectVersion: current.version, by: 'test', note: 'set marker' });

        const seedName = JSON.parse(fs.readFileSync(
            path.join(__dirname, '..', 'data', 'database.seed.json'), 'utf8')).siteInfo.hospitalName;
        check('the seed holds a different value, so the check is meaningful',
            seedName !== marker, `seed: ${seedName}`);

        delete require.cache[require.resolve('../backend/database')];
        const freshDb = require('../backend/database');
        await freshDb.load();
        check('a fresh boot serves the document, not the seed',
            freshDb.getSiteInfo().hospitalName === marker, freshDb.getSiteInfo().hospitalName);
    }

    // ----------------------------------------------- 7. pending() reports without applying
    {
        writeMigration('005-not-applied-yet.js', `
            module.exports = { summary: 'Never applied in this suite', up(doc) { doc.siteInfo.tagline = 'x'; } };`);
        const waiting = await contentMigrations.pending({ db: fakeDb, dir: TMP });
        check('pending() lists only what has not run',
            waiting.length === 1 && waiting[0] === '005-not-applied-yet.js', waiting.join(','));
        const doc = (await readContentDocument(db)).doc;
        check('pending() changed nothing', doc.siteInfo.tagline === 'Set by migration 001', doc.siteInfo.tagline);
    }

    // --------------------------------------------- 8. badly named files are ignored
    {
        writeMigration('notes.txt', 'not a migration');
        fs.writeFileSync(path.join(TMP, 'draft-idea.js'), 'module.exports = {};', 'utf8');
        const files = contentMigrations.migrationFiles(TMP);
        check('only NNN-name.js files are treated as migrations',
            files.every(f => /^\d{3}-[a-z0-9-]+\.js$/.test(f)) && !files.includes('draft-idea.js'),
            files.join(','));
    }

    summary('CONTENT MIGRATIONS');
    fs.rmSync(TMP, { recursive: true, force: true });
    process.exit(process.exitCode || 0);
})().catch(e => {
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { /* best effort */ }
    console.error(e);
    process.exit(1);
});
