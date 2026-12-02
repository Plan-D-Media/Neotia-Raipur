// SEO + content-rule checks across the public pages (Parts B1, I1-I4, K). Server on localhost:3000 (PORT=3001 for another).
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
const path = require('path');
const db = require(path.join(__dirname, '..', 'backend', 'database'));

const visible = db.getDepartments().filter(d => d.status !== 'draft').sort((a, b) => a.order - b.order);
const pages = ['/', '/specialities', '/find-a-doctor', '/book-an-appointment', '/about', '/events', '/contact', '/experience', '/blog', '/faq',
    '/privacy-and-policies', '/disclaimer', '/search?q=gynacology', '/doctor/dr-chandrani-pal', '/doctor/dr-nitin-vyas',
    ...visible.map(d => '/' + d.slug)];

const BANNED_PLACES = /kolkata|calcutta|new ?town|rajarhat|west bengal|700156|कोलकाता|न्यू टाउन/i;
const BANNED_CLAIMS = /\b(NABH|24\/7|24x7|instant confirmation|best-in-class(?! healthcare facilities)|world-class|state-of-the-art|cutting-edge|success rate)\b/i;

let failures = 0, passed = 0;
const check = (label, ok, detail) => { if (ok) passed++; else { failures++; } console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${ok ? '' : ' -> ' + (detail || '')}`); };

function textOnly(html) {
    return html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ');
}

(async () => {
    for (const p of pages) {
        const res = await fetch(BASE + p);
        const html = await res.text();
        const label = p;
        check(`${label} 200`, res.status === 200, String(res.status));
        if (res.status !== 200) continue;

        const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
        const desc = (html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '';
        const h1s = (html.match(/<h1[\s>]/gi) || []).length;
        const clientCopy = visible.some(d => '/' + d.slug === p && d.content && d.content.version === 3);
        if (clientCopy) {
            // Round 5: SEO title / description are the client's document values, kept word for word (Google shows ~60 / ~155 chars)
            check(`${label} title present, client value (${title.length} chars; > 60 flagged to the client)`, title.length > 0 && title.length <= 110, title);
            check(`${label} description present, client value, no [TBC] (${desc.length} chars; > 155 flagged to the client)`, desc.length > 0 && desc.length <= 190 && !/\[TBC/.test(desc), desc);
        } else {
            check(`${label} title <= 60 (${title.length})`, title.length > 0 && title.length <= 60, title);
            check(`${label} description <= 155 (${desc.length})`, desc.length > 0 && desc.length <= 155, desc);
        }
        check(`${label} exactly one H1 (${h1s})`, h1s === 1);

        // JSON-LD blocks parse and carry a @type; every page has a BreadcrumbList
        const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
        let parsed = [];
        try { parsed = blocks.map(b => JSON.parse(b)); check(`${label} JSON-LD parses (${blocks.length})`, blocks.length > 0 && parsed.every(o => o['@context'] && o['@type'])); }
        catch (e) { check(`${label} JSON-LD parses`, false, e.message); }
        check(`${label} has BreadcrumbList`, parsed.some(o => o['@type'] === 'BreadcrumbList'));

        // No old-location words, no claims, no testimonials section, no time slots
        const text = textOnly(html);
        const banned = text.match(BANNED_PLACES);
        check(`${label} no Kolkata / New Town words`, !banned, banned && banned[0]);
        // Restored original client copy (Round 3) is reviewed in reports/claims-to-review.md, not failed here
        const restoredSlug = p.replace(/^\//, '').split('?')[0];
        const restored = db.getDepartments().some(d => d.slug === restoredSlug && d.content && d.content.sections);
        // Round 5: the client's IVF FAQ asks "What is your success rate?" and answers that no figure is quoted; not a claim
        const claim = text.replace(/What is your success rate\?/g, '').match(BANNED_CLAIMS);
        check(`${label} no claim words${restored ? ' (restored copy: listed in reports/claims-to-review.md)' : ''}`, restored || !claim, claim && claim[0]);
        check(`${label} no testimonials section`, !/speciality-testimonials|testimonial-slider/.test(html));
        check(`${label} no time slots`, !/Preferred Time Slot|appointment_time"/.test(html));
        check(`${label} no Montserrat font`, !/Montserrat/i.test(html));
        check(`${label} logo only on white (no white logo)`, !/logo-white/.test(html));
    }

    // Speciality pages: hero + form once, section order
    for (const d of visible) {
        const html = await (await fetch(BASE + '/' + d.slug)).text();
        const forms = (html.match(/id="book-appointment-form-step-1"/g) || []).length;
        check(`/${d.slug} booking form appears once`, forms === 1, String(forms));
        check(`/${d.slug} hero present`, /class="sp-hero /.test(html));
        const order = (d.content && d.content.version === 3)
            ? ['id="overview"', 'id="services"', 'id="highlight"', 'id="urgent"', 'id="faqs"', 'id="doctors"', 'class="cta-band cta-band--v3', 'class="v3-legal"'].map(k => html.indexOf(k))   // Round 5: document order
            : ['id="overview"', 'id="care"', 'id="journey"', 'id="faqs"', 'class="cta-band"'].map(k => html.indexOf(k));
        const seen = order.filter(i => i !== -1);
        check(`/${d.slug} sections in order`, seen.every((v, i, a) => i === 0 || v > a[i - 1]), order.join(','));
        check(`/${d.slug} FAQPage + MedicalWebPage`, /"@type":"FAQPage"/.test(html) && /"@type":"MedicalWebPage"/.test(html));
        check(`/${d.slug} department pre-selected`, new RegExp(`value="${d.id}##[^"]*" selected`).test(html));
    }

    // Doctor pre-selection through Quick Booking
    const q = await (await fetch(BASE + '/book-an-appointment?doctor=dr-chandrani-pal')).text();
    check('Quick Booking pre-selects the doctor', /value="12##Dr\. Chandrani Pal" selected/.test(q));
    check('Quick Booking pre-selects the department (Gynaecology, the first of the doctor departments)', /value="25##Gynaecology" selected/.test(q));
    const dp = await (await fetch(BASE + '/doctor/dr-poonam-guha-vaze')).text();
    // Round 4: the Availability line is replaced by the OPD timings table (from doctors[].opdSchedule); without data only the policy note shows
    check('Doctor hero: no Availability line, policy note present', !/Availability:/.test(dp) && /Doctor timings and days may vary as per hospital policy\./.test(dp));
    check('Availability disclaimer present', /Doctor timings and days may vary as per hospital policy\./.test(dp));
    check('No OPD schedule table', !/OPD Consultation Schedule/.test(dp));
    // Doctor pages (Round 3): pre-Round-2 structure, pre-selected booking form, no time slots
    for (const [slug, id, name, heading] of [['dr-bikramjit-das', 2, 'Dr. Bikramjit Das', 'Key Skills'], ['dr-nitin-vyas', 1, 'Dr. Nitin Vyas', 'Education'], ['dr-chandrani-pal', 12, 'Dr. Chandrani Pal', 'Experience']]) {
        const h = await (await fetch(BASE + '/doctor/' + slug)).text();
        check(`/doctor/${slug} Doctor Overview + original section heading`, /Doctor Overview/.test(h) && new RegExp(heading).test(h));
        check(`/doctor/${slug} Quick Appointment card with the doctor pre-selected`, /Quick Appointment/.test(h) && new RegExp(`value="${id}##${name.replace('.', '\.')}" selected`).test(h));
        check(`/doctor/${slug} department pre-selected`, /data-preselect-dept="\d+##[^"]+"/.test(h));
        check(`/doctor/${slug} no banner buttons, no time slots`, !/dr-hero__actions/.test(h) && !/Preferred Time Slot|appointment_time"/.test(h) && !/OPD Consultation Schedule/.test(h));
        check(`/doctor/${slug} policy line`, /Doctor timings and days may vary as per hospital policy\./.test(h));
        check(`/doctor/${slug} Other Specialists heading`, /Other Specialists in this Department/.test(h));
    }
    const home = await (await fetch(BASE + '/')).text();
    check('home: video hero', /banner_video\.mp4/.test(home));
    check('home: care slider with two slides', (home.match(/class="care-slide /g) || []).length === 2);
    check('home: Rainbow Bridge slider present', /data-rb-slider/.test(home) && /Rainbow Bridge/.test(home));
    check('home: no awards section while awards are empty', db.isPreview() || !/awards-section/.test(home));

    // Sitemap and robots
    const sm = await fetch(BASE + '/sitemap.xml'); const smText = await sm.text();
    check('sitemap.xml 200 + xml', sm.status === 200 && /<urlset/.test(smText));
    check('sitemap lists the 13 specialities', visible.every(d => smText.includes('/' + d.slug + '<')));
    check('sitemap has no hidden speciality', !/paediatric-cardiac-science|cardiac-cath-lab|paediatric-dentistry/.test(smText));
    check('sitemap has no draft blog', !/choose-an-ivf-specialist-in-kolkata/.test(smText));
    const rb = await fetch(BASE + '/robots.txt'); const rbText = await rb.text();
    check('robots.txt 200', rb.status === 200 && /User-agent/.test(rbText));
    const preview = db.isPreview();
    check(preview ? 'robots disallows all in preview' : 'robots allows + sitemap in production', preview ? /Disallow: \/\s*$/m.test(rbText) : /Sitemap:/.test(rbText));

    // Redirects
    for (const [from, to] of Object.entries({ 'specialised-services': 'specialities', 'obstetrics-and-gynaecology': 'gynaecology', 'ct-mri-scan': 'specialities', 'obstetrics-gynaecology': 'gynaecology', 'paediatrics': 'paediatrics-and-neonatology', 'fertility-ivf': 'ivf-and-reproductive-medicine' })) {
        const r = await fetch(`${BASE}/${from}`, { redirect: 'manual' });
        check(`301 /${from} -> /${to}`, r.status === 301 && r.headers.get('location') === '/' + to, `${r.status} ${r.headers.get('location')}`);
    }

    console.log(`\nSEO TESTS: ${passed} passed, ${failures} failed`);
    if (failures) process.exitCode = 1;
})();
