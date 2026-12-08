/**
 * Round 21 (Awards: JOYEE 2026 replaces JOYEE 2023): the third homepage award card, updated
 * in place in awards[] of both data files (seed + local DB), keeping its id and position.
 *
 * Sources (quoted in reports/round-21.md "Awards: JOYEE 2026 replaces JOYEE 2023"):
 *   - https://neotiahospital.com/awards (copy: import/awards/fresh/awards.html, git-ignored):
 *     the entry "Recognition of Excellence for Caregivers by Confederation of Indian
 *     Industries (CII)", whose only image is nbwcccrs-joyee-awards-2026-zoom-jpg.jpg.
 *   - The client's photo brand-assets/awards/joyee-awards-2026jpg.jpg (JPEG, 826x1105), byte-
 *     identical to that image. Headline printed on it: "JOYEE 2026" / "Recognition of
 *     Excellence for Caregivers" / "by Confederation of Indian Industries (CII)".
 * Card: name = the headline, detail = the recognition name, body = the awarding body, year =
 * the year in the headline. No unit and no city on the card or in the alt text (the photo's
 * own header names the units; the brief accepts the photo).
 * The original is never renamed or changed: a byte copy (brand-assets/awards/neotiahospital-com/
 * joyee-2026.jpg) goes through backend/lib/award-images.js (AVIF + WebP + JPEG, 400w + 800w)
 * into frontend/public/img/awards/.
 *
 * Safe to re-run: changes only the entry that still holds the exact JOYEE 2023 values, does
 * nothing when it already holds these JOYEE 2026 values, and refuses anything else (an
 * admin edit is never overwritten). Backs up the local DB first. Run sync-awards.js before
 * it, and stop the server first (the server keeps the DB in memory).
 *   node tools/round21/sync-joyee-2026.js
 */
const fs = require('fs');
const path = require('path');
const awardImages = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'award-images'));

const ROOT = path.join(__dirname, '..', '..');
const ORIGINAL = path.join(ROOT, 'brand-assets', 'awards', 'joyee-awards-2026jpg.jpg');
const COPY = path.join(ROOT, 'brand-assets', 'awards', 'neotiahospital-com', 'joyee-2026.jpg');
const OUT_DIR = path.join(ROOT, 'frontend', 'public', 'img', 'awards');
const FILES = [path.join(ROOT, 'data', 'database.seed.json'), path.join(ROOT, 'data', 'database.json')];
const BACKUP = path.join(ROOT, 'data', 'database.backup-round21joyee2026-2026-12-08.json');

// The JOYEE 2023 entry as written by sync-awards.js (kept here so it can be restored).
const OLD = { name: 'JOYEE 2023', detail: '4th CII Recognition of Excellence in Caregivers',
    body: 'Confederation of Indian Industries (CII) and Indian Women Network', year: '2023' };
const NEW = { name: 'JOYEE 2026', detail: 'Recognition of Excellence for Caregivers',
    body: 'Confederation of Indian Industries (CII)', year: '2026', active: true,
    imageAlt: 'JOYEE 2026 award, Recognition of Excellence for Caregivers' };

const same = (a, b) => Object.keys(b).every(k => a[k] === b[k]);

(async () => {
    if (!fs.existsSync(COPY)) fs.copyFileSync(ORIGINAL, COPY);
    if (!fs.readFileSync(COPY).equals(fs.readFileSync(ORIGINAL))) throw new Error(`${COPY} differs from the original`);
    const img = await awardImages.build(COPY, OUT_DIR, '/img/awards', 'joyee-2026');
    console.log(`joyee-2026.jpg -> ${img.image} (${img.imageWidth}x${img.imageHeight}) + 400w, AVIF/WebP/JPEG`);
    const want = { ...NEW, ...img };

    if (fs.existsSync(FILES[1]) && !fs.existsSync(BACKUP)) fs.copyFileSync(FILES[1], BACKUP);
    for (const file of FILES) {
        if (!fs.existsSync(file)) { console.log(`${path.basename(file)}: not found, skipped`); continue; }
        const db = JSON.parse(fs.readFileSync(file, 'utf8'));
        const list = Array.isArray(db.awards) ? db.awards : [];
        const cur = list.find(a => a && a.name === 'JOYEE 2026');
        if (cur) {
            if (same(cur, want)) { console.log(`${path.basename(file)}: JOYEE 2026 already set, nothing to do`); continue; }
            throw new Error(`${path.basename(file)}: JOYEE 2026 differs from this script's values (edited at /admin/awards?); refusing to overwrite:\n${JSON.stringify(cur, null, 2)}`);
        }
        const old = list.find(a => a && a.name === 'JOYEE 2023');
        if (!old || !same(old, OLD)) throw new Error(`${path.basename(file)}: no unedited JOYEE 2023 entry to replace; nothing changed`);
        Object.assign(old, want);
        fs.writeFileSync(file, JSON.stringify(db, null, 2));
        console.log(`${path.basename(file)}: JOYEE 2023 (id ${old.id}, position ${list.indexOf(old) + 1}) replaced by JOYEE 2026`);
    }
})().catch(e => { console.error(e.message); process.exit(1); });
