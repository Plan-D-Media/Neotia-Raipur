/*
 * Round 6: the delivery worker. Drives every pending/failed delivery row to 'delivered'
 * (or 'dead' after 10 attempts — with an alert, never a silent drop).
 *
 * - Claims rows with FOR UPDATE SKIP LOCKED: two workers running at once each process
 *   different rows, so nothing is delivered twice and nothing is missed.
 * - Backoff after a failure: 1m, 2m, 5m, 15m, 1h, 6h, then every 6h (lib/lead-store.js).
 * - Runs from an in-process node-cron schedule (every minute) and from
 *   POST /api/internal/deliver (Bearer DELIVERY_SECRET) for hosts without a long process.
 * - Every 5 minutes it imports leads parked in the Apps Script Fallback tab (idempotent
 *   on idempotency_key) and acknowledges them.
 */
const db = require('../db/client');
const store = require('./lead-store');
const testGuard = require('../channels/test-guard');
const appsScript = require('../channels/apps-script-client');
const channels = {
    sheet: require('../channels/sheet'),
    email: require('../channels/email'),
    crm: require('../channels/crm')
};

const env = name => (process.env[name] || '').trim();
const log = (...a) => console.log('[DeliveryWorker]', ...a);
const warn = (...a) => console.error('[DeliveryWorker]', ...a);

const QUOTA_ALERT_THRESHOLD = 20;

/** Channels that can actually be attempted right now; others stay untouched (pending). */
function deliverableChannels() {
    // Round 22: a channel is deliverable only if its own target is allowed right now — a loopback
    // mock always is, a real target needs LIVE_DELIVERY=true and no test mode
    // (crm/channels/test-guard.js). The channels refuse as well; this is the cheaper outer check,
    // so a machine without the opt-in never even claims a delivery row.
    const list = [];
    if (appsScript.isConfigured() && testGuard.isDeliveryAllowed(process.env.APPS_SCRIPT_URL)) list.push('sheet', 'email');
    if (channels.crm.isEnabled() && testGuard.isDeliveryAllowed(process.env.CRM_URL)) list.push('crm');
    return list;
}

async function attemptOne(client, delivery, lead) {
    try {
        let externalRef = '';
        if (delivery.channel === 'sheet') {
            // Dec 2026: a 'update' row edits the Sheet row a finished 2-step booking already has.
            // claimDueDeliveries never hands one over before its 'create' has stopped waiting.
            externalRef = delivery.kind === 'update'
                ? await channels.sheet.attemptUpdate(lead)
                : await channels.sheet.attempt(lead);
        } else if (delivery.channel === 'email') {
            const r = await channels.email.attempt(lead);
            externalRef = r.ref;
            if (r.remainingQuota !== null) await recordQuota(r.remainingQuota);
        } else if (delivery.channel === 'crm') {
            externalRef = await channels.crm.attempt(lead);
        }
        await store.markDelivered(client, delivery.id, externalRef);
        log(`${lead.lead_id} -> ${delivery.channel}${delivery.kind === 'update' ? ' (update)' : ''}: delivered (${externalRef})`);
        return 'delivered';
    } catch (e) {
        const status = await store.markFailed(client, delivery, e.message);
        warn(`${lead.lead_id} -> ${delivery.channel}${delivery.kind === 'update' ? ' (update)' : ''}: attempt ${delivery.attempts + 1} failed (${e.message.slice(0, 160)}) -> ${status}`);
        if (status === 'dead') {
            await sendAlert(`Delivery DEAD after ${store.MAX_ATTEMPTS} attempts: lead ${lead.lead_id}, channel ${delivery.channel} (${delivery.kind}). Last error: ${e.message.slice(0, 200)}. Use "Retry now" in the admin dead-letter view once the cause is fixed.`);
        }
        return status;
    }
}

/**
 * One pass: claim due rows and attempt them. Safe to run concurrently with itself.
 * options.leadUuid limits the pass to one lead (used straight after a submission).
 */
async function runOnce({ leadUuid = null, limit = 10 } = {}) {
    if (!db.isConfigured()) return { attempted: 0 };
    const list = deliverableChannels();
    if (!list.length) {
        const configured = appsScript.isConfigured() || channels.crm.isEnabled();
        return { attempted: 0, note: configured
            ? 'live delivery not enabled (LIVE_DELIVERY unset) - leads are saved and held'
            : 'no channel configured' };
    }
    const summary = { attempted: 0, delivered: 0, failed: 0, dead: 0 };
    try {
        await db.tx(async client => {
            const due = await store.claimDueDeliveries(client, { limit, channels: list, leadUuid });
            for (const delivery of due) {
                const { rows } = await client.query('SELECT * FROM leads.leads WHERE id = $1', [delivery.lead_uuid]);
                if (!rows.length) continue;
                summary.attempted++;
                const result = await attemptOne(client, delivery, rows[0]);
                summary[result] = (summary[result] || 0) + 1;
            }
        });
    } catch (e) {
        warn('runOnce failed:', e.message.slice(0, 200));
        summary.error = e.message.slice(0, 200);
    }
    return summary;
}

// --- email quota ----------------------------------------------------------

async function recordQuota(remaining) {
    try {
        await store.setWorkerState('email_quota', { remaining, at: new Date().toISOString() });
        if (remaining < QUOTA_ALERT_THRESHOLD) {
            const today = new Date().toISOString().slice(0, 10);
            const alerted = await store.getWorkerState('email_quota_alert');
            if (!alerted || alerted.day !== today) {
                await store.setWorkerState('email_quota_alert', { day: today });
                await sendAlert(`Email quota low: only ${remaining} recipients left today for the lead notifications account. Each recipient counts against the ~100/day Gmail limit.`);
            }
        }
    } catch (e) {
        warn('could not record email quota:', e.message);
    }
}

// --- alerts (short, no personal data) --------------------------------------

async function sendAlert(message) {
    if (!appsScript.isConfigured()) {
        warn('ALERT (Apps Script not configured):', message);
        return;
    }
    try {
        await appsScript.call('alert', { message: String(message).slice(0, 500) });
    } catch (e) {
        warn('alert could not be sent:', e.message.slice(0, 120), '| alert was:', message);
    }
}

// --- fallback import --------------------------------------------------------

/**
 * Import leads parked in the Fallback tab while the database was down.
 * Idempotent: createLead dedupes on idempotency_key; the tab rows are acknowledged after.
 */
async function importFallback() {
    if (!db.isConfigured() || !appsScript.isConfigured()) return { imported: 0 };
    if (!(await db.isReachable())) return { imported: 0, note: 'db still down' };
    let listRes;
    try {
        listRes = await appsScript.call('fallback-list', {});
    } catch (e) {
        warn('fallback-list failed:', e.message.slice(0, 120));
        return { imported: 0, error: e.message.slice(0, 120) };
    }
    const records = Array.isArray(listRes.records) ? listRes.records : [];
    if (!records.length) return { imported: 0 };

    let imported = 0;
    const ackRows = [];
    for (const item of records) {
        try {
            const r = item.record || {};
            const { lead, created } = await store.createLead({
                ...r,
                lead_id: undefined, // a real NBR id is assigned now
                imported_from: 'fallback-tab',
                created_at: r.created_at || null
            }, { crmEnabled: channels.crm.isEnabled() });
            // what already went out directly during the outage must not go out again
            if (created) {
                if (item.sheetDelivered) {
                    await db.query(`UPDATE leads.lead_deliveries SET status='delivered', delivered_at=now(),
                        external_ref='fallback-direct (as ' || $2 || ')', updated_at=now()
                        WHERE lead_uuid=$1 AND channel='sheet' AND kind='create'`, [lead.id, String(r.lead_id || '')]);
                }
                if (item.emailDelivered) {
                    await db.query(`UPDATE leads.lead_deliveries SET status='delivered', delivered_at=now(),
                        external_ref='fallback-direct', updated_at=now()
                        WHERE lead_uuid=$1 AND channel='email' AND kind='create'`, [lead.id]);
                }
                imported++;
                log(`fallback import: ${r.lead_id || '?'} -> ${lead.lead_id}`);
            }
            ackRows.push(item.row);
        } catch (e) {
            warn('fallback import of one record failed (will retry next pass):', e.message.slice(0, 160));
        }
    }
    if (ackRows.length) {
        try {
            await appsScript.call('fallback-ack', { rows: ackRows });
        } catch (e) {
            warn('fallback-ack failed (records stay marked unimported; import stays idempotent):', e.message.slice(0, 120));
        }
    }
    return { imported };
}

// --- scheduler --------------------------------------------------------------

let task = null;
let passRunning = false;
let tick = 0;

function start() {
    if (task || !db.isConfigured()) return;
    const cron = require('node-cron');
    task = cron.schedule('* * * * *', async () => {
        if (passRunning) return; // SKIP LOCKED makes overlap safe; this just avoids pile-ups
        passRunning = true;
        tick++;
        try {
            await runOnce({ limit: 25 });
            if (tick % 5 === 0) await importFallback();
            if (tick % 60 === 0) await store.purgeOldRateLimits();
        } catch (e) {
            warn('scheduled pass failed:', e.message.slice(0, 200));
        } finally {
            passRunning = false;
        }
    });
    log('scheduler started (every minute; fallback import every 5 minutes)');
}

function stop() {
    if (task) { task.stop(); task = null; }
}

module.exports = { runOnce, importFallback, start, stop, sendAlert, deliverableChannels };
