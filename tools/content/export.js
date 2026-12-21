#!/usr/bin/env node
/*
 * `npm run content:export > backup.json` — print the live content document to stdout.
 *
 * The CLI twin of the admin export. Use it before a risky change, or to take a copy of
 * production content for local work. Pass --version N to export one stored version instead of
 * the current one.
 *
 * Everything this prints is content that is already on the public site or in the CMS; it holds
 * no secrets. Leads are not in here — they live in the leads schema.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const contentStore = require('../../backend/lib/content-store');
const leadDb = require('../../crm/db/client');

const args = process.argv.slice(2);
const vIndex = args.indexOf('--version');
const wanted = vIndex !== -1 ? Number(args[vIndex + 1]) : null;

(async () => {
    if (!contentStore.isPostgres()) {
        // Still useful without a database: the file store's document is the file itself.
        const file = path.join(__dirname, '..', '..', 'data', 'database.json');
        if (!fs.existsSync(file)) throw new Error('no PostgreSQL content store and no data/database.json');
        process.stderr.write('No PostgreSQL content store; exporting data/database.json instead.\n');
        process.stdout.write(fs.readFileSync(file, 'utf8'));
        return;
    }

    if (wanted) {
        const row = await contentStore.getVersion(wanted);
        if (!row) throw new Error(`no stored version ${wanted}`);
        process.stderr.write(`Version ${row.version}, saved ${row.updated_at.toISOString()} by ${row.updated_by || 'unknown'}.\n`);
        process.stdout.write(JSON.stringify(row.doc, null, 2) + '\n');
        return;
    }

    const current = await contentStore.load();
    if (!current) throw new Error('the content store is empty: run `npm run content:seed`');
    process.stderr.write(`Current content document, version ${current.version}.\n`);
    process.stdout.write(JSON.stringify(current.doc, null, 2) + '\n');
})()
    .then(() => leadDb.close().catch(() => {}))
    .then(() => process.exit(0))
    .catch(err => {
        console.error('content:export failed:', err.message);
        leadDb.close().catch(() => {}).finally(() => process.exit(1));
    });
