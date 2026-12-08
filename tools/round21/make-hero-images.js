/**
 * Round 21: homepage hero images (developer's instruction, 7 Dec 2026).
 *
 * The four files in frontend/public/img/hero_img/ are SVG wrappers around one
 * base64-embedded bitmap each (1.4-11.8 MB — far too heavy to serve in a hero).
 * This script extracts each bitmap and writes properly sized AVIF + WebP + JPEG
 * sets next to them, which the hero then serves (the largest width keeps the
 * plain name, smaller widths get a -<width> suffix):
 *   Woman Care Desktop.svg -> hero-woman-desktop[-1280].avif/.webp/.jpg (1920w + 1280w)
 *   Child Care Desktop.svg -> hero-child-desktop[-1280].avif/.webp/.jpg (1920w + 1280w)
 *   Woman Care Mobile.svg  -> hero-woman-mobile[-720].avif/.webp/.jpg  (1080w + 720w, 4:5)
 *   Child Care Mobile.svg  -> hero-child-mobile[-720].avif/.webp/.jpg  (1080w + 720w, 4:5)
 * The SVG originals stay untouched as the source assets.
 *
 * Usage: node tools/round21/make-hero-images.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const DIR = path.join(__dirname, '..', '..', 'frontend', 'public', 'img', 'hero_img');
const JOBS = [
    { src: 'Woman Care Desktop.svg', out: 'hero-woman-desktop', widths: [1920, 1280] },
    { src: 'Child Care Desktop.svg', out: 'hero-child-desktop', widths: [1920, 1280] },
    { src: 'Woman Care Mobile.svg', out: 'hero-woman-mobile', widths: [1080, 720] },
    { src: 'Child Care Mobile.svg', out: 'hero-child-mobile', widths: [1080, 720] }
];

(async () => {
    for (const job of JOBS) {
        const svg = fs.readFileSync(path.join(DIR, job.src), 'utf8');
        // the export writes a non-standard "data:img/png" mime, so accept image/ and img/
        const m = svg.match(/data:(?:image|img)\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)["']/);
        if (!m) { console.error(job.src + ': no embedded base64 bitmap found'); process.exitCode = 1; continue; }
        const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
        for (const width of job.widths) {
            const name = width === Math.max(...job.widths) ? job.out : job.out + '-' + width;
            const img = sharp(buf, { failOn: 'none' }).resize({ width, withoutEnlargement: true });
            const avifPath = path.join(DIR, name + '.avif');
            const webpPath = path.join(DIR, name + '.webp');
            const jpgPath = path.join(DIR, name + '.jpg');
            await img.clone().avif({ quality: 55 }).toFile(avifPath);
            await img.clone().webp({ quality: 78 }).toFile(webpPath);
            await img.clone().flatten({ background: '#ffffff' }).jpeg({ quality: 80, progressive: true, mozjpeg: true }).toFile(jpgPath);
            const meta = await sharp(webpPath).metadata();
            console.log(`${job.src} -> ${name} ${meta.width}x${meta.height}: avif ${Math.round(fs.statSync(avifPath).size / 1024)} KiB, webp ${Math.round(fs.statSync(webpPath).size / 1024)} KiB, jpg ${Math.round(fs.statSync(jpgPath).size / 1024)} KiB`);
        }
    }
})();
