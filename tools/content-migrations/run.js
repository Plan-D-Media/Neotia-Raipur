#!/usr/bin/env node
/*
 * `npm run content:migrate` — apply pending content migrations from this folder.
 * `npm run content:migrate -- --dry` lists what would run and changes nothing.
 *
 * At boot server.js does the same thing automatically, so this is for applying a migration to a
 * database without deploying (the production switch-over, or a local database).
 *
 * Paths are built with __dirname so this runs from any directory.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });

const db = require('../../backend/database');
const contentMigrations = require('../../backend/lib/content-migrations');
const leadDb = require('../../crm/db/client');

(async () => {
    if (db.isPreview()) {
        console.error('Preview mode is on (PREVIEW_MODE / VERCEL): that store is read-only, nothing to do.');
        process.exit(1);
    }

    await db.load();
    console.log(`Content store: ${db.storeMode()}`);

    const waiting = await contentMigrations.pending({ db });
    if (!waiting.length) {
        console.log('Nothing to apply: every content migration is already recorded.');
        return;
    }

    if (process.argv.includes('--dry')) {
        console.log(`${waiting.length} migration(s) would be applied, in this order:`);
        for (const f of waiting) {
            const m = require(require('path').join(contentMigrations.DIR, f));
            console.log(`  ${f}  ${m.summary || '(no summary)'}`);
        }
        console.log('\nNothing was changed (--dry).');
        return;
    }

    const applied = await contentMigrations.runPending({ db });
    console.log(applied.length
        ? `Applied ${applied.length} content migration(s): ${applied.join(', ')}`
        : 'Nothing was applied.');
})()
    .then(() => leadDb.close().catch(() => {}))
    .then(() => process.exit(0))
    .catch(err => {
        console.error('Content migration failed:', err.message);
        leadDb.close().catch(() => {}).finally(() => process.exit(1));
    });
