/**
 * Standardised contact details, 21 Dec 2026.
 * The client fixed the Raipur hospital's name, address and phone format. This suite checks the data
 * holds exactly those values, and that the old address ("Mandi Gate …") and the old phone format
 * ("0771 6515000", tel: links other than tel:+917716515000, "+91-771-6515000") appear on no rendered
 * page, in no structured data, and not in the sitemap or robots.txt.
 *
 * Read-only: needs the server on localhost:3000 (PORT overrides), like the other suites.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
let passed = 0, failures = 0;
function check(name, ok, detail) {
    if (ok) { passed++; console.log('  ok   ' + name); }
    else { failures++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); }
}

const NAME = 'Neotia Bhagirathi Woman and Child Care Centre';
const ADDRESS = 'Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001';
const PHONE = '0771 651 5000';
const TEL = 'tel:+917716515000';
const WHATSAPP = '+91 91472 46111';
const WA_LINK = 'https://wa.me/919147246111';
const MAP = 'https://www.google.com/maps?q=Neotia+Bhagirathi+Woman+and+Child+Care+Centre+Raipur&output=embed';
const DIRECTIONS = 'https://www.google.com/maps/place/?q=place_id:ChIJaTz8Z7fdKDoRD9j_0XwqSB8';
// the old details, in every spelling the site has used
const OLD = [
    ['the old address (Mandi Gate)', /mandi\s*gate|मंडी गेट/i],
    ['the old phone format (0771 6515000)', /0771[\s-]?6515000/],
    ['the old schema telephone (+91-771-6515000)', /\+91-771-6515000/],
    ['the old WhatsApp format (+91 9147246111)', /\+91 9147246111/],
];
const oldIn = s => OLD.filter(([, re]) => re.test(s)).map(([n]) => n);
const esc = s => s.replace(/&/g, '&amp;');

(async () => {
    // ---- the data: exactly the client's values, and no old detail left anywhere in it ----
    for (const file of ['database.seed.json', 'database.json']) {
        const raw = fs.readFileSync(path.join(ROOT, 'data', file), 'utf8');
        const si = JSON.parse(raw).siteInfo || {};
        check(`${file}: name, address, phones, WhatsApp and map are the standardised values`,
            si.hospitalName === NAME && si.address === ADDRESS
            && si.appointmentNumber === PHONE && si.appointmentNumberDisplay === PHONE
            && si.opdEnquiriesNumber === PHONE && si.diagnosticsNumber === PHONE
            && JSON.stringify(si.emergencyNumbers) === JSON.stringify([PHONE])
            && si.whatsappNumber === WHATSAPP && si.mapEmbedUrl === MAP,
            JSON.stringify({ n: si.hospitalName, a: si.address, p: si.appointmentNumber, w: si.whatsappNumber, m: si.mapEmbedUrl }));
        const nums = (si.contactCards || []).flatMap(c => c.numbers || []);
        check(`${file}: every contact card shows ${PHONE} and dials +917716515000`,
            nums.length > 0 && nums.every(n => n.display === PHONE && n.tel === '+917716515000'), JSON.stringify(nums));
        const found = oldIn(raw);
        check(`${file}: no old detail anywhere (live, draft or archived content)`, !found.length, found.join(', '));
    }

    // ---- every page in the sitemap, plus pages outside it ----
    const sitemap = await (await fetch(BASE + '/sitemap.xml')).text();
    const pages = [...new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname)
        .concat(['/', '/contact', '/find-a-doctor', '/book-an-appointment', '/faq', '/search?q=contact',
            '/gynaecology?lang=hi', '/maternity-and-obstetrics?lang=hi', '/paediatrics-and-neonatology?lang=hi',
            '/ivf-and-reproductive-medicine?lang=hi', '/no-such-page']))];
    check(`the sitemap lists pages to check (${pages.length} with the extras)`, pages.length > 10);
    for (const [p, body] of [['/sitemap.xml', sitemap], ['/robots.txt', await (await fetch(BASE + '/robots.txt')).text()]]) {
        const found = oldIn(body);
        check(`${p}: no old detail`, !found.length, found.join(', '));
    }

    const html = {};
    for (const p of pages) {
        const r = await fetch(BASE + p);
        const h = html[p] = await r.text();
        const found = oldIn(h);
        check(`${p} [${r.status}]: no old address or phone format`, !found.length, found.join(', '));
        const tels = [...new Set((h.match(/href="tel:[^"]*"/g) || []).map(t => t.slice(6, -1)))];
        check(`${p}: every tel: link is ${TEL}`, tels.length > 0 && tels.every(t => t === TEL), tels.join(' '));
        check(`${p}: the footer shows the name, the address and ${PHONE}`,
            h.includes(`<p>${NAME} <br>`) && h.includes(`<p>${ADDRESS}</p>`) && h.includes(`>${PHONE}</a>`));
        for (const ld of h.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || []) {
            const f = oldIn(ld);
            if (f.length) check(`${p}: structured data carries no old detail`, false, f.join(', '));
        }
    }

    // ---- structured data on the homepage ----
    const ld = (html['/'].match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || [])
        .map(s => { try { return JSON.parse(s.replace(/<\/?script[^>]*>/g, '')); } catch (e) { return null; } })
        .find(o => o && o.address);
    const a = (ld && ld.address) || {};
    check('schema: streetAddress, locality, region, postcode, country as given',
        a['@type'] === 'PostalAddress' && a.streetAddress === 'Ward No. 25, Devendra Nagar, Sector 4' && a.addressLocality === 'Raipur'
        && a.addressRegion === 'Chhattisgarh' && a.postalCode === '492001' && a.addressCountry === 'IN', JSON.stringify(a));
    /*
     * 30 Dec 2026 (client audit, point 10): the client asked for the schema number in international
     * form with separators. Same digits as the tel: links, only the grouping changed, so this reads
     * the digits and then pins the grouping they specified.
     */
    check('schema: telephone is the hospital number',
        ld && String(ld.telephone).replace(/[^0-9]/g, '') === '917716515000', ld && ld.telephone);
    check('schema: telephone is grouped as "+91-771-651-5000"',
        ld && ld.telephone === '+91-771-651-5000', ld && ld.telephone);
    check('schema: organisation name is the standardised name', ld && ld.name === NAME, ld && ld.name);

    // ---- the contact page: address block, WhatsApp, map, directions ----
    const c = html['/contact'];
    check('/contact: the address block shows the name, then the address',
        new RegExp(`<strong>${NAME}</strong><br>\\s*${ADDRESS.replace(/\./g, '\\.')}`).test(c));
    check(`/contact: WhatsApp reads "${WHATSAPP}" and still links to ${WA_LINK}`,
        c.includes(`WhatsApp: ${WHATSAPP}`) && c.includes(`href="${WA_LINK}`));
    // Hospital Location block: WhatsApp sits between Appointments and Email, styled like Appointments
    const loc = (c.match(/>Hospital Location<\/h3>[\s\S]*?<\/p>\s*<\/div>/) || [''])[0];
    const apptLine = (loc.match(/Appointments: <a [^>]*class="([^"]*)" style="([^"]*)"/) || []);
    const waLine = (loc.match(/WhatsApp: <a href="([^"]*)" class="([^"]*)" style="([^"]*)"[^>]*>([^<]*)<\/a>/) || []);
    check(`/contact Hospital Location: a "WhatsApp: ${WHATSAPP}" line linking to ${WA_LINK}`,
        waLine[4] === WHATSAPP && !!waLine[1] && waLine[1].startsWith(WA_LINK + '?')
        && c.includes(`<a href="${waLine[1]}" class="text-success`), waLine.slice(1).join(' | '));
    check('/contact Hospital Location: order is Appointments, then WhatsApp, then Email',
        loc.indexOf('Appointments:') > -1 && loc.indexOf('Appointments:') < loc.indexOf('WhatsApp:')
        && loc.indexOf('WhatsApp:') < loc.indexOf('Email:'));
    check('/contact Hospital Location: the WhatsApp link uses the Appointments link style',
        apptLine.length && waLine.length && apptLine[1] === waLine[2] && apptLine[2] === waLine[3]);
    check('/contact: the map embeds the hospital by name (no API key)',
        c.includes(`data-src="${esc(MAP)}"`) && c.includes(`<iframe src="${esc(MAP)}"`));
    check('/contact: Get Directions opens the Google Business Profile (place ID)', c.includes(`href="${DIRECTIONS}"`));
    const csp = (await fetch(BASE + '/contact')).headers.get('content-security-policy') || '';
    const frameSrc = (csp.match(/frame-src([^;]*)/) || ['', ''])[1];
    check('CSP: frame-src still allows www.google.com and maps.google.com (the embed redirects there)',
        /https:\/\/www\.google\.com\b/.test(frameSrc) && /https:\/\/maps\.google\.com\b/.test(frameSrc), frameSrc.trim());

    console.log(`\nADDRESS DEC 21: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
