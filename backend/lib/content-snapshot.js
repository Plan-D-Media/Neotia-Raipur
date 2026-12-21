/*
 * Phase 1, Checkpoint C (21 Dec 2026): the nightly content snapshot.
 *
 * content.document_versions already holds every save, so this is not the primary safety net —
 * it is the one that survives losing the database itself. Render's PostgreSQL has its own
 * backups, but a snapshot the team can read, diff and hand to a developer is worth having when
 * the question is "what did the site say last Tuesday".
 *
 * What it writes:
 *   - CONTENT KEYS ONLY. Never appointments, enquiries or admins — the same list a restore
 *     refuses to roll back (contentOnly() in content-store.js). A backup directory is exactly
 *     where a password hash or a patient's phone number should never accumulate.
 *   - One file per night, named by date in IST, so a filename matches the day the team remembers.
 *   - Oldest files pruned past KEEP, so this cannot fill a disk.
 *
 * Where it writes: SNAPSHOT_DIR, or data/snapshots by default. On Render the filesystem is
 * ephemeral, so a snapshot there survives only until the next restart — which is the whole reason
 * the content moved into PostgreSQL in the first place. Point SNAPSHOT_DIR at a mounted disk, or
 * treat these as a convenience and rely on the database's own backups. The runbook says so
 * plainly: reports/cms-deploy-runbook.md.
 */
const fs = require('fs');
const path = require('path');
const contentStore = require('./content-store');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'data', 'snapshots');
const KEEP = Number(process.env.SNAPSHOT_KEEP || 14);

function dir() {
    return (process.env.SNAPSHOT_DIR || '').trim() || DEFAULT_DIR;
}

/** Today in IST, as YYYY-MM-DD, so a filename matches the day the team means. */
function istDateStamp(when = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(when);
    return parts;                       // en-CA already formats as YYYY-MM-DD
}

function fileFor(stamp) {
    return path.join(dir(), `content-${stamp}.json`);
}

/**
 * Write one snapshot. Returns { file, bytes, version, skipped } — never throws for an ordinary
 * problem, because a failed backup must not take the website down with it.
 */
async function writeSnapshot({ when = new Date(), log = console.log, warn = console.warn } = {}) {
    if (!contentStore.isPostgres()) {
        return { skipped: 'the content store is a file, which is already on disk' };
    }
    try {
        const current = await contentStore.load();
        if (!current) return { skipped: 'there is no content document yet' };

        // The one line that matters for item 5: content keys only, nothing else.
        const payload = {
            takenAt: new Date(when).toISOString(),
            takenAtIST: require('./content-diff').formatIST(when),
            version: current.version,
            note: 'Content keys only. Appointments, enquiries and admin accounts are deliberately not included.',
            content: contentStore.contentOnly(current.doc)
        };

        fs.mkdirSync(dir(), { recursive: true });
        const file = fileFor(istDateStamp(when));
        const body = JSON.stringify(payload, null, 2);
        fs.writeFileSync(file, body, 'utf8');

        const pruned = prune({ warn });
        log(`[Snapshot] wrote ${path.basename(file)} (version ${current.version}, ${Math.round(body.length / 1024)} KB)`
            + (pruned.length ? `; removed ${pruned.length} older than ${KEEP} days` : ''));
        return { file, bytes: body.length, version: current.version, pruned };
    } catch (err) {
        warn('[Snapshot] could not write tonight\'s snapshot:', err.message);
        return { error: err.message };
    }
}

/** Keep the newest KEEP snapshots; delete the rest. Returns the filenames removed. */
function prune({ warn = console.warn } = {}) {
    const removed = [];
    try {
        const files = fs.readdirSync(dir())
            .filter(f => /^content-\d{4}-\d{2}-\d{2}\.json$/.test(f))
            .sort();                                   // the name sorts by date
        while (files.length > KEEP) {
            const victim = files.shift();
            fs.unlinkSync(path.join(dir(), victim));
            removed.push(victim);
        }
    } catch (err) {
        warn('[Snapshot] could not prune older snapshots:', err.message);
    }
    return removed;
}

/** Snapshots on disk, newest first. */
function list() {
    try {
        return fs.readdirSync(dir())
            .filter(f => /^content-\d{4}-\d{2}-\d{2}\.json$/.test(f))
            .sort().reverse()
            .map(f => ({ file: f, path: path.join(dir(), f), bytes: fs.statSync(path.join(dir(), f)).size }));
    } catch (err) {
        return [];
    }
}

let task = null;

/**
 * Run the snapshot every night. Scheduled in IST, because "nightly" means the hospital's night,
 * and node-cron is told so explicitly rather than inheriting Render's UTC.
 */
function start({ log = console.log } = {}) {
    if (task) return;
    if (!contentStore.isPostgres()) return;             // nothing to back up that is not already a file
    if (String(process.env.SNAPSHOT_ENABLED || 'true').toLowerCase() === 'false') {
        log('[Snapshot] disabled by SNAPSHOT_ENABLED=false');
        return;
    }
    const cron = require('node-cron');
    const schedule = (process.env.SNAPSHOT_CRON || '30 2 * * *').trim();   // 02:30 IST
    task = cron.schedule(schedule, () => { writeSnapshot(); }, { timezone: 'Asia/Kolkata' });
    log(`[Snapshot] nightly content snapshot scheduled (${schedule} IST, keeping ${KEEP}, in ${dir()})`);
}

function stop() {
    if (task) { task.stop(); task = null; }
}

module.exports = { writeSnapshot, prune, list, start, stop, istDateStamp, fileFor, dir, KEEP };
