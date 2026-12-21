/*
 * Phase 1 (21 Dec 2026): how a DEVELOPER's content change reaches production.
 *
 * Before Phase 1, developers changed content by editing data/database.seed.json and deploying:
 * Render rebuilt data/database.json from the seed on every boot, so the seed WAS production
 * content — and every deploy silently overwrote whatever the SEO team had typed.
 *
 * Now the database is the content and the seed is bootstrap only. Developer content changes
 * arrive as small, numbered migrations in tools/content-migrations/, each of which:
 *
 *   - changes only the fields it means to change, so an edit elsewhere in the same object
 *     survives;
 *   - runs EXACTLY ONCE, recorded in a ledger, so a redeploy cannot reapply it over a later
 *     CMS edit;
 *   - commits its document write, its version row and its ledger entry in one transaction.
 *
 * Ledger location follows the store: content.content_migrations for PostgreSQL,
 * data/content-migrations.json for the file store, so behaviour is identical either way and a
 * migration written locally behaves the way it will in production.
 *
 * Writing one: see tools/content-migrations/README.md. The rules in short —
 *   1. Change fields, never containers. `dept.seoTitle = '…'` yes; `doc.departments = [...]`
 *      never: replacing an array destroys every edit inside it.
 *   2. Decide who wins, and say so in `summary`. Developer wins: assign. Editor wins:
 *      `if (!dept.seoTitle) dept.seoTitle = '…'`.
 *   3. For a risky overwrite use ctx.expect(obj, key, previousValue) — it skips and warns
 *      instead of clobbering an edit it did not expect.
 *   4. Never touch admins, appointments or enquiries.
 */
const fs = require('fs');
const path = require('path');
const contentStore = require('./content-store');

const DIR = path.join(__dirname, '..', '..', 'tools', 'content-migrations');
const FILE_LEDGER = path.join(__dirname, '..', '..', 'data', 'content-migrations.json');

/** Migration files, in filename order. Anything not NNN-name.js is ignored. */
function migrationFiles(dir = DIR) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter(f => /^\d{3}-[a-z0-9-]+\.js$/.test(f))
        .sort();
}

function loadMigration(file, dir = DIR) {
    const mod = require(path.join(dir, file));
    if (typeof mod.up !== 'function') {
        throw new Error(`${file}: must export { summary, up(doc, ctx) }`);
    }
    return mod;
}

// --- file-store ledger -------------------------------------------------------------------

function readFileLedger() {
    if (!fs.existsSync(FILE_LEDGER)) return {};
    try {
        return JSON.parse(fs.readFileSync(FILE_LEDGER, 'utf8'));
    } catch (e) {
        console.error('[Content] content-migrations.json is unreadable, treating as empty:', e.message);
        return {};
    }
}

function writeFileLedger(ledger) {
    fs.writeFileSync(FILE_LEDGER, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
}

// --- runner ------------------------------------------------------------------------------

/**
 * Apply every migration not yet recorded. Returns the names applied.
 *
 * Called at boot from server.js after db.load() and before app.listen(), so a deploy carries
 * its content change with it and nobody has to remember a manual step. A no-op on every
 * subsequent boot, because the ledger says so.
 *
 * Never runs in preview mode: that store is read-only by definition.
 */
async function runPending({ db, dir = DIR, log = console.log } = {}) {
    if (db && db.isPreview && db.isPreview()) return [];
    const files = migrationFiles(dir);
    if (!files.length) return [];

    const postgres = db ? db.storeMode() === 'postgres' : contentStore.isPostgres();
    const applied = [];

    if (postgres) {
        const done = await contentStore.appliedMigrations();
        for (const file of files) {
            if (done.has(file)) continue;
            const migration = loadMigration(file, dir);
            const result = await contentStore.applyMigration(
                file, migration.summary || '', migration.up);
            if (!result.applied) continue;
            applied.push(file);
            for (const w of result.warnings || []) log(`[Content] ${file}: ${w}`);
            log(`[Content] + ${file}${result.changed && result.changed.length
                ? ` (changed: ${result.changed.join(', ')})` : ' (no change)'}`);
        }
        // the in-memory document is now behind the store
        if (applied.length && db) await db.reload();
        return applied;
    }

    // File store: same semantics, same ledger shape, no transaction to lean on. The ledger is
    // written after the document, so an interrupted run re-applies rather than skipping — the
    // safe direction for a local development store.
    const ledger = readFileLedger();
    for (const file of files) {
        if (ledger[file]) continue;
        const migration = loadMigration(file, dir);
        const warnings = [];
        await migration.up(db.data, {
            warn: msg => warnings.push(String(msg)),
            expect(obj, key, expected) {
                if (!obj) { warnings.push(`expect(${key}): missing object`); return false; }
                if (obj[key] === expected) return true;
                warnings.push(`expect(${key}): stored value has changed since this migration was written, field left as it is`);
                return false;
            }
        });
        db.save({ name: 'content-migration', note: `content migration ${file}` });
        await db.flush();
        ledger[file] = { appliedAt: new Date().toISOString(), summary: migration.summary || '' };
        writeFileLedger(ledger);
        applied.push(file);
        for (const w of warnings) log(`[Content] ${file}: ${w}`);
        log(`[Content] + ${file}`);
    }
    return applied;
}

/** What would run, without running it. */
async function pending({ db, dir = DIR } = {}) {
    const files = migrationFiles(dir);
    const postgres = db ? db.storeMode() === 'postgres' : contentStore.isPostgres();
    const done = postgres
        ? await contentStore.appliedMigrations()
        : new Set(Object.keys(readFileLedger()));
    return files.filter(f => !done.has(f));
}

module.exports = { runPending, pending, migrationFiles, DIR, FILE_LEDGER };
