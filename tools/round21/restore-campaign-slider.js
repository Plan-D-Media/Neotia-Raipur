/**
 * Round 21 fix (campaign carousel): reactivate the Mother Care campaign and put
 * the two campaigns back in the old carousel order (Mother Care first, Child
 * Care second — the homeSlides[] order at git HEAD, i.e. pre-Round-21).
 *
 * Mother Care's copy comes word for word from the pre-Round-21 slide (verified
 * against `git show HEAD:data/database.seed.json` homeSlides[0]); the script
 * refuses to run if the stored slot has drifted from it. Child Care keeps its
 * Round 21 fields exactly (including the "Explore Paediatrics & Neonatology"
 * button). The third (empty) slot is untouched. Safe and idempotent: the local
 * DB is backed up first, a run that finds the desired state changes nothing.
 *   node tools/round21/restore-campaign-slider.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [path.join(ROOT, 'data', 'database.seed.json'), path.join(ROOT, 'data', 'database.json')];
const BACKUP = path.join(ROOT, 'data', 'database.backup-round21camp-2026-12-07.json');

// The pre-Round-21 Mother Care slide, field for field (git HEAD homeSlides[0]).
const MOTHER_CARE = {
    active: true,
    eyebrow: 'Mother Care',
    title: 'Care for Mothers, at Every Stage',
    text: 'Support through pregnancy, childbirth and beyond.',
    image: '/upload/fileManager/banner/foetal-medicine-ban.png',
    imageAlt: 'A doctor reassuring a pregnant woman during a consultation',
    imageSide: 'right',
    buttonLabel: 'Explore Woman Care',
    buttonUrl: '/maternity-and-obstetrics'
};

if (!fs.existsSync(BACKUP)) fs.copyFileSync(FILES[1], BACKUP);

for (const file of FILES) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const hc = db.siteInfo && db.siteInfo.homeCampaigns;
    if (!hc || !Array.isArray(hc.items) || hc.items.length !== 3) throw new Error(`homeCampaigns malformed in ${path.basename(file)}`);

    const mother = hc.items.find(c => c && c.title === MOTHER_CARE.title);
    const child = hc.items.find(c => c && c.title === 'Caring for Your Child’s Health');
    if (!mother || !child) throw new Error(`expected campaigns missing in ${path.basename(file)}`);
    for (const k of Object.keys(MOTHER_CARE)) {
        if (k !== 'active' && mother[k] !== MOTHER_CARE[k]) throw new Error(`Mother Care field "${k}" drifted in ${path.basename(file)} — refusing to overwrite`);
    }

    const rest = hc.items.filter(c => c !== mother && c !== child);
    const desired = [Object.assign({}, mother, { active: true }), Object.assign({}, child, { active: true }), ...rest];
    if (JSON.stringify(hc.items) === JSON.stringify(desired)) { console.log(`${path.basename(file)}: already in the desired state, nothing to do`); continue; }
    hc.items = desired;
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
    console.log(`${path.basename(file)}: Mother Care reactivated, order Mother Care -> Child Care`);
}
