/*
 * Phase 1, Checkpoint C (21 Dec 2026): warn when more than one instance is running.
 *
 * Why this matters more than it looks. The content document is loaded once at boot and held in
 * memory; reads never touch the database. With two instances:
 *
 *   - each holds its own copy, so a CMS edit shows on one and not the other, and a reload can
 *     flip between the old and new text at random;
 *   - the second instance's saves are rejected by the version guard as conflicts, so the SEO
 *     team gets "changed by someone else" when nobody else is editing;
 *   - a restore applies to one instance's view of the world.
 *
 * None of that is visible from the outside, which is exactly why it needs to be said out loud in
 * the log. This module only reports; keeping the service at one instance is a Render setting and
 * the runbook says to leave it there (reports/cms-deploy-runbook.md).
 */
const os = require('os');
const crypto = require('crypto');
const leadDb = require('../../crm/db/client');

/** Treat an instance as gone if it has not heartbeated for this long. */
const STALE_AFTER_SECONDS = 150;
const HEARTBEAT_MS = 30000;

// Render sets RENDER_INSTANCE_ID; anything else gets a per-process id so local runs work too.
const INSTANCE_ID = (process.env.RENDER_INSTANCE_ID || '').trim()
    || `${os.hostname()}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;

let timer = null;

async function beat() {
    await leadDb.query(
        `INSERT INTO content.instances (id, host, started_at, last_seen)
         VALUES ($1, $2, now(), now())
         ON CONFLICT (id) DO UPDATE SET last_seen = now()`,
        [INSTANCE_ID, os.hostname()]);
}

/** Instances seen recently, this one included. */
async function active() {
    const { rows } = await leadDb.query(
        `SELECT id, host, started_at, last_seen
           FROM content.instances
          WHERE last_seen > now() - ($1 || ' seconds')::interval
          ORDER BY started_at`,
        [String(STALE_AFTER_SECONDS)]);
    return rows;
}

/** Drop rows for instances that stopped heartbeating long ago, so the table cannot grow. */
async function purgeStale() {
    await leadDb.query(
        `DELETE FROM content.instances WHERE last_seen < now() - interval '1 day'`);
}

/**
 * Register this instance, say how many are running, and keep the heartbeat going.
 * Never throws: a monitoring aid must not be able to stop the site from starting.
 */
async function start({ log = console.log, warn = console.warn } = {}) {
    if (!leadDb.isConfigured()) return { skipped: 'no database' };
    try {
        await beat();
        await purgeStale();
        const running = await active();

        if (running.length > 1) {
            const others = running.filter(r => r.id !== INSTANCE_ID).map(r => r.host || r.id);
            warn('');
            warn('  ========================================================================');
            warn(`  WARNING: ${running.length} instances of this app appear to be running.`);
            warn('  The website content is held in memory and loaded once at boot, so more');
            warn('  than one instance will serve DIFFERENT content and reject each other\'s');
            warn('  CMS saves as conflicts. Set the Render service back to 1 instance and');
            warn('  turn autoscaling off.');
            warn(`  Other instances: ${others.join(', ')}`);
            warn('  ========================================================================');
            warn('');
        } else {
            log(`[Instance] single instance (${INSTANCE_ID}) — required: content is held in memory.`);
        }

        timer = setInterval(() => { beat().catch(() => {}); }, HEARTBEAT_MS);
        if (timer.unref) timer.unref();
        return { instances: running.length, id: INSTANCE_ID };
    } catch (err) {
        warn('[Instance] could not check how many instances are running:', err.message);
        return { error: err.message };
    }
}

async function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    try {
        if (leadDb.isConfigured()) {
            await leadDb.query('DELETE FROM content.instances WHERE id = $1', [INSTANCE_ID]);
        }
    } catch (err) { /* shutting down anyway */ }
}

module.exports = { start, stop, active, beat, purgeStale, INSTANCE_ID, STALE_AFTER_SECONDS };
