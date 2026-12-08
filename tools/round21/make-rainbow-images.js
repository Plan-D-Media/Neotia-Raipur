/**
 * Round 21 fix (Rainbow Bridge card): image set for the homepage Rainbow Bridge card.
 * The only source is img/landing.webp (1039x241: a blue text panel on the left and the
 * outreach photo collage on the right; no higher-resolution original exists).
 *   - Desktop (992px up): the whole composite as AVIF (landing.webp stays the WebP/fallback);
 *     the card's CSS gradient covers its blue panel and the hard arc where the photos begin.
 *   - Phones/tablets (up to 991px): the photo half only (x 560-1039), 479w and 360w,
 *     AVIF + WebP, used as the card background under the brand-blue overlay.
 * Safe to re-run: output is regenerated deterministically from the source.
 *   node tools/round21/make-rainbow-images.js
 */
const path = require('path');
const sharp = require(path.join(__dirname, '..', '..', 'node_modules', 'sharp'));

const IMG = path.join(__dirname, '..', '..', 'frontend', 'public', 'img');
const SRC = path.join(IMG, 'landing.webp');
const CROP = { left: 560, top: 0, width: 479, height: 241 };

(async () => {
    const meta = await sharp(SRC).metadata();
    if (meta.width !== 1039 || meta.height !== 241) throw new Error(`unexpected source size ${meta.width}x${meta.height}`);

    await sharp(SRC).avif({ quality: 55 }).toFile(path.join(IMG, 'rainbow-bridge-1039.avif'));
    console.log('landing.webp -> rainbow-bridge-1039.avif');

    for (const w of [479, 360]) {
        const base = path.join(IMG, `rainbow-bridge-m-${w}`);
        const crop = sharp(SRC).extract(CROP).resize({ width: w });
        await crop.clone().avif({ quality: 55 }).toFile(base + '.avif');
        await crop.clone().webp({ quality: 78 }).toFile(base + '.webp');
        console.log(`landing.webp crop x${CROP.left}-${CROP.left + CROP.width} -> rainbow-bridge-m-${w}.avif + .webp`);
    }
})().catch(e => { console.error(e.message); process.exit(1); });
