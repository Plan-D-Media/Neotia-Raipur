/**
 * Round 20: the About page carries the Guwahati About Us page's body content
 * (client-approved), with Guwahati -> Raipur, no Guwahati-specific details,
 * and nothing else changed. Needs the server on localhost:3000 (PORT overrides).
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
// import/round20/guwahati-about-extracted.md. Not copied, by the brief's own rules:
// the Guwahati contact band (Emergency +91-361-7115000, Tripura Road, Jayanagar) and
// the banner's "Book Appointment" button (the Raipur page keeps its own CTA buttons).
// The legacy H2 renders without "in Guwahati/Raipur" until Pratik confirms the city.
const COPIED = [
    // hero H1 + hero line
    'Trusted Women’s and Child Healthcare Specialists in Raipur',
    'Dedicated IVF and Reproductive Medicine, maternity, neonatal, and paediatric care focused on protecting every precious stage of life.',
    // Care That Understands Every Stage of Life (heading + 2 paras, city swapped)
    'Care That Understands Every Stage of Life',
    'At Neotia Bhagirathi Woman and Child Care Centre, Raipur, care is built on understanding- of people, of life stages and of what truly matters during them.',
    'From planning for parenthood to caring for a growing child, these moments deserve more than routine treatment. They need focused attention, specialised knowledge and a reassuring presence. That is the approach we bring to every patient we serve.',
    // A Trusted Legacy (heading without the city, para with the city swap)
    'A Trusted Legacy of Women and Child Healthcare Services',
    'Our journey began in Kolkata in 2002 with a simple yet powerful vision- to create a centre dedicated entirely to women and children. Over the years, Neotia Bhagirathi has grown into a name families trust, known for compassionate women and child healthcare services, clinical expertise, and a patient-first approach. This legacy now extends to Raipur, where our experienced gynaecologists and paediatric healthcare specialists continue to provide advanced maternity, neonatal, and child healthcare services with the same values that have guided us for over two decades.',
    // Expertise You Can Rely On (heading + para + 5 items)
    'Expertise You Can Rely On',
    'They ensure every patient feels heard, supported, and confidently guided at every step.',
    'Experienced doctors dedicated to women’s and children’s health',
    'A thoughtful approach that balances expertise with compassion',
    'Advanced diagnostics supporting accurate and timely decisions',
    'Well-structured clinical practices focused on safety and consistency',
    'Personalised consultations that offer clarity and reassurance',
    // Facilities That Support Better Care (heading + para + 5 items)
    'Facilities That Support Better Care',
    'Our infrastructure is designed to support both clinical excellence and patient comfort.',
    'Modern labour and delivery suites',
    'Dedicated neonatal intensive care units (NICU)',
    'Specialised fertility and IVF services',
    'Integrated departments for seamless care',
    'A calm, supportive environment for patients and families',
    // Why Families Choose Neotia Bhagirathi (heading + 4 cards)
    'Why Families Choose Neotia Bhagirathi',
    'Focused Specialisation',
    'Care designed specifically for women and children at every stage',
    'Trusted Experience',
    'Over two decades of legacy carried forward from Kolkata',
    'Confidence Through Expertise',
    'Skilled specialists who guide you with clarity and care',
    'Support Beyond Treatment',
    'A reassuring environment built on trust, empathy and understanding',
    // CTA block (text only; the buttons stay the Raipur page's own)
    'Take the First Step with Confidence',
    'Whether you are planning for parenthood, seeking specialised care or looking for guidance for your child’s health, the right support can make all the difference.',
    'Connect with us and begin your journey with care you can trust.'
];

// Old About copy that the Guwahati content replaced (restorable from
// pages[].round20prev and reports/round-20.md)
const REMOVED = ['Our Vision', 'Our Purpose', 'Core Values', 'COMPETENCE',
    'Nurturing Hope, Health and Happiness.', 'Neotia Healthcare family', 'Neotia Getwel',
    'Neotia Bhagirathi Woman and Child Care Centre, Raipur, is part of Neotia Healthcare, from Ambuja Neotia.'];

(async () => {
    console.log('--- Round 20 checks against', BASE, '---');
    const { status, html } = await get('/about');
    check('About page 200', status === 200, String(status));
    const text = toText(html);

    /* Round 22 rebuilt this page to the approved redesign. The Round 20 copy is not deleted: it is
       still the `content` blob on the /about pages entry, and deleting pages[].redesign puts the
       old page back. So the copy checks below run against that stored blob when the redesign is
       live, and against the rendered page when it is not; the checks that are about the page
       itself (no Guwahati strings, Raipur contact details only, the copy living nowhere else) keep
       running against what is actually served, either way. */
    const aboutEntry = (JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.json'), 'utf8')).pages || [])
        .find(x => x.slug === 'about') || {};
    const redesigned = !!(aboutEntry.redesign && aboutEntry.redesign.version === 5);
    if (redesigned) {
        check('the Round 20 copy is still stored on the /about entry',
            typeof aboutEntry.content === 'string' && aboutEntry.content.length > 1000);
    }
    const copyText = redesigned
        ? toText([aboutEntry.heading, aboutEntry.subheading, aboutEntry.content].filter(Boolean).join(' '))
        : text;

    // 1. Every copied block renders exactly once
    for (const s of COPIED) {
        const count = copyText.split(s).length - 1;
        check(`${redesigned ? 'stored once' : 'renders once'}: "${s.slice(0, 48)}${s.length > 48 ? '…' : ''}"`, count === 1, `found ${count}×`);
    }

    // 1b. The removed old copy is gone (text scan: the unchanged meta description
    //     still carries the old hero sentence inside an attribute, by instruction)
    for (const s of REMOVED) {
        check(`old copy gone: "${s.slice(0, 48)}${s.length > 48 ? '…' : ''}"`, !copyText.includes(s));
    }

    // 2. No Guwahati-specific strings anywhere on the page (attributes and JSON-LD
    //    included; only the per-request CSRF token is normalised away)
    const scan = html.replace(/name="csrf_token" value="[^"]*"/g, 'name="csrf_token" value="X"');
    const banned = ['Guwahati', 'Assam', 'Beltola', 'Jayanagar', 'Kamrup', '0361', '361 711', '361-711',
        '91477 16299', '9147716299', 'nbwcccgw', 'ambujaneotiahims', '20+ years', 'Tripura Road'];
    /* Round 22: the approved redesign's story section names the cities the group grew through —
       "Through our hospitals in Kolkata, Siliguri and Guwahati". That is the client's own copy
       (tools/round22/check-content.js proves every word against the design), and it is a sentence
       about the group, not a Guwahati contact detail, which is what this list is for. The section
       is cut out before the scan; every Guwahati address, number and domain below still fails
       anywhere on the page, that section included. */
    const scanned = redesigned ? scan.replace(/<section[^>]*id="ab-story"[\s\S]*?<\/section>/g, ' ') : scan;
    for (const b of banned) check(`no "${b}" on the page`, !scanned.includes(b));
    if (redesigned) {
        check('the story section names no Guwahati contact detail either',
            !/0361|361 711|361-711|Tripura Road|Jayanagar|Beltola|nbwcccgw/.test(
                (scan.match(/<section[^>]*id="ab-story"[\s\S]*?<\/section>/) || [''])[0]));
    }

    // 3. One H1 (the swapped Guwahati heading in the existing hero slot), breadcrumb
    //    and nav label still "About Us", meta title/description unchanged
    check('one H1', (html.match(/<h1[\s>]/g) || []).length === 1);
    if (!redesigned) check('H1 is the swapped heading', /<h1[^>]*>Trusted Women’s and Child Healthcare Specialists in Raipur<\/h1>/.test(html));
    check('breadcrumb still "About Us"', /aria-current="page">About Us</.test(html));
    check('meta title unchanged', html.includes('<title>About Us | Neotia Bhagirathi Raipur</title>'));
    check('meta description unchanged', html.includes('content="Neotia Bhagirathi Woman and Child Care Centre, Raipur, is part of Neotia Healthcare, from Ambuja Neotia. Our vision, purpose, values and promise."'));
    // no skipped levels in the body: H2 sections, H3 only inside the why-families cards
    if (!redesigned) check('why-families cards are H3s inside about-us-card', (html.match(/about-us-card about-us-card--family">\s*<h3>/g) || []).length === 4);

    // 4. Raipur contact details only (from siteInfo, unchanged: header, footer, modals)
    check('email is the Raipur email', html.includes('connect.nbwcccrpr@neotiahealthcare.com'));
    check('phone links are tel:+917716515000', html.includes('tel:+917716515000'));
    // every tel: link is the Raipur hospital number (international or local format, both pre-existing)
    check('no other tel: number on the page', (html.match(/href="tel:([^"]+)"/g) || []).every(h => h === 'href="tel:+917716515000"' || h === 'href="tel:07716515000"'), (html.match(/href="tel:([^"]+)"/g) || []).join(' '));
    check('WhatsApp link is wa.me/919147246111', /href="https:\/\/wa\.me\/919147246111(\?[^"]*)?"/.test(html));
    check('address is the Raipur address', text.includes('Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001'));

    // Round 22: this block describes the Round 20 page, which the redesign replaced.
    if (!redesigned) {
        // 4b. Round 20 follow-up (developer, 7 Dec 2026): the Emergency and Appointment
        //     numbers render under "Connect with us…" via the same contact-cards partial
        //     as the homepage band — just those two cards, same markup and data.
        const cardLabels = [...html.matchAll(/contact-cards__label">([^<]+)</g)].map(m => m[1]);
        check('contact cards: Emergency + Appointment, in order', JSON.stringify(cardLabels) === JSON.stringify(['Emergency No.', 'Appointment No.']), cardLabels.join(' | '));
        const cardTels = [...html.matchAll(/contact-cards__num[^"]*" translate="no" href="(tel:[^"]+)"/g)].map(m => m[1]);
        check('contact cards tel hrefs exactly tel:+917716515000', cardTels.length === 2 && cardTels.every(t => t === 'tel:+917716515000'), cardTels.join(' '));
        check('cards sit below the "Connect with us…" line', html.indexOf('Connect with us and begin your journey') !== -1
            && html.indexOf('Connect with us and begin your journey') < html.indexOf('contact-cards__row'));
    }

    // Round 22: this block describes the Round 20 page, which the redesign replaced.
    if (!redesigned) {
        // 5. The page keeps its unchanged layout components
        check('hero banner section stays', html.includes('class="banner-sec position-relative"'));
        check('CTA band keeps the Raipur buttons', /data-booking-link>Book An Appointment<\/a>/.test(html) && /data-callback-trigger>Request a Callback<\/button>/.test(html));
        check('sections use the existing about components', html.includes('about-block--grey') && html.includes('class="about-promise"'));
        check('callback modal still renders', html.includes('Request A Callback'));
    }

    // 6. The copy lives only on the About page
    for (const p of ['/', '/contact', '/gynaecology', '/specialities', '/ivf-and-reproductive-medicine']) {
        const other = toText((await get(p)).html);
        check(`${p} has none of the new About copy`, !other.includes('Care That Understands Every Stage of Life') && !other.includes('Why Families Choose Neotia Bhagirathi'));
    }

    // 7. The sync script is idempotent and never touches siteInfo: byte-for-byte
    //    identical before and after it runs (both files)
    const files = ['database.seed.json', 'database.json'].map(f => path.join(ROOT, 'data', f)).filter(f => fs.existsSync(f));
    const beforeBytes = files.map(f => fs.readFileSync(f, 'utf8'));
    const beforeSite = beforeBytes.map(raw => JSON.stringify(JSON.parse(raw).siteInfo));
    execFileSync('node', [path.join(ROOT, 'tools', 'round20', 'sync-content.js')], { stdio: 'pipe' });
    files.forEach((f, i) => {
        const raw = fs.readFileSync(f, 'utf8');
        check(`${path.basename(f)} unchanged by a sync re-run (idempotent)`, raw === beforeBytes[i]);
        check(`${path.basename(f)} siteInfo byte-for-byte identical across the sync`, JSON.stringify(JSON.parse(raw).siteInfo) === beforeSite[i]);
    });

    console.log(`\nROUND 20: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error('Test failed:', e); process.exit(1); });
