/*
 * Round 6: lead priority from config/lead-priority.json.
 *   High  - callbacks, appointments today/tomorrow (IST), urgent maternity concerns, paid-campaign leads
 *   Low   - general enquiries
 *   "Check – possible spam" - suspicious submissions (always saved and delivered, never dropped)
 *   Normal - everything else
 */
const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, '..', 'config', 'lead-priority.json');
let cache = null;
let cacheMtime = 0;

function rules() {
    try {
        const mtime = fs.statSync(CONFIG_FILE).mtimeMs;
        if (!cache || mtime !== cacheMtime) {
            cache = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
            cacheMtime = mtime;
        }
    } catch (e) {
        if (!cache) cache = { spamLabel: 'Check – possible spam', high: {}, low: {}, defaultPriority: 'Normal' };
    }
    return cache;
}

function istToday() {
    // YYYY-MM-DD in Asia/Kolkata regardless of server timezone
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function addDays(ymd, n) {
    const d = new Date(ymd + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

/**
 * lead: { lead_type, appointment_date, department, concern, message, medium }
 * spamReasons: non-empty array -> "Check – possible spam"
 */
function priorityFor(lead, spamReasons = []) {
    const r = rules();
    if (spamReasons.length) return r.spamLabel || 'Check – possible spam';

    const high = r.high || {};
    if ((high.leadTypes || []).includes(lead.lead_type)) return 'High';

    if (lead.appointment_date && high.appointmentWithinDays !== undefined) {
        const today = istToday();
        const latest = addDays(today, high.appointmentWithinDays);
        if (lead.appointment_date >= today && lead.appointment_date <= latest) return 'High';
    }

    const deptPattern = high.maternityDepartmentPattern ? new RegExp(high.maternityDepartmentPattern, 'i') : null;
    if (deptPattern && deptPattern.test(String(lead.department || ''))) {
        const text = `${lead.concern || ''} ${lead.message || ''}`.toLowerCase();
        if ((high.maternityKeywords || []).some(k => text.includes(k.toLowerCase()))) return 'High';
    }

    if ((high.paidMediums || []).includes(String(lead.medium || '').toLowerCase())) return 'High';

    if (((r.low || {}).leadTypes || []).includes(lead.lead_type)) return 'Low';
    return r.defaultPriority || 'Normal';
}

module.exports = { priorityFor };
