/**
 * Round 17: brochure content, contact-cards band, phone/WhatsApp numbers, address.
 * Needs the server on localhost:3000 (PORT overrides), like the other suites.
 */
const path = require('path');
const ejs = require('ejs');
const BASE = 'http://localhost:' + (process.env.PORT || 3000);

let failures = 0, passed = 0;
const check = (label, ok, detail) => {
    if (ok) passed++; else failures++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${ok ? '' : ' -> ' + String(detail || '').slice(0, 160)}`);
};
const get = async p => { const r = await fetch(BASE + p); return { status: r.status, html: await r.text() }; };

const PUBLIC_PAGES = ['/', '/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology',
    '/ivf-and-reproductive-medicine', '/find-a-doctor', '/doctor/dr-veronica-yuel', '/contact', '/about', '/events'];

(async () => {
    console.log('--- Round 17 checks against', BASE, '---');

    // 1. The band: four cards, in order, with exact tel links
    const home = (await get('/')).html;
    const labels = [...home.matchAll(/contact-cards__label">([^<]+)</g)].map(m => m[1]);
    check('band renders 4 cards in order', JSON.stringify(labels) === JSON.stringify(['Emergency No.', 'Appointment No.', 'OPD No.', 'Diagnostic No.']), labels.join(' | '));
    const tels = [...home.matchAll(/contact-cards__num[^"]*" translate="no" href="(tel:[^"]+)"/g)].map(m => m[1]);
    check('band tel hrefs exactly tel:+917716515000', tels.length === 4 && tels.every(t => t === 'tel:+917716515000'), tels.join(' '));
    const arias = [...home.matchAll(/contact-cards__num[^>]*aria-label="([^"]+)"/g)].map(m => m[1]);
    check('band aria-labels are per-card', new Set(arias).size === 4 && arias.every(a => a.includes('0771 6515000')), arias.join(' | '));

    // a card with no numbers is hidden (render the partial directly with one card emptied)
    const partial = path.join(__dirname, '..', 'frontend', 'views', 'partials', 'contact-cards.ejs');
    const cards = [
        { key: 'emergency', label: 'Emergency No.', tone: 'orange', icon: 'siren', numbers: [] },
        { key: 'appointment', label: 'Appointment No.', tone: 'blue', icon: 'calendar-tick', numbers: [{ display: '0771 6515000', tel: '+917716515000' }] }
    ];
    const rendered = await ejs.renderFile(partial, { siteInfo: { contactCards: cards } });
    check('a card with no numbers is hidden', !rendered.includes('Emergency No.') && rendered.includes('Appointment No.'));

    // 2. WhatsApp link exact
    check('wa.me link is https://wa.me/919147246111', /href="https:\/\/wa\.me\/919147246111(\?[^"]*)?"/.test(home), 'not found on /');

    // 3. No "Phone number"/"WhatsApp number" placeholders outside form fields
    for (const p of PUBLIC_PAGES) {
        const html = (await get(p)).html
            .replace(/<!--[\s\S]*?-->/g, ' ')
            .replace(/<form[\s\S]*?<\/form>/gi, ' ')
            .replace(/<label[\s\S]*?<\/label>/gi, ' ')
            .replace(/placeholder="[^"]*"/gi, ' ');
        const m = html.match(/(phone|whatsapp)\s+number/i);
        check(`${p} no contact-number placeholder text`, !m, m && m[0]);
    }

    // 4. The three migrated pages: H1 + brochure copy + the shared partial
    const marks = {
        '/maternity-and-obstetrics': ['Department of Obstetrics', 'Painless Delivery'],
        '/gynaecology': ['The Department of Laparoscopic Surgery treats all forms', 'Advantages of Laparoscopic Surgery:'],
        '/paediatrics-and-neonatology': ['Department of NICU (Neonatal Intensive Care Unit) and SCBU (Special Care Baby Unit)', 'Neonatology Chest Care Cardiology']
    };
    for (const [p, needles] of Object.entries(marks)) {
        const html = (await get(p)).html;
        check(`${p} has one H1`, (html.match(/<h1[\s>]/g) || []).length === 1);
        check(`${p} carries the brochure copy`, needles.every(n => html.includes(n)));
        check(`${p} renders the shared brochure partial`, html.includes('v4-dept-shared') && html.includes('KHAAS CARE, SABSE KHAAS KE LIYE') && html.includes('How we grew up'));
        // Round 21 fix (client instruction): the pre-Round-17 FAQs were restored, so these
        // pages carry FAQPage JSON-LD again (its match with the visible FAQs is checked below)
        check(`${p} has FAQPage JSON-LD (FAQs restored, Round 21 fix)`, html.includes('"FAQPage"'));
        // Round 17 follow-up: the client asked for the key-facts band back, exact facts in order
        const factPairs = [...html.matchAll(/v4-facts__title">([^<]+)<\/b><span class="v4-facts__note">([^<]+)</g)]
            .map(m => (m[1] + ' ' + m[2]).trim());
        check(`${p} key-facts band restored (exact facts, in order)`,
            JSON.stringify(factPairs) === JSON.stringify(['Level 3 NICU Newborn intensive care', '100 beds Woman and Child Care Centre', '24x7 Emergency cover', 'Since 2002 Neotia Bhagirathi, Kolkata']),
            factPairs.join(' | '));
    }
    const paedsHtml = (await get('/paediatrics-and-neonatology')).html;
    check('"Neonatology Chest Care Cardiology" is one list item', /<li>Neonatology Chest Care Cardiology<\/li>/.test(paedsHtml));

    // 5. IVF page untouched this round
    const ivf = (await get('/ivf-and-reproductive-medicine')).html;
    check('/ivf keeps its key-facts band', ivf.includes('v4-facts'));
    check('/ivf keeps the heritage card', ivf.includes('Our heritage'));
    check('/ivf does not get the brochure partial', !ivf.includes('v4-dept-shared') && !ivf.includes('KHAAS CARE'));

    // 6. Banned strings on every rendered page
    for (const p of PUBLIC_PAGES) {
        const html = (await get(p)).html;
        const bad = ['75% women staff', 'Ward No. 25', 'Sector 4'].filter(s => html.includes(s));
        check(`${p} has no removed/old strings`, !bad.length, bad.join(', '));
    }

    // 7. JSON-LD: new address and hyphenated telephone
    const ld = (home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [])
        .map(s => { try { return JSON.parse(s.replace(/<\/?script[^>]*>/g, '')); } catch (e) { return null; } })
        .find(o => o && o.address);
    check('JSON-LD streetAddress is "Mandi Gate, Devendra Nagar"', ld && ld.address.streetAddress === 'Mandi Gate, Devendra Nagar', ld && JSON.stringify(ld.address));
    check('JSON-LD locality/region/postcode/country', ld && ld.address.addressLocality === 'Raipur' && ld.address.addressRegion === 'Chhattisgarh' && ld.address.postalCode === '492001' && ld.address.addressCountry === 'IN');
    check('JSON-LD telephone is +91-771-6515000', ld && ld.telephone === '+91-771-6515000', ld && ld.telephone);

    // 8. FAQ JSON-LD matches visible FAQs (or is absent) on every department page
    for (const p of ['/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology', '/ivf-and-reproductive-medicine']) {
        const html = (await get(p)).html;
        const hasSchema = html.includes('"FAQPage"');
        const visible = (html.match(/faq-accordion-button/g) || []).length;
        if (hasSchema) {
            const schema = JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [])
                .map(s => s.replace(/<\/?script[^>]*>/g, '')).find(t => t.includes('FAQPage')));
            check(`${p} FAQ JSON-LD matches visible FAQs`, schema.mainEntity.length === visible, `${schema.mainEntity.length} vs ${visible}`);
        } else {
            check(`${p} no FAQ schema and no visible FAQs`, visible === 0, visible + ' visible');
        }
    }

    // Round 17 follow-up: no page may pair a phone/WhatsApp-ish label with a placeholder
    for (const p of PUBLIC_PAGES) {
        const text = (await get(p)).html
            .replace(/<!--[\s\S]*?-->/g, ' ')
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ');
        const m = text.match(/(Phone|WhatsApp|Emergency|Appointment|OPD|Diagnostic)[^.]{0,40}?(To be confirmed|\bTBC\b|\bTBA\b|Coming soon)/i);
        check(`${p} no placeholder next to a contact label`, !m, m && m[0]);
    }

    // the new site address everywhere it shows
    const contactPage = (await get('/contact')).html;
    const footerAddr = 'Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001';
    check('footer shows the new address', home.includes(footerAddr));
    check('/contact shows the new address', contactPage.includes(footerAddr));

    console.log(`\nROUND 17: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error('Test failed:', e); process.exit(1); });
