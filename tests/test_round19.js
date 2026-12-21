/**
 * Round 19: the IVF page carries the Guwahati IVF page's body content (client-approved),
 * with Guwahati -> Raipur, no Guwahati-specific details, and nothing else changed.
 * Needs the server on localhost:3000 (PORT overrides), like the other suites.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
const ROOT = path.join(__dirname, '..');

let failures = 0, passed = 0;
const check = (label, ok, detail) => {
    if (ok) passed++; else failures++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${ok ? '' : ' -> ' + String(detail || '').slice(0, 160)}`);
};
const get = async p => { const r = await fetch(BASE + p); return { status: r.status, html: await r.text() }; };
const toText = html => html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');

// Every extracted Guwahati block that was copied (after the approved swaps), from
// import/round19/guwahati-ivf-extracted.md. Not copied, by the brief's own rules:
// the Guwahati H1 (the Raipur page title stays), the Guwahati doctors, the Guwahati
// booking-section heading and CTA labels (the Raipur booking components are unchanged).
const COPIED = [
    // banner tagline -> intro lead
    'Advanced reproductive care with expert guidance to support your journey towards parenthood.',
    // A Trusted Start (heading + 2 paras, with the name/city swap)
    'A Trusted Start to Your Parenthood Journey',
    'At Neotia Bhagirathi Woman and Child Care Centre, Raipur, we understand that every fertility journey is unique. Our approach combines advanced reproductive care with compassionate clinical support, helping you move forward with clarity and confidence.',
    'With experienced specialists and a structured care pathway, we ensure that every consultation is tailored to your individual needs.',
    // Services (heading + intro + 5 items + closing)
    'Comprehensive IVF & Fertility Services',
    'Our fertility services are designed to provide complete and personalised care at every stage:',
    'Detailed fertility consultation and medical evaluation',
    'Guidance on IVF and assisted reproductive techniques',
    'Hormonal and diagnostic assessments',
    'Personalised treatment planning',
    'Continuous monitoring and clinical support',
    'Our goal is to provide a safe, comfortable and reassuring pregnancy journey supported by experienced obstetricians and modern medical facilities.',
    // Why choose (heading + 5 items)
    'Why Choose Our Fertility Care',
    'Experienced fertility specialists and multidisciplinary team',
    'Advanced reproductive medicine support',
    'Ethical, transparent, and patient-focused approach',
    'Modern infrastructure with a safe clinical environment',
    'Integrated women and childcare under one roof',
    // Approach (heading + subtitle + 4 steps)
    'Our Approach to Fertility Care',
    'A Structured and Patient-Centred Process',
    'Initial Consultation',
    'A detailed understanding of your medical history and concerns.',
    'Diagnostic Evaluation',
    'Appropriate investigations to assess reproductive health.',
    'Personalised Care Plan',
    'A tailored treatment approach based on clinical findings.',
    'Ongoing Support',
    'Continuous guidance and monitoring throughout your journey',
    // When to consider (heading + 5 items)
    'When Should You Consider an IVF Consultation?',
    'Difficulty in conceiving',
    'Planning pregnancy with medical guidance',
    'Irregular cycles or hormonal concerns',
    'Need for expert reproductive health advice',
    'Previous unsuccessful attempts to conceive',
    // Facilities (heading + 4 items)
    'Advanced Facilities & Clinical Support',
    'Modern consultation and diagnostic infrastructure',
    'Access to advanced reproductive technologies',
    'Dedicated and experienced care team',
    'Clean, safe, and patient-friendly environment',
    // FAQs (6 pairs)
    'Frequently asked questions',
    'What is IVF and how does it work?',
    'IVF (In Vitro Fertilisation) is an assisted reproductive technique where fertilisation takes place outside the body under controlled medical conditions.',
    'When should I consult a fertility specialist?',
    'If you are having trouble in conceiving or planning pregnancy with medical guidance, it is advisable to consult a specialist.',
    'Is IVF suitable for everyone?',
    'Suitability depends on individual medical conditions, which are evaluated during consultation.',
    'How long does the IVF process take?',
    'The duration varies depending on individual health factors and the treatment plan advised by the specialist.',
    'Do both partners need evaluation?',
    'Yes, fertility assessment may involve both partners to ensure accurate diagnosis and planning.',
    'How can I book a consultation?',
    'You can contact our care team directly or visit the hospital to schedule your appointment.'
];

(async () => {
    console.log('--- Round 19 checks against', BASE, '---');
    const IVF = '/ivf-and-reproductive-medicine';
    const { status, html } = await get(IVF);
    check('IVF page 200', status === 200, String(status));
    const text = toText(html);

    // 1. Every copied block renders exactly once
    for (const s of COPIED) {
        const count = text.split(s).length - 1;
        check(`renders once: "${s.slice(0, 48)}${s.length > 48 ? '…' : ''}"`, count === 1, `found ${count}×`);
    }

    // 1b. The standalone line "Your journey deserves…" was removed on the developer's
    //     instruction (7 Dec 2026): it was a heading-only card and rendered as a blank block.
    check('removed blank block: "Your journey deserves…" is gone', !text.includes('Your journey deserves the right care, guidance, and expertise.'));

    // 2. No Guwahati-specific strings. The one allowed place for "Guwahati" is the
    //    pre-existing "Our heritage" card (client copy, unchanged since before this
    //    round: "our hospitals in Kolkata, Siliguri and Guwahati") — cut out exactly
    //    like test_seo.js cuts the heritage blocks from its place scan.
    const bodyNoShared = html.replace(/<section class="v4-section v4-shared"[\s\S]*?<\/section>/g, ' ');
    const banned = ['Guwahati', 'Assam', 'Beltola', 'Jayanagar', 'Kamrup', '0361', '361 711', '91477 16299', 'nbwcccgw',
        'Pratibha Pasari', 'Biswajit Bayan', 'Shreemanti Bhattacharyya'];
    for (const b of banned) check(`no "${b}" on the page`, !bodyNoShared.includes(b));
    check('no "AMC" (registration body) on the page', !/\bAMC\b/.test(toText(bodyNoShared)));
    check('heritage card unchanged (its "Kolkata, Siliguri and Guwahati" stays)', /Kolkata, Siliguri and Guwahati/.test(toText(html)));

    // 3. One H1, kept page title, FAQ JSON-LD matches the 6 visible FAQs
    check('one H1', (html.match(/<h1[\s>]/g) || []).length === 1);
    check('H1 is the unchanged page title', /<h1 class="v4-hero__title">Fertility care<\/h1>/.test(html));
    const visibleFaqs = (html.match(/faq-accordion-button/g) || []).length;
    const faqLd = (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [])
        .map(s => s.replace(/<\/?script[^>]*>/g, '')).find(t => t.includes('FAQPage'));
    check('6 visible FAQs', visibleFaqs === 6, String(visibleFaqs));
    check('FAQ JSON-LD matches the visible FAQs', faqLd && JSON.parse(faqLd).mainEntity.length === visibleFaqs);

    // 4. Raipur contact details only (the four-card contact band is a homepage
    //    component; on this page the numbers show in the hero, booking band,
    //    contact block and footer — all from siteInfo, unchanged)
    check('email is the Raipur email', html.includes('connect.nbwcccrpr@neotiahealthcare.com'));
    check('phone links are tel:+917716515000 / 0771 651 5000', html.includes('tel:+917716515000') && text.includes('0771 651 5000'));
    check('WhatsApp link is wa.me/919147246111', /href="https:\/\/wa\.me\/919147246111(\?[^"]*)?"/.test(html));
    check('address is the Raipur address', text.includes('Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001'));
    check('phone numbers carry translate="no"', /class="v4-hero__tel notranslate" translate="no"/.test(html));

    // 5. The page keeps its unchanged layout components
    check('key-facts band stays', html.includes('v4-facts'));
    check('heritage card stays', text.includes('Our heritage'));
    check('no dept-shared partial (content-only round)', !html.includes('v4-dept-shared'));
    check('booking band unchanged heading', text.includes('Book a fertility consultation'));
    // No Raipur doctor is assigned to the IVF department, so the page showed no doctor
    // list before this round and must not gain one (no Guwahati doctor added); the
    // booking band's doctor dropdown (the unchanged doctor-card logic) still renders.
    check('doctor logic unchanged: booking dropdown renders, no doctor list added', html.includes('Any available doctor') && !html.includes('v4-doc__name'));

    // 6. The copy lives only on the IVF page
    for (const p of ['/', '/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology', '/contact']) {
        const other = toText((await get(p)).html);
        check(`${p} has none of the new IVF copy`, !other.includes('A Trusted Start to Your Parenthood Journey') && !other.includes('Comprehensive IVF & Fertility Services'));
    }

    // 7. The sync script is idempotent and never touches siteInfo: byte-for-byte
    //    identical before and after it runs (both files)
    const files = ['database.seed.json', 'database.json'].map(f => path.join(ROOT, 'data', f)).filter(f => fs.existsSync(f));
    const beforeBytes = files.map(f => fs.readFileSync(f, 'utf8'));
    const beforeSite = beforeBytes.map(raw => JSON.stringify(JSON.parse(raw).siteInfo));
    execFileSync('node', [path.join(ROOT, 'tools', 'round19', 'sync-content.js')], { stdio: 'pipe' });
    files.forEach((f, i) => {
        const raw = fs.readFileSync(f, 'utf8');
        check(`${path.basename(f)} unchanged by a sync re-run (idempotent)`, raw === beforeBytes[i]);
        check(`${path.basename(f)} siteInfo byte-for-byte identical across the sync`, JSON.stringify(JSON.parse(raw).siteInfo) === beforeSite[i]);
    });

    console.log(`\nROUND 19: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error('Test failed:', e); process.exit(1); });
