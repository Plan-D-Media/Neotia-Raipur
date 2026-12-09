/**
 * Round 22 (approved redesign) image pipeline.
 *
 * Takes each image the approved design uses, keeps the original in brand-assets/redesign/
 * (source only, not served), and writes the served set into frontend/public/img/redesign/:
 *   <name>.<ext>      fallback at the capped width (WebP source stays WebP; alpha kept)
 *   <name>.avif       AVIF twin at the same width
 *   <name>.webp       WebP twin at the same width
 *   <name>-<w>.avif   narrower AVIF + WebP pairs for phones and tablets
 *   <name>-<w>.webp
 * Nothing is upscaled: a width wider than the source is skipped, so srcset never lists a
 * variant that does not exist.
 *
 * Widths come from how each image is actually laid out (docs/DESIGN_SYSTEM.md section 7):
 * the hero photo is 488x424 CSS, the intro photos fill a ~520px column, so 2x of those is
 * the largest useful size. Everything is capped at 1400px as the brief requires.
 *
 * Safe to re-run: output is regenerated deterministically from the sources.
 *   node tools/round22/make-images.js            all pages
 *   node tools/round22/make-images.js gynaecology  one page
 */
const fs = require('fs');
const path = require('path');
const sharp = require(path.join(__dirname, '..', '..', 'node_modules', 'sharp'));

const ROOT = path.join(__dirname, '..', '..');
const SRC_ROOT = path.join(ROOT, 'import', 'redesign');
const KEEP = path.join(ROOT, 'brand-assets', 'redesign');
const OUT = path.join(ROOT, 'frontend', 'public', 'img', 'redesign');
const MAX = 1400;

// page -> images. `from` is the file inside import/redesign/<page>/assets/.
const IMAGES = [
    {
        page: 'gynaecology', name: 'gyn-hero',
        from: 'gynaecology/assets/38a82de996e28e683490c4d9946f5c5e.webp',
        widths: [1024, 768, 520, 376]      // hero photo: 488x424 CSS, so ~1024 covers 2x
    },
    {
        page: 'gynaecology', name: 'gyn-intro',
        from: 'gynaecology/assets/f6b121d63900263dee1bafc7a2d97d40.webp',
        widths: [1040, 768, 520, 376]      // intro photo fills a ~520px column
    },
    {
        page: 'maternity-and-obstetrics', name: 'mat-hero',
        from: 'maternity-and-obstetrics/assets/66c915b2c91d8334953fb9dd322f4887.webp',
        widths: [1024, 768, 520, 376]      // hero photo: 488x424 CSS, so ~1024 covers 2x
    },
    {
        page: 'maternity-and-obstetrics', name: 'mat-intro',
        from: 'maternity-and-obstetrics/assets/cdedd1bd80a602c5e28c3dda680e373a.webp',
        widths: [1040, 768, 520, 376]      // intro photo fills a ~520px column
    },
    {
        page: 'maternity-and-obstetrics', name: 'mat-painless',
        from: 'maternity-and-obstetrics/assets/d26a5f33342bd27ff4e25fc46d5082d5.webp',
        widths: [1040, 768, 520, 376]      // painless-delivery photo, same column as intro
    },
    {
        page: 'maternity-and-obstetrics', name: 'mat-service-icon',
        from: 'maternity-and-obstetrics/assets/72fc636f1cd789604100a575e5938c32.webp',
        widths: []                         // 32x32 CSS decorative icon: one size is enough
    },
    {
        page: 'paediatrics-and-neonatology', name: 'paed-hero',
        from: 'paediatrics-and-neonatology/assets/bae2168b0345589ab84c21b335a639c6.webp',
        widths: [1024, 768, 520, 376]      // hero photo: 488x424 CSS, so ~1024 covers 2x
    },
    {
        page: 'paediatrics-and-neonatology', name: 'paed-intro',
        from: 'paediatrics-and-neonatology/assets/932f95b2637b46e76e901543b486174e.webp',
        widths: [1040, 768, 520, 376]      // intro photo fills a ~520px column
    },
    {
        page: 'paediatrics-and-neonatology', name: 'paed-service-icon',
        from: 'paediatrics-and-neonatology/assets/72fc636f1cd789604100a575e5938c32.webp',
        widths: []                         // the same 32x32 icon this design uses on its cards
    },
    {
        page: 'about', name: 'about-building',
        from: 'about/assets/45f6141306af9bb8104f7aea93e19c9d.webp',
        widths: [1320, 992, 660, 400]      // hero building art, up to 660px CSS wide
    },
    {
        page: 'about', name: 'about-promise',
        from: 'about/assets/0d26aafe0adaa6e34d5ebfa5a1a61877.webp',
        widths: [1200, 900, 640, 420]      // promise band photo, full height of the band
    }
];

const only = process.argv[2];
const todo = only ? IMAGES.filter(i => i.page === only) : IMAGES;
if (only && !todo.length) {
    console.error('no images registered for page: ' + only);
    process.exit(1);
}

fs.mkdirSync(KEEP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

(async () => {
    const report = [];
    for (const img of todo) {
        const src = path.join(SRC_ROOT, img.from);
        if (!fs.existsSync(src)) { console.error('MISSING SOURCE: ' + img.from); process.exitCode = 1; continue; }

        // 1. keep the original beside the other brand sources
        const kept = path.join(KEEP, img.name + path.extname(img.from));
        fs.copyFileSync(src, kept);

        const meta = await sharp(src).metadata();
        const ext = (meta.format === 'png' || meta.hasAlpha) ? '.png' : '.webp';
        const baseW = Math.min(meta.width, MAX);

        const write = async (w, file, fmt) => {
            let p = sharp(src).resize({ width: w, withoutEnlargement: true });
            if (fmt === 'avif') p = p.avif({ quality: 58 });
            else if (fmt === 'webp') p = p.webp({ quality: 82 });
            else if (fmt === 'png') p = p.png({ compressionLevel: 9, palette: true });
            const info = await p.toFile(path.join(OUT, file));
            return { file, w: info.width, bytes: info.size };
        };

        const made = [];
        made.push(await write(baseW, img.name + ext, ext === '.png' ? 'png' : 'webp'));
        made.push(await write(baseW, img.name + '.avif', 'avif'));
        if (ext !== '.webp') made.push(await write(baseW, img.name + '.webp', 'webp'));
        for (const w of img.widths) {
            if (w >= meta.width) continue;                       // never upscale
            made.push(await write(w, `${img.name}-${w}.avif`, 'avif'));
            made.push(await write(w, `${img.name}-${w}.webp`, 'webp'));
        }
        report.push({ name: img.name, source: `${meta.width}x${meta.height} ${meta.format}`, intrinsic: `${baseW}px`, made });
    }

    for (const r of report) {
        console.log(`\n${r.name}  (source ${r.source} -> served at ${r.intrinsic})`);
        r.made.forEach(m => console.log(`   ${m.file.padEnd(26)} ${String(m.w).padStart(5)}px  ${(m.bytes / 1024).toFixed(1).padStart(7)} KB`));
    }
    const total = report.reduce((n, r) => n + r.made.reduce((a, m) => a + m.bytes, 0), 0);
    console.log(`\n${report.length} image(s), ${report.reduce((n, r) => n + r.made.length, 0)} files, ${(total / 1024).toFixed(1)} KB total`);
    console.log('originals kept in brand-assets/redesign/ (not served)');
})();
