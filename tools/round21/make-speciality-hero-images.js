/**
 * Round 21 fix (mobile hero order): on phones the speciality hero image is now the LCP
 * element, so each one gets an AVIF twin at its native size and, when it is wider than
 * 400px, a 360w AVIF + WebP pair for 1x phone screens. Written next to the original;
 * the existing .webp twin stays. backend/server.js (heroSrcset) only lists files that
 * exist, so a missing variant never breaks the page.
 * Sources: departments[].heroImage of the content-version-4 pages in the seed.
 *
 * Round 21 (IVF hero): heroes supplied as a transparent cut-out are first composed onto a
 * transparent canvas at the hero frame's own ratio (620:538, speciality-v4.css), fitted to
 * the full width and set on the bottom edge, so the headroom above the heads is part of the
 * image. The frame keeps that ratio at every width, so object-fit: cover never crops it:
 * both faces and the tops of the heads stay fully visible on phones, tablets and desktop.
 * That writes the PNG fallback + its WebP twin; the loop below adds the AVIF and the 360w
 * AVIF + WebP pair, the same as for the other heroes. Transparency is kept in every format.
 * The original stays in brand-assets/ (not served).
 * Safe to re-run: output is regenerated deterministically from the sources.
 *   node tools/round21/make-speciality-hero-images.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require(path.join(__dirname, '..', '..', 'node_modules', 'sharp'));

const ROOT = path.join(__dirname, '..', '..');
const PUB = path.join(ROOT, 'frontend', 'public');
const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.seed.json'), 'utf8'));
// Cut-outs composed onto the frame-ratio canvas (source in brand-assets -> served file)
const FRAME = { width: 620, height: 538 };
const COMPOSE = [
    { src: path.join(ROOT, 'brand-assets', 'reference', 'ivf-hero-cutout-trimmed.png'), out: '/img/ivf-hero.png' }
];
const heroes = [...new Set(seed.departments
    .filter(d => d.content && d.content.version === 4 && d.heroImage)
    .map(d => d.heroImage)
    .concat(COMPOSE.map(c => c.out)))];

(async () => {
    for (const c of COMPOSE) {
        const dest = path.join(PUB, c.out.replace(/^\//, ''));
        const cut = await sharp(c.src).resize({ width: FRAME.width, height: FRAME.height, fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
        const left = Math.round((FRAME.width - cut.info.width) / 2), top = FRAME.height - cut.info.height;
        const canvas = sharp({ create: { width: FRAME.width, height: FRAME.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
            .composite([{ input: cut.data, left, top }]);
        const png = await canvas.png({ compressionLevel: 9 }).toBuffer();
        fs.writeFileSync(dest, png);
        await sharp(png).webp({ quality: 80, alphaQuality: 90 }).toFile(dest.replace(/\.png$/i, '.webp'));
        console.log(`${c.out}: cut-out ${cut.info.width}x${cut.info.height} on ${FRAME.width}x${FRAME.height} (headroom ${top}px, sides ${left}px) + .webp`);
    }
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
