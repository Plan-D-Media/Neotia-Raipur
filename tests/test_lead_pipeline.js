/*
 * Round 6: pipeline test suite — runs against TEST_DATABASE_URL and the MOCK Apps Script.
 * Never calls real Google. data/database.json is backed up before and restored after.
 *
 *   node tests/test_lead_pipeline.js
 */
const harness = require('./helpers/test-harness');
const mockHub = require('./helpers/mock-apps-script');
const { createClient } = require('./helpers/form-client');

const PORT = 3100;

async function main() {
    harness.backupJsonDb();
    const { check, summary } = harness.makeChecker();
    const db = await harness.migrateAndWipeTestDb();
    const hub = await mockHub.start({ secret: 'test-apps-script-secret' });
    const server = harness.startServer({ port: PORT, appsScriptUrl: hub.url, appsScriptSecret: hub.secret });
    const hubState = async () => (await fetch(hub.url + '__state')).json();
    const hubConfig = async cfg => fetch(hub.url + '__config', { method: 'POST', body: JSON.stringify(cfg) });

    try {
        await server.ready;
        const client = createClient(server.base);
        await client.visit('/contact');

        const submitCallback = (key, extra = {}) => client.post('/form-sub/enquiry_submit.php', {
            name: 'TEST Pipeline', phone: '9000000008', department: 'Gynaecology',
            message: 'pipeline test', source: 'Callback Modal', nbr_key: key, nbr_tts: '9000', ...extra
        });

        // ---------- 1. happy path: save first, deliver once --------------------------------
        const k1 = client.key('happy');
        const r1 = await submitCallback(k1);
        check('submit returns success with a lead id', r1.json && r1.json.rettype === 'success' && /^NBR-\d{8}-\d{4}$/.test(r1.json.leadId), JSON.stringify(r1.json));
        await harness.makeDeliveriesDue(db);
        await harness.triggerDeliver(server.base);
        let s = await hubState();
        check('sheet got exactly 1 row', s.rows.length === 1, `rows=${s.rows.length}`);
        check('sheet row has human labels + Status New', s.rows[0]['Preferred Doctor'] === 'No preference' && s.rows[0]['Status'] === 'New', JSON.stringify({ doc: s.rows[0]['Preferred Doctor'], st: s.rows[0]['Status'] }));
        // Round 8: the 22-column layout, end to end through the hub
        const SHEET_HEADERS = require('./helpers/mock-apps-script').HEADERS;
        check('sheet row is 22 cells in the agreed order',
            s.rowValues[0].length === 22 && JSON.stringify(Object.keys(s.rows[0])) === JSON.stringify(SHEET_HEADERS),
            `${s.rowValues[0].length} cells`);
        check('the website sent no column the sheet does not have',
            s.unknownColumns.length === 0, s.unknownColumns.join(', '));
        check('Source / Medium / Campaign / Term / Content are not in the sheet',
            ['Source', 'Medium', 'Campaign', 'Term / Ad', 'Content'].every(c => !(c in s.rows[0])));
        check('the six staff columns arrive blank',
            SHEET_HEADERS.slice(16).every(h => s.rows[0][h] === ''), JSON.stringify(SHEET_HEADERS.slice(16).map(h => s.rows[0][h])));
        check('Referrer is a plain-English label, not a URL',
            !/^https?:/i.test(s.rows[0]['Referrer'] || ''), s.rows[0]['Referrer']);
        check('email sent exactly once', s.emailLog.length === 1, `emails=${s.emailLog.length}`);
        let d1 = (await db.query(`SELECT d.channel, d.status FROM leads.lead_deliveries d JOIN leads.leads l ON l.id = d.lead_uuid WHERE l.idempotency_key = $1`, [k1])).rows;
        check('deliveries: sheet+email delivered, crm skipped',
            d1.find(x => x.channel === 'sheet').status === 'delivered' &&
            d1.find(x => x.channel === 'email').status === 'delivered' &&
            d1.find(x => x.channel === 'crm').status === 'skipped', JSON.stringify(d1));

        // a re-queued, already-delivered lead must not append a second row or email
        await db.query(`UPDATE leads.lead_deliveries SET status='pending', next_retry_at=now() WHERE lead_uuid = (SELECT id FROM leads.leads WHERE idempotency_key=$1)`, [k1]);
        await harness.triggerDeliver(server.base);
        s = await hubState();
        check('redelivery is skipped as duplicate (1 row, 1 email still)', s.rows.length === 1 && s.emailLog.length === 1, `rows=${s.rows.length} emails=${s.emailLog.length}`);

        // ---------- 2. idempotency: same key twice -> 1 lead ---------------------------------
        const before = (await db.query('SELECT count(*)::int n FROM leads.leads')).rows[0].n;
        const k2 = client.key('idem');
        const a = await submitCallback(k2);
        const b = await submitCallback(k2);
        const after = (await db.query('SELECT count(*)::int n FROM leads.leads')).rows[0].n;
        check('same idempotency key twice -> one lead, same id', after === before + 1 && a.json.leadId === b.json.leadId, `${a.json.leadId} / ${b.json.leadId}`);

        // ---------- 3. each channel failing in turn, then recovering -------------------------
        for (const [channel, mode] of [['sheet', 'http500'], ['sheet', 'reset'], ['sheet', 'badjson'], ['email', 'quota']]) {
            await hubConfig({ fail: { [channel]: mode } });
            const k = client.key(`fail-${channel}-${mode}`);
            await submitCallback(k);
            await harness.makeDeliveriesDue(db);
            await harness.triggerDeliver(server.base);
            // the immediate post-submit attempt may already have failed once before our trigger
            let row = (await db.query(`SELECT d.status, d.attempts, d.last_error FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid WHERE l.idempotency_key=$1 AND d.channel=$2`, [k, channel])).rows[0];
            check(`${channel} ${mode}: marked failed (attempts recorded, error stored)`, row.status === 'failed' && row.attempts >= 1 && row.last_error.length > 0, JSON.stringify(row));
            // recovery
            await hubConfig({ fail: {} });
            await harness.makeDeliveriesDue(db);
            await harness.triggerDeliver(server.base);
            row = (await db.query(`SELECT d.status, d.attempts FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid WHERE l.idempotency_key=$1 AND d.channel=$2`, [k, channel])).rows[0];
            check(`${channel} ${mode}: delivered after recovery`, row.status === 'delivered', JSON.stringify(row));
        }
        s = await hubState();
        const uniqueRows = new Set(s.rows.map(r => r['Lead ID']));
        check('after all recoveries: one sheet row per lead (no duplicates)', uniqueRows.size === s.rows.length, `rows=${s.rows.length} unique=${uniqueRows.size}`);

        // ---------- 4. two workers at once: SKIP LOCKED -------------------------------------
        const keys = Array.from({ length: 8 }, (_, i) => client.key('двa-' + i).replace('двa', 'two'));
        for (const k of keys) await submitCallback(k);
        await harness.makeDeliveriesDue(db);
        await Promise.all([harness.triggerDeliver(server.base), harness.triggerDeliver(server.base)]);
        await harness.makeDeliveriesDue(db);
        await harness.triggerDeliver(server.base); // sweep any leftovers
        const twoRes = (await db.query(`
            SELECT count(*)::int total,
                   count(*) FILTER (WHERE d.status='delivered' AND d.attempts=1)::int clean
            FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid
            WHERE l.idempotency_key = ANY($1) AND d.channel IN ('sheet','email')`, [keys])).rows[0];
        check('two concurrent workers: every delivery delivered exactly once (attempts=1)', twoRes.total === 16 && twoRes.clean === 16, JSON.stringify(twoRes));

        // ---------- 5. dead after 10 attempts + alert ----------------------------------------
        await hubConfig({ fail: { sheet: 'http500' } });
        const kDead = client.key('dead');
        await submitCallback(kDead);
        await db.query(`UPDATE leads.lead_deliveries SET attempts = 9, next_retry_at = now()
                        WHERE lead_uuid = (SELECT id FROM leads.leads WHERE idempotency_key=$1) AND channel='sheet'`, [kDead]);
        await harness.triggerDeliver(server.base);
        const deadRow = (await db.query(`SELECT d.status, d.attempts FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid WHERE l.idempotency_key=$1 AND d.channel='sheet'`, [kDead])).rows[0];
        s = await hubState();
        check('10th failure -> dead', deadRow.status === 'dead' && deadRow.attempts === 10, JSON.stringify(deadRow));
        check('dead delivery raised an alert', s.alerts.some(m => m.includes('DEAD')), JSON.stringify(s.alerts.slice(-1)));
        // retry-now re-arms a dead row and it delivers once healed
        await hubConfig({ fail: {} });
        await db.query(`UPDATE leads.lead_deliveries SET status='pending', next_retry_at=now()
                        WHERE lead_uuid = (SELECT id FROM leads.leads WHERE idempotency_key=$1) AND channel='sheet'`, [kDead]);
        await harness.triggerDeliver(server.base);
        const revived = (await db.query(`SELECT d.status FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid WHERE l.idempotency_key=$1 AND d.channel='sheet'`, [kDead])).rows[0];
        check('dead row delivered after retry-now + fix', revived.status === 'delivered', revived.status);

        // ---------- 6. database down -> fallback tab, then idempotent import -----------------
        // CONTENT_STORE=file because this scenario is "the LEAD database is unreachable", not
        // "the content store is unreachable". Since Phase 1 the site content also lives in
        // PostgreSQL and the server deliberately refuses to boot when it cannot load the content
        // document (rather than silently serving the seed), so without this the child would exit
        // instead of exercising the fallback this section is about. On Render a bad DATABASE_URL
        // really should stop the deploy; here the two concerns are separated on purpose.
        const deadDbServer = harness.startServer({
            port: PORT + 1, appsScriptUrl: hub.url, appsScriptSecret: hub.secret,
            extraEnv: {
                DATABASE_URL: 'postgres://nobody@localhost:59999/nowhere',
                CONTENT_STORE: 'file'
            }
        });
        await deadDbServer.ready;
        const client2 = createClient(deadDbServer.base);
        await client2.visit('/contact');
        const kFb = client2.key('dbdown');
        const fbRes = await client2.post('/form-sub/enquiry_submit.php', {
            name: 'TEST DB Down', phone: '9000000009', department: 'Maternity & Obstetrics',
            message: 'db down test', source: 'Callback Modal', nbr_key: kFb, nbr_tts: '9000'
        });
        check('DB down: visitor still gets success (durable copy at Google)', fbRes.json && fbRes.json.rettype === 'success' && /^NBR-F-/.test(fbRes.json.leadId), JSON.stringify(fbRes.json));
        s = await hubState();
        const fbRecord = s.fallback.find(f => f.key === kFb);
        check('fallback tab holds the full record with delivery flags', !!fbRecord && fbRecord.sheetDelivered === true && fbRecord.emailDelivered === true, JSON.stringify(fbRecord && { sheet: fbRecord.sheetDelivered, email: fbRecord.emailDelivered }));
        check('direct sheet row was appended during the outage', s.rows.some(r => String(r['Lead ID']).startsWith('NBR-F-')), '');
        await deadDbServer.stop();

        // the healthy server imports the fallback records (idempotently)
        await harness.triggerDeliver(server.base, { importFallback: true });
        await harness.triggerDeliver(server.base, { importFallback: true }); // second run must import nothing
        const imported = (await db.query(`SELECT lead_id, imported_from FROM leads.leads WHERE idempotency_key=$1`, [kFb])).rows;
        check('fallback lead imported exactly once with a real lead id', imported.length === 1 && imported[0].imported_from === 'fallback-tab' && /^NBR-\d{8}/.test(imported[0].lead_id), JSON.stringify(imported));
        const importedDeliveries = (await db.query(`SELECT d.channel, d.status, d.external_ref FROM leads.lead_deliveries d JOIN leads.leads l ON l.id=d.lead_uuid WHERE l.idempotency_key=$1 ORDER BY d.channel`, [kFb])).rows;
        check('imported lead: sheet+email marked delivered (fallback-direct), not re-sent',
            importedDeliveries.find(x => x.channel === 'sheet').status === 'delivered' &&
            importedDeliveries.find(x => x.channel === 'email').status === 'delivered', JSON.stringify(importedDeliveries));
        s = await hubState();
        check('fallback record acknowledged (imported=yes)', s.fallback.find(f => f.key === kFb).imported === true, '');
        const fbEmailCount = s.emailLog.filter(id => id.startsWith('NBR-F-')).length;
        check('no second email after import (email went out once during outage)', fbEmailCount === 1, `fallback emails=${fbEmailCount}`);

        // ---------- 7. offline browser replay: same key from a "reconnected" client ----------
        const kOff = client.key('offline');
        const off1 = await submitCallback(kOff);         // the replayed request
        const off2 = await submitCallback(kOff);         // the replay on next page load
        const offCount = (await db.query(`SELECT count(*)::int n FROM leads.leads WHERE idempotency_key=$1`, [kOff])).rows[0].n;
        check('offline replay with same key -> delivered exactly once (1 lead)', offCount === 1 && off1.json.leadId === off2.json.leadId, `count=${offCount}`);
    } finally {
        await server.stop().catch(() => {});
        await hub.close().catch(() => {});
        await db.close().catch(() => {});
        harness.restoreJsonDb();
    }
    summary('LEAD PIPELINE SUITE');
}

main().catch(e => { console.error('SUITE CRASHED:', e); harness.restoreJsonDb(); process.exit(1); });
