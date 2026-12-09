/*
 * Round 6: every SQL statement the lead backend runs, in one place.
 * - createLead(): the "save first" step — lead + its delivery rows in ONE transaction,
 *   idempotent on idempotency_key (a repeat returns the original row, creates nothing).
 * - claimDueDeliveries(): FOR UPDATE SKIP LOCKED, so two workers never process the same row.
 * - Lead ids NBR-YYYYMMDD-0001: per-IST-day counter incremented by an atomic upsert.
 */
const db = require('../db/client');
const testGuard = require('../channels/test-guard');

const BACKOFF_SECONDS = [60, 120, 300, 900, 3600, 21600]; // 1m 2m 5m 15m 1h 6h, then every 6h
const MAX_ATTEMPTS = 10;

// --- lead creation --------------------------------------------------------

/** NBR-YYYYMMDD-0001 — the day is the IST date, the counter is atomic per day. */
async function nextLeadId(client) {
    const { rows } = await client.query(`
        INSERT INTO leads.lead_id_days (day, last)
        VALUES ((now() AT TIME ZONE 'Asia/Kolkata')::date, 1)
        ON CONFLICT (day) DO UPDATE SET last = leads.lead_id_days.last + 1
        RETURNING to_char(day, 'YYYYMMDD') AS ymd, last`);
    const { ymd, last } = rows[0];
    return `NBR-${ymd}-${String(last).padStart(4, '0')}`;
}

const LEAD_COLUMNS = [
    'lead_type', 'name', 'phone_e164', 'email', 'concern', 'duration', 'preferred_doctor',
    'department', 'appointment_date', 'appointment_time', 'message', 'form_location', 'page_path',
    'source', 'medium', 'campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid',
    'landing_page', 'referrer', 'first_touch', 'last_touch', 'device',
    'consent_text', 'consent_version', 'consent_at',
    'ip_hash', 'user_agent', 'idempotency_key', 'priority', 'spam_reasons', 'status', 'imported_from'
];

/**
 * Insert a lead and its delivery rows in one transaction.
 * Returns { lead, created } — created=false when the idempotency key already exists
 * (the original row is returned and nothing new is written).
 */
async function createLead(input, { crmEnabled = false, skipDeliveries = false } = {}) {
    return db.tx(async client => {
        const existing = await client.query('SELECT * FROM leads.leads WHERE idempotency_key = $1', [input.idempotency_key]);
        if (existing.rows.length) return { lead: existing.rows[0], created: false };

        const lead_id = await nextLeadId(client);
        const cols = ['lead_id', ...LEAD_COLUMNS];
        // imports keep their original submission time; live leads default to now()
        if (input.created_at) cols.push('created_at');
        const vals = [lead_id, ...LEAD_COLUMNS.map(c => {
            const v = input[c];
            if (c === 'first_touch' || c === 'last_touch') return JSON.stringify(v || {});
            return v === undefined || v === null ? (c === 'appointment_date' || c === 'consent_at' ? null : '') : v;
        })];
        if (input.created_at) vals.push(input.created_at);
        const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
        const inserted = await client.query(
            `INSERT INTO leads.leads (${cols.join(', ')}) VALUES (${placeholders})
             ON CONFLICT (idempotency_key) DO NOTHING
             RETURNING *`, vals);
        if (!inserted.rows.length) {
            // lost an exact race with the same key: return the winner's row
            const winner = await client.query('SELECT * FROM leads.leads WHERE idempotency_key = $1', [input.idempotency_key]);
            return { lead: winner.rows[0], created: false };
        }
        const lead = inserted.rows[0];
        // Historical imports must never re-send old leads to the Sheet or by email.
        //
        // Round 22: unless the environment has opted in to real delivery (LIVE_DELIVERY=true,
        // production only), the rows go in as 'held'. claimDueDeliveries only ever takes
        // 'pending' and 'failed', so a held delivery is never attempted and never retried --
        // not by this process, and not by a worker in any other process on this database.
        const sheetHeld = !testGuard.isDeliveryAllowed(process.env.APPS_SCRIPT_URL);
        const crmHeld = !testGuard.isDeliveryAllowed(process.env.CRM_URL);
        const normal = skipDeliveries ? 'skipped' : sheetHeld ? 'held' : 'pending';
        const crmStatus = crmEnabled && !skipDeliveries ? (crmHeld ? 'held' : 'pending') : 'skipped';
        await client.query(`
            INSERT INTO leads.lead_deliveries (lead_uuid, channel, status)
            VALUES ($1, 'sheet', $2), ($1, 'email', $2), ($1, 'crm', $3)
            ON CONFLICT (lead_uuid, channel) DO NOTHING`, [lead.id, normal, crmStatus]);
        return { lead, created: true };
    });
}

// --- reading --------------------------------------------------------------

async function getLeadByUuid(uuid) {
    const { rows } = await db.query('SELECT * FROM leads.leads WHERE id = $1', [uuid]);
    return rows[0] || null;
}

async function getLeadByLeadId(leadId) {
    const { rows } = await db.query('SELECT * FROM leads.leads WHERE lead_id = $1', [leadId]);
    return rows[0] || null;
}

async function getDeliveries(leadUuid) {
    const { rows } = await db.query('SELECT * FROM leads.lead_deliveries WHERE lead_uuid = $1 ORDER BY channel', [leadUuid]);
    return rows;
}

/**
 * Admin list with filters + pagination. Returns { rows, total }.
 * filter: { type, priority, source, status, dateFrom, dateTo, search, page, limit }
 */
async function listLeads(filter = {}) {
    const where = [];
    const params = [];
    const add = (clause, value) => { params.push(value); where.push(clause.replace('?', `$${params.length}`)); };

    if (filter.type) add('lead_type = ?', filter.type);
    if (filter.priority) add('priority = ?', filter.priority);
    if (filter.source) add('source = ?', filter.source);
    if (filter.status) add('status = ?', filter.status);
    if (filter.dateFrom) add(`created_at >= (?::date::timestamp AT TIME ZONE 'Asia/Kolkata')`, filter.dateFrom);
    if (filter.dateTo) add(`created_at < ((?::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`, filter.dateTo);
    if (filter.search) {
        const q = `%${String(filter.search).trim()}%`;
        params.push(q);
        const n = params.length;
        where.push(`(name ILIKE $${n} OR phone_e164 LIKE $${n} OR lead_id ILIKE $${n})`);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const limit = Math.min(Math.max(parseInt(filter.limit, 10) || 20, 1), 100);
    const page = Math.max(parseInt(filter.page, 10) || 1, 1);

    const totalRes = await db.query(`SELECT count(*)::int AS n FROM leads.leads ${whereSql}`, params);
    const { rows } = await db.query(`
        SELECT l.*, (
            SELECT json_object_agg(d.channel, json_build_object('status', d.status, 'attempts', d.attempts, 'delivered_at', d.delivered_at))
            FROM leads.lead_deliveries d WHERE d.lead_uuid = l.id
        ) AS deliveries
        FROM leads.leads l ${whereSql}
        ORDER BY l.created_at DESC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`, params);
    return { rows, total: totalRes.rows[0].n, page, limit };
}

/** Distinct sources for the admin filter dropdown. */
async function distinctSources() {
    const { rows } = await db.query(`SELECT DISTINCT source FROM leads.leads WHERE source <> '' ORDER BY source`);
    return rows.map(r => r.source);
}

async function countLeads() {
    const { rows } = await db.query(`
        SELECT lead_type, count(*)::int AS total, count(*) FILTER (WHERE status = 'New')::int AS new
        FROM leads.leads GROUP BY lead_type`);
    const out = { appointment: { total: 0, new: 0 }, callback: { total: 0, new: 0 }, enquiry: { total: 0, new: 0 } };
    rows.forEach(r => { out[r.lead_type] = { total: r.total, new: r.new }; });
    return out;
}

async function updateLeadStatus(uuid, status, notes) {
    const sets = ['status = $2'];
    const params = [uuid, status];
    if (notes !== undefined) { params.push(notes); sets.push(`notes = $${params.length}`); }
    const { rows } = await db.query(`UPDATE leads.leads SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params);
    return rows[0] || null;
}

// --- delivery worker ------------------------------------------------------

/**
 * Claim up to `limit` due deliveries. FOR UPDATE SKIP LOCKED means a second worker
 * running at the same moment claims different rows (or none), never the same ones.
 * Must be called inside db.tx(); rows stay locked until that transaction ends.
 */
async function claimDueDeliveries(client, { limit = 25, channels = null, leadUuid = null } = {}) {
    const params = [limit];
    let extra = '';
    if (channels && channels.length) { params.push(channels); extra += ` AND d.channel = ANY($${params.length})`; }
    if (leadUuid) { params.push(leadUuid); extra += ` AND d.lead_uuid = $${params.length}`; }
    const { rows } = await client.query(`
        SELECT d.* FROM leads.lead_deliveries d
        WHERE d.status IN ('pending', 'failed') AND d.next_retry_at <= now() ${extra}
        ORDER BY d.next_retry_at
        LIMIT $1
        FOR UPDATE SKIP LOCKED`, params);
    return rows;
}

async function markDelivered(client, deliveryId, externalRef = '') {
    await client.query(`
        UPDATE leads.lead_deliveries
        SET status = 'delivered', delivered_at = now(), external_ref = $2,
            attempts = attempts + 1, last_error = '', updated_at = now()
        WHERE id = $1`, [deliveryId, String(externalRef || '')]);
}

/** Record a failed attempt; schedules the retry, or marks dead after MAX_ATTEMPTS. Returns the new status. */
async function markFailed(client, delivery, errorMessage) {
    const attempts = delivery.attempts + 1;
    const dead = attempts >= MAX_ATTEMPTS;
    const delay = BACKOFF_SECONDS[Math.min(attempts - 1, BACKOFF_SECONDS.length - 1)];
    // last_error is technical only; cap length and strip anything resembling a phone number
    const safeError = String(errorMessage || 'unknown error').replace(/\+?\d[\d\s-]{7,}\d/g, '[number]').slice(0, 500);
    await client.query(`
        UPDATE leads.lead_deliveries
        SET status = $2, attempts = $3, last_error = $4,
            next_retry_at = now() + make_interval(secs => $5), updated_at = now()
        WHERE id = $1`, [delivery.id, dead ? 'dead' : 'failed', attempts, safeError, delay]);
    return dead ? 'dead' : 'failed';
}

/**
 * Re-arm a delivery for an immediate attempt (admin "Retry now", including dead rows).
 *
 * Round 22: a 'held' row is left alone. It was parked because the machine that took the lead had
 * not opted in to real delivery, so it is dev or test data; re-arming it would make it 'pending'
 * and a later opted-in worker would send it. Held means held.
 */
async function requeueDelivery(leadUuid, channel) {
    const { rows } = await db.query(`
        UPDATE leads.lead_deliveries
        SET status = 'pending', next_retry_at = now(), updated_at = now()
        WHERE lead_uuid = $1 AND channel = $2 AND status NOT IN ('delivered', 'held')
        RETURNING *`, [leadUuid, channel]);
    return rows[0] || null;
}

async function deadDeliveries() {
    const { rows } = await db.query(`
        SELECT d.*, l.lead_id, l.lead_type, l.priority, l.created_at AS lead_created_at
        FROM leads.lead_deliveries d JOIN leads.leads l ON l.id = d.lead_uuid
        WHERE d.status = 'dead' ORDER BY d.updated_at DESC`);
    return rows;
}

async function deliveryStats() {
    const { rows } = await db.query(`
        SELECT channel, status, count(*)::int AS n
        FROM leads.lead_deliveries GROUP BY channel, status`);
    return rows;
}

// --- audit ----------------------------------------------------------------

/** detail must never contain names, phones or lead bodies. */
async function audit(actor, actorRole, action, leadUuid = null, detail = {}) {
    await db.query(
        'INSERT INTO leads.audit_log (actor, actor_role, action, lead_uuid, detail) VALUES ($1, $2, $3, $4, $5)',
        [String(actor || 'system'), String(actorRole || ''), String(action), leadUuid, JSON.stringify(detail)]);
}

// --- rate limiting (fixed window) ------------------------------------------

/** Count a hit; returns the number of hits in the current window (caller compares to its max). */
async function rateLimitHit(key, windowSeconds) {
    const { rows } = await db.query(`
        INSERT INTO leads.rate_limits (key, window_start, count)
        VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2) * $2), 1)
        ON CONFLICT (key, window_start) DO UPDATE SET count = leads.rate_limits.count + 1
        RETURNING count`, [key, windowSeconds]);
    return rows[0].count;
}

/** Housekeeping: windows older than a day carry no information. */
async function purgeOldRateLimits() {
    await db.query(`DELETE FROM leads.rate_limits WHERE window_start < now() - interval '1 day'`);
}

// --- worker state (e.g. email quota) ---------------------------------------

async function setWorkerState(key, value) {
    await db.query(`
        INSERT INTO leads.worker_state (key, value, updated_at) VALUES ($1, $2, now())
        ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`, [key, JSON.stringify(value)]);
}

async function getWorkerState(key) {
    const { rows } = await db.query('SELECT value FROM leads.worker_state WHERE key = $1', [key]);
    return rows.length ? rows[0].value : null;
}

module.exports = {
    BACKOFF_SECONDS, MAX_ATTEMPTS,
    createLead, getLeadByUuid, getLeadByLeadId, getDeliveries, listLeads, distinctSources,
    countLeads, updateLeadStatus,
    claimDueDeliveries, markDelivered, markFailed, requeueDelivery, deadDeliveries, deliveryStats,
    audit, rateLimitHit, purgeOldRateLimits, setWorkerState, getWorkerState
};
