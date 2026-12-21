/*
 * Phase 1, Checkpoint B (21 Dec 2026): /admin/history — version history and one-click restore.
 *
 * Two things are being proved here.
 *
 *   1. The screen is usable by the person who needs it. The SEO team and the hospital's
 *      administrator read this page, so the tests assert the actual wording: a change is a
 *      sentence, a time is Indian Standard Time, and restoring takes a typed confirmation.
 *
 *   2. A restore cannot lose anything. The content document also holds real appointments,
 *      real enquiries and the admin password hash. The headline test here restores an old
 *      version over a document that has gained an enquiry since, and proves the enquiry is
 *      still there and the password still works.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const {
    migrateAndWipeTestDb, testDbUrl, readContentDocument, adminSession, startServer, makeChecker
} = require('./helpers/test-harness');
const contentDiff = require('../backend/lib/content-diff');

const PORT = 3222;
const { check, summary } = makeChecker();

const POST = { 'Content-Type': 'application/x-www-form-urlencoded' };
const form = obj => new URLSearchParams(obj).toString();

/** Save one SEO field through the real page editor, so the history row is a real one. */
function saveSeoTitle(session, page, title) {
    return session('/admin/pages/save', {
        method: 'POST', headers: POST, body: form({
            id: String(page.id), title: page.title, slug: page.slug, url: page.url,
            status: 'published', seoTitle: title,
            metaDescription: page.metaDescription || '', canonicalUrl: page.canonicalUrl || '',
            indexing: page.indexing || 'index, follow'
        })
    });
}

(async () => {
    console.log('CONTENT HISTORY + RESTORE (Phase 1B, 21 Dec 2026)\n');
    const db = await migrateAndWipeTestDb();

    // ------------------------------------------------- 1. the differ, on its own
    {
        const before = {
            pages: [{ id: 1, title: 'Homepage', seoTitle: 'Old', metaDescription: 'Old d', status: 'published' }],
            siteInfo: { hospitalName: 'NBWCCC', appointmentNumber: '0771 6515000' },
            doctors: [{ id: 5, name: 'Dr. Anuj Gautam', overview: 'text' }],
            blogs: [{ id: 9, title: 'Caring for a newborn', status: 'published' }],
            admins: [{ username: 'admin', passwordHash: 'MUST-NOT-APPEAR' }],
            enquiries: []
        };
        const clone = () => JSON.parse(JSON.stringify(before));
        const lines = after => contentDiff.describeChanges(before, after);

        let a = clone(); a.pages[0].seoTitle = 'New';
        check('a page SEO title reads as a sentence',
            lines(a)[0] === 'Page "Homepage": SEO title changed', lines(a)[0]);

        a = clone(); a.pages[0].seoTitle = 'X'; a.pages[0].metaDescription = 'Y';
        check('two fields are joined with "and"',
            lines(a)[0] === 'Page "Homepage": SEO title and meta description changed', lines(a)[0]);

        a = clone(); a.pages[0].status = 'draft';
        check('a publish change reads as an action, not a field',
            lines(a)[0] === 'Page "Homepage": unpublished', lines(a)[0]);

        a = clone(); a.doctors.push({ id: 7, name: 'Dr. Devraj Singh Rathore' });
        check('a new doctor is named', lines(a)[0].includes('Dr. Devraj Singh Rathore')
            && lines(a)[0].includes('added'), lines(a)[0]);

        a = clone(); a.doctors = [];
        check('a removed doctor is named', lines(a)[0].includes('removed'), lines(a)[0]);

        a = clone(); a.siteInfo.appointmentNumber = '0771 1234567';
        check('a settings change names the setting in plain words',
            lines(a)[0] === 'Hospital Settings: appointment number changed', lines(a)[0]);

        // the one that matters: a password change must never put the hash on screen
        a = clone(); a.admins[0].passwordHash = 'A-DIFFERENT-SECRET';
        const adminLines = lines(a).join(' | ');
        check('a password change says only "Admin accounts changed"',
            adminLines === 'Admin accounts changed', adminLines);
        check('NO CREDENTIAL IS EVER PRINTED',
            !adminLines.includes('MUST-NOT-APPEAR') && !adminLines.includes('A-DIFFERENT-SECRET')
            && !/hash/i.test(adminLines), adminLines);

        a = clone(); a.enquiries.push({ id: 1, name: 'someone' });
        check('an enquiry arriving is counted, not detailed',
            lines(a)[0] === '1 new enquiry', lines(a)[0]);

        a = clone(); a.pages[0].lastModified = 123; a.pages[0].revisions = [1];
        check('CMS bookkeeping produces no line at all',
            lines(a).length === 1 && lines(a)[0] === 'Saved with no change to the content',
            lines(a).join(' | '));

        // the comparison has to survive a round trip through jsonb, which reorders object keys
        a = clone();
        a.admins = [{ passwordHash: 'MUST-NOT-APPEAR', username: 'admin' }];   // same data, keys swapped
        a.pages[0].seoTitle = 'New';
        check('a key-order difference is NOT reported as a change',
            lines(a).length === 1 && lines(a)[0] === 'Page "Homepage": SEO title changed',
            lines(a).join(' | '));

        // no key names anywhere in the output
        const everyLine = [];
        for (const field of ['seoTitle', 'metaDescription', 'canonicalUrl']) {
            const x = clone(); x.pages[0][field] = 'changed';
            everyLine.push(...lines(x));
        }
        check('no camelCase key names reach the screen',
            !everyLine.some(l => /[a-z][A-Z]/.test(l)), everyLine.join(' | '));

        check('a long list is summarised rather than endless', (() => {
            const many = clone();
            many.doctors = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, name: 'Dr. ' + i }));
            const out = contentDiff.describeChanges(before, many);
            return out.length === contentDiff.MAX_LINES + 1 && /more changes$/.test(out[out.length - 1]);
        })());
    }

    // ------------------------------------------------- 2. IST, not the server's clock
    {
        // 11:05 UTC is 16:35 IST — the test fails if anyone switches to toLocaleString()
        const text = contentDiff.formatIST('2026-12-21T11:05:00Z');
        check('timestamps are rendered in IST', text === '21 Dec 2026, 4:35 pm IST', text);
        check('the zone is named on screen', /IST$/.test(text), text);
        check('a bad date does not crash the screen', contentDiff.formatIST('nonsense') === '');
    }

    // ------------------------------------------------- 3. the screen
    const server = startServer({ port: PORT });
    await server.ready;
    const session = await adminSession(server.base);

    try {
        const { doc } = await readContentDocument(db);
        const target = doc.pages.find(p => String(p.id) !== '1' && p.slug && p.seoTitle);
        const originalTitle = target.seoTitle;

        await saveSeoTitle(session, target, 'History screen check');

        let html = await (await session('/admin/history')).text();
        check('the history screen loads for a Super Admin', html.includes('Content History'));
        check('it explains itself without jargon',
            html.includes('Every change to the website, saved automatically'));
        check('it shows the change in plain English',
            html.includes('SEO title changed'), (html.match(/Page &quot;[^<]*/) || [''])[0]);
        check('it shows an IST timestamp', /\d{2} \w{3} \d{4}, \d{1,2}:\d{2} [ap]m IST/.test(html));
        check('it marks which version is live now', html.includes('Live on the website now'));
        check('it offers a clearly labelled restore button', html.includes('Restore this version'));
        check('it promises records are safe',
            html.includes('Appointments, enquiries and login accounts are never rolled back'));
        check('the confirmation asks for a typed word',
            html.includes('to confirm') && html.includes('name="confirm"'));
        check('no raw key names are rendered on the screen',
            !/>\s*(seoTitle|metaDescription|canonicalUrl)\s*</.test(html));

        // ------------------------------------------- 4. restore needs the typed confirmation
        const liveBefore = (await readContentDocument(db)).version;
        let res = await session(`/admin/history/restore/${liveBefore - 1}`, {
            method: 'POST', headers: POST, body: form({ confirm: '' })
        });
        check('a restore with no confirmation is refused',
            (await readContentDocument(db)).version === liveBefore,
            `still on version ${(await readContentDocument(db)).version}`);
        check('and says what to do', /Type RESTORE/.test(decodeURIComponent(res.headers.get('location') || '')),
            res.headers.get('location'));

        res = await session(`/admin/history/restore/${liveBefore - 1}`, {
            method: 'POST', headers: POST, body: form({ confirm: 'yes please' })
        });
        check('a restore confirmed with the wrong word is refused',
            (await readContentDocument(db)).version === liveBefore);

        // --------------------------- 5. THE HEADLINE: a restore cannot lose an enquiry
        {
            // An enquiry arrives and the password is upgraded AFTER the version we restore to.
            const current = await readContentDocument(db);
            const live = JSON.parse(JSON.stringify(current.doc));
            live.enquiries.push({ id: 9001, name: 'TEST Arrived After The Version', phone: '9000000001' });
            live.appointments.push({ id: 9002, name: 'TEST Booked After The Version' });
            const adminHashBefore = live.admins[0] && (live.admins[0].argon2Hash || live.admins[0].passwordHash);

            const contentStore = require('../backend/lib/content-store');
            process.env.DATABASE_URL = testDbUrl();
            await contentStore.write(live, {
                expectVersion: current.version, by: 'test', note: 'an enquiry and a booking arrive'
            });

            const restoreTo = liveBefore - 1;   // a version from before the enquiry existed
            const atThatTime = await contentStore.getVersion(restoreTo);
            /*
             * Since Checkpoint C a version row holds content keys only, so the version being
             * restored does not merely predate this enquiry — it contains no enquiries at all.
             * That is the stronger guarantee, and it is what makes the restore below meaningful:
             * the enquiry can only survive because restore takes it from the LIVE document.
             */
            check('the version being restored contains no enquiries at all',
                atThatTime.doc.enquiries === undefined,
                'enquiries key present: ' + ('enquiries' in atThatTime.doc));

            const before = (await readContentDocument(db)).version;
            res = await session(`/admin/history/restore/${restoreTo}`, {
                method: 'POST', headers: POST, body: form({ confirm: 'RESTORE' })
            });
            check('the restore is accepted', res.status === 302, 'status ' + res.status);

            const after = await readContentDocument(db);
            check('THE HEADLINE: the enquiry that arrived later is still there',
                after.doc.enquiries.some(e => e.id === 9001),
                'enquiries: ' + after.doc.enquiries.length);
            check('THE HEADLINE: the appointment that arrived later is still there',
                after.doc.appointments.some(a => a.id === 9002));
            check('the admin password was not rolled back',
                (after.doc.admins[0] && (after.doc.admins[0].argon2Hash || after.doc.admins[0].passwordHash))
                === adminHashBefore);
            check('and the admin can still log in afterwards', !!(await adminSession(server.base)));

            check('the content itself WAS rolled back',
                after.doc.pages.find(p => p.id === target.id).seoTitle
                === atThatTime.doc.pages.find(p => p.id === target.id).seoTitle,
                after.doc.pages.find(p => p.id === target.id).seoTitle);

            check('history moved forward, it was not rewound',
                after.version === before + 1, `${before} -> ${after.version}`);

            const { rows } = await db.query(
                `SELECT note, summary, updated_by FROM content.document_versions
                  WHERE key='site' ORDER BY version DESC LIMIT 1`);
            check('the restore is itself recorded in the history',
                /Restored the content of version/.test(rows[0].note), rows[0].note);
            check('and records who did it', !!rows[0].updated_by, rows[0].updated_by);
            check('and describes the restore in plain English',
                rows[0].summary.length > 0 && rows[0].summary.some(l => /SEO title|Page /.test(l)),
                rows[0].summary.join(' | '));
        }

        // ------------------------------------------- 6. the restore can itself be undone
        {
            const live = (await readContentDocument(db)).version;
            const html2 = await (await session('/admin/history')).text();
            check('the restore appears at the top of the screen',
                html2.includes('Restored the content of version'));

            res = await session(`/admin/history/restore/${live - 1}`, {
                method: 'POST', headers: POST, body: form({ confirm: 'RESTORE' })
            });
            const back = await readContentDocument(db);
            check('undoing the restore puts the newer content back',
                back.doc.pages.find(p => p.id === target.id).seoTitle === 'History screen check',
                back.doc.pages.find(p => p.id === target.id).seoTitle);
            check('and that undo is a new version too', back.version === live + 1);
        }

        // ------------------------------------------- 7. the JSON view and bad input
        {
            res = await session('/admin/history/2.json');
            check('a version can be inspected as JSON', res.status === 200, 'status ' + res.status);
            const body = JSON.parse(await res.text());
            check('and it is the stored document', Array.isArray(body.pages) && !!body.siteInfo);

            res = await session('/admin/history/999999.json');
            check('a version that does not exist is a clean 404', res.status === 404);
            res = await session('/admin/history/abc.json');
            check('a nonsense version number is refused', res.status === 400 || res.status === 404,
                'status ' + res.status);
            res = await session('/admin/history/restore/999999', {
                method: 'POST', headers: POST, body: form({ confirm: 'RESTORE' })
            });
            check('restoring a version that does not exist does not change anything',
                /no version/.test(decodeURIComponent(res.headers.get('location') || '')),
                res.headers.get('location'));
        }

        // ------------------------------------------- 8. not reachable without a login
        {
            const anon = await fetch(server.base + '/admin/history', { redirect: 'manual' });
            check('a logged-out visitor is sent to the login page',
                anon.status === 302 && /\/admin\/login/.test(anon.headers.get('location') || ''),
                `${anon.status} ${anon.headers.get('location')}`);
            const anonPost = await fetch(server.base + '/admin/history/restore/2', {
                method: 'POST', headers: POST, body: form({ confirm: 'RESTORE' }), redirect: 'manual'
            });
            check('and cannot restore anything',
                anonPost.status === 302 && /\/admin\/login/.test(anonPost.headers.get('location') || ''),
                String(anonPost.status));
        }

        // ------------------------- 7b. ordinary saving still works after a restore
        {
            /*
             * A restore writes through contentStore directly rather than through db.save(), so
             * the running server's idea of the live version is stale until db.reload() catches
             * up. If that resync were missed, the next ordinary CMS save would be rejected as a
             * conflict and the admin would be stuck — so prove a plain save still goes through.
             */
            const before = (await readContentDocument(db)).version;
            const res = await saveSeoTitle(session, target, 'Saved after a restore');
            check('an ordinary save still works straight after a restore',
                res.status === 302, 'status ' + res.status);
            const after = await readContentDocument(db);
            check('and it was committed, not rejected as a conflict',
                after.doc.pages.find(p => p.id === target.id).seoTitle === 'Saved after a restore'
                && after.version === before + 1,
                `${before} -> ${after.version}`);
        }

        // restore the page's original title so the suite leaves known content behind
        await saveSeoTitle(session, target, originalTitle);
    } finally {
        await server.stop();
    }

    // --------------------------------- 9. a Moderator cannot see or restore anything
    {
        /*
         * The moderator is added to the stored document and then a FRESH server is started.
         * Writing to the database does not reach a running server: the document is held in
         * memory and loaded once at boot. That is the design (one instance, no per-request
         * query), and this test is written the way the deploy runbook says to work with it.
         */
        const argon2 = require('argon2');
        const { ARGON2_OPTIONS } = require('../backend/lib/admin-auth');
        const contentStore = require('../backend/lib/content-store');
        process.env.DATABASE_URL = testDbUrl();

        const modPassword = 'moderator-test-' + Date.now();
        const cur = await contentStore.load();
        const withMod = JSON.parse(JSON.stringify(cur.doc));
        withMod.admins = withMod.admins.filter(a => a.username !== 'test-moderator');
        withMod.admins.push({
            id: 9100, username: 'test-moderator', name: 'Test Moderator', role: 'Moderator',
            argon2Hash: await argon2.hash(modPassword, { type: argon2.argon2id, ...ARGON2_OPTIONS })
        });
        await contentStore.write(withMod, {
            expectVersion: cur.version, by: 'test', note: 'added a moderator for the access test'
        });

        const modServer = startServer({ port: PORT });
        await modServer.ready;
        try {
            const login = await fetch(modServer.base + '/admin/login', {
                method: 'POST', headers: POST, redirect: 'manual',
                body: form({ username: 'test-moderator', password: modPassword })
            });
            const cookie = (login.headers.getSetCookie ? login.headers.getSetCookie()
                : [login.headers.get('set-cookie')]).filter(Boolean).map(c => c.split(';')[0]).join('; ');
            check('the Moderator is logged in (302 to the dashboard)',
                login.status === 302 && !/\/admin\/login/.test(login.headers.get('location') || ''),
                `${login.status} ${login.headers.get('location')}`);

            const asMod = url => fetch(modServer.base + url, { headers: { Cookie: cookie }, redirect: 'manual' });
            let r = await asMod('/admin/history');
            check('a Moderator is refused the history screen (403)', r.status === 403, 'status ' + r.status);
            r = await asMod('/admin/history/2.json');
            check('and cannot read a stored version as JSON', r.status === 403, 'status ' + r.status);
            r = await fetch(modServer.base + '/admin/history/restore/2', {
                method: 'POST', headers: { ...POST, Cookie: cookie },
                body: form({ confirm: 'RESTORE' }), redirect: 'manual'
            });
            check('and cannot restore anything', r.status === 403, 'status ' + r.status);

            // the Moderator's own screens still work, so the gate is not simply breaking admin
            r = await asMod('/admin/enquiries');
            check('a Moderator can still reach the lead screens they are meant to use',
                r.status === 200, 'status ' + r.status);
        } finally {
            await modServer.stop();
        }
    }

    // ------------------------------------------- 10. file store says so, instead of breaking
    {
        const fileServer = startServer({ port: PORT, extraEnv: { CONTENT_STORE: 'file' } });
        await fileServer.ready;
        const s2 = await adminSession(fileServer.base);
        const html = await (await s2('/admin/history')).text();
        check('in file mode the screen explains there is no history, in plain words',
            html.includes('History is not switched on'));
        check('and it does not offer a restore button', !html.includes('Restore this version'));
        await fileServer.stop();
    }

    summary('CONTENT HISTORY');
    process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
