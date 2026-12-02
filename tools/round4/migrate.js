/*
 * Round 4 data migration (client meeting 25 Nov 2026). Run with the server stopped:
 *
 *     node tools/round4/build_content.py   (first: python tools/round4/build_content.py)
 *     node tools/round4/migrate.js
 *
 * Applies the same changes to data/database.json and data/database.seed.json:
 *   1. four speciality pages (Paediatric, Gynaecology, Maternity and Obstetrics, IVF and Reproductive Medicine) with
 *      the Guwahati-sourced content (tools/round4/content/<slug>.json), the existing hero images and taglines
 *   2. every other department set to draft (nothing deleted)
 *   3. doctors[].departments (a doctor can belong to several pages); doctors that fit none of the four -> draft
 *   4. homepage care slider CTAs, search synonyms for the four pages
 * Writes the doctor mapping to tools/round4/doctor-mapping.json for reports/round-4-progress.md. Idempotent.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = ['data/database.json', 'data/database.seed.json'].map(f => path.join(ROOT, f));
const CONTENT_DIR = path.join(__dirname, 'content');
const SLUGS = ['paediatric', 'gynaecology', 'maternity-and-obstetric', 'ivf-and-reproductive-medicine'];

// hero image, tagline and menu icon come from the existing departments (client approved the heroes)
const SOURCES = {
    'paediatric': { hero: 'paediatrics', tagline: 'paediatrics', menuIcon: '/upload/fileManager/icon/medicine.png' },
    'gynaecology': { hero: 'obstetrics-gynaecology', tagline: 'obstetrics-gynaecology', menuIcon: '/img/gyno.png' },
    'maternity-and-obstetric': { hero: 'foetal-medicine', tagline: 'maternity-birthing', menuIcon: '/img/foetal.png' },
    'ivf-and-reproductive-medicine': { hero: 'fertility-ivf', tagline: 'fertility-ivf', menuIcon: '/img/IVF.png' }
};

function mapDoctor(d) {
    const s = String(d.speciality || '').toLowerCase();
    if (/ivf|fertility|reproductive/.test(s)) return ['ivf-and-reproductive-medicine'];
    if (/obstet|gynae|gynec|maternal/.test(s)) return ['gynaecology', 'maternity-and-obstetric'];
    if (/paediatric|pediatric|neonat|newborn|child|picu/.test(s)) return ['paediatric'];
    return [];
}

function migrate(file) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const bySlug = s => db.departments.find(d => d.slug === s);
    let nextId = Math.max(...db.departments.map(d => d.id || 0)) + 1;

    // 1. the four pages
    for (const slug of SLUGS) {
        const c = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, slug + '.json'), 'utf8'));
        const src = SOURCES[slug];
        const heroDept = bySlug(src.hero) || {}, tagDept = bySlug(src.tagline) || {};
        let dept = bySlug(slug);
        if (!dept) { dept = { id: nextId++, slug }; db.departments.push(dept); }
        Object.assign(dept, {
            name: c.name, group: c.group, order: c.order, status: 'published',
            menuIcon: src.menuIcon, icon: src.menuIcon,
            tagline: tagDept.tagline || '',
            heroImage: heroDept.heroImage || '', heroImageSide: 'right',
            heroImageWidth: heroDept.heroImageWidth || 420, heroImageHeight: heroDept.heroImageHeight || 480,
            seoTitle: c.seoTitle, seoDescription: c.seoDescription, metaDescription: c.seoDescription,
            faqs: c.faqs, testimonials: dept.testimonials || [],
            content: c.content,
            layoutVariant: dept.layoutVariant || '',          // '' = automatic by word count (reports/speciality-layouts.md)
            round4: { sourceUrl: 'https://guwahati.neotiahospital.com/' + slug, importedOn: '2026-11-27' }
        });
    }
    // 2. everything else hidden (data kept)
    for (const d of db.departments) if (!SLUGS.includes(d.slug) && d.status !== 'draft') { d.status = 'draft'; d.hiddenOn = '2026-11-27'; d.hiddenReason = 'Round 4: four speciality pages only'; }

    // 3. doctors
    const mapping = { assigned: [], hidden: [] };
    for (const doc of db.doctors) {
        const deps = mapDoctor(doc);
        doc.departments = deps;
        if (deps.length) {
            if (doc.status === 'draft' && doc.hiddenReason === 'Round 4: speciality fits none of the four pages') { delete doc.status; delete doc.hiddenReason; }
            mapping.assigned.push({ slug: doc.slug, name: doc.name, speciality: doc.speciality, departments: deps });
        } else {
            doc.status = 'draft'; doc.hiddenReason = 'Round 4: speciality fits none of the four pages';
            mapping.hidden.push({ slug: doc.slug, name: doc.name, speciality: doc.speciality });
        }
    }

    // 4. homepage care slider
    for (const s of db.homeSlides || []) {
        if (s.ctaLink === '/obstetrics-gynaecology') s.ctaLink = '/maternity-and-obstetric';
        if (s.ctaLink === '/paediatrics') s.ctaLink = '/paediatric';
    }
    fs.writeFileSync(file, JSON.stringify(db, null, 2), 'utf8');
    return { mapping, ids: Object.fromEntries(SLUGS.map(s => [s, bySlug(s).id])) };
}

// 5. search synonyms: the four pages take over every old term (lay terms, Hinglish, Hindi), split as agreed
function migrateSynonyms() {
    const file = path.join(ROOT, 'data', 'search-synonyms.json');
    const syn = JSON.parse(fs.readFileSync(file, 'utf8'));
    const S = syn.specialities, A = syn.aliases || {};
    const uniq = arr => [...new Set(arr.filter(Boolean))];
    const maternityWord = /pregnan|deliver|c-section|c section|caesar|cesar|labou?r|antenatal|prenatal|birth|garbh|prasav|prasuti|गर्भ|प्रसव|प्रसूति|डिलीवरी|मातृत्व|maternity|postnatal|obstetric|lactat|breast ?feed|feeding|stanpan|स्तनपान|दूध|foetal|fetal|unborn|anomaly scan|nt scan|pregnancy scan|bhrun|भ्रूण|गर्भस्थ/i;
    const og = S['obstetrics-gynaecology'] || [], wh = S['womens-health'] || [];
    const toMaternity = og.filter(t => maternityWord.test(t));
    const gynae = og.filter(t => !maternityWord.test(t));
    S['gynaecology'] = uniq([...gynae, ...wh, 'gynaecology', 'gynecology', 'gynaecologist', 'gynecologist', 'gynae', 'gyno', 'gyne', 'gaini', 'lady doctor', 'women doctor', 'pcos', 'pcod', 'periods', 'irregular periods', 'pap smear', 'menopause', 'laparoscopy', 'hysteroscopy', 'endometriosis', 'ovarian cyst', 'fibroids', 'white discharge', 'contraception', 'family planning', 'ultrasound', 'usg', 'sonography', 'scan', 'gynaecological ultrasound', 'स्त्री रोग', 'महिला डॉक्टर', 'माहवारी', 'मासिक धर्म', 'रजोनिवृत्ति']);
    S['maternity-and-obstetric'] = uniq([...toMaternity, ...(S['maternity-birthing'] || []), ...(S['foetal-medicine'] || []), ...(S['lactation-support'] || []), 'maternity', 'obstetrics', 'obstetric', 'obstetrician', 'pregnancy', 'pregnancy care', 'delivery', 'normal delivery', 'painless delivery', 'c-section', 'caesarean', 'cesarean', 'labour', 'antenatal', 'postnatal', 'lactation', 'breastfeeding', 'foetal medicine', 'fetal medicine', 'high risk pregnancy', 'obstetric scan', 'ultrasound in pregnancy', 'ultrasound', 'usg', 'sonography', 'scan', 'pregnancy scan', 'anomaly scan', 'nt scan', 'गर्भावस्था', 'प्रसव', 'प्रसूति', 'डिलीवरी', 'मातृत्व', 'स्तनपान']);
    S['ivf-and-reproductive-medicine'] = uniq([...(S['fertility-ivf'] || []), 'ivf', 'in vitro fertilisation', 'reproductive medicine', 'fertility', 'infertility', 'test tube baby', 'iui', 'icsi', 'not conceiving', 'fertility specialist', 'बांझपन', 'आईवीएफ', 'निःसंतानता', 'टेस्ट ट्यूब बेबी']);
    S['paediatric'] = uniq([...(S['paediatrics'] || []), ...(S['neonatal-intensive-care'] || []), ...(S['paediatric-intensive-care'] || []), ...(S['paediatric-surgery'] || []), ...(S['vaccination'] || []), 'paediatric', 'paediatrics', 'pediatric', 'pediatrics', 'paediatrician', 'pediatrician', 'child doctor', 'child specialist', 'nicu', 'picu', 'newborn', 'neonatal', 'neonatology', 'vaccination', 'immunisation', 'tika', 'teeka', 'paediatric surgery', 'child surgery', 'paediatric orthopaedics', 'paediatric neurology', 'paediatric ent', 'paediatric rheumatology', 'pulmonology', 'asthma', 'allergy', 'physiotherapy', 'low birth weight', 'premature baby', 'बच्चों का डॉक्टर', 'बाल रोग', 'नवजात', 'टीकाकरण', 'टीका', 'शिशु']);
    A['gynaecology'] = uniq(['Gynaecology', 'Gynecology', 'Gynae', 'Gyn', 'OBG', 'OB-GYN', 'OBGYN', 'O&G', 'Obstetrics & Gynaecology', 'Obstetrics and Gynaecology', 'Gynaecology and Obstetrics', "Women's Health", 'Gynae-Onco']);
    A['maternity-and-obstetric'] = uniq(['Maternity', 'Obstetrics', 'Obstetric', 'Maternity & Obstetrics', 'Obstetrics & Gynaecology', 'Obstetrics and Gynaecology', 'OBG', 'OB-GYN', 'Obs & Gynae', 'Foetal Medicine', 'Fetal Medicine', 'Lactation', 'Birthing']);
    A['ivf-and-reproductive-medicine'] = uniq(['IVF', 'Reproductive Medicine', 'Fertility', 'Infertility', 'IUI', 'ICSI', 'ART']);
    A['paediatric'] = uniq(['Paediatric', 'Paediatrics', 'Pediatric', 'Pediatrics', 'Paeds', 'Peds', 'Paediatrician', 'Pediatrician', 'Child specialist', 'NICU', 'PICU', 'Neonatology', 'Neonatal ICU', 'SCBU', 'Vaccination', 'Immunisation', 'Immunization']);
    S['gynaecology'] = uniq([...S['gynaecology'], 'well woman clinic', 'well-woman clinic']);
    S['maternity-and-obstetric'] = uniq([...S['maternity-and-obstetric'], 'labour room', 'antenatal clinic', 'birthing centre']);
    S['ivf-and-reproductive-medicine'] = uniq([...S['ivf-and-reproductive-medicine'], 'fertility clinic', 'ivf clinic']);
    S['paediatric'] = uniq([...S['paediatric'], 'child care', 'newborn icu', 'paediatric surgeon', 'vaccines']);
    syn.aliases = A;
    syn._round4 = 'Round 4: the four speciality pages (paediatric, gynaecology, maternity-and-obstetric, ivf-and-reproductive-medicine) took over the old terms; the old keys are kept for reference and are not indexed while those departments are draft. Diagnostics and emergency terms moved to the Contact page aliases in lib/search/index.js.';
    fs.writeFileSync(file, JSON.stringify(syn, null, 2) + '\n', 'utf8');
}

let report = null;
for (const f of FILES) {
    if (!fs.existsSync(f)) { console.log('skip (missing)', f); continue; }
    const r = migrate(f);
    if (!report) report = r;
    console.log('migrated', path.relative(ROOT, f), 'ids', JSON.stringify(r.ids), 'doctors assigned', r.mapping.assigned.length, 'hidden', r.mapping.hidden.length);
}
migrateSynonyms();
fs.writeFileSync(path.join(__dirname, 'doctor-mapping.json'), JSON.stringify(report, null, 1), 'utf8');
console.log('synonyms updated; mapping written to tools/round4/doctor-mapping.json');
