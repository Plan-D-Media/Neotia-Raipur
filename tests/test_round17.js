/**
 * Round 17: brochure content, contact-cards band, phone/WhatsApp numbers, address.
 * Needs the server on localhost:3000 (PORT overrides), like the other suites.
 *
 * Round 22: a page rebuilt to the approved redesign (content version 5) no longer carries the
 * Round-17 brochure copy or the shared brochure partial — the client approved new copy for it.
 * Those two checks are therefore version-aware: for a version-5 page this asserts that the page
 * really is on version 5 and that the brochure copy is gone, which is the state the client signed
 * off; tests/test_round22.js covers the new copy. The key-facts band and the FAQ JSON-LD are
 * still checked on every page, through whichever markup that page renders.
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
const db = require(path.join(__dirname, '..', 'backend', 'database.js'));
const versionOf = slug => { const d = db.getDepartments().find(x => x.slug === slug); return (d && d.content && d.content.version) || 0; };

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
    check('band aria-labels are per-card', new Set(arias).size === 4 && arias.every(a => a.includes('0771 651 5000')), arias.join(' | '));

    // a card with no numbers is hidden (render the partial directly with one card emptied)
    const partial = path.join(__dirname, '..', 'frontend', 'views', 'partials', 'contact-cards.ejs');
    const cards = [
        { key: 'emergency', label: 'Emergency No.', tone: 'orange', icon: 'siren', numbers: [] },
        { key: 'appointment', label: 'Appointment No.', tone: 'blue', icon: 'calendar-tick', numbers: [{ display: '0771 651 5000', tel: '+917716515000' }] }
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
        const ver = versionOf(p.replace(/^\//, ''));
        check(`${p} has one H1`, (html.match(/<h1[\s>]/g) || []).length === 1);
        if (ver === 5) {
            // What must be gone on a rebuilt page is the Round 17 brochure STRUCTURE: the shared
            // v4-dept-shared partial and its two blocks. Individual sentences are not checked here,
            // because the client's approved redesign is free to keep wording from their brochure —
            // the Maternity design opens on "The Department of Obstetrics & Gynaecology…" and keeps
            // a "Painless Delivery" section. That the copy is the design's, word for word, is
            // proved by tools/round22/check-content.js and tests/test_round22.js.
            const retired = ['v4-dept-shared', 'KHAAS CARE, SABSE KHAAS KE LIYE', 'How we grew up']
                .filter(n => html.includes(n));
            check(`${p} rebuilt to the approved redesign (version 5), brochure structure retired`,
                !retired.length, retired.join(' | '));
        } else {
            check(`${p} carries the brochure copy`, needles.every(n => html.includes(n)));
            check(`${p} renders the shared brochure partial`, html.includes('v4-dept-shared') && html.includes('KHAAS CARE, SABSE KHAAS KE LIYE') && html.includes('How we grew up'));
        }
        // Round 21 fix (client instruction): the pre-Round-17 FAQs were restored, so these
        // pages carry FAQPage JSON-LD again (its match with the visible FAQs is checked below)
        check(`${p} has FAQPage JSON-LD (FAQs restored, Round 21 fix)`, html.includes('"FAQPage"'));
        // Round 17 follow-up: the client asked for the key-facts band back, exact facts in order
        const factRx = ver === 5
            ? /rd-band-title">([^<]+)<\/b><span class="rd-band-note">([^<]+)</g
            : /v4-facts__title">([^<]+)<\/b><span class="v4-facts__note">([^<]+)</g;
        const factPairs = [...html.matchAll(factRx)].map(m => (m[1] + ' ' + m[2]).trim());
        check(`${p} key-facts band restored (exact facts, in order)`,
            JSON.stringify(factPairs) === JSON.stringify(['Level 3 NICU Newborn intensive care', '100 beds Woman and Child Care Centre', '24x7 Emergency cover', 'Since 2002 Neotia Bhagirathi, Kolkata']),
            factPairs.join(' | '));
    }
    // Round 17 fixed a brochure list that had been split across three items. Round 22 rebuilt this
    // page to the approved design, which has no such list, so the fix only applies while the page
    // still carries the brochure content.
    if (versionOf('paediatrics-and-neonatology') !== 5) {
        const paedsHtml = (await get('/paediatrics-and-neonatology')).html;
        check('"Neonatology Chest Care Cardiology" is one list item', /<li>Neonatology Chest Care Cardiology<\/li>/.test(paedsHtml));
    }

    // 5. IVF page untouched this round
    const ivf = (await get('/ivf-and-reproductive-medicine')).html;
    check('/ivf keeps its key-facts band', ivf.includes('v4-facts'));
    check('/ivf keeps the heritage card', ivf.includes('Our heritage'));
    check('/ivf does not get the brochure partial', !ivf.includes('v4-dept-shared') && !ivf.includes('KHAAS CARE'));

    // 6. Banned strings on every rendered page
    for (const p of PUBLIC_PAGES) {
        const html = (await get(p)).html;
        // 21 Dec 2026: the client standardised the address on Ward No. 25 … Sector 4, so the banned
        // strings are now the old address (Mandi Gate) and the old phone format
        const bad = ['75% women staff', 'Mandi Gate', '0771 6515000'].filter(s => html.includes(s));
        check(`${p} has no removed/old strings`, !bad.length, bad.join(', '));
    }

    // 7. JSON-LD: the standardised address and the E.164 telephone (21 Dec 2026)
    const ld = (home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [])
        .map(s => { try { return JSON.parse(s.replace(/<\/?script[^>]*>/g, '')); } catch (e) { return null; } })
        .find(o => o && o.address);
    check('JSON-LD streetAddress is "Ward No. 25, Devendra Nagar, Sector 4"', ld && ld.address.streetAddress === 'Ward No. 25, Devendra Nagar, Sector 4', ld && JSON.stringify(ld.address));
    check('JSON-LD locality/region/postcode/country', ld && ld.address.addressLocality === 'Raipur' && ld.address.addressRegion === 'Chhattisgarh' && ld.address.postalCode === '492001' && ld.address.addressCountry === 'IN');
    /*
     * 30 Dec 2026 (client audit, point 10): the client asked for the number in international form
     * with separators, "+91-771-651-5000". Same digits as before and as every tel: link on the
     * site; only the grouping changed, which is why this check reads the digits rather than the
     * string, and then pins the grouping the client specified.
     */
    check('JSON-LD telephone is the hospital number, +91 771 651 5000',
        ld && String(ld.telephone).replace(/[^0-9]/g, '') === '917716515000', ld && ld.telephone);
    check('and is written in the grouped form the client asked for',
        ld && ld.telephone === '+91-771-651-5000', ld && ld.telephone);

    // 8. FAQ JSON-LD matches visible FAQs (or is absent) on every department page
    for (const p of ['/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology', '/ivf-and-reproductive-medicine']) {
        const html = (await get(p)).html;
        const hasSchema = html.includes('"FAQPage"');
        // Round 22: the rebuilt FAQ is a native <details> list (no accordion button markup)
        const visible = versionOf(p.replace(/^\//, '')) === 5
            ? (html.match(/<details[\s>]/g) || []).length
            : (html.match(/faq-accordion-button/g) || []).length;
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
    const footerAddr = 'Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001';
    check('footer shows the new address', home.includes(footerAddr));
    check('/contact shows the new address', contactPage.includes(footerAddr));

    console.log(`\nROUND 17: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error('Test failed:', e); process.exit(1); });
