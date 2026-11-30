/*
 * Round 5 data migration: the client's own Raipur draft pages replace the interim Guwahati content.
 * Run with the server stopped, after `python tools/round5/extract_docx.py`:
 *
 *     node tools/round5/migrate.js
 *
 * Applies the same changes to data/database.json and data/database.seed.json (nothing is deleted):
 *   1. names + slugs: Paediatrics & Neonatology /paediatrics-and-neonatology (was /paediatric), Gynaecology /gynaecology,
 *      Maternity & Obstetrics /maternity-and-obstetrics (was /maternity-and-obstetric), IVF & Reproductive Medicine
 *      /ivf-and-reproductive-medicine
 *   2. Round-4 content, FAQs, tagline and SEO fields -> departments[].contentArchive (kept, not rendered)
 *   3. departments[].content version 3 from tools/round5/content/<slug>.json: English + Hindi side by side
 *      (content.hi), departments[].faqs with faqs[].hi, tagline = hero line, taglineSupport = supporting line,
 *      SEO title / description from the document ([TBC] fragments removed from the production values; the
 *      drafts stay in seoDescriptionDraft)
 *   4. doctors[].departments and homeSlides[] CTAs re-pointed to the new slugs
 *   5. siteInfo: hospital phone 0771 6515000 (appointment number, never "Emergency"), address
 *   6. data/search-synonyms.json: the four keys renamed, the document's terms added
 * Idempotent: a second run changes nothing.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = ['data/database.json', 'data/database.seed.json'].map(f => path.join(ROOT, f));
const CONTENT_DIR = path.join(__dirname, 'content');
const TODAY = '2026-11-27';
const SOURCE = 'brand-assets/NBWCCC_Raipur_Department_Pages_EN_HI.docx (client draft, Part 1 English / Part 2 Hindi)';

// old slug -> new slug (both the 13 Round-1..3 slugs and the two Round-4 slugs are redirected in server.js)
const RENAME = { 'paediatric': 'paediatrics-and-neonatology', 'maternity-and-obstetric': 'maternity-and-obstetrics' };
const SLUGS = ['paediatrics-and-neonatology', 'gynaecology', 'maternity-and-obstetrics', 'ivf-and-reproductive-medicine'];
const PHONE = '0771 6515000';
const ADDRESS = 'Neotia Bhagirathi Woman and Child Care Centre, Mandi Gate, Devendra Nagar, Raipur';

const renameSlug = s => RENAME[s] || s;

function migrate(file) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const bySlug = s => db.departments.find(d => d.slug === s);

    // 1-3. the four pages
    for (const slug of SLUGS) {
        const c = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, slug + '.json'), 'utf8'));
        const oldSlug = Object.keys(RENAME).find(k => RENAME[k] === slug);
        const dept = bySlug(slug) || (oldSlug && bySlug(oldSlug));
        if (!dept) throw new Error('department missing: ' + slug);
        if (!dept.contentArchive) {
            dept.contentArchive = {
                round: 4, archivedOn: TODAY, note: 'Interim content from the Guwahati pages (Round 4); superseded by the client\'s Raipur draft (Round 5). Not rendered.',
                slug: dept.slug, name: dept.name, tagline: dept.tagline || '', seoTitle: dept.seoTitle || '', seoDescription: dept.seoDescription || '',
                metaDescription: dept.metaDescription || '', faqs: dept.faqs || [], content: dept.content || null, round4: dept.round4 || null
            };
        }
        const hiSections = c.hi.sections;
        Object.assign(dept, {
            slug, name: c.name, group: c.group, order: c.order, status: 'published',
            nameHi: c.hi.name,
            tagline: c.hero.line, taglineSupport: c.hero.support,
            taglineHi: c.hi.hero.line, taglineSupportHi: c.hi.hero.support,
            seoTitle: c.seoTitle, seoDescription: c.seoDescription, metaDescription: c.seoDescription,
            seoDescriptionDraft: c.seoDescriptionDraft,
            seoTitleHi: c.hi.seoTitle, seoDescriptionHi: c.hi.seoDescription, seoDescriptionDraftHi: c.hi.seoDescriptionDraft,
            faqs: c.faqs.map((f, i) => ({ question: f.question, answer: f.answer, hi: c.hi.faqs[i] ? { question: c.hi.faqs[i].question, answer: c.hi.faqs[i].answer } : null })),
            content: {
                version: 3, source: SOURCE, importedOn: TODAY, draft: true,
                hero: c.hero, sections: c.sections,
                hi: { name: c.hi.name, title: c.hi.title, hero: c.hi.hero, sections: hiSections }
            },
            round5: { source: SOURCE, importedOn: TODAY, wordCount: c.wordCount, pairing: c.pairing }
        });
        delete dept.round4;
    }

    // 4. doctors + homepage care slider
    for (const doc of db.doctors) if (Array.isArray(doc.departments)) doc.departments = [...new Set(doc.departments.map(renameSlug))];
    for (const s of db.homeSlides || []) {
        const m = String(s.ctaLink || '').match(/^\/([a-z0-9-]+)$/);
        if (m && RENAME[m[1]]) s.ctaLink = '/' + RENAME[m[1]];
    }

    // 5. contact details from the document (emergency number still [TBC]: emergencyNumbers stay blank)
    db.siteInfo.appointmentNumber = PHONE;
    db.siteInfo.appointmentNumberDisplay = PHONE;
    db.siteInfo.address = ADDRESS;
    db.siteInfo.addressNote = 'Pin code to be confirmed by the client (Round 5)';

    fs.writeFileSync(file, JSON.stringify(db, null, 2), 'utf8');
    return Object.fromEntries(SLUGS.map(s => [s, bySlug(s).id]));
}

// 6. search synonyms
function migrateSynonyms() {
    const file = path.join(ROOT, 'data', 'search-synonyms.json');
    const syn = JSON.parse(fs.readFileSync(file, 'utf8'));
    const uniq = arr => [...new Set(arr.filter(Boolean))];
    for (const key of ['specialities', 'aliases']) {
        const map = syn[key] || {};
        for (const [oldSlug, newSlug] of Object.entries(RENAME)) {
            if (map[oldSlug] && !map[newSlug]) { map[newSlug] = map[oldSlug]; delete map[oldSlug]; }
            else if (map[oldSlug] && map[newSlug]) { map[newSlug] = uniq([...map[newSlug], ...map[oldSlug]]); delete map[oldSlug]; }
        }
        syn[key] = map;
    }
    const S = syn.specialities, A = syn.aliases;
    S['paediatrics-and-neonatology'] = uniq([...(S['paediatrics-and-neonatology'] || []), 'paediatrics and neonatology', 'paediatrics & neonatology', 'neonatal care', 'newborn specialist', 'child specialist raipur', 'kangaroo mother care', 'phototherapy', 'newborn screening', 'growth check', 'developmental check', 'शिशु रोग', 'नवजात रोग', 'शिशु रोग विशेषज्ञ', 'नवजात विशेषज्ञ']);
    S['maternity-and-obstetrics'] = uniq([...(S['maternity-and-obstetrics'] || []), 'khushkhabri', 'khush khabri', 'khushkhabar', 'khush khabar', 'ख़ुशख़बरी', 'खुशखबरी', 'good news', 'maternity hospital', 'pregnancy care', 'epidural', 'birth companion', 'postnatal check', 'गर्भावस्था देखभाल', 'प्रसूति एवं गर्भावस्था', 'मैटर्निटी']);
    S['gynaecology'] = uniq([...(S['gynaecology'] || []), 'white discharge', 'adolescent gynaecology', 'hpv vaccination', 'pelvic floor', 'urinary leakage', 'स्त्री रोग', 'स्त्री रोग विशेषज्ञ', 'पीरियड्स', 'मेनोपॉज़']);
    S['ivf-and-reproductive-medicine'] = uniq([...(S['ivf-and-reproductive-medicine'] || []), 'ovulation induction', 'ovulation tracking', 'semen analysis', 'embryo freezing', 'fertility evaluation', 'प्रजनन चिकित्सा', 'फ़र्टिलिटी', 'आईवीएफ']);
    A['paediatrics-and-neonatology'] = uniq([...(A['paediatrics-and-neonatology'] || []), 'Paediatrics & Neonatology', 'Paediatrics and Neonatology', 'Neonatology', 'Neonatal care', 'Newborn care', 'Child specialist']);
    A['maternity-and-obstetrics'] = uniq([...(A['maternity-and-obstetrics'] || []), 'Maternity & Obstetrics', 'Maternity and Obstetrics', 'Pregnancy care', 'Maternity hospital']);
    A['ivf-and-reproductive-medicine'] = uniq([...(A['ivf-and-reproductive-medicine'] || []), 'IVF & Reproductive Medicine', 'IVF and Reproductive Medicine', 'Fertility treatment']);
    syn._round5 = 'Round 5: paediatric -> paediatrics-and-neonatology and maternity-and-obstetric -> maternity-and-obstetrics (names Paediatrics & Neonatology, Maternity & Obstetrics); terms from the client\'s Raipur pages added (neonatology, khushkhabri, …).';
    fs.writeFileSync(file, JSON.stringify(syn, null, 2) + '\n', 'utf8');
}

for (const f of FILES) {
    if (!fs.existsSync(f)) { console.log('skip (missing)', f); continue; }
    const ids = migrate(f);
    console.log('migrated', path.relative(ROOT, f), JSON.stringify(ids));
}
migrateSynonyms();
console.log('synonyms updated');
