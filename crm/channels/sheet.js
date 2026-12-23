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

/*
 * What column O says.
 *
 * O is the staff's workflow column ("Status" in this repo's layout, labelled "Notes" on the live
 * sheet, where it has no dropdown). A lead whose 2-step form was never finished says so in plain
 * words, so the care team can see at a glance which rows are a name and a number waiting for a
 * call. Finishing the booking puts it back to "New" — but only while the cell still holds this
 * exact marker, so a status the staff have set themselves is never overwritten (see UPDATE_RULES).
 */
const PARTIAL_STATUS = 'New – form not completed';

function statusLabel(lead) {
    return lead && lead.stage === 'partial' ? PARTIAL_STATUS : 'New';
}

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
        'Status': statusLabel(lead),
        'Preferred Booking Date': bookingDate(lead.appointment_date)
    };
}

/*
 * Dec 2026 — which cells a finished 2-step booking is allowed to rewrite.
 *
 * Only the columns a completion can actually change. Everything else in the row was settled at
 * step 1 and must stay: the Timestamp is when the patient first reached us, the Name and Phone are
 * never rewritten by a completion (lead-store's completePartialLead does not touch them), and the
 * attribution columns J–N record the first touch. Leaving them out also means a staff member who
 * corrects a typo in one of those cells does not have it undone by a later delivery.
 *
 * UPDATE_RULES covers Status separately: it is written only while the cell still holds the exact
 * partial marker. If the team has already set it to Contacted, or anything else, it is left alone.
 */
const UPDATE_COLUMNS = ['Priority', 'Concern', 'Duration', 'Preferred Doctor', 'Preferred Booking Date'];

const UPDATE_RULES = [{ column: 'Status', expect: PARTIAL_STATUS, value: 'New' }];

/** Deliver one lead to the Sheet. Returns an external ref (row number) or throws to retry. */
async function attempt(lead) {
    const res = await appsScript.call('sheet', { leadId: lead.lead_id, row: buildRow(lead) });
    return res.duplicate ? `row ${res.row || '?'} (already present)` : `row ${res.row || '?'}`;
}

/**
 * Update the row of a lead whose 2-step booking has just been finished.
 *
 * The script writes only UPDATE_COLUMNS, applies UPDATE_RULES, and never touches the staff columns.
 * If it cannot find the row — the append died, or was held in an environment that never delivered
 * it — it appends the full row instead, so one lead still ends up as exactly one row.
 */
async function attemptUpdate(lead) {
    const res = await appsScript.call('sheet-update', {
        leadId: lead.lead_id,
        row: buildRow(lead),
        columns: UPDATE_COLUMNS,
        rules: UPDATE_RULES
    });
    if (res.appended) return `row ${res.row || '?'} (appended: no row to update)`;
    return `row ${res.row || '?'} updated (${(res.written || []).join(', ') || 'no change'})`;
}

module.exports = {
    attempt, attemptUpdate, buildRow, statusLabel, istTimestamp, prettyPhone, doctorLabel, bookingDate,
    SHEET_HEADERS, WEBSITE_COLUMNS, UPDATE_COLUMNS, UPDATE_RULES, PARTIAL_STATUS,
    isConfigured: appsScript.isConfigured
};
