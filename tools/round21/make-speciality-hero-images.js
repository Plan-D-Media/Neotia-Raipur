/**
 * Round 21 fix (mobile hero order): on phones the speciality hero image is now the LCP
 * element, so each one gets an AVIF twin at its native size and, when it is wider than
 * 400px, a 360w AVIF + WebP pair for 1x phone screens. Written next to the original;
 * the existing .webp twin stays. backend/server.js (heroSrcset) only lists files that
 * exist, so a missing variant never breaks the page.
 * Sources: departments[].heroImage of the content-version-4 pages in the seed.
 * Safe to re-run: output is regenerated deterministically from the sources.
 *   node tools/round21/make-speciality-hero-images.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require(path.join(__dirname, '..', '..', 'node_modules', 'sharp'));

const ROOT = path.join(__dirname, '..', '..');
const PUB = path.join(ROOT, 'frontend', 'public');
const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.seed.json'), 'utf8'));
const heroes = [...new Set(seed.departments
    .filter(d => d.content && d.content.version === 4 && d.heroImage)
    .map(d => d.heroImage))];

(async () => {
    for (const rel of heroes) {
        const src = path.join(PUB, rel.replace(/^\//, ''));
        const base = src.replace(/\.(png|jpe?g)$/i, '');
        const { width, height } = await sharp(src).metadata();
        await sharp(src).avif({ quality: 55 }).toFile(base + '.avif');
        const made = ['.avif'];
        if (width > 400) {
            const small = sharp(src).resize({ width: 360 });
            await small.clone().avif({ quality: 55 }).toFile(base + '-360.avif');
            await small.clone().webp({ quality: 78 }).toFile(base + '-360.webp');
            made.push('-360.avif', '-360.webp');
        }
        console.log(`${rel} (${width}x${height}) -> ${made.join(' ')}`);
    }
})().catch(e => { console.error(e.message); process.exit(1); });
