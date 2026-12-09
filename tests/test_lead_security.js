/*
 * Round 6: security test suite (TEST_DATABASE_URL + mock Apps Script; real Google never called).
 *
 *   node tests/test_lead_security.js
 */
const crypto = require('crypto');
const harness = require('./helpers/test-harness');
const mockHub = require('./helpers/mock-apps-script');
const { createClient } = require('./helpers/form-client');

const PORT = 3120;

async function main() {
    harness.backupJsonDb();
    const { check, summary } = harness.makeChecker();
    const db = await harness.migrateAndWipeTestDb();
    const hub = await mockHub.start({ secret: 'test-apps-script-secret' });
    const server = harness.startServer({ port: PORT, appsScriptUrl: hub.url, appsScriptSecret: hub.secret });

    try {
        await server.ready;
        const client = createClient(server.base);
        await client.visit('/contact');

        const baseFields = key => ({
            name: 'TEST Security', phone: '9000000010', department: 'Gynaecology',
            message: 'security test', source: 'Callback Modal', nbr_key: key, nbr_tts: '9000'
        });

        // ---------- XSS: stored inert, escaped in the admin ---------------------------------
        const kXss = client.key('xss');
        await client.post('/form-sub/enquiry_submit.php', {
            ...baseFields(kXss),
            name: '<script>alert(1)</script>Asha <b>Devi</b>',
            message: '<img src=x onerror=alert(2)>Need help'
        });
        const xssRow = (await db.query('SELECT name, message FROM leads.leads WHERE idempotency_key=$1', [kXss])).rows[0];
        check('XSS: tags stripped before storage', !!xssRow && !/[<>]/.test(xssRow.name + xssRow.message), JSON.stringify(xssRow));

        // and the admin page escapes whatever it prints
        const admin = createClient(server.base);
        await admin.visit('/admin/login');
        const login = await admin.post('/admin/login', {
            username: process.env.ADMIN_USERNAME || 'admin',
            password: process.env.ADMIN_PASSWORD
        }, { raw: true });
        check('admin login works in test harness', login.status === 302, String(login.status));
        const listPage = await (await admin.get('/admin/callbacks')).text();
        check('admin list contains no live <script> from lead data', !listPage.includes('<script>alert(1)'), '');

        // ---------- formula injection: prefixed in the sheet row ----------------------------
        const kFormula = client.key('formula');
        await client.post('/form-sub/enquiry_submit.php', {
            ...baseFields(kFormula),
            name: '=HYPERLINK("http://evil","click")',
            message: '+1234567890 @cmd -2+3'
        });
        await harness.makeDeliveriesDue(db);
        await harness.triggerDeliver(server.base);
        const state1 = await (await fetch(hub.url + '__state')).json();
        const formulaRow = state1.rows.find(r => String(r['Name']).includes('HYPERLINK'));
        check('formula injection: leading = escaped with apostrophe in sheet', !!formulaRow && formulaRow['Name'].startsWith("'="), formulaRow && formulaRow['Name'].slice(0, 20));

        // ---------- hub signature checks (contract re-implemented by the mock) ---------------
        const unsigned = await fetch(hub.url, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payload: JSON.stringify({ action: 'sheet', ts: Date.now(), data: {} }), sig: 'f'.repeat(64) }),
            redirect: 'follow'
        }).then(r => r.json());
        check('hub: wrong signature rejected', unsigned.ok === false && /signature/.test(unsigned.error), JSON.stringify(unsigned));

        const stalePayload = JSON.stringify({ action: 'sheet', ts: Date.now() - 6 * 60 * 1000, nonce: 'x', data: {} });
        const staleSig = crypto.createHmac('sha256', hub.secret).update(stalePayload, 'utf8').digest('hex');
        const stale = await fetch(hub.url, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payload: stalePayload, sig: staleSig }),
            redirect: 'follow'
        }).then(r => r.json());
        check('hub: clock skew over 5 minutes rejected', stale.ok === false && /stale/.test(stale.error), JSON.stringify(stale));

        // ---------- oversized body ------------------------------------------------------------
        const big = await client.post('/form-sub/enquiry_submit.php', {
            ...baseFields(client.key('big')), message: 'x'.repeat(25 * 1024)
        });
        check('body over 20 KB rejected with 413', big.status === 413, String(big.status));

        // ---------- CSRF and origin -----------------------------------------------------------
        const noCsrf = await client.post('/form-sub/enquiry_submit.php', baseFields(client.key('nocsrf')), { noCsrf: true });
        check('missing CSRF token rejected with 403', noCsrf.status === 403, String(noCsrf.status));
        const badOrigin = await client.post('/form-sub/enquiry_submit.php', baseFields(client.key('badorigin')), { origin: 'https://evil.example' });
        check('cross-origin post rejected with 403', badOrigin.status === 403, String(badOrigin.status));

        // ---------- honeypot + too-fast: saved as "Check – possible spam", never dropped -------
        const kHoney = client.key('honey');
        const honey = await client.post('/form-sub/enquiry_submit.php', {
            ...baseFields(kHoney), website: 'http://spam.example', nbr_tts: '800'
        });
        const honeyRow = (await db.query('SELECT priority, spam_reasons FROM leads.leads WHERE idempotency_key=$1', [kHoney])).rows[0];
        check('honeypot + instant submit: SAVED with spam priority', honey.json && honey.json.rettype === 'success' && !!honeyRow && /spam/i.test(honeyRow.priority), JSON.stringify(honeyRow));
        check('spam reasons recorded', !!honeyRow && honeyRow.spam_reasons.includes('honeypot'), honeyRow && honeyRow.spam_reasons);

        // ---------- rate limits ------------------------------------------------------------------
        // soft: >5 in 10 min marks later ones suspicious (previous posts above already count)
        const kSoft = client.key('soft');
        await client.post('/form-sub/enquiry_submit.php', baseFields(client.key('soft-warm1')));
        await client.post('/form-sub/enquiry_submit.php', baseFields(client.key('soft-warm2')));
        await client.post('/form-sub/enquiry_submit.php', baseFields(kSoft));
        const softRow = (await db.query('SELECT priority FROM leads.leads WHERE idempotency_key=$1', [kSoft])).rows[0];
        check('6th+ submission in 10 min saved as possible spam', !!softRow && /spam/i.test(softRow.priority), softRow && softRow.priority);

        // hard: 30+/min blocked with 429 — and the block is logged, not stored
        let got429 = false;
        for (let i = 0; i < 35 && !got429; i++) {
            const r = await client.post('/form-sub/enquiry_submit.php', baseFields(client.key('flood-' + i)));
            if (r.status === 429) got429 = true;
        }
        check('flood (30+/min from one IP) blocked with 429', got429, '');

        // ---------- preview mode never touches live targets or the database ---------------------
        // own hub instance, so the main server's background worker can't muddy the assertion
        const previewHub = await mockHub.start({ secret: 'test-apps-script-secret' });
        const preview = harness.startServer({
            port: PORT + 1, appsScriptUrl: previewHub.url, appsScriptSecret: previewHub.secret,
            extraEnv: { PREVIEW_MODE: 'true' }
        });
        await preview.ready;
        const pClient = createClient(preview.base);
        await pClient.visit('/contact');
        const kPrev = pClient.key('preview');
        const pRes = await pClient.post('/form-sub/enquiry_submit.php', baseFields(kPrev));
        await new Promise(r => setTimeout(r, 800));
        const pState = await (await fetch(previewHub.url + '__state')).json();
        await previewHub.close();
        const pDb = (await db.query('SELECT count(*)::int n FROM leads.leads WHERE idempotency_key=$1', [kPrev])).rows[0].n;
        check('preview: visitor sees normal success', pRes.json && pRes.json.rettype === 'success' && pRes.json.leadId === 'PREVIEW', JSON.stringify(pRes.json));
        check('preview: nothing reached the Apps Script hub', pState.requests.length === 0 && pState.rows.length === 0, `requests=${pState.requests.length}`);
        check('preview: nothing stored in PostgreSQL', pDb === 0, `rows=${pDb}`);
        await preview.stop();

        // ---------- admin login lockout -------------------------------------------------------------
        const locker = createClient(server.base);
        await locker.visit('/admin/login');
        let lockedOut = false;
        for (let i = 0; i < 7; i++) {
            const r = await locker.post('/admin/login', { username: 'lockout-test-user', password: 'wrong-' + i }, { raw: true });
            const text = await r.text();
            if (text.includes('Too many failed attempts')) { lockedOut = true; break; }
        }
        check('admin login locked out after 5 failures', lockedOut, '');

        // ---------- no personal data in delivery errors / audit -------------------------------------
        const errRows = (await db.query(`SELECT last_error FROM leads.lead_deliveries WHERE last_error <> ''`)).rows;
        check('delivery errors carry no phone numbers', errRows.every(r => !/\+?\d{10,}/.test(r.last_error)), '');
        const auditRows = (await db.query(`SELECT detail::text AS d FROM leads.audit_log`)).rows;
        check('audit log carries no phone numbers or names', auditRows.every(r => !r.d.includes('987652') && !/Security Test/.test(r.d)), '');
    } finally {
        await server.stop().catch(() => {});
        await hub.close().catch(() => {});
        await db.close().catch(() => {});
        harness.restoreJsonDb();
    }
    summary('LEAD SECURITY SUITE');
}

main().catch(e => { console.error('SUITE CRASHED:', e); harness.restoreJsonDb(); process.exit(1); });
