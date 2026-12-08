/**
 * Round 21 (IVF hero image): the IVF & Reproductive Medicine page gets a hero photo in the
 * same v4 hero frame as the other three speciality pages (it showed the brand-colour panel).
 * Image: brand-assets/reference/ivf-hero-cutout-trimmed.png, composed and encoded by
 * tools/round21/make-speciality-hero-images.js to /img/ivf-hero.png (+ .webp, .avif,
 * -360.avif, -360.webp), 620x538, transparent.
 *
 * Safe to re-run: writes only when the page has no hero image (or already this one) and
 * never replaces an image set later in the admin. Backs up the local DB first. Stop the
 * server before running it.
 *   node tools/round21/sync-ivf-hero.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [path.join(ROOT, 'data', 'database.seed.json'), path.join(ROOT, 'data', 'database.json')];
const BACKUP = path.join(ROOT, 'data', 'database.backup-round21ivfhero-2026-12-08.json');
const WANT = { heroImage: '/img/ivf-hero.png', heroImageWidth: 620, heroImageHeight: 538, heroImageAlt: 'Couple smiling together while holding a pregnancy test' };

if (!fs.existsSync(path.join(ROOT, 'frontend', 'public', WANT.heroImage))) throw new Error('run tools/round21/make-speciality-hero-images.js first');
if (fs.existsSync(FILES[1]) && !fs.existsSync(BACKUP)) fs.copyFileSync(FILES[1], BACKUP);
for (const file of FILES) {
    if (!fs.existsSync(file)) continue;
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const d = db.departments.find(x => x.slug === 'ivf-and-reproductive-medicine');
    if (!d) throw new Error(`${path.basename(file)}: IVF department not found`);
    if (Object.keys(WANT).every(k => d[k] === WANT[k])) { console.log(`${path.basename(file)}: IVF hero already set, nothing to do`); continue; }
    if (d.heroImage && d.heroImage !== WANT.heroImage) throw new Error(`${path.basename(file)}: IVF already has another hero image (${d.heroImage}); refusing to replace it`);
    Object.assign(d, WANT);
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
    console.log(`${path.basename(file)}: IVF hero image set`);
}
