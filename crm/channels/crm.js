/*
 * Round 6 channel: CRM connector — built but switched OFF (CRM_ENABLED=false) until the
 * hospital's IT team confirms their system. While disabled, delivery rows are created as
 * 'skipped' (never 'failed') and this module is never called by the worker.
 *
 * .env: CRM_ENABLED, CRM_URL, CRM_AUTH_TYPE (bearer | header:<Name> | hmac), CRM_API_KEY.
 * Field mapping: data/crm-field-map.json (ours -> theirs, plus static values).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const testGuard = require('./test-guard');

const env = name => (process.env[name] || '').trim();
const MAP_FILE = path.join(__dirname, '..', 'config', 'crm-field-map.json');

function isEnabled() {
    return env('CRM_ENABLED') === 'true' && !!env('CRM_URL');
}

let mapCache = null;
let mapMtime = 0;
function fieldMap() {
    try {
        const mtime = fs.statSync(MAP_FILE).mtimeMs;
        if (!mapCache || mtime !== mapMtime) {
            mapCache = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
            mapMtime = mtime;
        }
    } catch (e) {
        if (!mapCache) mapCache = { fields: {}, static: {} };
    }
    return mapCache;
}

/** Our lead row -> the CRM's field names (data/crm-field-map.json). */
function mapLead(lead) {
    const ours = {
        type: lead.lead_type,
        id: lead.lead_id,
        receivedAt: lead.created_at instanceof Date ? lead.created_at.toISOString() : String(lead.created_at || ''),
        name: lead.name,
        phone: lead.phone_e164,
        email: lead.email,
        department_name: lead.department,
        doctor_name: lead.preferred_doctor,
        appointment_date: lead.appointment_date || '',
        message: lead.message,
        source: lead.source,
        page: lead.landing_page || lead.page_path
    };
    const map = fieldMap();
    const out = { ...(map.static || {}) };
    for (const [mine, theirs] of Object.entries(map.fields || {})) {
        if (ours[mine] !== undefined && ours[mine] !== '' && ours[mine] !== null) out[theirs] = ours[mine];
    }
    if (map.passthrough) Object.assign(out, ours);
    return out;
}

function authHeaders(body) {
    const headers = { 'Content-Type': 'application/json' };
    const type = env('CRM_AUTH_TYPE').toLowerCase();
    const key = env('CRM_API_KEY');
    if (!key) return headers;
    if (type === 'hmac') {
        headers['X-Signature'] = crypto.createHmac('sha256', key).update(body, 'utf8').digest('hex');
    } else if (type.startsWith('header:')) {
        headers[env('CRM_AUTH_TYPE').slice('header:'.length)] = key;
    } else {
        headers['Authorization'] = 'Bearer ' + key;
    }
    return headers;
}

/** Deliver one lead to the CRM. 10-second timeout; throws to retry. */
async function attempt(lead) {
    if (!isEnabled()) throw new Error('CRM is disabled (CRM_ENABLED=false)');
    // Hard lock: real delivery needs LIVE_DELIVERY=true, and an automated test never reaches
    // a real CRM, whatever .env holds (crm/channels/test-guard.js)
    testGuard.assertDeliveryAllowed('CRM', env('CRM_URL'));
    const body = JSON.stringify(mapLead(lead));
    const res = await fetch(env('CRM_URL'), {
        method: 'POST',
        headers: authHeaders(body),
        body,
        signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) throw new Error(`CRM HTTP ${res.status}`);
    let ref = '';
    try {
        const json = JSON.parse(await res.text());
        ref = String(json.id || json.lead_id || json.reference || 'accepted');
    } catch (e) {
        ref = 'accepted';
    }
    return ref;
}

module.exports = { attempt, mapLead, isEnabled };
