/*
 * Phase 1, Checkpoint C (21 Dec 2026): the things that have to be true about a deploy.
 *
 *   1. First boot against an empty content.documents seeds ONCE from data/database.seed.json,
 *      and never again. If it seeded twice it would overwrite the live site with the repo's copy
 *      on every restart — the exact failure Phase 1 exists to end.
 *   2. A failed migration stops the deploy instead of starting the site. Render aborts a deploy
 *      when the Pre-Deploy command exits non-zero, so the exit codes are the mechanism and are
 *      asserted here, along with the server refusing to listen.
 *   3. A second instance is detected and said out loud, because the content is held in memory.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
    migrateAndWipeTestDb, testDb, testDbUrl, readContentDocument, adminSession,
    startServer, makeChecker
} = require('./helpers/test-harness');

const ROOT = path.join(__dirname, '..');
const PORT = 3225;
const { check, summary } = makeChecker();

/*
 * Wait for a line to appear in a server's output.
 *
 * startServer().ready resolves as soon as the port answers, but instanceGuard.start() is fired
 * from inside the app.listen callback without being awaited — so its "[Instance] …" line can
 * arrive a moment after the server is already serving. Reading logs() immediately made this
 * assertion fail about two runs in three on a warm database, for no reason connected to what it
 * is testing. Waiting for the line is what the test always meant.
 */
async function waitForLog(server, pattern, ms = 10000) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
        if (pattern.test(server.logs())) return true;
        await new Promise(r => setTimeout(r, 100));
    }
    return false;
}

/**
 * Run what an npm script runs, and report only its exit code, never its output.
 *
 * The command is read out of package.json rather than hard-coded, so this really is testing the
 * Pre-Deploy command the runbook names. It is then run with node directly: Node refuses to spawn
 * npm.cmd on Windows (spawnSync EINVAL), so going through npm here would fail for a reason that
 * has nothing to do with migrations.
 */
function exitCodeOf(script, env = {}) {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const command = pkg.scripts[script];
    if (!command) throw new Error(`package.json has no "${script}" script`);
    const parts = command.split(/\s+/);
    if (parts[0] !== 'node') throw new Error(`"${script}" is not a plain node command: ${command}`);
    try {
        execFileSync(process.execPath, parts.slice(1),
            { cwd: ROOT, env: { ...process.env, ...env }, stdio: 'pipe' });
        return 0;
    } catch (err) {
        return typeof err.status === 'number' ? err.status : 1;
    }
}

(async () => {
    console.log('DEPLOY SAFETY (Phase 1C, 21 Dec 2026)\n');
    const db = testDb();

    // ============================================= 1. seeds once, then never again
    {
        // A genuinely empty store, as a brand-new Render database would be.
        await migrateAndWipeTestDb({ seedContent: false });
        const empty = await readContentDocument(db);
        check('the content store starts empty, as a new database would', empty === null);

        let server = startServer({ port: PORT });
        await server.ready;
        check('the first boot seeds from data/database.seed.json',
            /had no document; seeded version 1 from data\/database\.seed\.json/.test(server.logs()),
            (server.logs().match(/Content store: .*/) || [''])[0]);

        const seeded = await readContentDocument(db);
        check('and the document is there afterwards', !!seeded && seeded.doc.pages.length > 0,
            seeded ? `version ${seeded.version}, ${seeded.doc.pages.length} pages` : 'nothing');

        // Change the content, so a re-seed would be obvious
        const session = await adminSession(server.base);
        const marker = 'Proof the seed did not run again ' + Date.now();
        const page = seeded.doc.pages.find(p => String(p.id) !== '1' && p.slug);
        await session('/admin/pages/save', {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                id: String(page.id), title: page.title, slug: page.slug, url: page.url,
                status: 'published', seoTitle: marker, metaDescription: page.metaDescription || '',
                canonicalUrl: page.canonicalUrl || '', indexing: 'index, follow'
            }).toString()
        });
        await server.stop();

        // Three more boots: each one is a restart or a redeploy
        for (const attempt of [1, 2, 3]) {
            server = startServer({ port: PORT });
            await server.ready;
            check(`boot ${attempt + 1} does NOT seed again`,
                !/seeded version 1 from/.test(server.logs()),
                (server.logs().match(/Content store: .*/) || [''])[0]);
            const now = await readContentDocument(db);
            check(`boot ${attempt + 1} still serves the edit, not the seed`,
                now.doc.pages.find(p => p.id === page.id).seoTitle === marker,
                now.doc.pages.find(p => p.id === page.id).seoTitle);
            await server.stop();
        }

        // And prove it was not luck: the seed file says something different
        const seedFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.seed.json'), 'utf8'));
        check('THE POINT: the seed file still holds the old value, and was ignored',
            seedFile.pages.find(p => p.id === page.id).seoTitle !== marker,
            seedFile.pages.find(p => p.id === page.id).seoTitle);
    }

    // ============================================= 2. a failed migration stops the deploy
    {
        await migrateAndWipeTestDb();

        check('npm run db:migrate succeeds against a reachable database',
            exitCodeOf('db:migrate', { DATABASE_URL: testDbUrl() }) === 0);
        check('npm run content:migrate succeeds against a reachable database',
            exitCodeOf('content:migrate', { DATABASE_URL: testDbUrl() }) === 0);

        const dead = 'postgres://nobody@localhost:59999/nowhere';
        check('db:migrate EXITS NON-ZERO when the database is unreachable (Render aborts the deploy)',
            exitCodeOf('db:migrate', { DATABASE_URL: dead }) !== 0);
        check('content:migrate EXITS NON-ZERO when the database is unreachable',
            exitCodeOf('content:migrate', { DATABASE_URL: dead }) !== 0);

        // A migration that throws
        const broken = path.join(ROOT, 'tools', 'content-migrations', '900-deploy-safety-probe.js');
        fs.writeFileSync(broken, "module.exports = { summary: 'temporary probe', up() { throw new Error('deploy safety probe'); } };\n", 'utf8');
        try {
            check('content:migrate EXITS NON-ZERO when a migration throws',
                exitCodeOf('content:migrate', { DATABASE_URL: testDbUrl() }) !== 0);

            const server = startServer({ port: PORT });
            const exited = await new Promise(resolve => {
                server.child.on('exit', code => resolve(code));
                setTimeout(() => resolve('still running'), 25000).unref();
            });
            check('AND THE SERVER REFUSES TO START, rather than serving with a half-applied change',
                exited === 1, 'exit code ' + exited);
            check('it never accepted a request', !/running live at/.test(server.logs()));
            check('and it names the migration that failed',
                /deploy safety probe/.test(server.logs()),
                (server.logs().match(/content load failed[^\n]*/) || [''])[0]);
            await server.stop();

            const { rows } = await db.query('SELECT name FROM content.content_migrations');
            check('the failed migration is NOT recorded as applied, so a fix can retry it',
                !rows.some(r => /900-deploy-safety-probe/.test(r.name)),
                rows.map(r => r.name).join(', ') || '(none)');
        } finally {
            fs.unlinkSync(broken);
        }

        // and the site starts again once the bad migration is gone
        const ok = startServer({ port: PORT });
        await ok.ready;
        check('with the bad migration removed the site starts normally', true);
        await ok.stop();
    }

    // ============================================= 3. a second instance is detected
    {
        await migrateAndWipeTestDb();
        delete require.cache[require.resolve('../backend/lib/instance-guard')];
        process.env.DATABASE_URL = testDbUrl();
        // Servers stopped earlier in this suite may not have finished deleting their heartbeat
        // row before the process exited; start this section from an empty table.
        await db.query('TRUNCATE content.instances');

        const first = startServer({ port: PORT });
        await first.ready;
        await waitForLog(first, /\[Instance\]/);
        check('one instance says so plainly',
            /single instance/.test(first.logs()),
            (first.logs().match(/\[Instance\][^\n]*/) || [''])[0]);
        check('and does not warn', !/WARNING: \d+ instances/.test(first.logs()));

        // A second process against the same database is exactly the Render scaling mistake.
        const second = startServer({ port: PORT + 1 });
        await second.ready;
        await waitForLog(second, /WARNING: \d+ instances|\[Instance\] single/);
        check('A SECOND INSTANCE IS DETECTED AND WARNED ABOUT',
            /WARNING: 2 instances of this app appear to be running/.test(second.logs()),
            (second.logs().match(/WARNING:[^\n]*/) || [''])[0]);
        check('the warning explains the consequence in the log',
            /serve DIFFERENT content/.test(second.logs()));
        check('and says what to do about it',
            /back to 1 instance/.test(second.logs()));

        const rows = (await db.query('SELECT id, host FROM content.instances')).rows;
        check('both instances are recorded', rows.length === 2, rows.length + ' rows');

        await second.stop();
        await first.stop();

        /*
         * Not asserting that a stopped instance deleted its own row.
         *
         * It tries to, on SIGTERM, and on Render (Linux) that handler runs. But a crash, an OOM
         * kill or `kill -9` skips it everywhere, and on Windows child.kill() terminates the
         * process without a catchable signal at all — so graceful cleanup can never be the thing
         * that keeps this table honest. The staleness window is, and that is what is tested here:
         * a row that stopped heartbeating is simply not counted as a running instance, however
         * the process died.
         */
        delete require.cache[require.resolve('../backend/lib/instance-guard')];
        const guard = require('../backend/lib/instance-guard');

        await db.query('TRUNCATE content.instances');
        await guard.beat();
        check('an instance that is heartbeating counts as running',
            (await guard.active()).length === 1);

        check('stop() removes this instance\'s row', await (async () => {
            await guard.stop();
            return (await db.query('SELECT count(*)::int n FROM content.instances')).rows[0].n === 0;
        })());

        // a row left behind by an instance that died without cleaning up
        await db.query(
            `INSERT INTO content.instances (id, host, started_at, last_seen)
             VALUES ('crashed-instance', 'gone', now() - interval '2 hours', now() - interval '2 hours')`);
        check('A ROW LEFT BY A CRASHED INSTANCE IS NOT COUNTED AS RUNNING',
            (await guard.active()).length === 0,
            `${(await db.query("SELECT count(*)::int n FROM content.instances")).rows[0].n} row(s) in the table`);
        check('so a crash cannot produce a false "2 instances" warning', true);

        // purgeStale only clears rows older than a day: a two-hour-old row is ignored for
        // counting but deliberately kept, so a brief restart leaves a trace worth seeing.
        await guard.purgeStale();
        check('a recently dead row is kept, not purged immediately',
            (await db.query('SELECT count(*)::int n FROM content.instances')).rows[0].n === 1);

        await db.query(`UPDATE content.instances SET last_seen = now() - interval '3 days' WHERE id = 'crashed-instance'`);
        await guard.purgeStale();
        check('and a long-dead row is purged, so the table cannot grow',
            (await db.query('SELECT count(*)::int n FROM content.instances')).rows[0].n === 0);
    }

    // ============================================= 4. the documented Pre-Deploy command
    {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        check('db:migrate exists as a script', !!pkg.scripts['db:migrate'], pkg.scripts['db:migrate']);
        check('content:migrate exists as a script', !!pkg.scripts['content:migrate'], pkg.scripts['content:migrate']);

        const runbook = path.join(ROOT, 'reports', 'cms-deploy-runbook.md');
        check('the deploy runbook exists', fs.existsSync(runbook));
        if (fs.existsSync(runbook)) {
            const text = fs.readFileSync(runbook, 'utf8');
            check('it gives the exact Pre-Deploy command',
                text.includes('npm run db:migrate && npm run content:migrate'));
            check('it states the one-instance requirement',
                /1 instance/i.test(text) && /autoscal/i.test(text));
            check('it covers the rollback switch', text.includes('CONTENT_STORE=file'));
            check('it says history and snapshots hold content only',
                /appointments.*enquiries.*admin/i.test(text));
        }
    }

    summary('DEPLOY SAFETY');
    process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
