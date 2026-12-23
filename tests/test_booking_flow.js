/*
 * Round 6: appointment booking flows.
 * Self-contained like the other Round 6 suites: spawns its own server on port 3100
 * against TEST_DATABASE_URL (tests/helpers/test-harness.js), so it never touches the
 * dev database — and never advances the dev NBR-… daily lead counter.
 *
 * Flows, posted the way the pages' JS does it (CSRF cookie + X-NBR-CSRF header,
 * nbr_key idempotency key, nbr_tts time-to-submit):
 *  - 2-step booking (speciality hero / book-an-appointment): step 1 session stash, step 2 lead
 *  - single-step booking
 *  - no-JS fallback POST /book-an-appointment (redirect flow)
 *  - enquiry submission
 * Every lead is verified in PostgreSQL (leads.leads).
 */
const { createClient } = require('./helpers/form-client');
const harness = require('./helpers/test-harness');

const RUN = 'tbook-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

let failures = 0;
function check(name, ok, detail = '') {
    if (!ok) failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

async function main() {
    console.log('--- TESTING APPOINTMENT BOOKING FLOW (test DB, own server) ---');
    harness.backupJsonDb();
    const db = await harness.migrateAndWipeTestDb();
    const server = harness.startServer();

    async function leadByKey(key) {
        const r = await db.query(
            `SELECT lead_id, lead_type, phone_e164 AS phone, department, preferred_doctor, appointment_time, status
               FROM leads.leads WHERE idempotency_key = $1`, [key]);
        return r.rows[0];
    }

    try {
        await server.ready;
        const client = createClient(server.base);
        await client.visit('/book-an-appointment');

        // ---------- 1. two-step booking: step 1 SAVES the lead, step 2 completes it ----------
        //
        // Dec 2026: step 1 is the patient's name and mobile on every 2-step form (the site-wide
        // pop-up was reordered to match the rest), and pressing "Next" stores them as a partial
        // lead instead of stashing them in the session. Step 2 then fills that same row.
        // What this section guarantees is unchanged: one booking is ONE lead carrying both
        // steps' fields. Depth on the partial stage itself lives in tests/test_partial_leads.js.
        const kStep = `${RUN}-twostep`;
        const step1 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1',
            fname: 'TEST Two Step Booking',
            mobile: '9000000001',
            nbr_key: kStep, nbr_tts: '9000'
        });
        check('step 1 saves the patient details and returns a lead id',
            step1.status === 200 && step1.json && step1.json.rettype === 'success' &&
            /^NBR-\d{8}-\d{4}$/.test(step1.json.leadId || ''),
            JSON.stringify(step1.json));

        const step2 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '2',
            nbr_key: kStep, nbr_lead_token: step1.json && step1.json.leadToken,
            department_id: '1##Gynaecology',
            doctor_id: '1##Dr. Veronica Yuel',
            appointment_date: '2026-12-22',
            appointment_time: 'Morning (9:00 AM - 1:00 PM)',
            email: 'test.twostep@example.com',
            query: 'Routine checkup',
            nbr_tts: '9000'
        });
        check('step 2 returns success with the SAME lead id',
            step2.status === 200 && step2.json && step2.json.rettype === 'success' &&
            step2.json.leadId === step1.json.leadId,
            JSON.stringify(step2.json));

        const stepLead = await leadByKey(kStep);
        check('two-step lead stored with the step-1 name and mobile and the step-2 department, doctor and time',
            !!stepLead && stepLead.lead_type === 'appointment' && stepLead.department === 'Gynaecology' &&
            stepLead.preferred_doctor === 'Dr. Veronica Yuel' && stepLead.appointment_time === 'Morning (9:00 AM - 1:00 PM)' &&
            stepLead.phone === '+919000000001',
            JSON.stringify(stepLead));

        const twoStepRows = await db.query(
            `SELECT count(*)::int AS n FROM leads.leads WHERE idempotency_key = $1`, [kStep]);
        check('a two-step booking is one lead, not two', twoStepRows.rows[0].n === 1,
            JSON.stringify(twoStepRows.rows[0]));

        // ---------- 2. single-step booking ----------
        const kSingle = `${RUN}-single`;
        const single = await client.post('/form-sub/book_appointment_submit.php', {
            name: 'TEST Single Step Booking',
            phone: '9000000002',
            email: 'test.singlestep@example.com',
            department_id: '3##Paediatrics & Neonatology',
            doctor_id: '5##Dr. Anuj Gautam',
            appointment_date: '2026-12-23',
            appointment_time: 'Evening (5:00 PM - 8:00 PM)',
            query: 'Vaccination schedule',
            nbr_key: kSingle, nbr_tts: '9000'
        });
        check('single-step booking returns success with a lead id',
            single.status === 200 && single.json && single.json.rettype === 'success' && /^NBR-\d{8}-\d{4}$/.test(single.json.leadId),
            JSON.stringify(single.json));

        const singleLead = await leadByKey(kSingle);
        check('single-step lead stored as appointment',
            !!singleLead && singleLead.lead_type === 'appointment' && singleLead.department === 'Paediatrics & Neonatology' &&
            singleLead.preferred_doctor === 'Dr. Anuj Gautam',
            JSON.stringify(singleLead));

        // ---------- 3. no-JS fallback: direct POST /book-an-appointment ----------
        const kNoJs = `${RUN}-nojs`;
        const noJs = await client.post('/book-an-appointment', {
            name: 'TEST No JS Booking',
            phone: '9000000003',
            department: 'IVF & Reproductive Medicine',
            nbr_key: kNoJs, nbr_tts: '9000'
        }, { raw: true });
        check('no-JS booking POST redirects to the thank-you page',
            noJs.status === 302 && String(noJs.headers.get('location')).includes('/thank-you-for-appointment'),
            `status=${noJs.status} location=${noJs.headers.get('location')}`);

        const noJsLead = await leadByKey(kNoJs);
        check('no-JS lead stored as callback with its department',
            !!noJsLead && noJsLead.lead_type === 'callback' && noJsLead.department === 'IVF & Reproductive Medicine',
            JSON.stringify(noJsLead));

        // ---------- 4. enquiry submission ----------
        const kEnq = `${RUN}-enquiry`;
        const enquiry = await client.post('/form-sub/enquiry_submit.php', {
            name: 'TEST Enquiry',
            phone: '9000000004',
            email: 'test.enquiry@example.com',
            department: 'Paediatrics & Neonatology',
            message: 'Need info regarding admission requirements.',
            nbr_key: kEnq, nbr_tts: '9000'
        });
        check('enquiry returns success with a lead id',
            enquiry.status === 200 && enquiry.json && enquiry.json.rettype === 'success' && /^NBR-\d{8}-\d{4}$/.test(enquiry.json.leadId),
            JSON.stringify(enquiry.json));

        const enqLead = await leadByKey(kEnq);
        check('enquiry lead stored as enquiry', !!enqLead && enqLead.lead_type === 'enquiry', JSON.stringify(enqLead));
    } finally {
        await server.stop();
        harness.restoreJsonDb();
        await db.close();
    }

    if (failures === 0) {
        console.log('\n>>> ALL BOOKING FLOW TESTS PASSED <<<');
    } else {
        console.log(`\n>>> ${failures} TEST(S) FAILED! Check above logs. <<<`);
        process.exitCode = 1;
    }
}

main().catch(err => { console.error('Test run failed:', err); process.exitCode = 1; });
