/**
 * Award card images (homepage Awards section, /admin/awards).
 *
 * build(srcPath, outDir, urlDir, slug): writes <slug>-400 and <slug>-800 (never wider than
 * the source) as AVIF, WebP and JPEG (the fallback), and returns the fields stored on the
 * award: { image: '<urlDir>/<slug>-<largest>.jpg', imageWidth, imageHeight } (the largest
 * JPEG's real size, for the img width/height attributes). Used by
 * tools/round21/sync-award-images.js and by the admin upload in backend/server.js.
 *
 * sources(image, publicDir): the srcsets for a stored image, listing only files that exist,
 * so a hand-entered single image still renders (as a plain <img>).
 *
 * sharp is required lazily, so normal page routes never load it.
 */
const fs = require('fs');
const path = require('path');

const WIDTHS = [400, 800];

async function build(srcPath, outDir, urlDir, slug) {
    const sharp = require('sharp');
    fs.mkdirSync(outDir, { recursive: true });
    const meta = await sharp(srcPath, { failOn: 'none' }).metadata();
    const srcW = meta.width || WIDTHS[0];
    const widths = [...new Set(WIDTHS.map(w => Math.min(w, srcW)))]; // never upscale
    let largest = null;
    for (const w of widths) {
        // rotate(): honour EXIF orientation; flatten: JPEG has no alpha (light neutral, as the card frame)
        const base = sharp(srcPath, { failOn: 'none' }).rotate().resize({ width: w }).flatten({ background: '#f5f5f5' });
        const file = path.join(outDir, `${slug}-${w}`);
        await base.clone().avif({ quality: 55 }).toFile(file + '.avif');
        await base.clone().webp({ quality: 80 }).toFile(file + '.webp');
        const info = await base.clone().jpeg({ quality: 82, mozjpeg: true }).toFile(file + '.jpg');
        largest = { image: `${urlDir}/${slug}-${w}.jpg`, imageWidth: info.width, imageHeight: info.height };
    }
    return largest;
}

const cache = new Map();
function sources(image, publicDir) {
    if (!image) return { avif: '', webp: '', jpg: '' };
    if (cache.has(image)) return cache.get(image);
    const m = image.match(/^(.*)-(\d+)\.jpg$/i);
    const out = { avif: '', webp: '', jpg: '' };
    if (m) {
        for (const fmt of ['avif', 'webp', 'jpg']) {
            out[fmt] = WIDTHS.concat(Number(m[2]))
                .filter((w, i, a) => a.indexOf(w) === i && w <= Number(m[2]))
                .sort((a, b) => a - b)
                .map(w => `${m[1]}-${w}.${fmt}`)
                .filter(u => fs.existsSync(path.join(publicDir, u.replace(/^\//, ''))))
                .map(u => `${u} ${u.match(/-(\d+)\.[a-z]+$/)[1]}w`)
                .join(', ');
        }
    }
    cache.set(image, out);
    return out;
}

module.exports = { build, sources, WIDTHS };
