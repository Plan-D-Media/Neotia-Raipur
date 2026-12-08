/**
 * Round 21 fix (campaign carousel): AVIF + WebP twins for the two campaign images,
 * written next to the originals so webpFor()/avifFor() in backend/server.js pick
 * them up. Safe to re-run: output is regenerated deterministically from the sources.
 *   node tools/round21/make-campaign-images.js
 */
const path = require('path');
const sharp = require(path.join(__dirname, '..', '..', 'node_modules', 'sharp'));

const PUB = path.join(__dirname, '..', '..', 'frontend', 'public');
const SOURCES = [
    'img/home-slide-child-care.jpg',                    // Child Care (cover photo, 1920x1080)
    'upload/fileManager/banner/foetal-medicine-ban.png' // Mother Care (transparent cut-out, 446x440)
];

(async () => {
    for (const rel of SOURCES) {
        const src = path.join(PUB, rel);
        const base = src.replace(/\.(png|jpe?g)$/i, '');
        const img = sharp(src);
        const meta = await img.metadata();
        await img.clone().webp({ quality: 78 }).toFile(base + '.webp');
        await img.clone().avif({ quality: 55 }).toFile(base + '.avif');
        console.log(`${rel} (${meta.width}x${meta.height}) -> .webp + .avif`);
    }
})().catch(e => { console.error(e.message); process.exit(1); });
