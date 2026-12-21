#!/usr/bin/env node
/*
 * npm run content:snapshot — write tonight's content snapshot now.
 *
 * The same code the nightly schedule runs, so the runbook can tell someone to take a snapshot
 * before a risky change without inventing a second code path. Content keys only: never
 * appointments, enquiries or admin accounts.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const snapshot = require('../../backend/lib/content-snapshot');
const leadDb = require('../../crm/db/client');

(async () => {
    const args = process.argv.slice(2);
    if (args.includes('--list')) {
        const files = snapshot.list();
        if (!files.length) console.log(`No snapshots in ${snapshot.dir()}`);
        files.forEach(f => console.log(`${f.file}  ${Math.round(f.bytes / 1024)} KB`));
        await leadDb.close();
        return;
    }
    const result = await snapshot.writeSnapshot();
    if (result.skipped) console.log('Skipped: ' + result.skipped);
    else if (result.error) { console.error('Failed: ' + result.error); process.exitCode = 1; }
    else console.log(`Wrote ${result.file} (version ${result.version}, ${Math.round(result.bytes / 1024)} KB)`);
    await leadDb.close();
})().catch(err => { console.error(err.message); process.exit(1); });
