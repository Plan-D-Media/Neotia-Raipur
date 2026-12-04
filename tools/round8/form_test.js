/*
 * Round 8 verification point 4: submit the hero form and the booking band on all four speciality
 * pages, exactly as the pages' own JavaScript does, and prove each lead reaches PostgreSQL with
 * the right Form Location.
 *
 *     node tools/round8/form_test.js [base]        (default http://localhost:3000)
 *
 * Run the server with delivery locked off, so these test leads cannot reach the client's live
 * Google Sheet:
 *
 *     NBR_TEST_MODE=true APPS_SCRIPT_URL= APPS_SCRIPT_SECRET= CRM_ENABLED=false npm start
 *
 * The hero form is the site's 2-step form: step 1 (name + mobile) is stashed in the session,
 * step 2 (speciality, doctor, date) creates the lead. The booking band is one step.
 * Both go through crm/pipeline/lead-pipeline.js, so both carry the CSRF token, the idempotency
 * key, the attribution cookie and the spam gate.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const path = require('path');
const { createClient } = require(path.join(__dirname, '..', '..', 'tests', 'helpers', 'form-client'));

const BASE = process.argv[2] || 'http://localhost:3000';
const PAGES = [
    { slug: 'maternity-and-obstetrics', label: 'Maternity & Obstetrics' },
    { slug: 'gynaecology', label: 'Gynaecology' },
    { slug: 'paediatrics-and-neonatology', label: 'Paediatrics & Neonatology' },
    { slug: 'ivf-and-reproductive-medicine', label: 'Fertility care' }
];

const results = [];
let failures = 0;
const check = (label, ok, detail = '') => {
    if (!ok) failures++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${detail ? '  (' + detail + ')' : ''}`);
};

function tomorrow() {
    const d = new Date(Date.now() + 86400000);
    return d.toISOString().split('T')[0];
}

/** Read departments[] and the matched doctors straight from the data, as the page renders them. */
function pageData(slug) {
    const db = require(path.join(__dirname, '..', '..', 'backend', 'database'));
    const dept = db.getDepartments().find(d => d.slug === slug);
    const doctors = db.getDoctors().filter(
        d => d.status !== 'draft' && Array.isArray(d.departments) && d.departments.includes(slug)
    );
    return { dept, doctors };
}

async function heroForm(page) {
    const { dept } = pageData(page.slug);
    const client = createClient(BASE);
    await client.visit('/' + page.slug);
    const key = client.key('r8-hero-' + page.slug);
    const name = `TEST Round 8 – ${page.label}`;

    // step 1: the session stash
    const s1 = await client.post('/form-sub/book_appointment_submit_step.php', {
        step: '1', getanappointment: '1',
        fname: name, mobile: '9000000001',
        hlink: '/' + page.slug, nbr_key: key, nbr_tts: '6000'
    });
    check(`hero step 1 accepted on /${page.slug}`, s1.json && s1.json.rettype === 'success',
        s1.json ? JSON.stringify(s1.json).slice(0, 120) : '(no JSON)');

    // step 2: the lead
    const s2 = await client.post('/form-sub/book_appointment_submit_step.php', {
        step: '2', getanappointment: '1',
        department: `${dept.id}##${dept.name}`,
        consultant: 'Any Doctor',
        preffered_date: tomorrow(),
        hospital_center: '', hlink: '/' + page.slug, nbr_key: key, nbr_tts: '8000'
    });
    const ok = s2.json && s2.json.rettype === 'success' && s2.json.leadId;
    check(`hero form submitted on /${page.slug}`, ok, s2.json ? JSON.stringify(s2.json).slice(0, 140) : '(no JSON)');
    if (ok) {
        results.push({
            form: 'Hero booking form', page: '/' + page.slug, name,
            leadId: s2.json.leadId, wantLocation: `Booking form – /${page.slug}`
        });
    }
}

async function bookingBand(page) {
    const { dept } = pageData(page.slug);
    const client = createClient(BASE);
    await client.visit('/' + page.slug);
    const name = `TEST Round 8 – ${page.label}`;
    const res = await client.post('/form-sub/booking_band_submit.php', {
        name, phone: '9000000002',
        department: `${dept.id}##${dept.name}`,
        consultant: 'Any Doctor',
        appointment_time: 'Morning',
        consent: 'yes',
        hlink: '/' + page.slug,
        nbr_key: client.key('r8-band-' + page.slug), nbr_tts: '7000'
    });
    const ok = res.json && res.json.rettype === 'success' && res.json.leadId;
    check(`booking band submitted on /${page.slug}`, ok, res.json ? JSON.stringify(res.json).slice(0, 140) : '(no JSON)');
    if (ok) {
        results.push({
            form: 'Booking band', page: '/' + page.slug, name,
            leadId: res.json.leadId, wantLocation: `Booking band – /${page.slug}`
        });
    }
}

(async () => {
    console.log(`--- submitting 8 leads against ${BASE}\n`);
    for (const page of PAGES) {
        await heroForm(page);
        await bookingBand(page);
    }

    console.log('\n--- what reached PostgreSQL\n');
    const db = require(path.join(__dirname, '..', '..', 'crm', 'db', 'client'));
    const ids = results.map(r => r.leadId);
    const { rows } = await db.query(
        `SELECT lead_id, name, lead_type, phone_e164, department, form_location, page_path, status,
                priority, idempotency_key, created_at
           FROM leads.leads WHERE lead_id = ANY($1::text[]) ORDER BY created_at`, [ids]);
    const byId = new Map(rows.map(r => [r.lead_id, r]));

    for (const r of results) {
        const row = byId.get(r.leadId);
        check(`${r.leadId} is in the database`, !!row);
        if (!row) continue;
        check(`${r.leadId} Form Location = "${r.wantLocation}"`, row.form_location === r.wantLocation, row.form_location);
        check(`${r.leadId} name kept`, row.name === r.name, row.name);
        check(`${r.leadId} department = ${row.department}`, !!row.department);
    }

    console.log('\n--- delivery rows (must not be delivered: the hub is off for this run)\n');
    const d = await db.query(
        `SELECT l.lead_id, d.channel, d.status, d.last_error FROM leads.lead_deliveries d
           JOIN leads.leads l ON l.id = d.lead_uuid
          WHERE l.lead_id = ANY($1::text[]) ORDER BY l.lead_id, d.channel`, [ids]);
    const delivered = d.rows.filter(x => x.status === 'delivered');
    check('no test lead was delivered to a live target', delivered.length === 0,
        delivered.map(x => `${x.lead_id}/${x.channel}`).join(', '));
    const summary = {};
    for (const x of d.rows) summary[x.status] = (summary[x.status] || 0) + 1;
    console.log('   delivery rows by status:', JSON.stringify(summary));

    console.log('\n--- test lead IDs\n');
    console.log('| # | Form | Page | Lead ID | Form Location in the database |');
    console.log('|---|---|---|---|---|');
    results.forEach((r, i) => {
        const row = byId.get(r.leadId);
        console.log(`| ${i + 1} | ${r.form} | ${r.page} | ${r.leadId} | ${row ? row.form_location : 'MISSING'} |`);
    });

    await db.close();
    console.log(`\nFORM TEST: ${failures ? failures + ' failure(s)' : 'all checks passed'} — ${results.length} leads submitted`);
    if (failures) process.exitCode = 1;
})().catch(err => {
    console.error('FORM TEST CRASHED:', err);
    process.exitCode = 1;
});
