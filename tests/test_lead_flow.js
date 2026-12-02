/*
 * Round 6: form submission & backend lead reflection.
 * Self-contained like the other Round 6 suites: spawns its own server on port 3100
 * against TEST_DATABASE_URL (tests/helpers/test-harness.js), so it never touches the
 * dev database — and never advances the dev NBR-… daily lead counter. Apps Script is
 * left unconfigured here, so deliveries are asserted as queued (sheet+email pending,
 * crm skipped), never sent anywhere.
 *
 * Posts the three public forms exactly like the pages' JS does (CSRF cookie + header,
 * nbr_key idempotency key, nbr_tts time-to-submit), then verifies each lead landed
 * in PostgreSQL (leads.leads) with its delivery rows queued.
 */
const { createClient } = require('./helpers/form-client');
const harness = require('./helpers/test-harness');

const RUN = 'tflow-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

let failures = 0;
function check(name, ok, detail = '') {
    if (!ok) failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

async function main() {
    console.log('--- TESTING FORM SUBMISSION & BACKEND LEAD REFLECTION (test DB, own server) ---');
    harness.backupJsonDb();
    const db = await harness.migrateAndWipeTestDb();
    const server = harness.startServer();
    try {
        await server.ready;
        const client = createClient(server.base);
        await client.visit('/contact');

        // [1] Contact Us form (enquiry)
        const kContact = `${RUN}-contact`;
        const contactRes = await client.post('/form-sub/enquiry_submit.php', {
            name: 'Rajesh Mukherjee (Test Contact)',
            phone: '9876543210',
            email: 'rajesh.test@example.com',
            department: 'Gynaecology',
            message: 'Inquiring about advanced facilities.',
            source: 'Contact Us Page',
            nbr_key: kContact, nbr_tts: '9000'
        });
        check('[1] contact form accepted with a lead id',
            contactRes.status === 200 && contactRes.json && contactRes.json.rettype === 'success' && /^NBR-\d{8}-\d{4}$/.test(contactRes.json.leadId),
            JSON.stringify(contactRes.json));

        // [2] Callback modal (callback)
        const kCallback = `${RUN}-callback`;
        const callbackRes = await client.post('/form-sub/enquiry_submit.php', {
            name: 'Sneha Roy (Test Callback)',
            phone: '9830012345',
            department: 'Maternity & Obstetrics',
            source: 'Website Header Callback Modal',
            nbr_key: kCallback, nbr_tts: '9000'
        });
        check('[2] callback modal accepted with a lead id',
            callbackRes.status === 200 && callbackRes.json && callbackRes.json.rettype === 'success' && /^NBR-\d{8}-\d{4}$/.test(callbackRes.json.leadId),
            JSON.stringify(callbackRes.json));

        // [3] Doctor appointment popup (appointment)
        const kAppt = `${RUN}-appt`;
        const apptRes = await client.post('/form-sub/appointment_submit.php', {
            fname: 'Ananya Gupta (Test Child)',
            mobile: '9831198765',
            email: 'gupta.parent@example.com',
            department: 'Paediatrics & Neonatology',
            consultant: 'Dr. Chandrani Pal',
            preffered_date: '2026-12-20',
            nbr_key: kAppt, nbr_tts: '9000'
        });
        check('[3] appointment popup accepted with a lead id',
            apptRes.status === 200 && apptRes.json && apptRes.json.rettype === 'success' && /^NBR-\d{8}-\d{4}$/.test(apptRes.json.leadId),
            JSON.stringify(apptRes.json));

        // [4] Verify in PostgreSQL (the TEST database the spawned server writes to)
        console.log('\n[4] Verifying leads in PostgreSQL…');
        const keys = [kContact, kCallback, kAppt];
        const rows = (await db.query(
            `SELECT idempotency_key, lead_id, lead_type, phone_e164 AS phone, department, preferred_doctor, appointment_date, status
               FROM leads.leads WHERE idempotency_key = ANY($1)`, [keys])).rows;
        const by = k => rows.find(r => r.idempotency_key === k);

        const c = by(kContact);
        check('contact lead stored as enquiry, phone E.164, status New',
            !!c && c.lead_type === 'enquiry' && c.phone === '+919876543210' && c.department === 'Gynaecology' && c.status === 'New',
            JSON.stringify(c));
        check('contact lead id matches the response',
            !!c && contactRes.json && c.lead_id === contactRes.json.leadId, c && c.lead_id);

        const cb = by(kCallback);
        check('callback lead stored as callback with its department',
            !!cb && cb.lead_type === 'callback' && cb.phone === '+919830012345' && cb.department === 'Maternity & Obstetrics',
            JSON.stringify(cb));

        const a = by(kAppt);
        const apptDate = a && a.appointment_date instanceof Date
            ? `${a.appointment_date.getFullYear()}-${String(a.appointment_date.getMonth() + 1).padStart(2, '0')}-${String(a.appointment_date.getDate()).padStart(2, '0')}`
            : a && String(a.appointment_date).slice(0, 10);
        check('appointment lead stored with doctor and date',
            !!a && a.lead_type === 'appointment' && a.preferred_doctor === 'Dr. Chandrani Pal' && apptDate === '2026-12-20',
            JSON.stringify(a));

        // [5] Delivery rows queued for every lead (sheet + email + crm); none dead.
        // Apps Script is unconfigured in the harness, so sheet/email stay pending — never lost, never dead.
        const dRows = (await db.query(
            `SELECT l.idempotency_key AS k, d.channel, d.status
               FROM leads.lead_deliveries d JOIN leads.leads l ON l.id = d.lead_uuid
              WHERE l.idempotency_key = ANY($1)`, [keys])).rows;
        for (const k of keys) {
            const mine = dRows.filter(r => r.k === k);
            const channels = mine.map(r => r.channel).sort().join(',');
            const crm = mine.find(r => r.channel === 'crm');
            const crmOk = process.env.CRM_ENABLED === 'true' ? !!crm : (crm && crm.status === 'skipped');
            check(`deliveries queued for ${k.replace(RUN + '-', '')} (sheet+email+crm, none dead)`,
                channels === 'crm,email,sheet' && crmOk && mine.every(r => r.status !== 'dead'),
                JSON.stringify(mine));
        }
    } finally {
        await server.stop();
        harness.restoreJsonDb();
        await db.close();
    }

    if (failures === 0) {
        console.log('\n>>> ALL LEAD CAPTURE TESTS PASSED! LEADS ARE PROPERLY REFLECTED IN POSTGRESQL <<<');
    } else {
        console.log(`\n>>> ${failures} TEST(S) FAILED! Check above logs. <<<`);
        process.exitCode = 1;
    }
}

main().catch(err => { console.error('Test run failed:', err); process.exitCode = 1; });
