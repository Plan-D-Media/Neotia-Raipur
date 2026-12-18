/*
 * Round 6 channel: email notification via the Apps Script lead hub (action=email).
 * MailApp sends it from the Sheet owner's account; the hub's hidden "Email log" tab
 * records sent Lead IDs so a retry never emails twice. The response carries
 * MailApp.getRemainingDailyQuota(), which the worker stores for the admin page.
 */
const appsScript = require('./apps-script-client');
const { istTimestamp, prettyPhone, bookingDate } = require('./sheet');

const PRIORITY_BADGES = {
    'High': 'HIGH PRIORITY',
    'Normal': 'NORMAL',
    'Low': 'LOW',
    'Check – possible spam': 'CHECK – POSSIBLE SPAM'
};

/** Rows for the two-column table, in the specified order. Blank values are left out by the script. */
function buildEmailData(lead) {
    const doctor = String(lead.preferred_doctor || '').trim();
    return {
        leadId: lead.lead_id,
        priority: lead.priority,
        priorityBadge: PRIORITY_BADGES[lead.priority] || 'NORMAL',
        name: lead.name,
        phone: prettyPhone(lead.phone_e164),
        phoneTel: lead.phone_e164,
        concern: lead.concern,
        duration: lead.duration || '',
        preferredDoctor: doctor && !/^any\s*doctor$/i.test(doctor) ? doctor : '',
        preferredDate: bookingDate(lead.appointment_date),
        submitted: istTimestamp(lead.created_at),
        form: lead.form_location,
        sourceMedium: [lead.source, lead.medium].filter(Boolean).join(' / '),
        campaign: lead.campaign || '',
        landingPage: lead.landing_page || ''
    };
}

/**
 * Deliver the notification email for one lead.
 * Returns { ref, remainingQuota } — remainingQuota for the worker to store/alert on.
 */
async function attempt(lead) {
    const res = await appsScript.call('email', buildEmailData(lead));
    return {
        ref: res.duplicate ? 'already sent (email log)' : `sent to ${res.recipients ?? '?'} recipient(s)`,
        remainingQuota: typeof res.remainingQuota === 'number' ? res.remainingQuota : null
    };
}

module.exports = { attempt, buildEmailData, isConfigured: appsScript.isConfigured };
