/*
 * Round 6 channel: Google Sheet row via the Apps Script lead hub (action=sheet).
 * The server builds the exact 26-column row content here — the script only appends it —
 * with human labels, never codes. The script skips the append when the Lead ID already
 * exists (returns duplicate:true), so a retry can never produce two rows.
 */
const appsScript = require('./apps-script-client');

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

/**
 * The website fills Timestamp (IST) … Device and Status = "New".
 * Called? / Outcome / Notes / Reminder 1-3 belong to the staff and are sent blank
 * (the script never writes into them on an existing row — it only ever appends).
 */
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
        'Source': lead.source,
        'Medium': lead.medium,
        'Campaign': lead.campaign || '',
        'Term / Ad': lead.utm_term || '',
        'Content': lead.utm_content || '',
        'GCLID': lead.gclid || '',
        'FBCLID': lead.fbclid || '',
        'Landing Page': lead.landing_page || '',
        'Referrer': lead.referrer || '',
        'Device': cap(lead.device),
        'Status': 'New'
    };
}

/** Deliver one lead to the Sheet. Returns an external ref (row number) or throws to retry. */
async function attempt(lead) {
    const res = await appsScript.call('sheet', { leadId: lead.lead_id, row: buildRow(lead) });
    return res.duplicate ? `row ${res.row || '?'} (already present)` : `row ${res.row || '?'}`;
}

module.exports = { attempt, buildRow, istTimestamp, prettyPhone, isConfigured: appsScript.isConfigured };
