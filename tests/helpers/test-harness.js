/*
 * Round 6 test harness: spawns the real server against TEST_DATABASE_URL and the mock
 * Apps Script, with data/database.json backed up first and restored afterwards.
 * Automated tests NEVER touch the dev database or real Google.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const ROOT = path.join(__dirname, '..', '..');
const DB_JSON = path.join(ROOT, 'data', 'database.json');
const DB_JSON_BAK = path.join(ROOT, 'data', 'database.round6-test-backup.json');

function backupJsonDb() {
    if (fs.existsSync(DB_JSON)) fs.copyFileSync(DB_JSON, DB_JSON_BAK);
}

function restoreJsonDb() {
    if (fs.existsSync(DB_JSON_BAK)) {
        fs.copyFileSync(DB_JSON_BAK, DB_JSON);
        fs.unlinkSync(DB_JSON_BAK);
    }
}

function testDbUrl() {
    const url = (process.env.TEST_DATABASE_URL || '').trim();
    if (!url) throw new Error('TEST_DATABASE_URL is not set in .env');
    return url;
}

/** Connect lib/db to the TEST database inside this test process. */
function testDb() {
    process.env.DATABASE_URL = testDbUrl();
    // a fresh require after env is set
    delete require.cache[require.resolve('../../crm/db/client')];
    return require('../../crm/db/client');
}

async function migrateAndWipeTestDb({ seedContent = true } = {}) {
    const { migrate } = require('../../crm/db/migrate');
    await migrate(testDbUrl(), { log: () => {} });
    const db = testDb();
    await db.query('TRUNCATE leads.leads CASCADE');
    await db.query('TRUNCATE leads.lead_id_days, leads.rate_limits, leads.audit_log, leads.worker_state');
    // Phase 1: site content lives in PostgreSQL too, so every suite starts from known content
    // in the same way it starts from an empty lead table.
    await db.query('TRUNCATE content.documents, content.document_versions, content.content_migrations, content.instances');
    if (seedContent) await seedContentDocument(db);
    return db;
}

/**
 * Put data/database.seed.json into the test database as version 1, exactly as a first boot
 * would. Leads and accounts are left empty: leads live in the leads schema, and the account is
 * recreated from the environment by ensureAdmin() when the server starts.
 */
async function seedContentDocument(db) {
    const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.seed.json'), 'utf8'));
    const doc = { ...seed, appointments: [], enquiries: [], admins: [] };
    await db.query(
        `INSERT INTO content.documents (key, doc, version, updated_by) VALUES ('site', $1, 1, 'test-harness')
         ON CONFLICT (key) DO UPDATE SET doc = EXCLUDED.doc, version = 1, updated_by = 'test-harness'`,
        [doc]);
    // Content keys only, exactly as backend/lib/content-store.js writes them: a version row must
    // never carry appointments, enquiries or admins (Checkpoint C, item 5). The harness has to
    // obey the same rule, or the suite that checks every row finds its own seed row breaking it.
    const { appointments, enquiries, admins, ...contentKeys } = doc;
    await db.query(
        `INSERT INTO content.document_versions (key, version, doc, updated_by, note)
         VALUES ('site', 1, $1, 'test-harness', 'seeded by the test harness')
         ON CONFLICT (key, version) DO NOTHING`,
        [contentKeys]);
    return doc;
}

/** The live content document in the test database, or null. */
async function readContentDocument(db) {
    const { rows } = await db.query(`SELECT doc, version FROM content.documents WHERE key = 'site'`);
    return rows.length ? { doc: rows[0].doc, version: Number(rows[0].version) } : null;
}

/**
 * Log in to an admin instance and return a fetch that carries the session cookie.
 * Uses ADMIN_USERNAME / ADMIN_PASSWORD from .env, which the spawned server also uses; the
 * values are never printed.
 */
async function adminSession(base) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD;
    if (!password) throw new Error('ADMIN_PASSWORD is not set in .env');
    const res = await fetch(base + '/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username, password }).toString(),
        redirect: 'manual'
    });
    const cookie = (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')])
        .filter(Boolean).map(c => c.split(';')[0]).join('; ');
    if (!cookie) throw new Error('admin login did not set a session cookie (status ' + res.status + ')');
    return (url, opts = {}) => fetch(url.startsWith('http') ? url : base + url, {
        ...opts,
        redirect: opts.redirect || 'manual',
        headers: { ...(opts.headers || {}), Cookie: cookie }
    });
}

/**
 * Spawn server.js with overrides. Returns { base, child, stop(), logs() }.
 * extraEnv lets a test simulate preview mode, a dead database, etc.
 */
function startServer({ port = 3100, appsScriptUrl = '', appsScriptSecret = '', extraEnv = {} } = {}) {
    const env = {
        ...process.env,
        PORT: String(port),
        DATABASE_URL: testDbUrl(),
        APPS_SCRIPT_URL: appsScriptUrl,
        APPS_SCRIPT_SECRET: appsScriptSecret,
        DELIVERY_SECRET: 'test-delivery-secret',
        IP_HASH_PEPPER: 'test-pepper',
        NODE_ENV: 'development',
        PREVIEW_MODE: 'false',
        ...extraEnv,
        // Not overridable by a caller or by .env: the child must never reach a live Apps Script,
        // CRM or email, even on the fallback path with the database down. See crm/channels/test-guard.js
        // and the Round 8 note in tests/test_delivery_isolation.js.
        NBR_TEST_MODE: 'true',
        CRM_ENABLED: 'false'
    };
    const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', d => output += d);
    child.stderr.on('data', d => output += d);

    const base = `http://localhost:${port}`;
    const ready = (async () => {
        for (let i = 0; i < 60; i++) {
            try {
                const res = await fetch(base + '/robots.txt');
                if (res.ok) return;
            } catch (e) { /* not up yet */ }
            await new Promise(r => setTimeout(r, 400));
        }
        throw new Error('server did not start on ' + port + '\n--- server output ---\n' + output.slice(-3000));
    })();

    return {
        base,
        child,
        ready,
        logs: () => output,
        stop: () => new Promise(resolve => {
            child.on('exit', resolve);
            child.kill();
            setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} resolve(); }, 3000).unref();
        })
    };
}

/** Make every pending/failed delivery due right now (tests must not wait out real backoff). */
async function makeDeliveriesDue(db) {
    await db.query(`UPDATE leads.lead_deliveries SET next_retry_at = now() WHERE status IN ('pending', 'failed')`);
}

async function triggerDeliver(base, { leadUuid = null, importFallback = false } = {}) {
    const res = await fetch(base + '/api/internal/deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-delivery-secret' },
        body: JSON.stringify({ leadUuid, importFallback })
    });
    return res.json();
}

// tiny assertion collector shared by the Round 6 suites
function makeChecker() {
    const results = [];
    return {
        results,
        check(name, ok, detail = '') {
            results.push({ name, ok: !!ok, detail });
            console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
        },
        summary(suite) {
            const failed = results.filter(r => !r.ok);
            console.log(`\n${suite}: ${results.length - failed.length}/${results.length} passed`);
            if (failed.length) {
                failed.forEach(f => console.log('  FAILED: ' + f.name + (f.detail ? ' — ' + f.detail : '')));
                process.exitCode = 1;
            }
            return failed.length === 0;
        }
    };
}

module.exports = {
    backupJsonDb, restoreJsonDb, testDb, testDbUrl, migrateAndWipeTestDb,
    seedContentDocument, readContentDocument, adminSession,
    startServer, makeDeliveriesDue, triggerDeliver, makeChecker
};
