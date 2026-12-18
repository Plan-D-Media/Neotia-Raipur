/*
 * Round 6 channel: Google Sheet row via the Apps Script lead hub (action=sheet).
 * The server builds the exact row content here — the script only appends it — with human labels,
 * never codes. The script skips the append when the Lead ID already exists (returns
 * duplicate:true), so a retry can never produce two rows.
 *
 * Round 8: the sheet is 21 columns, not 26. Source, Medium, Campaign, Term / Ad and Content are
 * gone from the SHEET; the hospital reads one plain-English "Referrer" column instead
 * (crm/channels/referrer-label.js, rules in crm/config/referrer-labels.json). All five fields are
 * still stored in PostgreSQL in full and still shown in the admin — only the sheet is simpler.
 */
const appsScript = require('./apps-script-client');
const referrerLabel = require('./referrer-label');

function istTimestamp(date) {
    // "29 Nov 2026, 09:36 PM" in Asia/Kolkata
    const d = date instanceof Date ? date : new Date(date || Date.now());
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true
    }).formatToParts(d).reduce((o, p) => (o[p.type] = p.value, o), {});
    return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod || '').toUpperCase()}`;
}

function prettyPhone(e164) {
    const m = String(e164 || '').match(/^\+91([6-9]\d{4})(\d{5})$/);
    return m ? `+91 ${m[1]} ${m[2]}` : String(e164 || '');
}

function cap(s) {
    s = String(s || '');
    return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/** Human label for the doctor: "No preference", never codes like "no_preference" / "Any Doctor". */
function doctorLabel(value) {
    const v = String(value || '').trim();
    if (!v || /^any\s*doctor$/i.test(v)) return 'No preference';
    return v;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The preferred booking date as "05 Dec 2026", or '' when there is none.
 * Delivery re-reads the lead from PostgreSQL, where node-postgres turns the `date` column into a
 * Date at LOCAL midnight, so it is read by its local parts (toISOString would give the day before
 * in IST). The DB-down fallback path passes the form's 'YYYY-MM-DD' string instead.
 */
function bookingDate(value) {
    if (!value) return '';
    let y, m, d;
    if (value instanceof Date) {
        if (isNaN(value)) return '';
        y = value.getFullYear(); m = value.getMonth(); d = value.getDate();
    } else {
        const x = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!x) return '';
        y = +x[1]; m = +x[2] - 1; d = +x[3];
    }
    if (!MONTHS[m]) return '';
    return `${String(d).padStart(2, '0')} ${MONTHS[m]} ${y}`;
}

/**
 * The 22 columns of the sheet, in order. The website fills columns 1-16
 * (Timestamp (IST) … Preferred Booking Date); Called?, Outcome, Notes and Reminder 1-3 belong to
 * the staff and are sent blank (the script never writes into them on an existing row — it only
 * ever appends).
 */
const SHEET_HEADERS = [
    'Timestamp (IST)', 'Lead ID', 'Priority', 'Name', 'Phone', 'Concern', 'Duration',
    'Preferred Doctor', 'Form Location', 'GCLID', 'FBCLID', 'Landing Page', 'Referrer',
    'Device', 'Status', 'Preferred Booking Date',
    'Called?', 'Outcome', 'Notes', 'Reminder 1', 'Reminder 2', 'Reminder 3'
];
const WEBSITE_COLUMNS = 16; // Timestamp (IST) … Preferred Booking Date

function buildRow(lead) {
    return {
        'Timestamp (IST)': istTimestamp(lead.created_at),
        'Lead ID': lead.lead_id,
        'Priority': lead.priority,
        'Name': lead.name,
        'Phone': prettyPhone(lead.phone_e164),
        'Concern': lead.concern,
        'Duration': lead.duration || '',
        'Preferred Doctor': doctorLabel(lead.preferred_doctor),
        'Form Location': lead.form_location,
        'GCLID': lead.gclid || '',
        'FBCLID': lead.fbclid || '',
        'Landing Page': lead.landing_page || '',
        // Round 8: a plain-English source label, not the raw referring URL
        'Referrer': referrerLabel.labelFor(lead),
        'Device': cap(lead.device),
        'Status': 'New',
        'Preferred Booking Date': bookingDate(lead.appointment_date)
    };
}

/** Deliver one lead to the Sheet. Returns an external ref (row number) or throws to retry. */
async function attempt(lead) {
    const res = await appsScript.call('sheet', { leadId: lead.lead_id, row: buildRow(lead) });
    return res.duplicate ? `row ${res.row || '?'} (already present)` : `row ${res.row || '?'}`;
}

module.exports = {
    attempt, buildRow, istTimestamp, prettyPhone, doctorLabel, bookingDate,
    SHEET_HEADERS, WEBSITE_COLUMNS,
    isConfigured: appsScript.isConfigured
};
