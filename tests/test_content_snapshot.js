/*
 * Phase 1, Checkpoint C (21 Dec 2026): snapshots, and the privacy rule for history.
 *
 * The rule this suite exists to enforce:
 *
 *   NO HISTORY ROW AND NO SNAPSHOT MAY CONTAIN appointments, enquiries, admin accounts,
 *   a phone number from a submission, or a password hash.
 *
 * It is tested by planting all of those in the live document and then proving that what gets
 * written to content.document_versions and to a snapshot file contains none of them — searching
 * the raw text, not just the keys, so a value smuggled in under a different name still fails.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    migrateAndWipeTestDb, testDbUrl, readContentDocument, adminSession, startServer, makeChecker
} = require('./helpers/test-harness');

const PORT = 3224;
const { check, summary } = makeChecker();

// Values planted in the live document; none may ever appear in history or a snapshot.
const PLANTED = {
    phone: '9876500011',
    patientName: 'TEST Patient Rohini Sharma',
    enquiryPhone: '9876500022',
    hash: '$argon2id$v=19$m=19456,t=2,p=1$PLANTEDSALT$PLANTEDHASHVALUE',
    legacyHash: 'c0ffee1234567890abcdefc0ffee1234567890abcdefc0ffee1234567890abcd'
};

const SNAP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nbr-snapshots-'));

/* The version that existed before the records were planted. Captured rather than worked out as
 * "the live version minus one": logging in migrates the admin password and writes a version of
 * its own, so counting backwards silently points at the wrong row. */
let versionBeforePlanting = null;

(async () => {
    console.log('SNAPSHOTS AND HISTORY PRIVACY (Phase 1C, 21 Dec 2026)\n');
    const db = await migrateAndWipeTestDb();
    process.env.DATABASE_URL = testDbUrl();
    process.env.SNAPSHOT_DIR = SNAP_DIR;

    delete require.cache[require.resolve('../backend/lib/content-store')];
    delete require.cache[require.resolve('../backend/lib/content-snapshot')];
    const contentStore = require('../backend/lib/content-store');
    const snapshot = require('../backend/lib/content-snapshot');

    // --------------------------------------------------- 1. plant the data and save
    {
        const current = await contentStore.load();
        versionBeforePlanting = current.version;
        const doc = JSON.parse(JSON.stringify(current.doc));
        doc.appointments = [{ id: 1, name: PLANTED.patientName, phone: PLANTED.phone, department: 'Maternity & Obstetrics' }];
        doc.enquiries = [{ id: 1, name: 'TEST Enquirer', phone: PLANTED.enquiryPhone, message: 'please call back' }];
        // Planted BESIDE the real admin, not over it: replacing the real account's hash would
        // stop this suite logging in, and the point is to check what leaks, not to break auth.
        doc.admins = [
            ...doc.admins,
            { id: 9201, username: 'planted-super', name: 'Planted', role: 'SuperAdmin', argon2Hash: PLANTED.hash },
            { id: 9202, username: 'planted-legacy', role: 'Moderator', passwordHash: PLANTED.legacyHash }
        ];
        doc.siteInfo.tagline = 'A content change saved alongside the records';
        await contentStore.write(doc, { expectVersion: current.version, by: 'test', note: 'plant records' });

        const live = await readContentDocument(db);
        check('the LIVE document still holds the records and accounts (the site needs them)',
            live.doc.appointments.length === 1 && live.doc.enquiries.length === 1
            && live.doc.admins.length >= 2,
            `appointments=${live.doc.appointments.length} enquiries=${live.doc.enquiries.length} admins=${live.doc.admins.length}`);
    }

    // --------------------------------------------------- 2. the history row holds none of it
    {
        const { rows } = await db.query(
            `SELECT doc::text AS raw, doc FROM content.document_versions
              WHERE key='site' ORDER BY version DESC LIMIT 1`);
        const raw = rows[0].raw;
        const stored = rows[0].doc;

        check('the history row has no appointments key', !('appointments' in stored));
        check('the history row has no enquiries key', !('enquiries' in stored));
        check('the history row has no admins key', !('admins' in stored));

        check('NO PATIENT NAME in the history row', !raw.includes(PLANTED.patientName));
        check('NO APPOINTMENT PHONE NUMBER in the history row', !raw.includes(PLANTED.phone));
        check('NO ENQUIRY PHONE NUMBER in the history row', !raw.includes(PLANTED.enquiryPhone));
        check('NO ARGON2 HASH in the history row', !raw.includes(PLANTED.hash) && !raw.includes('argon2'));
        check('NO LEGACY PASSWORD HASH in the history row', !raw.includes(PLANTED.legacyHash));

        check('but the content change IS in the history row',
            stored.siteInfo.tagline === 'A content change saved alongside the records',
            stored.siteInfo && stored.siteInfo.tagline);
    }

    // --------------------------------------------------- 3. every row, not just the newest
    {
        const { rows } = await db.query(
            `SELECT count(*)::int AS total,
                    count(*) FILTER (WHERE doc ?| array['appointments','enquiries','admins'])::int AS withkeys,
                    count(*) FILTER (WHERE doc::text LIKE '%argon2%' OR doc::text LIKE '%passwordHash%')::int AS withhash
               FROM content.document_versions WHERE key='site'`);
        check('NOT ONE history row contains a record or account key',
            rows[0].withkeys === 0, `${rows[0].withkeys} of ${rows[0].total} rows`);
        check('NOT ONE history row contains a hash anywhere in its text',
            rows[0].withhash === 0, `${rows[0].withhash} of ${rows[0].total} rows`);
    }

    // --------------------------------------------------- 4. the snapshot holds none of it
    {
        const result = await snapshot.writeSnapshot({ log: () => {}, warn: () => {} });
        check('a snapshot is written', !!result.file, result.error || result.skipped || '');

        const raw = fs.readFileSync(result.file, 'utf8');
        const parsed = JSON.parse(raw);

        check('the snapshot has no appointments key', !('appointments' in parsed.content));
        check('the snapshot has no enquiries key', !('enquiries' in parsed.content));
        check('the snapshot has no admins key', !('admins' in parsed.content));

        check('NO PATIENT NAME in the snapshot', !raw.includes(PLANTED.patientName));
        check('NO APPOINTMENT PHONE NUMBER in the snapshot', !raw.includes(PLANTED.phone));
        check('NO ENQUIRY PHONE NUMBER in the snapshot', !raw.includes(PLANTED.enquiryPhone));
        check('NO ARGON2 HASH in the snapshot', !raw.includes(PLANTED.hash) && !raw.includes('argon2'));
        check('NO LEGACY PASSWORD HASH in the snapshot', !raw.includes(PLANTED.legacyHash));

        check('but the content IS in the snapshot',
            Array.isArray(parsed.content.pages) && parsed.content.pages.length > 0
            && Array.isArray(parsed.content.departments),
            `pages=${(parsed.content.pages || []).length}`);
        check('the snapshot records which version it is', parsed.version > 0, String(parsed.version));
        check('and when it was taken, in IST', /IST$/.test(parsed.takenAtIST || ''), parsed.takenAtIST);
        check('and says in the file what it deliberately leaves out',
            /Appointments, enquiries and admin accounts are deliberately not included/.test(parsed.note));
    }

    // --------------------------------------------------- 5. the JSON endpoint leaks nothing
    {
        const server = startServer({ port: PORT, extraEnv: { SNAPSHOT_DIR: SNAP_DIR } });
        await server.ready;
        try {
            const session = await adminSession(server.base);
            const live = await readContentDocument(db);
            const res = await session(`/admin/history/${live.version}.json`);
            const body = await res.text();
            check('the history JSON endpoint serves a version', res.status === 200, 'status ' + res.status);
            check('NO PATIENT DATA from the endpoint',
                !body.includes(PLANTED.patientName) && !body.includes(PLANTED.phone)
                && !body.includes(PLANTED.enquiryPhone));
            check('NO CREDENTIAL from the endpoint',
                !body.includes(PLANTED.hash) && !body.includes(PLANTED.legacyHash)
                && !body.includes('argon2'));

            // and the screen itself
            const html = await (await session('/admin/history')).text();
            check('NO PATIENT DATA on the history screen',
                !html.includes(PLANTED.patientName) && !html.includes(PLANTED.phone));
            check('NO CREDENTIAL on the history screen',
                !html.includes(PLANTED.hash) && !html.includes(PLANTED.legacyHash));
        } finally {
            await server.stop();
        }
    }

    // --------------------------------------------------- 6. restore still works without them
    {
        // The protected keys are no longer IN a version row, so restore has to take them from
        // the live document. If that were wrong, a restore would wipe the admin account and lock
        // everybody out — the most expensive possible failure of this change.
        const before = await readContentDocument(db);
        const target = versionBeforePlanting;
        const result = await contentStore.restoreVersion(target, { by: 'test' });
        const after = await readContentDocument(db);

        check('a restore still succeeds when history holds content only', result.version === before.version + 1,
            `${before.version} -> ${result.version}`);
        check('THE ADMIN ACCOUNTS SURVIVE THE RESTORE', after.doc.admins.length >= 3,
            'admins: ' + after.doc.admins.length);
        check('the planted password hash is still the live one',
            !!after.doc.admins.find(a => a.username === 'planted-super' && a.argon2Hash === PLANTED.hash));
        check('and the real admin account is untouched',
            !!after.doc.admins.find(a => a.username === (process.env.ADMIN_USERNAME || 'admin')));
        check('the appointment survives the restore', after.doc.appointments.length === 1);
        check('the enquiry survives the restore', after.doc.enquiries.length === 1);
        check('and the content was rolled back', after.doc.siteInfo.tagline !== 'A content change saved alongside the records',
            after.doc.siteInfo.tagline);
    }

    // --------------------------------------------------- 7. pruning cannot fill a disk
    {
        for (const day of ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05']) {
            fs.writeFileSync(path.join(SNAP_DIR, `content-${day}.json`), '{}', 'utf8');
        }
        const keepTo = 3;
        const realKeep = snapshot.KEEP;
        check('snapshots are listed newest first',
            snapshot.list()[0].file > snapshot.list()[snapshot.list().length - 1].file);

        process.env.SNAPSHOT_KEEP = String(keepTo);
        delete require.cache[require.resolve('../backend/lib/content-snapshot')];
        const pruning = require('../backend/lib/content-snapshot');
        pruning.prune({ warn: () => {} });
        const left = pruning.list();
        check('pruning keeps only the newest few', left.length === keepTo,
            `${left.length} left, wanted ${keepTo}`);
        check('and it keeps the NEWEST, not the oldest',
            left.every(f => f.file >= 'content-2026-01-04.json'), left.map(f => f.file).join(', '));
        check('the default retention is a sensible number of days', realKeep >= 7,
            String(realKeep));
        delete process.env.SNAPSHOT_KEEP;
    }

    // --------------------------------------------------- 8. a failure must not break the site
    {
        process.env.SNAPSHOT_DIR = path.join(SNAP_DIR, 'a-file-not-a-directory', 'deeper');
        fs.writeFileSync(path.join(SNAP_DIR, 'a-file-not-a-directory'), 'not a directory', 'utf8');
        delete require.cache[require.resolve('../backend/lib/content-snapshot')];
        const broken = require('../backend/lib/content-snapshot');
        const result = await broken.writeSnapshot({ log: () => {}, warn: () => {} });
        check('a snapshot that cannot be written reports instead of throwing',
            !!result.error, JSON.stringify(result).slice(0, 90));
        process.env.SNAPSHOT_DIR = SNAP_DIR;
    }

    summary('SNAPSHOTS AND HISTORY PRIVACY');
    fs.rmSync(SNAP_DIR, { recursive: true, force: true });
    process.exit(process.exitCode || 0);
})().catch(e => {
    try { fs.rmSync(SNAP_DIR, { recursive: true, force: true }); } catch (x) { /* best effort */ }
    console.error(e);
    process.exit(1);
});
