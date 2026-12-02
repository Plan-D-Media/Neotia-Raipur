/*
 * Round 6: one-off, idempotent import of the existing JSON leads into PostgreSQL —
 * `npm run db:import-leads`.
 *
 * - Reads appointments[] and enquiries[] from data/database.json (nothing is deleted there).
 * - Every record gets a deterministic idempotency key (import-json-<kind>-<id>-<createdAt>),
 *   so running the script twice imports nothing twice.
 * - Delivery rows are created as 'skipped': historical leads must never be re-sent to the
 *   Sheet, by email or to a CRM.
 * - Prints counts before and after.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '..', '..', 'data', 'database.json');

function normalisePhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(digits)) return '+91' + digits;
    if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) return '+' + digits;
    return raw ? String(raw).slice(0, 20) : ''; // keep what was given; old records may be imperfect
}

function enquiryKind(e) {
    const src = String(e.source || '').toLowerCase();
    return src.includes('callback') ? 'callback' : 'enquiry';
}

async function main() {
    if (process.env.MIGRATE_DATABASE_URL) process.env.DATABASE_URL = process.env.MIGRATE_DATABASE_URL;
    const db = require('./client');
    const store = require('../pipeline/lead-store');
    if (!db.isConfigured()) {
        console.error('DATABASE_URL is not set in .env — nothing to import into.');
        process.exit(1);
    }
    if (!fs.existsSync(DB_FILE)) {
        console.log('data/database.json does not exist — no JSON leads to import.');
        process.exit(0);
    }
    const json = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const appointments = Array.isArray(json.appointments) ? json.appointments : [];
    const enquiries = Array.isArray(json.enquiries) ? json.enquiries : [];

    const before = (await db.query('SELECT count(*)::int AS n FROM leads.leads')).rows[0].n;
    console.log(`JSON file: ${appointments.length} appointments, ${enquiries.length} enquiries.`);
    console.log(`PostgreSQL before: ${before} leads.`);

    let created = 0, skipped = 0;
    const importOne = async input => {
        const { created: isNew } = await store.createLead(input, { skipDeliveries: true });
        if (isNew) created++; else skipped++;
    };

    for (const a of appointments) {
        await importOne({
            lead_type: 'appointment',
            name: String(a.name || ''),
            phone_e164: normalisePhone(a.phone),
            email: String(a.email || ''),
            department: String(a.department_name || a.department_id || ''),
            concern: String(a.department_name || ''),
            preferred_doctor: String(a.doctor_name || ''),
            appointment_date: /^\d{4}-\d{2}-\d{2}$/.test(a.appointment_date || '') ? a.appointment_date : null,
            appointment_time: String(a.appointment_time || ''),
            message: String(a.query || ''),
            form_location: String(a.source || 'Booking form'),
            page_path: String(a.page || ''),
            source: 'import',
            medium: 'database.json',
            status: String(a.status || 'New'),
            idempotency_key: `import-json-appointment-${a.id}-${a.createdAt || ''}`,
            imported_from: 'database.json',
            created_at: a.createdAt || null
        });
    }
    for (const e of enquiries) {
        await importOne({
            lead_type: enquiryKind(e),
            name: String(e.name || ''),
            phone_e164: normalisePhone(e.phone),
            email: String(e.email || ''),
            department: String(e.department || ''),
            concern: [e.department, e.message].filter(Boolean).join(' — '),
            message: String(e.message || ''),
            form_location: String(e.source || 'Enquiry'),
            page_path: String(e.page || ''),
            source: 'import',
            medium: 'database.json',
            status: String(e.status || 'New'),
            idempotency_key: `import-json-enquiry-${e.id}-${e.createdAt || ''}`,
            imported_from: 'database.json',
            created_at: e.createdAt || null
        });
    }

    const after = (await db.query('SELECT count(*)::int AS n FROM leads.leads')).rows[0].n;
    console.log(`Imported ${created} new, skipped ${skipped} already present.`);
    console.log(`PostgreSQL after: ${after} leads.`);
    await db.close();
}

main().catch(err => { console.error('Import failed:', err.message); process.exit(1); });
