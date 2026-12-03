/*
 * Round 8: put the client's final department-page content (version 4) into the data.
 *
 *     node tools/round8/extract_docx.py   # first: document -> tools/round8/content/*.json
 *     node tools/round8/migrate.js        # then: content -> data/database.json + data/database.seed.json
 *
 * Run with the server stopped. Both data files are written, so the Vercel review link (which
 * loads the seed) matches the development site.
 *
 * What it does to each of the four speciality pages:
 *   - archives the Round 5 content, FAQs, SEO fields, tagline and every Hindi field into
 *     departments[].contentArchive.round5  (kept, never rendered)
 *   - replaces departments[].content with version 4, built from the client's document
 *   - replaces departments[].faqs with the document's FAQs (English only; the old Hindi is archived)
 *   - sets seoTitle / seoDescription / metaDescription to the document's meta values
 *   - sets heroImage where Round 8 supplies one (Maternity); the others keep the image they have
 *   - removes nameHi / taglineHi / taglineSupportHi / seoTitleHi / seoDescriptionHi and content.hi,
 *     so Hindi comes from the site's translation fallback (the document is English only)
 *
 * It also writes the shared contact + heritage blocks and the key-facts band to data.sharedBlocks.
 *
 * departments[].tagline is deliberately LEFT ALONE: it is the line the homepage speciality tabs and
 * /specialities show, and Round 8 does not touch those pages. The Round 5 value is archived too, so
 * the client can replace it later without losing it.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CONTENT = path.join(__dirname, 'content');
const DB = path.join(ROOT, 'data', 'database.json');
const SEED = path.join(ROOT, 'data', 'database.seed.json');

const SOURCE = 'brand-assets/Raipur_Department_Pages_Content.docx (client final, 2 Dec 2026)';
const IMPORTED_ON = '2026-12-03';
const SLUGS = ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology', 'ivf-and-reproductive-medicine'];

// Round 8 hero images. A page not listed here keeps the image it already has (the designer's
// photographs arrive later; departments[].heroImage is editable at /admin/services).
// Fertility care has no image of its own yet, so its slot is cleared and the hero shows the
// neutral brand-colour panel instead of a photograph that does not belong to the page.
const HERO_IMAGES = {
    'maternity-and-obstetrics': { heroImage: '/img/maternity-hero.jpg', heroImageWidth: 620, heroImageHeight: 538, heroImageAlt: 'Mother holding her newborn close' },
    'ivf-and-reproductive-medicine': { heroImage: '', heroImageAlt: '' }
};

// The "Any available … doctor" option in the booking band, per page.
const ANY_DOCTOR = {
    'maternity-and-obstetrics': 'Any available maternity doctor',
    'gynaecology': 'Any available gynaecology doctor',
    'paediatrics-and-neonatology': 'Any available paediatrics doctor',
    'ivf-and-reproductive-medicine': 'Any available doctor'
};

// Short labels for the three sections the document does not head itself.
const JUMP_EXTRA = { facility: 'Facility', faqs: 'FAQs', doctors: 'Doctors' };

const PCPNDT = 'Sex determination of the foetus is not done at this centre. It is prohibited under the PC&PNDT Act.';

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const page = slug => read(path.join(CONTENT, slug + '.json'));

/* content.cards: the document's cards, with the PC&PNDT sentence lifted out of the Foetal medicine
   card into card.note so it renders as the design's outlined note directly under that card's text. */
function buildCards(src) {
    return src.cards.map(card => {
        const blocks = card.blocks.filter(b => b.text !== PCPNDT);
        const out = { id: card.id || '', heading: card.heading, blocks };
        if (blocks.length !== card.blocks.length) out.note = PCPNDT;
        return out;
    });
}

/* The "On this page" row: the document's own section headings, then Facility / FAQs / Doctors. */
function buildJumpLinks(src, { hasFacility, hasFaqs, hasDoctors }) {
    const links = [];
    if (src.lookAfter && src.lookAfter.anchor) links.push({ href: '#' + src.lookAfter.anchor, label: src.lookAfter.heading });
    for (const card of src.cards) {
        if (card.id) links.push({ href: '#' + card.id, label: card.heading });
    }
    if (hasFacility) links.push({ href: '#facility', label: JUMP_EXTRA.facility });
    if (hasFaqs) links.push({ href: '#faqs', label: JUMP_EXTRA.faqs });
    if (hasDoctors) links.push({ href: '#doctors', label: JUMP_EXTRA.doctors });
    return links;
}

function buildContent(src, dept, doctorCount) {
    const cards = buildCards(src);
    const hasFaqs = src.faqs.length > 0;
    const hasDoctors = hasFaqs && doctorCount > 0; // the doctors column sits beside the FAQ accordion
    const jumpLinks = buildJumpLinks(src, { hasFacility: !!src.facility, hasFaqs, hasDoctors });
    return {
        version: 4,
        source: SOURCE,
        importedOn: IMPORTED_ON,
        h1: src.h1,
        heroLine: src.heroLine,
        buttons: src.buttons,
        intro: src.intro,
        lookAfter: src.lookAfter ? { heading: src.lookAfter.heading, anchor: src.lookAfter.anchor, items: src.lookAfter.items } : null,
        cards,
        facility: src.facility,
        alert: src.alert,
        // Fewer than 3 links is not worth a row (the Fertility page has none at all).
        jumpLinks: jumpLinks.length >= 3 ? jumpLinks : [],
        book: {
            // The document's own button text: "Book a consultation", and "Book a fertility consultation" on Fertility care
            heading: src.buttons[0] || 'Book a consultation',
            buttonLabel: src.buttons[0] || 'Book a consultation',
            anyDoctorLabel: ANY_DOCTOR[dept.slug] || 'Any available doctor'
        }
    };
}

/* Safe to run twice: once the page is on version 4 the Round 5 archive is already made, and
   re-archiving would store the Round 8 content under the Round 5 key. Keep the real archive. */
function archiveRound5(dept) {
    const existing = dept.contentArchive && typeof dept.contentArchive === 'object' ? dept.contentArchive : {};
    if (dept.content && dept.content.version === 4) {
        if (existing.round5) return existing;
        console.warn(`  [warn] ${dept.slug} is already version 4 but has no round5 archive — leaving the archive as it is`);
        return existing;
    }
    const keep = {
        round: 5,
        archivedOn: IMPORTED_ON,
        note: 'Round 5 content (the client\'s NBWCCC_Raipur_Department_Pages_EN_HI.docx draft, English + Hindi) and its [TBC] gaps. Superseded by the Round 8 document. Not rendered.',
        tagline: dept.tagline || '',
        taglineSupport: dept.taglineSupport || '',
        seoTitle: dept.seoTitle || '',
        seoDescription: dept.seoDescription || '',
        metaDescription: dept.metaDescription || '',
        nameHi: dept.nameHi || '',
        taglineHi: dept.taglineHi || '',
        taglineSupportHi: dept.taglineSupportHi || '',
        seoTitleHi: dept.seoTitleHi || '',
        seoDescriptionHi: dept.seoDescriptionHi || '',
        faqs: dept.faqs || [],
        content: dept.content || null
    };
    existing.round5 = keep;
    return existing;
}

function applyTo(data, label) {
    const changed = [];
    for (const slug of SLUGS) {
        const dept = (data.departments || []).find(d => d.slug === slug);
        if (!dept) { console.warn(`  [${label}] no department ${slug} — skipped`); continue; }
        const src = page(slug);
        const doctorCount = (data.doctors || []).filter(
            d => d.status !== 'draft' && Array.isArray(d.departments) && d.departments.includes(slug)
        ).length;

        dept.contentArchive = archiveRound5(dept);
        dept.content = buildContent(src, dept, doctorCount);
        dept.faqs = src.faqs.map(f => ({ question: f.question, answer: f.answer }));
        dept.seoTitle = src.metaTitle;
        dept.seoDescription = src.metaDescription;
        dept.metaDescription = src.metaDescription;
        // The document is English only: the Round 5 Hindi is archived and the site's fallback takes over.
        for (const k of ['nameHi', 'taglineHi', 'taglineSupportHi', 'seoTitleHi', 'seoDescriptionHi']) delete dept[k];
        Object.assign(dept, HERO_IMAGES[slug] || {});
        changed.push(`${slug}: ${dept.content.cards.length} cards, ${dept.faqs.length} FAQs, ${dept.content.jumpLinks.length} jump links, ${doctorCount} doctors`);
    }

    const shared = read(path.join(CONTENT, 'shared.json'));
    data.sharedBlocks = {
        source: SOURCE + ' — "Shared blocks"',
        importedOn: IMPORTED_ON,
        // Only the two facts the client has confirmed. "100 beds" and "75% women staff" are in the
        // design but unverified: they stay off the page and sit in reports/tbc-register.md.
        keyFacts: [
            { title: 'NICU in the same building', note: 'Newborn intensive care' },
            { title: 'Since 2002', note: 'Neotia Bhagirathi, Kolkata' }
        ],
        contact: { heading: 'Contact', items: shared.contact.items },
        heritage: { heading: 'Our heritage', paras: shared.heritage.paras }
    };

    console.log(`  [${label}]`);
    changed.forEach(line => console.log('    ' + line));
    console.log(`    sharedBlocks: ${data.sharedBlocks.contact.items.length} contact lines, ${data.sharedBlocks.heritage.paras.length} heritage paragraph(s), ${data.sharedBlocks.keyFacts.length} key facts`);
}

function main() {
    for (const f of [DB, SEED]) {
        if (!fs.existsSync(f)) { console.error(`Missing ${f}`); process.exitCode = 1; return; }
    }
    for (const slug of SLUGS) {
        const f = path.join(CONTENT, slug + '.json');
        if (!fs.existsSync(f)) { console.error(`Missing ${f} — run tools/round8/extract_docx.py first`); process.exitCode = 1; return; }
    }
    console.log('Round 8 content migration');
    for (const [file, label] of [[DB, 'data/database.json'], [SEED, 'data/database.seed.json']]) {
        const data = read(file);
        applyTo(data, label);
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    }
    console.log('Done. Restart the server to see the pages.');
}

main();
