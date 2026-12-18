/*
 * The preferred date (leads.appointment_date) in the admin: one format everywhere, "22 Dec 2026",
 * the same bookingDate() the Google Sheet column uses (crm/channels/sheet.js).
 *
 *     node tests/test_admin_dates.js      (TEST_DATABASE_URL + mock Apps Script; real Google never called)
 *
 * One appointment WITH a preferred date and one callback WITHOUT, then checks:
 *   - the lead list (/admin/appointments, /admin/callbacks): "Preferred date" column, a dash when blank
 *   - the lead detail page: "Appointment date" row with the formatted date, no row when blank
 *   - the dashboard's recent appointments
 *   - the CSV export: the formatted date, an empty cell when blank
 * and that none of them prints the raw JavaScript date ("Tue Dec 22", "GMT+0530", "Invalid Date").
 */
const harness = require('./helpers/test-harness');
const mockHub = require('./helpers/mock-apps-script');
const { createClient } = require('./helpers/form-client');

const PORT = 3140;
const DATE_IN = '2026-12-22';
const DATE_OUT = '22 Dec 2026';
const RAW_DATE = /GMT[+-]\d{4}|Invalid Date|\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{2}\b/;

/** One CSV data line -> cells (the export quotes every data cell and doubles inner quotes). */
const csvCells = line => (line.match(/"((?:[^"]|"")*)"/g) || []).map(c => c.slice(1, -1).replace(/""/g, '"'));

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

        // ---------- two leads: one with a preferred date, one without ------------------------
        const kAppt = client.key('admin-date-appt');
        const appt = await client.post('/form-sub/appointment_submit.php', {
            fname: 'TEST Admin Date', mobile: '9000000021', email: '',
            department: 'Gynaecology', consultant: 'Dr. Veronica Yuel',
            preffered_date: DATE_IN, nbr_key: kAppt, nbr_tts: '9000'
        });
        check('appointment with a preferred date accepted', !!appt.json && appt.json.rettype === 'success', JSON.stringify(appt.json));

        const kCb = client.key('admin-date-callback');
        const cb = await client.post('/form-sub/enquiry_submit.php', {
            name: 'TEST Admin NoDate', phone: '9000000022', department: 'Gynaecology',
            message: 'no date', source: 'Callback Modal', nbr_key: kCb, nbr_tts: '9000'
        });
        check('callback without a date accepted', !!cb.json && cb.json.rettype === 'success', JSON.stringify(cb.json));

        const rowOf = async key => (await db.query(
            'SELECT id, lead_id, appointment_date FROM leads.leads WHERE idempotency_key = $1', [key])).rows[0];
        const apptRow = await rowOf(kAppt);
        const cbRow = await rowOf(kCb);
        check('the date is stored in PostgreSQL', !!apptRow && apptRow.appointment_date instanceof Date, apptRow && String(apptRow.appointment_date));
        check('the callback has no date', !!cbRow && cbRow.appointment_date === null, cbRow && String(cbRow.appointment_date));

        // ---------- admin login -------------------------------------------------------------------
        const admin = createClient(server.base);
        await admin.visit('/admin/login');
        const login = await admin.post('/admin/login', {
            username: process.env.ADMIN_USERNAME || 'admin',
            password: process.env.ADMIN_PASSWORD
        }, { raw: true });
        check('admin login works in test harness', login.status === 302, String(login.status));

        // ---------- lead lists: "Preferred date" column -----------------------------------------
        const rowHtml = (page, leadId) => {
            const i = page.indexOf(`>${leadId}</a>`);
            if (i < 0) return '';
            return page.slice(page.lastIndexOf('<tr>', i), page.indexOf('</tr>', i));
        };
        const apptList = await (await admin.get('/admin/appointments')).text();
        check('lead list has a "Preferred date" column after Concern',
            /<th>Concern<\/th>\s*<th>Preferred date<\/th>\s*<th>Source<\/th>/.test(apptList));
        const apptListRow = rowHtml(apptList, apptRow.lead_id);
        check(`appointments list shows "${DATE_OUT}"`, apptListRow.includes(`>${DATE_OUT}</td>`), apptListRow.slice(0, 120));
        check('appointments list prints no raw JS date', !RAW_DATE.test(apptList), (apptList.match(RAW_DATE) || [''])[0]);

        const cbList = await (await admin.get('/admin/callbacks')).text();
        const cbListRow = rowHtml(cbList, cbRow.lead_id);
        check('callbacks list shows a dash when there is no date', cbListRow.includes('>—</td>'), cbListRow.slice(0, 120));
        check('callbacks list prints no raw JS date or "null"', !RAW_DATE.test(cbList) && !/>\s*(null|undefined)\s*</.test(cbListRow));
        const cells = (apptListRow.match(/<td/g) || []).length;
        check('every lead-list row has 11 cells, matching the 11 headers',
            cells === 11 && (apptList.match(/<th[ >]/g) || []).length === 11, `cells=${cells}`);

        // ---------- lead detail ---------------------------------------------------------------------
        const apptDetail = await (await admin.get(`/admin/leads/${apptRow.id}`)).text();
        check(`lead detail shows "Appointment date" ${DATE_OUT}`,
            /<th class="text-muted">Appointment date<\/th><td>22 Dec 2026 /.test(apptDetail));
        check('lead detail prints no raw JS date', !RAW_DATE.test(apptDetail), (apptDetail.match(RAW_DATE) || [''])[0]);
        const cbDetail = await (await admin.get(`/admin/leads/${cbRow.id}`)).text();
        check('lead detail without a date has no "Appointment date" row', !cbDetail.includes('Appointment date'));

        // ---------- dashboard -------------------------------------------------------------------------
        const dash = await (await admin.get('/admin')).text();
        check(`dashboard recent appointments show "${DATE_OUT}"`, dash.includes(DATE_OUT));
        check('dashboard prints no raw JS date', !RAW_DATE.test(dash), (dash.match(RAW_DATE) || [''])[0]);

        // ---------- CSV export -----------------------------------------------------------------------
        const csvRes = await admin.get('/admin/leads/export.csv');
        const csv = await csvRes.text();
        check('CSV export downloads', csvRes.status === 200 && /text\/csv/.test(csvRes.headers.get('content-type') || ''), String(csvRes.status));
        const lines = csv.split('\n');
        const col = lines[0].split(',').indexOf('appointment_date'); // the header row is not quoted
        check('CSV has an appointment_date column', col > -1, lines[0]);
        const csvRow = id => csvCells(lines.find(l => l.startsWith(`"${id}"`)) || '');
        check(`CSV appointment_date is "${DATE_OUT}"`, csvRow(apptRow.lead_id)[col] === DATE_OUT, JSON.stringify(csvRow(apptRow.lead_id)[col]));
        check('CSV appointment_date is empty when there is no date', csvRow(cbRow.lead_id)[col] === '', JSON.stringify(csvRow(cbRow.lead_id)[col]));
        check('CSV prints no raw JS date', !RAW_DATE.test(csv), (csv.match(RAW_DATE) || [''])[0]);
    } finally {
        await server.stop().catch(() => {});
        await hub.close().catch(() => {});
        await db.close().catch(() => {});
        harness.restoreJsonDb();
    }
    summary('ADMIN DATES SUITE');
}

main().catch(e => { console.error('SUITE CRASHED:', e); harness.restoreJsonDb(); process.exit(1); });
