#!/usr/bin/env node
/*
 * `npm run content:seed` — load data/database.seed.json into content.documents as version 1.
 *
 * For a brand-new database (local, test, or the production switch-over). Refuses to overwrite an
 * existing document without --force, so it cannot casually destroy work: on the live site that
 * document IS the content, and there is no copy of it on disk any more.
 *
 * --force replaces the document as a NEW version, so the previous one stays in
 * content.document_versions and is restorable from /admin/history.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const contentStore = require('../../backend/lib/content-store');
const leadDb = require('../../crm/db/client');

const SEED_FILE = path.join(__dirname, '..', '..', 'data', 'database.seed.json');
const force = process.argv.includes('--force');

(async () => {
    if (!contentStore.isPostgres()) {
        console.error('No PostgreSQL content store: set DATABASE_URL (and do not set CONTENT_STORE=file).');
        process.exit(1);
    }
    if (!(await contentStore.tablesExist())) {
        console.error('The content schema is missing. Run `npm run db:migrate` first.');
        process.exit(1);
    }

    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    // Leads live in the leads schema; accounts are recreated from the environment at boot.
    const doc = { ...seed, appointments: [], enquiries: [], admins: [] };

    const current = await contentStore.load();
    if (current && !force) {
        console.error(`A content document already exists (version ${current.version}, ${await contentStore.countVersions()} versions in history).`);
        console.error('Refusing to overwrite it. Pass --force if you really mean to replace it.');
        process.exit(1);
    }

    if (!current) {
        const { version } = await contentStore.insertInitial(doc, {
            by: 'content:seed', note: 'seeded from data/database.seed.json'
        });
        console.log(`Seeded content.documents at version ${version} from data/database.seed.json.`);
    } else {
        const { version } = await contentStore.write(doc, {
            expectVersion: current.version,
            by: 'content:seed',
            note: 'replaced from data/database.seed.json (--force)'
        });
        console.log(`Replaced the content document; it is now version ${version}.`);
        console.log(`Version ${current.version} is still in history and can be restored from /admin/history.`);
    }
})()
    .then(() => leadDb.close().catch(() => {}))
    .then(() => process.exit(0))
    .catch(err => {
        console.error('content:seed failed:', err.message);
        leadDb.close().catch(() => {}).finally(() => process.exit(1));
    });
