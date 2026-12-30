/*
 * Phase 1 (21 Dec 2026): the PostgreSQL side of the site content document.
 *
 * Why this file exists: backend/database.js keeps the whole content document in memory and
 * reads it synchronously from ~47 accessor methods, which the routes and EJS views call
 * directly. PostgreSQL is asynchronous. Rather than make all of that async, Phase 1 changes
 * only WHERE the document is loaded from and saved to — this module — and leaves every read
 * exactly as it was. No request makes a content query; reads come from memory.
 *
 * Store selection (content-store is the only place that decides):
 *   CONTENT_STORE=file      -> the old behaviour, data/database.json. The rollback switch.
 *   CONTENT_STORE=postgres  -> force PostgreSQL even if DATABASE_URL looks unset (will throw).
 *   unset                   -> postgres when DATABASE_URL is set, otherwise file.
 * A fresh clone with no database therefore still runs with `npm start` and nothing else.
 *
 * Concurrency: every write is UPDATE ... WHERE key = $1 AND version = $2. A save made against
 * a document that another process has changed since affects 0 rows and raises ContentConflict
 * instead of overwriting the other person's work (decision D2, 21 Dec 2026). With one Render
 * instance this never fires; it is the guard for the day there are two.
 *
 * Schema: crm/db/migrations/003_content_store.sql
 */
const leadDb = require('../../crm/db/client');
const contentDiff = require('./content-diff');

const KEY = 'site';

/** A write lost a race: the stored version is not the one the writer read. */
class ContentConflict extends Error {
    constructor(expected, actual) {
        super(`content document changed underneath this write (expected version ${expected}, store has ${actual})`);
        this.name = 'ContentConflict';
        this.expectedVersion = expected;
        this.actualVersion = actual;
    }
}

function mode() {
    const forced = (process.env.CONTENT_STORE || '').trim().toLowerCase();
    if (forced === 'file' || forced === 'postgres') return forced;
    return leadDb.isConfigured() ? 'postgres' : 'file';
}

function isPostgres() {
    return mode() === 'postgres';
}

// One implementation, in content-diff.js, so the two can never drift apart (they did once:
// the history said "Admin accounts changed" on every save because this comparison was not stable).
const stableStringify = contentDiff.stableStringify;

/*
 * Keys that are records or credentials rather than content.
 *
 * appointments and enquiries are real submissions from real people; admins holds the password
 * hash. Two separate rules follow from that, and they are the same list on purpose:
 *
 *   - A RESTORE never rolls them back. Restoring last Tuesday's content must not delete an
 *     enquiry received since, or revert anyone's password.
 *   - HISTORY AND BACKUPS never contain them. The live row needs the admin account so the site
 *     can log people in; a history row and a nightly snapshot do not, and copying a hash or a
 *     patient's phone number into dozens of rows nobody prunes is the kind of quiet data spill
 *     that is only ever found later.
 */
const RESTORE_PROTECTED = ['appointments', 'enquiries', 'admins'];

/** The document with those keys stripped: what every history row and snapshot stores. */
function contentOnly(doc) {
    if (!doc || typeof doc !== 'object') return doc;
    const out = {};
    for (const key of Object.keys(doc)) {
        if (!RESTORE_PROTECTED.includes(key)) out[key] = doc[key];
    }
    return out;
}


/**
 * The top-level keys whose content differs between two documents. Used for the `changed`
 * column so the history screen can show what a save touched without diffing whole documents.
 */
function changedKeys(before, after) {
    if (!before) return Object.keys(after || {}).sort();
    const keys = new Set([...Object.keys(before), ...Object.keys(after || {})]);
    const out = [];
    for (const k of keys) {
        if (stableStringify(before[k]) !== stableStringify(after[k])) out.push(k);
    }
    return out.sort();
}

/** The live document, or null when the table is empty (first run). */
async function load() {
    const { rows } = await leadDb.query(
        'SELECT doc, version, updated_at FROM content.documents WHERE key = $1', [KEY]);
    if (!rows.length) return null;
    // updated_at is the sitemap's <lastmod> (30 Dec 2026, client audit point 8): it moves only when
    // the content actually changes, never on a restart or a redeploy.
    return { doc: rows[0].doc, version: Number(rows[0].version), updatedAt: rows[0].updated_at };
}

/** Version 1, for a store that has no row yet. Fails if one appeared in the meantime. */
async function insertInitial(doc, { by = '', note = 'initial seed' } = {}) {
    return leadDb.tx(async client => {
        const ins = await client.query(
            `INSERT INTO content.documents (key, doc, version, updated_by)
             VALUES ($1, $2, 1, $3)
             ON CONFLICT (key) DO NOTHING
             RETURNING version`,
            [KEY, doc, by]);
        if (!ins.rows.length) {
            const cur = await client.query('SELECT version FROM content.documents WHERE key = $1', [KEY]);
            throw new ContentConflict(0, Number(cur.rows[0].version));
        }
        await client.query(
            `INSERT INTO content.document_versions (key, version, doc, updated_by, note, changed, summary)
             VALUES ($1, 1, $2, $3, $4, $5, $6)`,
            [KEY, contentOnly(doc), by, note, changedKeys(null, doc), contentDiff.describeChanges(null, doc)]);
        return { version: 1 };
    });
}

/**
 * Replace the document, guarding on the version the caller read.
 * Writes the new document to content.document_versions in the same transaction, so history can
 * never disagree with the live row.
 */
async function write(doc, { expectVersion, by = '', note = '' } = {}) {
    if (!Number.isInteger(expectVersion) || expectVersion < 1) {
        throw new Error(`write() needs the version it is replacing, got ${expectVersion}`);
    }
    return leadDb.tx(async client => {
        const prev = await client.query(
            'SELECT doc, version FROM content.documents WHERE key = $1 FOR UPDATE', [KEY]);
        if (!prev.rows.length) throw new ContentConflict(expectVersion, 0);
        const actual = Number(prev.rows[0].version);
        if (actual !== expectVersion) throw new ContentConflict(expectVersion, actual);

        const upd = await client.query(
            `UPDATE content.documents
                SET doc = $2, version = version + 1, updated_at = now(), updated_by = $3
              WHERE key = $1 AND version = $4
          RETURNING version`,
            [KEY, doc, by, expectVersion]);
        const version = Number(upd.rows[0].version);

        await client.query(
            `INSERT INTO content.document_versions (key, version, doc, updated_by, note, changed, summary)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [KEY, version, contentOnly(doc), by, note,
             changedKeys(prev.rows[0].doc, doc),
             contentDiff.describeChanges(prev.rows[0].doc, doc)]);
        return { version };
    });
}

/** Names of the content migrations already applied. */
async function appliedMigrations() {
    const { rows } = await leadDb.query('SELECT name FROM content.content_migrations');
    return new Set(rows.map(r => r.name));
}

/**
 * Apply one content migration atomically: the document write, its version row and the ledger
 * entry all commit together, or none of them do.
 *
 * This atomicity is the whole point. If the ledger entry could be lost while the document write
 * survived, the migration would run again on the next boot and reassert its values over any CMS
 * edit made in between — silently undoing human work on every deploy, forever.
 *
 * `mutate(doc, ctx)` is called with a private copy of the live document and may change it in
 * place. Returning without changing anything is fine: the migration is still recorded, so it
 * will not be tried again.
 */
async function applyMigration(name, summary, mutate, { by = 'content-migration' } = {}) {
    return leadDb.tx(async client => {
        const already = await client.query(
            'SELECT 1 FROM content.content_migrations WHERE name = $1', [name]);
        if (already.rows.length) return { applied: false, reason: 'already applied' };

        const prev = await client.query(
            'SELECT doc, version FROM content.documents WHERE key = $1 FOR UPDATE', [KEY]);
        if (!prev.rows.length) throw new Error('no content document to migrate');

        const before = prev.rows[0].doc;
        const expectVersion = Number(prev.rows[0].version);
        const doc = JSON.parse(JSON.stringify(before));
        const warnings = [];
        await mutate(doc, {
            warn: msg => warnings.push(String(msg)),
            /*
             * Guard for an overwrite that could clobber an editor's work: only write when the
             * stored value is still what the developer was looking at. On a mismatch the field
             * is left alone and a warning is recorded, so the migration completes and is
             * recorded rather than half-applying or destroying an edit.
             */
            expect(obj, key, expected) {
                if (!obj) { warnings.push(`expect(${key}): missing object`); return false; }
                if (obj[key] === expected) return true;
                warnings.push(`expect(${key}): stored value has changed since this migration was written, field left as it is`);
                return false;
            }
        });

        const changed = changedKeys(before, doc);
        let version = expectVersion;
        if (changed.length) {
            const upd = await client.query(
                `UPDATE content.documents
                    SET doc = $2, version = version + 1, updated_at = now(), updated_by = $3
                  WHERE key = $1 AND version = $4
              RETURNING version`,
                [KEY, doc, by, expectVersion]);
            version = Number(upd.rows[0].version);
            const note = `content migration ${name}${warnings.length ? ` (${warnings.length} warning(s))` : ''}`;
            await client.query(
                `INSERT INTO content.document_versions (key, version, doc, updated_by, note, changed, summary)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [KEY, version, contentOnly(doc), by, note, changed,
                 contentDiff.describeChanges(before, doc)]);
        }

        await client.query(
            'INSERT INTO content.content_migrations (name, applied_by, summary) VALUES ($1, $2, $3)',
            [name, by, summary || '']);

        return { applied: true, version, changed, warnings };
    });
}

/** History newest first, without the documents themselves (they are 333 KB each). */
async function listVersions({ limit = 50, offset = 0 } = {}) {
    const { rows } = await leadDb.query(
        `SELECT version, updated_at, updated_by, note, changed, summary
           FROM content.document_versions
          WHERE key = $1
          ORDER BY version DESC
          LIMIT $2 OFFSET $3`,
        [KEY, limit, offset]);
    return rows.map(r => ({ ...r, version: Number(r.version) }));
}

/** One stored version, document included, or null. */
async function getVersion(version) {
    const { rows } = await leadDb.query(
        'SELECT version, doc, updated_at, updated_by, note, changed, summary FROM content.document_versions WHERE key = $1 AND version = $2',
        [KEY, version]);
    if (!rows.length) return null;
    return { ...rows[0], version: Number(rows[0].version) };
}

async function countVersions() {
    const { rows } = await leadDb.query(
        'SELECT count(*)::int AS n FROM content.document_versions WHERE key = $1', [KEY]);
    return rows[0].n;
}

/*
 * Keys a restore must NEVER roll back.
 *
 * The content document is not only content. appointments and enquiries are real submissions from
 * real people, and admins holds the password hash. Restoring last Tuesday's version wholesale
 * would delete every enquiry received since last Tuesday and silently revert the admin's
 * password to whatever it was then.
 *
 * So restoreVersion() rebuilds the document instead of replacing it: content keys come from the
 * chosen version, these three always come from the live document. This is structural, not a
 * warning in the interface — there is no sequence of clicks that can lose an enquiry.
 */

/**
 * Put the content of an earlier version back, as a NEW version.
 *
 * History is never rewound or rewritten: restoring version 7 over version 20 writes version 21
 * whose content matches 7, so the restore is itself an entry in the history and can be undone
 * the same way. The version counter only ever goes up.
 *
 * Returns { version, restoredFrom, changes } or throws ContentConflict if someone saved while
 * the Super Admin was looking at the list.
 */
async function restoreVersion(version, { by = '', expectVersion = null } = {}) {
    const wanted = await getVersion(version);
    if (!wanted) throw new Error(`there is no version ${version} to restore`);

    return leadDb.tx(async client => {
        const prev = await client.query(
            'SELECT doc, version FROM content.documents WHERE key = $1 FOR UPDATE', [KEY]);
        if (!prev.rows.length) throw new ContentConflict(expectVersion || 0, 0);
        const live = Number(prev.rows[0].version);
        if (expectVersion !== null && live !== expectVersion) throw new ContentConflict(expectVersion, live);
        if (live === version) throw new Error('that version is already the live one');

        const liveDoc = prev.rows[0].doc;
        const doc = { ...liveDoc };
        for (const key of Object.keys(wanted.doc)) {
            if (!RESTORE_PROTECTED.includes(key)) doc[key] = wanted.doc[key];
        }
        for (const key of RESTORE_PROTECTED) {
            if (liveDoc[key] !== undefined) doc[key] = liveDoc[key];
        }

        const note = `Restored the content of version ${version}`;
        const changed = changedKeys(liveDoc, doc);
        const summary = contentDiff.describeChanges(liveDoc, doc);

        const upd = await client.query(
            `UPDATE content.documents
                SET doc = $2, version = version + 1, updated_at = now(), updated_by = $3
              WHERE key = $1 AND version = $4
          RETURNING version`,
            [KEY, doc, by, live]);
        const newVersion = Number(upd.rows[0].version);

        await client.query(
            `INSERT INTO content.document_versions (key, version, doc, updated_by, note, changed, summary)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [KEY, newVersion, contentOnly(doc), by, note, changed, summary]);

        return { version: newVersion, restoredFrom: version, changes: summary, doc };
    });
}

/** True when 003_content_store.sql has been applied. Checked once at boot. */
async function tablesExist() {
    const { rows } = await leadDb.query(
        `SELECT to_regclass('content.documents')        AS documents,
                to_regclass('content.document_versions') AS versions,
                to_regclass('content.content_migrations') AS migrations`);
    const r = rows[0];
    return !!(r.documents && r.versions && r.migrations);
}

module.exports = {
    KEY, ContentConflict, mode, isPostgres, changedKeys, stableStringify,
    load, insertInitial, write, listVersions, getVersion, countVersions, tablesExist,
    restoreVersion, RESTORE_PROTECTED, contentOnly,
    appliedMigrations, applyMigration
};
