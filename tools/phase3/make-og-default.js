/*
 * Build the site's default social-sharing image — Phase 3 (21 December 2026).
 *
 * Every page now emits og:image (audit finding H9). A page with no image of its own falls back
 * to this one, so there has to be one, at the size the networks actually crop to: 1200 x 630.
 *
 * It is a straight centre crop and resize of the client's own Woman Care hero photo
 * (frontend/public/img/hero_img/hero-woman-desktop.jpg, 1920 x 700). Nothing is invented, no
 * text is added, no other photo is introduced.
 *
 *     node tools/phase3/make-og-default.js
 *
 * Writes frontend/public/img/og-default.jpg and .webp. Re-running is harmless.
 */
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

const PUBLIC = path.join(__dirname, '..', '..', 'frontend', 'public');
const SOURCE = path.join(PUBLIC, 'img', 'hero_img', 'hero-woman-desktop.jpg');
const OUT_JPG = path.join(PUBLIC, 'img', 'og-default.jpg');
const OUT_WEBP = path.join(PUBLIC, 'img', 'og-default.webp');

const WIDTH = 1200;
const HEIGHT = 630;

async function main() {
    if (!fs.existsSync(SOURCE)) {
        console.error(`Source photo missing: ${SOURCE}`);
        process.exit(1);
    }
    const base = sharp(SOURCE).resize({
        width: WIDTH,
        height: HEIGHT,
        fit: 'cover',
        position: 'attention'   // keeps the subject, rather than the geometric centre
    });
    await base.clone().jpeg({ quality: 82, mozjpeg: true }).toFile(OUT_JPG);
    await base.clone().webp({ quality: 82 }).toFile(OUT_WEBP);

    for (const file of [OUT_JPG, OUT_WEBP]) {
        const meta = await sharp(file).metadata();
        console.log(`  ${path.relative(PUBLIC, file).replace(/\\/g, '/')}  ${meta.width}x${meta.height}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
    }
    console.log('Default sharing image written. Served at /img/og-default.jpg');
}

main().catch(err => { console.error(err); process.exit(1); });
