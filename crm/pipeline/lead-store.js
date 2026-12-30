/*
 * Round 6: every SQL statement the lead backend runs, in one place.
 * - createLead(): the "save first" step — lead + its delivery rows in ONE transaction,
 *   idempotent on idempotency_key (a repeat returns the original row, creates nothing).
 * - claimDueDeliveries(): FOR UPDATE SKIP LOCKED, so two workers never process the same row.
 * - Lead ids NBR-YYYYMMDD-0001: per-IST-day counter incremented by an atomic upsert.
 */
const crypto = require('crypto');
const db = require('../db/client');
const testGuard = require('../channels/test-guard');

const BACKOFF_SECONDS = [60, 120, 300, 900, 3600, 21600]; // 1m 2m 5m 15m 1h 6h, then every 6h
const MAX_ATTEMPTS = 10;

// Dec 2026 (partial leads): how long the step-2 token stays usable. A tab left open for longer
// than this completes as a NEW lead rather than silently attaching to a stale one.
const TOKEN_DAYS = 30;

// How long a partial lead's email and CRM push wait for the visitor to finish step 2.
// One notification per lead: at completion, or after this grace if the form is still unfinished.
const GRACE_MINUTES = 30;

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
    // 30 Dec 2026 (client audit, point 3): consent_given is true only when the visitor ticked the
    // checkbox; consent_text then holds the exact label they read (migration 008).
    'consent_given', 'consent_text', 'consent_version', 'consent_at',
    'ip_hash', 'user_agent', 'idempotency_key', 'priority', 'spam_reasons', 'status', 'imported_from',
    // Dec 2026: partial lead capture
    'stage', 'partial_at', 'completed_at', 'completion_token_hash', 'completion_token_expires_at'
];

// Columns that are a real NULL when the caller has no value, instead of the '' every text
// column defaults to. A date or timestamptz cannot take ''.
const NULLABLE_COLUMNS = new Set([
    'appointment_date', 'consent_at', 'partial_at', 'completed_at', 'completion_token_expires_at'
]);

// Fields step 2 is allowed to fill on an existing partial lead. name and phone_e164 are
// deliberately NOT here: a step-2 post must never be able to re-point a saved lead at a
// different person. status and notes are not here either — they belong to the staff.
const COMPLETABLE_TEXT = ['email', 'department', 'preferred_doctor', 'appointment_time', 'message', 'concern'];

/**
 * A fresh step-2 token: 256 bits of randomness. The caller hands `raw` to the browser exactly
 * once and stores only `hash`, so the database never holds a usable token.
 */
function mintCompletionToken() {
    const raw = crypto.randomBytes(32).toString('base64url'); // 43 url-safe characters
    return {
        raw,
        hash: hashToken(raw),
        expiresAt: new Date(Date.now() + TOKEN_DAYS * 24 * 60 * 60 * 1000).toISOString()
    };
}

function hashToken(raw) {
    const value = String(raw || '');
    if (!value) return '';
    return crypto.createHash('sha256').update(value).digest('hex');
}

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
            // stage is CHECKed: anything that is not an explicit 'partial' is a complete lead
            if (c === 'stage') return v === 'partial' ? 'partial' : 'complete';
            if (NULLABLE_COLUMNS.has(c)) return v === undefined || v === null || v === '' ? null : v;
            return v === undefined || v === null ? '' : v;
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
        /*
         * Dec 2026 — when the lead is still partial, the channels do not all go at once.
         *
         * The Sheet row goes immediately: it is the care team's worklist, and a name and mobile
         * they can ring is the whole point of saving step 1. The row is updated in place when the
         * booking is finished (kind='update' below).
         *
         * The email and the CRM push wait GRACE_MINUTES. Most visitors finish step 2 within a
         * minute, and completing pulls them forward (completePartialLead), so in the normal case
         * the hospital gets ONE email, with the full booking in it. If the visitor never comes
         * back, the same single email goes out after the grace with what we do have.
         */
        const graced = lead.stage === 'partial' && !skipDeliveries;
        const graceSql = graced ? `now() + make_interval(mins => ${GRACE_MINUTES})` : 'now()';
        await client.query(`
            INSERT INTO leads.lead_deliveries (lead_uuid, channel, kind, status, next_retry_at)
            VALUES ($1, 'sheet', 'create', $2, now()),
                   ($1, 'email', 'create', $2, ${graceSql}),
                   ($1, 'crm',   'create', $3, ${graceSql})
            ON CONFLICT (lead_uuid, channel, kind) DO NOTHING`, [lead.id, normal, crmStatus]);
        return { lead, created: true };
    });
}

// --- completing a partial lead (step 2 of a 2-step form) -------------------

/**
 * The partial lead a step-2 token belongs to, or null.
 * Only a live token on a still-partial lead resolves: an expired token, a completed lead and a
 * token that has already been spent all return null, and the caller then creates a new lead.
 */
async function findPartialByToken(rawToken) {
    const hash = hashToken(rawToken);
    if (!hash) return null;
    const { rows } = await db.query(`
        SELECT * FROM leads.leads
         WHERE completion_token_hash = $1
           AND stage = 'partial'
           AND completion_token_expires_at > now()`, [hash]);
    return rows[0] || null;
}

/**
 * Fallback link when the token is missing or expired: the step-1 idempotency key. It is the same
 * browser and the same form instance (the key is minted when the form loads and both steps carry
 * it), so this is exactly the link step 2 has always used — but it only ever resolves a lead that
 * is still partial and still inside the token window.
 */
async function findPartialByIdempotencyKey(key) {
    const k = String(key || '').trim();
    if (!k) return null;
    const { rows } = await db.query(`
        SELECT * FROM leads.leads
         WHERE idempotency_key = $1
           AND stage = 'partial'
           AND created_at > now() - make_interval(days => $2)`, [k, TOKEN_DAYS]);
    return rows[0] || null;
}

/**
 * Fill a partial lead with its step-2 details and mark it complete.
 *
 * A field-level fill, never a row replacement: a blank incoming value keeps what is already
 * stored, and only the columns in COMPLETABLE_TEXT (plus appointment_date and priority) can be
 * written at all. `WHERE stage = 'partial'` is what makes a replayed or stolen token inert — the
 * second use updates nothing and returns { completed: false }, and the caller then creates a new
 * lead instead of touching this one.
 *
 * Returns { lead, completed }. completed=false means nothing was written.
 */
async function completePartialLead(leadUuid, patch = {}, { crmEnabled = false } = {}) {
    return db.tx(async client => {
        const sets = [];
        const params = [leadUuid];
        COMPLETABLE_TEXT.forEach(col => {
            params.push(patch[col] === undefined || patch[col] === null ? '' : String(patch[col]));
            sets.push(`${col} = CASE WHEN $${params.length} <> '' THEN $${params.length} ELSE ${col} END`);
        });
        params.push(patch.appointment_date || null);
        sets.push(`appointment_date = COALESCE($${params.length}::date, appointment_date)`);
        params.push(patch.priority || null);
        sets.push(`priority = COALESCE($${params.length}, priority)`);

        const { rows } = await client.query(`
            UPDATE leads.leads SET ${sets.join(', ')},
                stage = 'complete',
                completed_at = now(),
                completion_token_hash = '',            -- single use: spent on completion
                completion_token_expires_at = NULL
             WHERE id = $1 AND stage = 'partial'
             RETURNING *`, params);
        if (!rows.length) {
            const current = await client.query('SELECT * FROM leads.leads WHERE id = $1', [leadUuid]);
            return { lead: current.rows[0] || null, completed: false };
        }
        const lead = rows[0];

        /*
         * The Sheet row for this lead already exists (or is on its way), so the finished booking
         * is an UPDATE of that row, not a second one. The row goes in whatever state a fresh
         * delivery would: 'held' where this environment has not opted into real delivery, so a
         * test or a developer's machine never reaches Google.
         *
         * claimDueDeliveries will not touch it until the matching 'create' has stopped being
         * pending, so the update can never overtake the append that makes the row.
         */
        const sheetHeld = !testGuard.isDeliveryAllowed(process.env.APPS_SCRIPT_URL);
        await client.query(`
            INSERT INTO leads.lead_deliveries (lead_uuid, channel, kind, status, next_retry_at)
            VALUES ($1, 'sheet', 'update', $2, now())
            ON CONFLICT (lead_uuid, channel, kind)
            DO UPDATE SET status = CASE WHEN leads.lead_deliveries.status = 'delivered'
                                        THEN $2 ELSE leads.lead_deliveries.status END,
                          attempts = CASE WHEN leads.lead_deliveries.status = 'delivered'
                                          THEN 0 ELSE leads.lead_deliveries.attempts END,
                          next_retry_at = now(), updated_at = now()`,
            [lead.id, sheetHeld ? 'held' : 'pending']);

        /*
         * Bring the waiting notifications forward: the visitor finished inside the grace, so the
         * one email for this lead goes now and carries the whole booking.
         *
         * Only a row that is still waiting is moved. If the grace had already elapsed and the
         * email went out, it is 'delivered' and stays that way — one email per lead, as agreed.
         * The hospital still sees the finished booking, because the Sheet row is updated above.
         */
        await client.query(`
            UPDATE leads.lead_deliveries SET next_retry_at = now(), updated_at = now()
             WHERE lead_uuid = $1 AND kind = 'create' AND channel IN ('email', 'crm')
               AND status = 'pending' AND next_retry_at > now()`, [lead.id]);

        return { lead, completed: true };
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
    // 'create' before 'update' within a channel, so the lead detail reads in the order things happen
    const { rows } = await db.query(
        `SELECT * FROM leads.lead_deliveries WHERE lead_uuid = $1 ORDER BY channel, (kind = 'update')`,
        [leadUuid]);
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
    // Dec 2026: 'partial' = the 2-step form was never finished; 'complete' = a finished booking.
    // Anything else is ignored, so a hand-typed query string cannot reach the SQL.
    if (filter.stage === 'partial' || filter.stage === 'complete') add('stage = ?', filter.stage);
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
    /*
     * One entry per CHANNEL for the admin's Delivery column, not one per delivery row.
     *
     * Since Dec 2026 a channel can hold two rows — the append and, for a finished 2-step booking,
     * the update — so grouping by channel first is required: json_object_agg over the rows
     * directly would emit the same key twice and whichever came last would silently win.
     *
     * The channel shows its LEAST finished row, so a booking whose sheet update has not gone yet
     * never reads as delivered. pending_update says an update is still outstanding.
     */
    const { rows } = await db.query(`
        SELECT l.*, (
            SELECT json_object_agg(x.channel, json_build_object(
                       'status', x.status, 'attempts', x.attempts,
                       'delivered_at', x.delivered_at, 'pending_update', x.pending_update))
            FROM (
                SELECT d.channel,
                       (array_agg(d.status ORDER BY CASE d.status
                            WHEN 'dead' THEN 0 WHEN 'failed' THEN 1 WHEN 'pending' THEN 2
                            WHEN 'held' THEN 3 WHEN 'skipped' THEN 4 ELSE 5 END))[1] AS status,
                       max(d.attempts) AS attempts,
                       max(d.delivered_at) AS delivered_at,
                       bool_or(d.kind = 'update' AND d.status <> 'delivered') AS pending_update
                FROM leads.lead_deliveries d WHERE d.lead_uuid = l.id GROUP BY d.channel
            ) x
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
        SELECT lead_type, count(*)::int AS total,
               count(*) FILTER (WHERE status = 'New')::int AS new,
               -- Dec 2026: unfinished 2-step forms. Still New, so still in the count above:
               -- this says how many of them are a name and a mobile waiting for a call.
               count(*) FILTER (WHERE stage = 'partial')::int AS partial
        FROM leads.leads GROUP BY lead_type`);
    const out = {
        appointment: { total: 0, new: 0, partial: 0 },
        callback: { total: 0, new: 0, partial: 0 },
        enquiry: { total: 0, new: 0, partial: 0 }
    };
    rows.forEach(r => { out[r.lead_type] = { total: r.total, new: r.new, partial: r.partial }; });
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
    /*
     * Dec 2026 — an 'update' is never claimed while its own 'create' is still waiting.
     *
     * A sheet update edits the row the create appends. If the update went first the row would not
     * exist yet; the script would then append it, and the create behind it would find a duplicate
     * and skip — leaving the hospital a row with the finished booking but, in the worst ordering,
     * a stale one. Holding the update until the create has left 'pending'/'failed' keeps the two
     * in order. A create that ends 'dead' or 'held' does NOT block the update: the script appends
     * the full row if it cannot find one, so the update repairs a lost append instead of waiting
     * on it forever.
     *
     * 'create' rows sort first within the same due time, so one pass does them in the right order.
     */
    const { rows } = await client.query(`
        SELECT d.* FROM leads.lead_deliveries d
        WHERE d.status IN ('pending', 'failed') AND d.next_retry_at <= now() ${extra}
          AND (d.kind = 'create' OR NOT EXISTS (
                SELECT 1 FROM leads.lead_deliveries c
                 WHERE c.lead_uuid = d.lead_uuid AND c.channel = d.channel
                   AND c.kind = 'create' AND c.status IN ('pending', 'failed')))
        ORDER BY d.next_retry_at, (d.kind = 'update')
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
/**
 * "Retry now" in the admin: re-arm this lead's deliveries on one channel.
 *
 * Since Dec 2026 a channel can hold two rows — the append and, for a finished 2-step booking, the
 * update. Both are re-armed, because the person clicking wants that channel brought up to date,
 * not one half of it. Waiting rows are pulled forward too, so a partial lead's held-back email can
 * be sent at once. 'delivered' and 'held' are left alone exactly as before.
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
    BACKOFF_SECONDS, MAX_ATTEMPTS, TOKEN_DAYS, GRACE_MINUTES,
    createLead, getLeadByUuid, getLeadByLeadId, getDeliveries, listLeads, distinctSources,
    countLeads, updateLeadStatus,
    mintCompletionToken, hashToken, findPartialByToken, findPartialByIdempotencyKey, completePartialLead,
    claimDueDeliveries, markDelivered, markFailed, requeueDelivery, deadDeliveries, deliveryStats,
    audit, rateLimitHit, purgeOldRateLimits, setWorkerState, getWorkerState
};
