/*
 * Round 6: 200 concurrent submissions against TEST_DATABASE_URL and the mock Apps Script,
 * which deliberately fails the FIRST delivery attempt for every lead ('flaky').
 * Required outcome: 200 leads, 400 deliveries (sheet + email), 0 lost, 0 duplicated,
 * unique sequential lead ids — and every failed call succeeds on retry.
 *
 *   node tests/test_lead_concurrency.js
 */
const harness = require('./helpers/test-harness');
const mockHub = require('./helpers/mock-apps-script');
const { createClient } = require('./helpers/form-client');

const PORT = 3110;
const N = 200;

async function main() {
    harness.backupJsonDb();
    const { check, summary } = harness.makeChecker();
    const db = await harness.migrateAndWipeTestDb();
    const hub = await mockHub.start({ secret: 'test-apps-script-secret' });
    const server = harness.startServer({ port: PORT, appsScriptUrl: hub.url, appsScriptSecret: hub.secret, extraEnv: { RATE_LIMIT_DISABLED: 'true' } }); // 200 visitors simulated from one IP

    try {
        await server.ready;
        // every first sheet/email attempt per lead fails; retries succeed
        await fetch(hub.url + '__config', { method: 'POST', body: JSON.stringify({ fail: { sheet: 'flaky', email: 'flaky' }, emailQuota: 5000 }) });

        const client = createClient(server.base);
        await client.visit('/contact');

        console.log(`Submitting ${N} leads concurrently…`);
        const t0 = Date.now();
        const results = await Promise.all(Array.from({ length: N }, (_, i) =>
            client.post('/form-sub/enquiry_submit.php', {
                name: `Concurrent Test ${i}`,
                phone: String(9000000000 + Math.floor(Math.random() * 999999999)).slice(0, 10).replace(/^9?/, '9'),
                department: 'Gynaecology',
                message: `concurrency run #${i}`,
                source: 'Callback Modal',
                nbr_key: `conc-${process.pid}-${i}`,
                nbr_tts: '9000'
            })
        ));
        console.log(`…done in ${Date.now() - t0} ms`);

        const okCount = results.filter(r => r.json && r.json.rettype === 'success').length;
        check(`${N} submissions all accepted`, okCount === N, `ok=${okCount}`);

        const leadRows = (await db.query(`SELECT lead_id FROM leads.leads WHERE idempotency_key LIKE $1 ORDER BY lead_id`, [`conc-${process.pid}-%`])).rows;
        check(`${N} leads stored (0 lost)`, leadRows.length === N, `stored=${leadRows.length}`);

        const ids = leadRows.map(r => r.lead_id);
        const unique = new Set(ids);
        check('lead ids are unique', unique.size === N, `unique=${unique.size}`);
        const numbers = ids.map(id => parseInt(id.slice(-4), 10)).sort((a, b) => a - b);
        const sequential = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
        check('lead ids are sequential with no gaps', sequential, `${numbers[0]}…${numbers[numbers.length - 1]}`);

        // drive retries until everything is delivered (flaky mock failed every first attempt)
        let delivered = 0;
        for (let round = 0; round < 12; round++) {
            await harness.makeDeliveriesDue(db);
            await Promise.all([harness.triggerDeliver(server.base), harness.triggerDeliver(server.base)]);
            delivered = (await db.query(`
                SELECT count(*)::int n FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid
                WHERE l.idempotency_key LIKE $1 AND d.channel IN ('sheet','email') AND d.status='delivered'`,
                [`conc-${process.pid}-%`])).rows[0].n;
            if (delivered === N * 2) break;
        }
        check(`${N * 2} deliveries all delivered after retries`, delivered === N * 2, `delivered=${delivered}`);

        const state = await (await fetch(hub.url + '__state')).json();
        const rowIds = state.rows.map(r => r['Lead ID']);
        check('sheet: one row per lead, no duplicates', rowIds.length === N && new Set(rowIds).size === N, `rows=${rowIds.length}`);
        check('email: one per lead, no duplicates', state.emailLog.length === N && new Set(state.emailLog).size === N, `emails=${state.emailLog.length}`);

        const crm = (await db.query(`
            SELECT count(*)::int n FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid
            WHERE l.idempotency_key LIKE $1 AND d.channel='crm' AND d.status='skipped'`, [`conc-${process.pid}-%`])).rows[0].n;
        check('crm rows all skipped (CRM off)', crm === N, `skipped=${crm}`);
    } finally {
        await server.stop().catch(() => {});
        await hub.close().catch(() => {});
        await db.close().catch(() => {});
        harness.restoreJsonDb();
    }
    summary('LEAD CONCURRENCY SUITE');
}

main().catch(e => { console.error('SUITE CRASHED:', e); harness.restoreJsonDb(); process.exit(1); });
