/*
 * Round 6: PostgreSQL connection pool for the lead backend.
 * Only leads live in PostgreSQL; site content stays in data/database.json.
 *
 * - DATABASE_URL unset -> isConfigured() is false and the site runs exactly as before
 *   (preview behaviour on the forms). Nothing in here is required at startup.
 * - SSL: turned on when the URL asks for it (sslmode=require / ?ssl=true), as managed
 *   Postgres providers do.
 * - Every session gets a statement_timeout so a stuck query can never hold a request.
 * - close() is called on SIGINT/SIGTERM by server.js for a graceful shutdown.
 */
const { Pool } = require('pg');

const env = name => (process.env[name] || '').trim();

let pool = null;

function connectionString() {
    return env('DATABASE_URL');
}

function isConfigured() {
    return !!connectionString();
}

function sslFor(url) {
    if (/sslmode=(require|verify-full|verify-ca)/i.test(url) || /[?&]ssl=true/i.test(url)) {
        // Managed providers (Neon, Supabase, RDS…) need SSL but often present a chain the
        // default store rejects; sslmode=verify-full keeps full verification.
        return /sslmode=verify-(full|ca)/i.test(url) ? true : { rejectUnauthorized: false };
    }
    return false;
}

function getPool() {
    if (pool) return pool;
    const url = connectionString();
    if (!url) throw new Error('DATABASE_URL is not set');
    pool = new Pool({
        connectionString: url,
        ssl: sslFor(url),
        max: Number(env('PG_POOL_MAX') || 10),
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
        // applies to every statement in every pooled session
        options: '-c statement_timeout=15000'
    });
    pool.on('error', err => console.error('[db] idle client error:', err.message));
    return pool;
}

async function query(text, params) {
    return getPool().query(text, params);
}

/** Run fn(client) inside BEGIN/COMMIT, rolling back on any throw. */
async function tx(fn) {
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) { /* connection may be gone */ }
        throw e;
    } finally {
        client.release();
    }
}

/** True when the database answers a trivial query right now. */
async function isReachable() {
    if (!isConfigured()) return false;
    try {
        await query('SELECT 1');
        return true;
    } catch (e) {
        return false;
    }
}

async function close() {
    if (!pool) return;
    const p = pool;
    pool = null;
    await p.end();
}

module.exports = { isConfigured, getPool, query, tx, isReachable, close };
