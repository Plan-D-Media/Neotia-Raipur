/**
 * Round 19: the IVF & Reproductive Medicine page body gets the Guwahati IVF page's
 * content (client-approved, Pratik), with "Guwahati" -> "Raipur" and the hospital
 * name in the Raipur site's own wording ("Woman", not "Women"). Everything else on
 * the page — H1, hero booking card, buttons, booking band, doctors, contact band,
 * siteInfo — stays exactly as it is. Source extract: import/round19/guwahati-ivf-extracted.md.
 *
 * Usage: node tools/round19/sync-content.js   (server stopped)
 * - Idempotent: running it twice changes nothing the second time.
 * - data/database.json is backed up to data/database.backup-round19-<date>.json first.
 * - The replaced copy is archived in departments[].contentArchive.round19prev so it
 *   can be restored (it is also listed word for word in reports/round-19.md).
 * - siteInfo is never touched (tests/test_round19.js proves it byte-for-byte).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const MARK = 'guwahati.neotiahospital.com/ivf-and-reproductive-medicine (client-approved, Round 19)';
const SLUG = 'ivf-and-reproductive-medicine';

const p = text => ({ type: 'para', text });
const li = text => ({ type: 'list', text });
const sub = text => ({ type: 'sub', text });

// The Guwahati body copy after the approved swaps (Guwahati -> Raipur; the hospital
// name as the Raipur site writes it). Every other sentence is word for word.
const INTRO = {
    heading: 'A Trusted Start to Your Parenthood Journey',
    paras: [
        'At Neotia Bhagirathi Woman and Child Care Centre, Raipur, we understand that every fertility journey is unique. Our approach combines advanced reproductive care with compassionate clinical support, helping you move forward with clarity and confidence.',
        'With experienced specialists and a structured care pathway, we ensure that every consultation is tailored to your individual needs.'
    ]
};
const HERO_LINE = 'Advanced reproductive care with expert guidance to support your journey towards parenthood.';
const LOOK_AFTER = {
    heading: 'Why Choose Our Fertility Care',
    anchor: '',
    items: [
        'Experienced fertility specialists and multidisciplinary team',
        'Advanced reproductive medicine support',
        'Ethical, transparent, and patient-focused approach',
        'Modern infrastructure with a safe clinical environment',
        'Integrated women and childcare under one roof'
    ]
};
const CARDS = [
    {
        id: 'services',
        heading: 'Comprehensive IVF & Fertility Services',
        blocks: [
            p('Our fertility services are designed to provide complete and personalised care at every stage:'),
            li('Detailed fertility consultation and medical evaluation'),
            li('Guidance on IVF and assisted reproductive techniques'),
            li('Hormonal and diagnostic assessments'),
            li('Personalised treatment planning'),
            li('Continuous monitoring and clinical support'),
            p('Our goal is to provide a safe, comfortable and reassuring pregnancy journey supported by experienced obstetricians and modern medical facilities.')
        ]
    },
    {
        id: 'approach',
        heading: 'Our Approach to Fertility Care',
        blocks: [
            p('A Structured and Patient-Centred Process'),
            sub('Initial Consultation'),
            p('A detailed understanding of your medical history and concerns.'),
            sub('Diagnostic Evaluation'),
            p('Appropriate investigations to assess reproductive health.'),
            sub('Personalised Care Plan'),
            p('A tailored treatment approach based on clinical findings.'),
            sub('Ongoing Support'),
            p('Continuous guidance and monitoring throughout your journey')
        ]
    },
    // The Guwahati page's standalone line "Your journey deserves the right care,
    // guidance, and expertise." was a heading-only card here; removed on the
    // developer's instruction (7 Dec 2026) because it rendered as a blank block.
    {
        id: 'consider',
        heading: 'When Should You Consider an IVF Consultation?',
        blocks: [
            li('Difficulty in conceiving'),
            li('Planning pregnancy with medical guidance'),
            li('Irregular cycles or hormonal concerns'),
            li('Need for expert reproductive health advice'),
            li('Previous unsuccessful attempts to conceive')
        ]
    }
];
const FACILITY = {
    heading: 'Advanced Facilities & Clinical Support',
    items: [
        'Modern consultation and diagnostic infrastructure',
        'Access to advanced reproductive technologies',
        'Dedicated and experienced care team',
        'Clean, safe, and patient-friendly environment'
    ]
};
const FAQS = [
    { question: 'What is IVF and how does it work?', answer: 'IVF (In Vitro Fertilisation) is an assisted reproductive technique where fertilisation takes place outside the body under controlled medical conditions.' },
    { question: 'When should I consult a fertility specialist?', answer: 'If you are having trouble in conceiving or planning pregnancy with medical guidance, it is advisable to consult a specialist.' },
    { question: 'Is IVF suitable for everyone?', answer: 'Suitability depends on individual medical conditions, which are evaluated during consultation.' },
    { question: 'How long does the IVF process take?', answer: 'The duration varies depending on individual health factors and the treatment plan advised by the specialist.' },
    { question: 'Do both partners need evaluation?', answer: 'Yes, fertility assessment may involve both partners to ensure accurate diagnosis and planning.' },
    { question: 'How can I book a consultation?', answer: 'You can contact our care team directly or visit the hospital to schedule your appointment.' }
];

function syncFile(file) {
    const full = path.join(ROOT, 'data', file);
    const raw = fs.readFileSync(full, 'utf8');
    const db = JSON.parse(raw);
    const d = db.departments.find(x => x.slug === SLUG);
    if (!d) { console.log(file + ': IVF department not found, skipped'); return; }

    const old = d.content || {};
    if (old.source !== MARK) {
        // first run against this file: keep the replaced copy restorable
        d.contentArchive = d.contentArchive || {};
        d.contentArchive.round19prev = JSON.parse(JSON.stringify(old));
        d.faqsArchiveRound19 = JSON.parse(JSON.stringify(d.faqs || []));
    }

    d.content = {
        version: 4,
        source: MARK,
        importedOn: '2026-12-07',
        // unchanged this round: the page title, hero CTAs and the booking band copy
        h1: old.h1 || 'Fertility care',
        heroLine: HERO_LINE,
        buttons: old.buttons || ['Book a fertility consultation', 'Call 0771 6515000'],
        intro: INTRO,
        lookAfter: LOOK_AFTER,
        cardsHeading: '',
        cards: CARDS,
        facility: FACILITY,
        alert: null,
        jumpLinks: old.jumpLinks || [],
        book: old.book || { heading: 'Book a fertility consultation', buttonLabel: 'Book a fertility consultation', anyDoctorLabel: 'Any available doctor' }
    };
    d.faqs = JSON.parse(JSON.stringify(FAQS));

    fs.writeFileSync(full, JSON.stringify(db, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
    console.log(file + ': IVF content synced (source: Round 19)');
}

const localDb = path.join(ROOT, 'data', 'database.json');
if (fs.existsSync(localDb)) {
    const backup = path.join(ROOT, 'data', `database.backup-round19-${new Date().toISOString().slice(0, 10)}.json`);
    if (!fs.existsSync(backup)) fs.copyFileSync(localDb, backup);
    console.log('backup:', path.basename(backup));
}

syncFile('database.seed.json');
if (fs.existsSync(localDb)) syncFile('database.json');
console.log('done');
