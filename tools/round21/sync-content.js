/**
 * Round 21 (design uniformity, Task 1): seed the homepage "Ongoing Campaigns"
 * section — siteInfo.homeCampaigns in both data files.
 *
 * The care slider (homeSlides[]) became a CMS-driven campaign section. Round 21
 * fix (carousel restored): both campaigns are active again, in the old carousel
 * order — Mother Care first (copy word for word from the pre-Round-21 slide),
 * Child Care second (image, eyebrow, title and text kept word for word; the
 * button label "Explore Paediatrics & Neonatology" and URL per the developer's
 * instruction). Slot 3 is an empty, inactive spare.
 * tools/round21/restore-campaign-slider.js applied this state to existing data;
 * this constant must stay in step with it.
 *
 * The campaign URL is stored and rendered exactly as entered (it may carry UTM
 * parameters once the developer pastes the live campaign link into the admin).
 *
 * No other siteInfo key is touched — the script proves it and refuses to write
 * otherwise. homeSlides[] stays in the data for rollback.
 *
 * Idempotent. Backs up the local DB before writing. Run with the server
 * stopped or restart it afterwards (in-memory DB).
 *
 * Usage: node tools/round21/sync-content.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

const HOME_CAMPAIGNS = {
    heading: 'Ongoing Campaigns',
    items: [
        {
            active: true,
            eyebrow: 'Mother Care',
            title: 'Care for Mothers, at Every Stage',
            text: 'Support through pregnancy, childbirth and beyond.',
            image: '/upload/fileManager/banner/foetal-medicine-ban.png',
            imageAlt: 'A doctor reassuring a pregnant woman during a consultation',
            imageSide: 'right',
            buttonLabel: 'Explore Woman Care',
            buttonUrl: '/maternity-and-obstetrics'
        },
        {
            active: true,
            eyebrow: 'Child Care',
            title: 'Caring for Your Child’s Health',
            text: 'Care for newborns, children and teenagers.',
            image: '/img/home-slide-child-care.jpg',
            imageAlt: 'A father and his son with a paediatrician during a consultation',
            imageSide: 'left',
            buttonLabel: 'Explore Paediatrics & Neonatology',
            buttonUrl: '/paediatrics-and-neonatology'
        },
        {
            active: false,
            eyebrow: '',
            title: '',
            text: '',
            image: '',
            buttonLabel: '',
            buttonUrl: ''
        }
    ]
};

function syncFile(file) {
    const raw = fs.readFileSync(file, 'utf8');
    const db = JSON.parse(raw);
    if (!db.siteInfo) { console.log(`${path.basename(file)}: no siteInfo — skipped`); return; }

    if (JSON.stringify(db.siteInfo.homeCampaigns) === JSON.stringify(HOME_CAMPAIGNS)) {
        console.log(`${path.basename(file)}: already synced — unchanged`);
        return;
    }

    // local DB backup before the first write to it
    if (path.basename(file) === 'database.json') {
        const stamp = new Date().toISOString().slice(0, 10);
        const backup = path.join(ROOT, 'data', `database.backup-round21-${stamp}.json`);
        if (!fs.existsSync(backup)) { fs.copyFileSync(file, backup); console.log('backed up local DB ->', path.basename(backup)); }
    }

    // every siteInfo key except homeCampaigns must come out byte-identical
    const rest = { ...db.siteInfo };
    delete rest.homeCampaigns;
    const restBefore = JSON.stringify(rest);

    db.siteInfo.homeCampaigns = HOME_CAMPAIGNS;

    const restAfter = { ...db.siteInfo };
    delete restAfter.homeCampaigns;
    if (JSON.stringify(restAfter) !== restBefore) throw new Error('siteInfo (beyond homeCampaigns) changed — refusing to write');

    fs.writeFileSync(file, JSON.stringify(db, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
    console.log(`${path.basename(file)}: homeCampaigns synced (Mother Care + Child Care active, carousel order)`);
}

for (const f of ['database.seed.json', 'database.json']) {
    const file = path.join(ROOT, 'data', f);
    if (fs.existsSync(file)) syncFile(file);
    else console.log(`${f}: not present — skipped`);
}
console.log('done');
