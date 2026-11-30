/*
 * Round 3 data migration. Idempotent. Run with the server STOPPED:
 *   node tools/round3/migrate.js          -> data/database.seed.json and data/database.json
 *   node tools/round3/migrate.js --seed-only
 * 1. departments[].content for the 7 pages whose original copy was recovered (tools/round3/content/<slug>.json,
 *    produced by tools/round3/extract_content.py from the pre-Round-2 views in git).
 * 2. homeSlides[] for the homepage care slider (image, heading, text, ctaText, ctaLink, imageSide).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const files = [path.join(ROOT, 'data', 'database.seed.json')];
if (!process.argv.includes('--seed-only')) files.push(path.join(ROOT, 'data', 'database.json'));
const CONTENT_DIR = path.join(__dirname, 'content');
const SLUGS = ['obstetrics-gynaecology', 'foetal-medicine', 'paediatrics', 'neonatal-intensive-care', 'paediatric-surgery', 'vaccination', 'diagnostics'];

const HOME_SLIDES = [
    {
        id: 'mother-care',
        label: 'Mother Care',
        image: '/upload/fileManager/banner/foetal-medicine-ban.png',
        imageAlt: 'A doctor reassuring a pregnant woman during a consultation',
        imageSide: 'right',
        heading: 'Care for Mothers, at Every Stage',
        text: 'Support through pregnancy, childbirth and beyond.',
        ctaText: 'Explore Woman Care',
        ctaLink: '/obstetrics-gynaecology'
    },
    {
        id: 'child-care',
        label: 'Child Care',
        image: '/img/home-slide-child-care.jpg',
        imageAlt: 'A father and his son with a paediatrician during a consultation',
        imageSide: 'left',
        heading: 'Caring for Your Child’s Health',
        text: 'Care for newborns, children and teenagers.',
        ctaText: 'Explore Child Care',
        ctaLink: '/paediatrics'
    }
];

for (const file of files) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    let n = 0;
    for (const slug of SLUGS) {
        const dept = db.departments.find(d => d.slug === slug);
        const src = path.join(CONTENT_DIR, slug + '.json');
        if (!dept || !fs.existsSync(src)) { console.warn('skip', slug); continue; }
        const c = JSON.parse(fs.readFileSync(src, 'utf8'));
        dept.content = {
            source: 'Original page copy restored in Round 3 from the pre-Round-2 view (git HEAD), with the round-1 wording. Edit with care: the client asked for this text word for word.',
            lead: c.lead,
            sideImage: c.sideImage,
            sections: c.sections,
            mediaHeading: c.mediaHeading,
            media: c.media
        };
        n++;
    }
    db.homeSlides = HOME_SLIDES;
    fs.writeFileSync(file, JSON.stringify(db, null, 2), 'utf8');
    console.log(path.relative(ROOT, file) + ': content on ' + n + ' departments, ' + HOME_SLIDES.length + ' home slides');
}
