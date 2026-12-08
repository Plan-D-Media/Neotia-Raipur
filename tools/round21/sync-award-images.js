/**
 * Round 21 (Award images): photos on the homepage award cards.
 *
 * Each image is matched to its award only by the text printed in the image itself (the
 * source page gives the images no alt text and numbered file names); the evidence is in
 * reports/round-21.md "Award images and IVF hero image".
 *   - Times Brand Icon 2021: https://neotiahospital.com/awards image 65c741f7bbd2f_2-jpg.jpg
 *     (certificate "TIMES BRAND ICONS EAST-2021", caption "TIMES BRAND ICON 2021").
 *   - Times Health Survey 2022: image 65c741f7163f8_1-jpg.jpg ("Conferred as the Top-Rated
 *     Healthcare Destination in Eastern India for women & children by The Times Health
 *     Survey 2022").
 *   - JOYEE 2023 had no image (its source image names units). It was later replaced by
 *     JOYEE 2026, whose photo and wording come from tools/round21/sync-joyee-2026.js.
 * Originals (byte copies of the downloads): brand-assets/awards/neotiahospital-com/.
 * Web versions (AVIF + WebP + JPEG, 400w + 800w): frontend/public/img/awards/.
 *
 * Safe to re-run: images are rebuilt from the originals; the data is written only when the
 * award has no image yet (or already this one), and an image set in /admin/awards is never
 * overwritten. Backs up the local DB first. Stop the server before running it.
 *   node tools/round21/sync-award-images.js
 */
const fs = require('fs');
const path = require('path');
const awardImages = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'award-images'));

const ROOT = path.join(__dirname, '..', '..');
const SRC_DIR = path.join(ROOT, 'brand-assets', 'awards', 'neotiahospital-com');
const OUT_DIR = path.join(ROOT, 'frontend', 'public', 'img', 'awards');
const FILES = [path.join(ROOT, 'data', 'database.seed.json'), path.join(ROOT, 'data', 'database.json')];
const BACKUP = path.join(ROOT, 'data', 'database.backup-round21awardimages-2026-12-08.json');

const MATCHES = [
    { name: 'Times Brand Icon', src: 'times-brand-icon-2021.jpg', slug: 'times-brand-icon-2021' },
    { name: 'Top Rated Healthcare Destination in Eastern India for women & children', src: 'times-health-survey-2022.jpg', slug: 'times-health-survey-2022' }
];

(async () => {
    const built = {};
    for (const m of MATCHES) {
        built[m.name] = await awardImages.build(path.join(SRC_DIR, m.src), OUT_DIR, '/img/awards', m.slug);
        console.log(`${m.src} -> ${built[m.name].image} (${built[m.name].imageWidth}x${built[m.name].imageHeight}) + 400w, AVIF/WebP/JPEG`);
    }
    if (fs.existsSync(FILES[1]) && !fs.existsSync(BACKUP)) fs.copyFileSync(FILES[1], BACKUP);
    for (const file of FILES) {
        if (!fs.existsSync(file)) continue;
        const db = JSON.parse(fs.readFileSync(file, 'utf8'));
        let changed = 0;
        for (const m of MATCHES) {
            const a = (db.awards || []).find(x => x.name === m.name);
            if (!a) throw new Error(`${path.basename(file)}: award "${m.name}" not found (run sync-awards.js first)`);
            const want = built[m.name];
            if (a.image === want.image && a.imageWidth === want.imageWidth && a.imageHeight === want.imageHeight) continue;
            if (a.image && a.image !== want.image) { console.log(`${path.basename(file)}: "${m.name}" already has another image (${a.image}); left as it is`); continue; }
            Object.assign(a, want);
            changed++;
        }
        if (!changed) { console.log(`${path.basename(file)}: award images already set, nothing to do`); continue; }
        fs.writeFileSync(file, JSON.stringify(db, null, 2));
        console.log(`${path.basename(file)}: ${changed} award image(s) set`);
    }
})().catch(e => { console.error(e.message); process.exit(1); });
