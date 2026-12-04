/*
 * Round 8: no automated test may ever reach a real Apps Script, CRM or email.
 *
 * The bug this exists to stop: `npm run test:routes` submitted an enquiry to the developer's own
 * server on :3000. PostgreSQL was down, so lead-pipeline took its fallback path and wrote two real
 * records (NBR-F-ROUTESMX7L) into the client's live Google Sheet, because that server was started
 * from .env with a live APPS_SCRIPT_URL.
 *
 * This suite runs FIRST in `npm test` and fails the build if any of the locks is missing:
 *
 *   1. crm/channels/test-guard.js refuses a non-loopback target under NBR_TEST_MODE, and is a
 *      no-op outside it (so production is unaffected).
 *   2. The Apps Script client and the CRM channel actually consult the guard.
 *   3. tests/helpers/test-harness.js puts NBR_TEST_MODE=true and CRM_ENABLED=false on every server
 *      it spawns, and neither the caller nor .env can switch them off.
 *   4. End to end: a server with a LIVE Apps Script URL and a dead database, told to take a lead,
 *      refuses to deliver it to Google. This is the exact shape of the original bug.
 *   5. Every suite that submits a lead goes through the harness, so none of them can post one to a
 *      server started from .env.
 *
 * No network call leaves this machine: the "live" URL below is a sentinel that must never be hit.
 */
const path = require('path');
const fs = require('fs');
const { makeChecker, startServer, backupJsonDb, restoreJsonDb } = require('./helpers/test-harness');
const { createClient } = require('./helpers/form-client');

// A target that is plainly not loopback, so the guard must refuse it. The host is 192.0.2.1 —
// RFC 5737 TEST-NET-1, reserved for documentation and never routed — so even if the guard
// regressed, this suite could not reach Google or any other real service.
const SENTINEL = 'https://192.0.2.1/macros/s/NBR-TEST-SENTINEL-MUST-NEVER-BE-CALLED/exec';
const TESTS_DIR = __dirname;
const LEAD_ENDPOINTS = [
    'enquiry_submit.php',
    'book_appointment_submit.php',
    'book_appointment_submit_step.php',
    'appointment_submit.php',
    'booking_band_submit.php'
];

const { check, summary } = makeChecker();

function withEnv(vars, fn) {
    const before = {};
    for (const [k, v] of Object.entries(vars)) {
        before[k] = process.env[k];
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    try {
        return fn();
    } finally {
        for (const [k, v] of Object.entries(before)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
}

function threw(fn) {
    try {
        fn();
        return null;
    } catch (e) {
        return e.message;
    }
}

async function rejected(promise) {
    try {
        await promise;
        return null;
    } catch (e) {
        return e.message;
    }
}

(async () => {
    // ---- 1. the guard itself -----------------------------------------------------------------
    const guard = require('../crm/channels/test-guard');

    withEnv({ NBR_TEST_MODE: 'true' }, () => {
        const msg = threw(() => guard.assertNotLive('Apps Script', SENTINEL));
        check('guard refuses a live target under NBR_TEST_MODE', !!msg && /refusing to call the live target/.test(msg), msg || 'it allowed the call');

        for (const ok of ['http://localhost:3141/exec', 'http://127.0.0.1:3141/exec', 'http://[::1]:3141/exec']) {
            check(`guard allows the loopback mock (${ok})`, threw(() => guard.assertNotLive('Apps Script', ok)) === null);
        }
        check('guard refuses an unparseable target', !!threw(() => guard.assertNotLive('Apps Script', 'not a url')));
    });

    withEnv({ NBR_TEST_MODE: 'false' }, () => {
        check('guard is a no-op outside test mode (production is unaffected)',
            threw(() => guard.assertNotLive('Apps Script', SENTINEL)) === null);
    });
    withEnv({ NBR_TEST_MODE: undefined }, () => {
        check('guard is a no-op when NBR_TEST_MODE is unset',
            threw(() => guard.assertNotLive('Apps Script', SENTINEL)) === null);
    });

    // ---- 2. the channels consult it ------------------------------------------------------------
    const appsScript = require('../crm/channels/apps-script-client');
    const crm = require('../crm/channels/crm');

    let msg = await withEnv(
        { NBR_TEST_MODE: 'true', APPS_SCRIPT_URL: SENTINEL, APPS_SCRIPT_SECRET: 'x', PREVIEW_MODE: 'false', VERCEL: undefined },
        () => rejected(appsScript.call('sheet', { leadId: 'TEST' }))
    );
    check('apps-script-client.call() refuses the live hub under test mode',
        !!msg && /test-guard/.test(msg), msg || 'the call was attempted');

    msg = await withEnv(
        { NBR_TEST_MODE: 'true', CRM_ENABLED: 'true', CRM_URL: SENTINEL, CRM_API_KEY: 'x' },
        () => rejected(crm.attempt({ lead_id: 'TEST', name: 'T', phone_e164: '+910000000000' }))
    );
    check('crm.attempt() refuses a live CRM under test mode',
        !!msg && /test-guard/.test(msg), msg || 'the call was attempted');

    // email goes out through the same Apps Script client, so it is covered by the same lock
    const emailSource = fs.readFileSync(path.join(__dirname, '..', 'crm', 'channels', 'email.js'), 'utf8');
    check('the email channel delivers through the Apps Script client (so the same lock covers it)',
        /require\(['"]\.\/apps-script-client['"]\)/.test(emailSource));

    // ---- 3. the harness forces it --------------------------------------------------------------
    const harnessSource = fs.readFileSync(path.join(__dirname, 'helpers', 'test-harness.js'), 'utf8');
    const envBlock = harnessSource.slice(harnessSource.indexOf('const env = {'), harnessSource.indexOf('const child = spawn'));
    const spreadAt = envBlock.indexOf('...extraEnv');
    check('harness sets NBR_TEST_MODE=true on every spawned server',
        /NBR_TEST_MODE:\s*'true'/.test(envBlock));
    check('harness sets CRM_ENABLED=false on every spawned server',
        /CRM_ENABLED:\s*'false'/.test(envBlock));
    check('a caller cannot override them with extraEnv (they are set after the spread)',
        spreadAt !== -1 && envBlock.indexOf('NBR_TEST_MODE') > spreadAt && envBlock.indexOf('CRM_ENABLED') > spreadAt);
    check('harness defaults APPS_SCRIPT_URL to empty', /appsScriptUrl\s*=\s*''/.test(harnessSource));

    // ---- 4. end to end: live hub + dead database must NOT reach Google -------------------------
    // This is the original bug, reproduced: with PostgreSQL unreachable the pipeline falls back to
    // Apps Script. With the lock in place it must fail safely instead of writing to the live Sheet.
    backupJsonDb();
    const server = startServer({
        port: 3132,
        extraEnv: {
            // a database that cannot be reached, so the fallback path is the only one left
            DATABASE_URL: 'postgresql://nobody:nobody@127.0.0.1:59999/nonexistent',
            // and a LIVE hub configured, exactly as .env would have it
            APPS_SCRIPT_URL: SENTINEL,
            APPS_SCRIPT_SECRET: 'sentinel-secret'
        }
    });
    try {
        await server.ready;
        const client = createClient(server.base);
        await client.visit('/contact');
        const res = await client.post('/form-sub/enquiry_submit.php', {
            name: 'Isolation Guard Check', phone: '9876500000', department: 'General',
            message: 'delivery isolation test', nbr_key: client.key('isolation'), nbr_tts: '5000'
        });
        const logs = server.logs();

        check('the lead was NOT accepted as delivered while the database was down',
            !(res.json && res.json.rettype === 'success'),
            res.json ? JSON.stringify(res.json).slice(0, 160) : '(no JSON)');
        check('no "durable copy secured" at Google (the NBR-F-… signature of the bug)',
            !/durable copy secured/.test(logs),
            (logs.match(/.*durable copy secured.*/) || [''])[0]);
        check('the guard refused the live hub, and said so in the log',
            /test-guard/.test(logs),
            logs.slice(-400).replace(/\s+/g, ' '));
    } finally {
        await server.stop();
        restoreJsonDb();
    }

    // ---- 5. every lead-submitting suite goes through the harness --------------------------------
    const offenders = [];
    for (const file of fs.readdirSync(TESTS_DIR).filter(f => f.startsWith('test_') && f.endsWith('.js'))) {
        if (file === path.basename(__filename)) continue;
        const src = fs.readFileSync(path.join(TESTS_DIR, file), 'utf8');
        const posts = LEAD_ENDPOINTS.filter(e => src.includes(e));
        if (!posts.length) continue;
        if (!/require\(['"]\.\/helpers\/test-harness['"]\)/.test(src)) {
            offenders.push(`${file} posts ${posts.join(', ')} without tests/helpers/test-harness`);
        }
    }
    check('every suite that submits a lead starts its own server through the harness',
        !offenders.length, offenders.join(' | '));

    summary('DELIVERY ISOLATION');
})().catch(err => {
    console.error('SUITE CRASHED:', err);
    process.exitCode = 1;
});
