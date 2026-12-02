/*
 * Lead delivery pipeline (Part J1). Every appointment, enquiry and callback submission passes through
 * submit(). Channels, each switched on by .env and skipped when not configured:
 *   (a) database   - the JSON store behind the Store interface below (swap for Postgres/Supabase later)
 *   (b) email      - SMTP via nodemailer, to LEAD_EMAIL_TO
 *   (c) sheet      - Google Apps Script web app (tools/lead-webhook.gs), LEAD_SHEET_WEBHOOK_URL
 *   (d) crm        - CRM_WEBHOOK_URL + CRM_API_KEY, fields mapped by data/crm-field-map.json
 * One failing channel never blocks the others or the thank-you page: the database write is synchronous
 * and returns the record; the delivery channels run afterwards and only log their failures.
 * Preview mode: nothing is stored, but (b), (c) and (d) still run if configured.
 */
const fs = require('fs');
const path = require('path');

const env = name => (process.env[name] || '').trim();
const log = (...a) => console.log('[Leads]', ...a);
const warn = (...a) => console.error('[Leads]', ...a);

// --- (a) Store interface. Today: the JSON database. A Postgres/Supabase adapter implements the same four methods.
function jsonStore(db) {
    return {
        name: 'json',
        isPreview: () => db.isPreview(),
        saveAppointment: record => db.createAppointment(record),
        saveEnquiry: record => db.createEnquiry(record)
    };
}

// --- (b) Email
let transporter = null;
function emailConfigured() {
    return !!(env('LEAD_EMAIL_TO') && env('SMTP_HOST'));
}
function getTransporter() {
    if (transporter) return transporter;
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
        host: env('SMTP_HOST'),
        port: Number(env('SMTP_PORT') || 587),
        secure: env('SMTP_SECURE') === 'true' || env('SMTP_PORT') === '465',
        auth: env('SMTP_USER') ? { user: env('SMTP_USER'), pass: env('SMTP_PASSWORD') } : undefined
    });
    return transporter;
}
async function sendEmail(lead) {
    const rows = Object.entries(flatten(lead)).map(([k, v]) => `<tr><td style="padding:4px 10px;color:#666">${escape(k)}</td><td style="padding:4px 10px"><strong>${escape(v)}</strong></td></tr>`).join('');
    const subject = `[Website lead] ${lead.type === 'appointment' ? 'Appointment' : 'Enquiry'}: ${lead.name || ''} (${lead.department || lead.department_name || 'General'})`;
    await getTransporter().sendMail({
        from: env('SMTP_FROM') || env('SMTP_USER'),
        to: env('LEAD_EMAIL_TO').split(/[;,]/).map(s => s.trim()).filter(Boolean),
        subject,
        text: Object.entries(flatten(lead)).map(([k, v]) => `${k}: ${v}`).join('\n'),
        html: `<p>New ${escape(lead.type)} from the website.</p><table>${rows}</table>`
    });
}

// --- (c) Google Sheet via Apps Script web app
function sheetConfigured() { return !!env('LEAD_SHEET_WEBHOOK_URL'); }
async function sendToSheet(lead) {
    const res = await fetch(env('LEAD_SHEET_WEBHOOK_URL'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: env('LEAD_SHEET_SECRET'), lead: flatten(lead) }),
        redirect: 'follow',
        signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
}

// --- (d) CRM webhook with a field map (data/crm-field-map.json) so it can be pointed at the client's CRM later
function crmConfigured() { return !!env('CRM_WEBHOOK_URL'); }
let fieldMap = null;
function loadFieldMap() {
    if (fieldMap) return fieldMap;
    try {
        fieldMap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'crm', 'config', 'crm-field-map.json'), 'utf8'));
    } catch (e) {
        warn('crm-field-map.json unreadable, sending the lead as-is:', e.message);
        fieldMap = { fields: {}, static: {} };
    }
    return fieldMap;
}
function mapForCrm(lead) {
    const map = loadFieldMap();
    const flat = flatten(lead);
    const out = { ...(map.static || {}) };
    for (const [ours, theirs] of Object.entries(map.fields || {})) {
        if (flat[ours] !== undefined && flat[ours] !== '') out[theirs] = flat[ours];
    }
    if (map.passthrough) Object.assign(out, flat);
    return out;
}
async function sendToCrm(lead) {
    const headers = { 'Content-Type': 'application/json' };
    if (env('CRM_API_KEY')) headers[env('CRM_API_KEY_HEADER') || 'Authorization'] = (env('CRM_API_KEY_HEADER') ? '' : 'Bearer ') + env('CRM_API_KEY');
    const res = await fetch(env('CRM_WEBHOOK_URL'), { method: 'POST', headers, body: JSON.stringify(mapForCrm(lead)), signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
}

// --- helpers
function flatten(lead) {
    const out = {};
    for (const [k, v] of Object.entries(lead)) {
        if (v === undefined || v === null || typeof v === 'function') continue;
        out[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    return out;
}
function escape(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function channels() {
    return {
        database: true,
        email: emailConfigured(),
        sheet: sheetConfigured(),
        crm: crmConfigured()
    };
}

/**
 * submit(type, record, store, meta)
 *   type: 'appointment' | 'enquiry'
 *   returns the stored record (with id, status, createdAt), synchronously, so the response can be sent at once.
 *   Delivery channels run in the background and log failures.
 */
function submit(type, record, store, meta = {}) {
    let saved;
    try {
        saved = type === 'appointment' ? store.saveAppointment(record) : store.saveEnquiry(record);
    } catch (e) {
        // The store failing must not lose the lead for the other channels or the visitor
        warn('database channel failed:', e.message);
        saved = { ...record, id: Date.now(), status: record.status || 'New', createdAt: new Date().toISOString() };
    }
    const lead = {
        type,
        id: saved.id,
        receivedAt: saved.createdAt || new Date().toISOString(),
        source: record.source || meta.source || '',
        page: meta.page || '',
        stored: store.isPreview() ? 'no (preview mode)' : 'yes',
        ...saved
    };
    const tasks = [
        emailConfigured() && ['email', sendEmail],
        sheetConfigured() && ['sheet', sendToSheet],
        crmConfigured() && ['crm', sendToCrm]
    ].filter(Boolean);
    for (const [name, fn] of tasks) {
        Promise.resolve().then(() => fn(lead)).then(
            () => log(`${type} #${lead.id} -> ${name}: ok`),
            err => warn(`${type} #${lead.id} -> ${name} failed: ${err && err.message ? err.message : err}`)
        );
    }
    log(`${type} #${lead.id} | ${lead.name || ''} | ${lead.phone || ''} | ${lead.department_name || lead.department || ''} | channels: db${store.isPreview() ? '(preview, not stored)' : ''}${tasks.map(t => ', ' + t[0]).join('')}`);
    return saved;
}

module.exports = { submit, jsonStore, channels, mapForCrm, flatten };
