/**
 * Round 21 (Awards): the three brand-level Neotia Bhagirathi awards into awards[] of both
 * data files (seed + local DB), for the homepage "Awards" section (edited at /admin/awards).
 *
 * Source: https://neotiahospital.com/awards (the client's group website), downloaded with a
 * plain HTTP request to import/awards/neotia-awards.html (git-ignored). Every word below is
 * the page's own wording; reports/round-21.md "Awards: brand-level awards added" quotes the
 * full source sentences and lists every difference from the brief. The source names the
 * hospital "Bhagirathi Neotia"; the cards carry no hospital name (the section's intro line
 * says "Neotia Bhagirathi", as the rest of the site does). No unit, city or person.
 *
 * JOYEE 2023 was later replaced in place by JOYEE 2026 (tools/round21/sync-joyee-2026.js, run
 * after this script); that set counts as "already present" too.
 *
 * Safe to re-run: writes only when awards[] is empty, does nothing when it already holds
 * these three (same names, in any later order or visibility the admin chose), and refuses
 * to touch any other content, so an admin edit is never overwritten. Backs up the local DB
 * first. Stop the server before running it (the server keeps the DB in memory).
 *   node tools/round21/sync-awards.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [path.join(ROOT, 'data', 'database.seed.json'), path.join(ROOT, 'data', 'database.json')];
const BACKUP = path.join(ROOT, 'data', 'database.backup-round21awards-2026-12-08.json');
const NOW = '2026-12-08T00:00:00.000Z';

// Display order: Times Brand Icon, Times Health Survey, JOYEE 2023.
const AWARDS = [
    { id: 1, name: 'Times Brand Icon', detail: 'for leading women & children Healthcare in the eastern region',
      body: '', year: '2021', icon: 'award', active: true },
    { id: 2, name: 'Top Rated Healthcare Destination in Eastern India for women & children', detail: '',
      body: 'The Times Health Survey', year: '2022', icon: 'award', active: true },
    { id: 3, name: 'JOYEE 2023', detail: '4th CII Recognition of Excellence in Caregivers',
      body: 'Confederation of Indian Industries (CII) and Indian Women Network', year: '2023', icon: 'award', active: true }
];

if (fs.existsSync(FILES[1]) && !fs.existsSync(BACKUP)) fs.copyFileSync(FILES[1], BACKUP);

for (const file of FILES) {
    if (!fs.existsSync(file)) { console.log(`${path.basename(file)}: not found, skipped`); continue; }
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = Array.isArray(db.awards) ? db.awards : [];
    if (list.length) {
        const names = list.map(a => a && a.name).sort().join('|');
        const KNOWN = [AWARDS.map(a => a.name), AWARDS.map(a => a.name === 'JOYEE 2023' ? 'JOYEE 2026' : a.name)]
            .map(n => n.sort().join('|'));
        if (KNOWN.includes(names)) { console.log(`${path.basename(file)}: awards already present, nothing to do`); continue; }
        throw new Error(`${path.basename(file)}: awards[] already holds other content; refusing to overwrite:\n${JSON.stringify(list, null, 2)}`);
    }
    db.awards = AWARDS.map(a => ({ ...a, createdAt: NOW }));
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
    console.log(`${path.basename(file)}: ${AWARDS.length} awards written`);
}
