/*
 * Round 6: the lead submission pipeline — "save first, deliver after, retry until delivered".
 *
 *   1. Validate (lib/validate.js) and build the full lead record (attribution, priority,
 *      consent, hashed IP — never the raw address).
 *   2. INSERT the lead and its delivery rows in ONE transaction (lib/lead-store.js),
 *      idempotent on the browser-generated idempotency key. Only then return success.
 *   3. Straight after responding, the delivery worker tries the channels.
 *
 * If PostgreSQL is unreachable: the Apps Script "fallback" action saves the full lead to a
 * hidden Fallback tab, and the sheet + email are tried directly too. Success is returned only
 * if at least one durable copy succeeded. The worker later imports fallback leads (idempotent
 * on idempotency_key).
 *
 * Preview mode / no DATABASE_URL: nothing is stored, nothing external is called — the forms
 * show the normal preview behaviour (logged, thank-you shown), exactly as before Round 6.
 */
const crypto = require('crypto');
const db = require('../db/client');
const store = require('./lead-store');
const validate = require('./validate');
const attribution = require('./attribution');
const priority = require('./priority');
const appsScript = require('../channels/apps-script-client');
const sheetChannel = require('../channels/sheet');
const emailChannel = require('../channels/email');

const env = name => (process.env[name] || '').trim();
const log = (...a) => console.log('[LeadPipeline]', ...a);
const warn = (...a) => console.error('[LeadPipeline]', ...a);

// The forms show no consent checkbox today; what is recorded is the fact of a voluntary
// submission. A visible consent line is an open item for the client (reports/round-6-progress.md).
const CONSENT = {
    version: 'r6-implicit-1',
    text: 'Form submitted voluntarily on the website requesting contact from Neotia Bhagirathi Woman and Child Care Centre, Raipur. No explicit consent checkbox was shown at the time of submission.'
};

/** SHA-256 of ip + secret pepper; the raw IP is never stored or logged. */
function hashIp(ip) {
    const pepper = env('IP_HASH_PEPPER');
    if (!ip) return '';
    return crypto.createHash('sha256').update(String(ip) + pepper).digest('hex');
}

/** Mask a phone for logs: +919876543210 -> 98XXXXX210 */
function maskPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '').slice(-10);
    return digits.length === 10 ? `${digits.slice(0, 2)}XXXXX${digits.slice(7)}` : 'XXXXX';
}

function crmEnabled() {
    return env('CRM_ENABLED') === 'true';
}

/** Build the complete lead row from validated fields + request metadata. */
function buildLead(type, data, meta) {
    const touches = attribution.parseTouches(meta.attribution);
    const sm = attribution.deriveSourceMedium(touches.last, meta.ownHost);
    const lt = touches.last, ft = touches.first;
    const concern = [data.department, data.message].filter(Boolean).join(' — ') || data.message || data.department || '';
    const lead = {
        lead_type: type,
        name: data.name,
        phone_e164: data.phone,
        email: data.email || '',
        concern,
        duration: '', // no form asks "how long" yet — stays blank by design
        preferred_doctor: data.preferred_doctor || '',
        department: data.department || '',
        appointment_date: data.appointment_date || null,
        appointment_time: data.appointment_time || '',
        message: data.message || '',
        form_location: data.form_location || '',
        page_path: data.page_path || '',
        source: sm.source,
        medium: sm.medium,
        campaign: String(lt.utm_campaign || '').slice(0, 300),
        utm_term: String(lt.utm_term || '').slice(0, 300),
        utm_content: String(lt.utm_content || '').slice(0, 300),
        gclid: String(lt.gclid || '').slice(0, 300),
        fbclid: String(lt.fbclid || '').slice(0, 300),
        landing_page: String(ft.landing_page || lt.landing_page || '').slice(0, 500),
        referrer: String(ft.referrer || lt.referrer || '').slice(0, 500),
        first_touch: ft,
        last_touch: lt,
        device: attribution.deviceFromUserAgent(meta.userAgent),
        consent_text: CONSENT.text,
        consent_version: CONSENT.version,
        consent_at: new Date().toISOString(),
        ip_hash: hashIp(meta.ip),
        user_agent: String(meta.userAgent || '').slice(0, 400),
        idempotency_key: data.idempotency_key,
        spam_reasons: (meta.spamReasons || []).join('; ').slice(0, 300),
        status: 'New',
        imported_from: ''
    };
    lead.priority = priority.priorityFor(lead, meta.spamReasons || []);
    return lead;
}

/**
 * The whole submission flow. Returns:
 *   { ok:true, leadId, duplicate? }               — stored in PostgreSQL
 *   { ok:true, leadId, preview:true }             — preview / no DB configured (logged only)
 *   { ok:true, leadId, fallback:true }            — DB down, durable copy at Google
 *   { ok:false, message }                         — validation failed or nothing durable succeeded
 */
async function submitLead(type, fields, meta = {}) {
    const checked = validate.validateLead(type, fields);
    if (!checked.ok) return { ok: false, message: checked.message };
    const lead = buildLead(type, checked.data, meta);

    // Preview mode or no database configured: normal preview behaviour — log, store nothing,
    // never touch live targets.
    if (meta.preview || !db.isConfigured()) {
        log(`preview: ${type} lead not stored | ${maskPhone(lead.phone_e164)} | ${lead.form_location}`);
        return { ok: true, leadId: 'PREVIEW', preview: true };
    }

    try {
        const { lead: saved, created } = await store.createLead(lead, { crmEnabled: crmEnabled() });
        log(`${created ? 'stored' : 'duplicate (idempotent)'} ${saved.lead_id} | ${type} | ${lead.priority} | ${maskPhone(saved.phone_e164)} | ${lead.form_location}`);
        if (created && typeof module.exports.onLeadStored === 'function') {
            // fire-and-forget immediate delivery attempt; the cron worker is the safety net
            setImmediate(() => module.exports.onLeadStored(saved.id));
        }
        return { ok: true, leadId: saved.lead_id, duplicate: !created };
    } catch (e) {
        warn(`database unreachable (${e.message.slice(0, 120)}); trying the fallback path`);
        return fallbackSubmit(lead);
    }
}

/**
 * DB-down path: at least one durable copy or an error.
 * The Fallback tab is the re-import source; direct sheet/email are best-effort extras whose
 * outcome is recorded with the fallback record so the import never double-delivers.
 */
async function fallbackSubmit(lead) {
    if (!appsScript.isConfigured()) {
        warn('fallback impossible: Apps Script not configured — the lead could not be saved anywhere');
        return { ok: false, message: 'We could not register your request. Please call us.' };
    }
    const tempId = 'NBR-F-' + lead.idempotency_key.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase();
    const withId = { ...lead, lead_id: tempId, created_at: new Date().toISOString() };

    let sheetDelivered = false, emailDelivered = false, fallbackSaved = false;
    try {
        await sheetChannel.attempt(withId);
        sheetDelivered = true;
    } catch (e) {
        warn('fallback direct sheet failed:', e.message.slice(0, 120));
    }
    try {
        await emailChannel.attempt(withId);
        emailDelivered = true;
    } catch (e) {
        warn('fallback direct email failed:', e.message.slice(0, 120));
    }
    try {
        await appsScript.call('fallback', { record: withId, sheetDelivered, emailDelivered });
        fallbackSaved = true;
    } catch (e) {
        warn('fallback tab save failed:', e.message.slice(0, 120));
    }

    if (fallbackSaved || sheetDelivered || emailDelivered) {
        log(`fallback: durable copy secured (${[fallbackSaved && 'fallback-tab', sheetDelivered && 'sheet', emailDelivered && 'email'].filter(Boolean).join(', ')}) | ${tempId}`);
        return { ok: true, leadId: tempId, fallback: true };
    }
    warn('fallback: NO durable copy could be made — reporting failure to the visitor');
    return { ok: false, message: 'We could not register your request. Please call us.' };
}

module.exports = { submitLead, buildLead, hashIp, maskPhone, crmEnabled, CONSENT, onLeadStored: null };
