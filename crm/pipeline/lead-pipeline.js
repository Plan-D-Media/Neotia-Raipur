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

/*
 * Dec 2026 (partial lead capture): a 2-step form saves the name and mobile when the visitor
 * presses "Next", before the booking is finished. The consent record has to describe what was
 * actually on screen at that moment, so a partial lead gets its own text and version instead of
 * the one above, which describes a completed submission.
 *
 * Two versions, because the notice under "Next" is a switch in Hospital Settings and ships OFF:
 *   partial-silent-1  no notice was shown (the shipped default, matching newtown.neotiahospital.com)
 *   partial-notice-1  the hospital has turned the notice on, and it was visible under the button
 * The notice wording itself is editable at /admin/settings; the stored text records which of the
 * two situations applied, not the editable sentence.
 */
const CONSENT_PARTIAL = {
    version: 'partial-silent-1',
    text: 'Name and mobile entered at step 1 of the appointment form on the website and saved when ' +
        'the visitor pressed "Next", so that Neotia Bhagirathi Woman and Child Care Centre, Raipur ' +
        'can contact them about this request. No consent checkbox and no notice were shown at that step.'
};
const CONSENT_PARTIAL_NOTICE = {
    version: 'partial-notice-1',
    text: 'Name and mobile entered at step 1 of the appointment form on the website and saved when ' +
        'the visitor pressed "Next", under a visible notice stating that they are saved at that step ' +
        'and used only to contact the visitor about this request. No consent checkbox was shown.'
};

function partialConsent(noticeShown) {
    return noticeShown ? CONSENT_PARTIAL_NOTICE : CONSENT_PARTIAL;
}

/*
 * 30 Dec 2026 (client audit, point 3): when the hospital has turned the consent checkbox on, the
 * visitor ticks a real box and the record stops being "implicit". consent_given goes true, and
 * consent_text becomes the LABEL THAT WAS ON SCREEN rather than one of the sentences above — the
 * wording is editable in Hospital Settings, so storing the label per lead is the only way to show
 * later what a particular patient agreed to. The server fills meta.consent
 * (backend/server.js, consentFrom); the three records above still describe every other case.
 */
const CONSENT_CHECKBOX_VERSION = 'checkbox-1';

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
    const partial = meta.stage === 'partial';
    const consent = partial ? partialConsent(meta.consentNoticeShown) : CONSENT;
    const ticked = meta.consent && meta.consent.consentGiven === true ? meta.consent : null;
    const now = new Date().toISOString();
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
        consent_given: !!ticked,
        consent_text: ticked ? String(ticked.consentText || '') : consent.text,
        consent_version: ticked ? CONSENT_CHECKBOX_VERSION : consent.version,
        consent_at: ticked && ticked.consentAt ? new Date(ticked.consentAt).toISOString() : now,
        ip_hash: hashIp(meta.ip),
        user_agent: String(meta.userAgent || '').slice(0, 400),
        idempotency_key: data.idempotency_key,
        spam_reasons: (meta.spamReasons || []).join('; ').slice(0, 300),
        status: 'New',
        imported_from: '',
        // Dec 2026: a 2-step form's step 1 saves the lead as 'partial'; everything else is a
        // finished submission and is complete the moment it is stored.
        stage: partial ? 'partial' : 'complete',
        partial_at: partial ? now : null,
        completed_at: partial ? null : now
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

// --- partial lead capture (step 1 / step 2 of the 2-step forms) ------------------------------

/**
 * Step 1 of a 2-step form: save the name and mobile as a PARTIAL lead and hand back the token
 * that step 2 will use to complete this very lead.
 *
 * Pressing "Next" a second time with the same idempotency key returns the ORIGINAL lead and its
 * original token — it never creates a second lead and never rotates a token the open tab is
 * already holding.
 *
 * Returns:
 *   { ok:true, leadId, token, duplicate? }    saved (or already saved) in PostgreSQL
 *   { ok:true, leadId:'PREVIEW', preview:true, token } preview / no DB — nothing stored
 *   { ok:false, message }                     validation failed (a bad mobile stops step 1)
 */
async function submitPartialLead(type, fields, meta = {}) {
    const checked = validate.validateLead(type, fields);
    if (!checked.ok) return { ok: false, message: checked.message };
    const lead = buildLead(type, checked.data, { ...meta, stage: 'partial' });

    if (meta.preview || !db.isConfigured()) {
        log(`preview: partial ${type} lead not stored | ${maskPhone(lead.phone_e164)} | ${lead.form_location}`);
        // a token-shaped value so the browser's step-2 path behaves identically in preview
        return { ok: true, leadId: 'PREVIEW', preview: true, token: store.mintCompletionToken().raw };
    }

    const token = store.mintCompletionToken();
    lead.completion_token_hash = token.hash;
    lead.completion_token_expires_at = token.expiresAt;

    try {
        const { lead: saved, created } = await store.createLead(lead, { crmEnabled: crmEnabled() });
        log(`${created ? 'partial stored' : 'partial duplicate (idempotent)'} ${saved.lead_id} | ${type} | ${lead.priority} | ${maskPhone(saved.phone_e164)} | ${lead.form_location}`);
        if (created && typeof module.exports.onLeadStored === 'function') {
            setImmediate(() => module.exports.onLeadStored(saved.id));
        }
        // A repeat of the same key did not store our token, so the tab must keep using the one it
        // already has. It is returned only when this call actually minted it.
        return { ok: true, leadId: saved.lead_id, token: created ? token.raw : '', duplicate: !created };
    } catch (e) {
        warn(`database unreachable at step 1 (${e.message.slice(0, 120)}); trying the fallback path`);
        const fb = await fallbackSubmit(lead);
        // No database means no row to complete later: step 2 will create its own lead, which the
        // fallback import then reconciles. The tab gets no token rather than a useless one.
        return fb.ok ? { ...fb, token: '' } : fb;
    }
}

/**
 * Step 2 of a 2-step form: fill the partial lead this browser created at step 1.
 *
 * Resolution order — token, then the step-1 idempotency key, then a new lead.
 * The phone number is NEVER used to find a lead: two people can share a mobile (a parent booking
 * for two children, a family or clinic phone), so matching on it could attach one patient's
 * appointment details to another patient's record.
 *
 * Returns the same shape as submitLead, plus:
 *   { ok:true, leadId, completed:true }               the step-1 lead was filled in
 *   { ok:true, leadId, completed:false, relinked:true } no usable link: a new, complete lead
 */
async function completeLead(type, fields, meta = {}) {
    if (meta.preview || !db.isConfigured()) {
        log(`preview: ${type} completion not stored | ${maskPhone(fields.phone)} | ${fields.form_location}`);
        return { ok: true, leadId: 'PREVIEW', preview: true, completed: true };
    }

    /*
     * Find the step-1 lead BEFORE validating.
     *
     * The step-2 forms have no name or mobile field of their own — the visitor typed those at
     * step 1 — so validating the raw step-2 body would reject every completion with "Please enter
     * the name". What has to be valid is the FINISHED lead: step 2's own fields, over step 1's
     * name and mobile. So the lead is resolved first and its values fill the gaps.
     *
     * The idempotency key is used as it arrives from the route, which already restricted it to
     * [A-Za-z0-9._:-]{8,100} (idemKey in backend/server.js); findPartialByIdempotencyKey passes it
     * as a bound parameter either way.
     */
    let existing = null;
    try {
        existing = await store.findPartialByToken(meta.leadToken) ||
            await store.findPartialByIdempotencyKey(fields.idempotency_key);
    } catch (e) {
        warn(`could not look up the step-1 lead (${e.message.slice(0, 120)}); completing as a new lead`);
    }

    const withStep1 = existing
        ? { ...fields, name: fields.name || existing.name, phone: fields.phone || existing.phone_e164 }
        : fields;
    const checked = validate.validateLead(type, withStep1);
    if (!checked.ok) {
        // No link and nothing to identify the visitor by: the only honest answer is to ask them to
        // start again, not to complain about a field this screen does not show.
        if (!existing && meta.expectLink === true && !String(fields.name || '').trim()) {
            return { ok: false, message: 'Your booking took too long to finish. Please start again from your details.' };
        }
        return { ok: false, message: checked.message };
    }

    if (existing) {
        const patch = buildCompletionPatch(existing, checked.data);
        try {
            const { lead, completed } = await store.completePartialLead(existing.id, patch, { crmEnabled: crmEnabled() });
            if (completed) {
                log(`completed ${lead.lead_id} | ${type} | ${lead.priority} | ${maskPhone(lead.phone_e164)} | ${minutesSince(lead.partial_at)} after step 1`);
                if (typeof module.exports.onLeadCompleted === 'function') {
                    setImmediate(() => module.exports.onLeadCompleted(lead.id));
                }
                return { ok: true, leadId: lead.lead_id, completed: true };
            }
            // The row was no longer partial (a replayed token, or two tabs racing). Nothing was
            // written to it; fall through and store this submission as its own lead.
            warn(`step-2 link pointed at a lead that is no longer partial; storing a new lead instead`);
        } catch (e) {
            warn(`completion failed (${e.message.slice(0, 120)}); storing a new lead instead`);
        }
    }

    // No usable link. The submission becomes a new, complete lead.
    //
    // It is labelled "(step 2, link expired)" only when a step-1 lead was genuinely expected —
    // the 2-step route always expects one, and a single-step endpoint only when the browser sent
    // a token. A plain one-step submission is an ordinary lead and keeps its ordinary label.
    const expectedLink = meta.expectLink === true || !!meta.leadToken;
    const relinked = expectedLink
        ? { ...fields, form_location: `${fields.form_location || ''} (step 2, link expired)`.trim() }
        : fields;
    const result = await submitLead(type, relinked, meta);
    return result.ok ? { ...result, completed: false, relinked: expectedLink } : result;
}

/** The step-2 fields, plus the priority the finished lead now deserves. */
function buildCompletionPatch(existing, data) {
    const merged = {
        lead_type: existing.lead_type,
        department: data.department || existing.department,
        message: data.message || existing.message,
        concern: [data.department || existing.department, data.message || existing.message].filter(Boolean).join(' — '),
        appointment_date: data.appointment_date || null,
        medium: existing.medium
    };
    return {
        email: data.email || '',
        department: data.department || '',
        preferred_doctor: data.preferred_doctor || '',
        appointment_time: data.appointment_time || '',
        message: data.message || '',
        concern: merged.concern,
        appointment_date: data.appointment_date || null,
        // An appointment date arriving at step 2 is exactly what makes a lead High. A lead already
        // flagged as possible spam keeps that label: its spam_reasons are still on the record.
        priority: priority.priorityFor(merged, existing.spam_reasons ? [existing.spam_reasons] : [])
    };
}

function minutesSince(at) {
    if (!at) return 'unknown time';
    const mins = Math.round((Date.now() - new Date(at).getTime()) / 60000);
    if (mins < 1) return 'under a minute';
    if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
    const hours = Math.round(mins / 60);
    if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`;
    return `${Math.round(hours / 24)} days`;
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

module.exports = {
    submitLead, submitPartialLead, completeLead, buildLead, buildCompletionPatch,
    hashIp, maskPhone, crmEnabled,
    CONSENT, CONSENT_PARTIAL, CONSENT_PARTIAL_NOTICE, partialConsent,
    onLeadStored: null, onLeadCompleted: null
};
