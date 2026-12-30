// SEO + content-rule checks across the public pages (Parts B1, I1-I4, K). Server on localhost:3000 (PORT=3001 for another).
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
const path = require('path');
const fs = require('fs');
const db = require(path.join(__dirname, '..', 'backend', 'database'));

const visible = db.getDepartments().filter(d => d.status !== 'draft').sort((a, b) => a.order - b.order);
const pages = ['/', '/specialities', '/find-a-doctor', '/book-an-appointment', '/about', '/events', '/contact', '/experience', '/blog', '/faq',
    '/privacy-and-policies', '/disclaimer', '/search?q=gynacology', '/doctor/dr-veronica-yuel', '/doctor/dr-parul-koumarya',
    ...visible.map(d => '/' + d.slug)];

// Round 8: the client's own copy names Kolkata as heritage ("Since 2002 · Neotia Bhagirathi, Kolkata"
// in the key-facts band, and the "Our heritage" paragraph). Those two blocks are cut out of the text
// before this check, so a Kolkata address or contact detail anywhere else still fails.
const BANNED_PLACES = /kolkata|calcutta|new ?town|rajarhat|west bengal|700156|कोलकाता|न्यू टाउन/i;
// Round 17: the brochure's shared section (partials/dept-shared.ejs) carries the client's
// own printed copy — "Rawdon Street, Kolkata" heritage and "state-of-the-art" — so it is
// cut out of the places/claims scans exactly like the other client-confirmed shared blocks.
// Round 20: the About page's client-approved copy (the Guwahati About Us content, Pratik)
// names Kolkata as the group's heritage — "Our journey began in Kolkata in 2002" and
// "legacy carried forward from Kolkata" — so its legacy and why-families sections are cut
// out too; a Kolkata address or contact detail anywhere else on /about still fails.
// Round 22: the rebuilt pages render the same client-confirmed key-facts band with the
// version-5 markup (partials/speciality/v5/hero.ejs), so its block is cut out exactly like the
// version-4 one. The wording is unchanged — Level 3 NICU / 100 beds / 24x7 / Since 2002 — and
// a Kolkata or claim word anywhere else on the page still fails.
const HERITAGE_BLOCKS = [/<section class="v4-facts"[\s\S]*?<\/section>/g, /<section class="rd rd-band"[\s\S]*?<\/section>/g,
    /<section class="v4-section v4-shared"[\s\S]*?<\/section>/g, /<section class="v4-section v4-dept-shared"[\s\S]*?<\/section>/g,
    /<section[^>]*id="about-legacy"[\s\S]*?<\/section>/g, /<section[^>]*id="about-why"[\s\S]*?<\/section>/g,
    // Round 22: the approved About redesign tells the group's story across the cities it grew
    // through — Rawdon Street in Kolkata in 2002, then Kolkata, Siliguri and Guwahati, then
    // Raipur. That is the point of the section, and it is the client's own approved copy
    // (tools/round22/check-content.js proves every word against the design). The guard still
    // applies to the rest of the page, so a stray Kolkata reference anywhere else still fails.
    /<section[^>]*id="ab-story"[\s\S]*?<\/section>/g];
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
        // Round 5 and Round 8 speciality pages and Round 7 doctor pages carry the client's own meta values, kept word for word
        const clientCopy = visible.some(d => '/' + d.slug === p && d.content && d.content.version >= 3)
            || (p.startsWith('/doctor/') && db.getDoctors().some(d => '/doctor/' + d.slug === p && d.seoTitle));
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
        let placeHtml = html;
        for (const block of HERITAGE_BLOCKS) placeHtml = placeHtml.replace(block, ' ');
        const banned = textOnly(placeHtml).match(BANNED_PLACES);
        check(`${label} no Kolkata / New Town words`, !banned, banned && banned[0]);
        // Restored original client copy (Round 3) is reviewed in reports/claims-to-review.md, not failed here.
        // Round 17: pages whose body is the client's printed brochure (content.source names Round 17)
        // carry the client's own wording — e.g. "world-class" in the Obstetrics & Gynaecology
        // opening line — so the claim scan does not fail them either; the report lists the words.
        // Round 22: a page rebuilt to the approved redesign (content version 5) carries copy the
        // client signed off, and tools/round22/check-content.js proves every word of it comes from
        // that approved design. (Maternity & Obstetrics used to open on the client's own
        // "comprehensive, world-class care" line; the client replaced it with "complete care" on
        // 30 Dec 2026, audit point 9.) Same reason as the Round 17 allowance: these are the client's
        // words, not a claim this build invented, and they are listed for review in
        // reports/claims-to-review.md. A claim word a page does NOT get from its design would
        // still fail check-content.js before it ever reached here.
        const restoredSlug = p.replace(/^\//, '').split('?')[0];
        const restored = db.getDepartments().some(d => d.slug === restoredSlug && d.content &&
            (d.content.sections || /Round 17/.test(d.content.source || '') || d.content.version === 5));
        // Round 5: the client's IVF FAQ asks "What is your success rate?" and answers that no figure is quoted; not a claim
        // Round 14 (client, 5 Dec 2026): "24x7 / Emergency cover" is confirmed for the key-facts band,
        // so the band (already cut out for the places check) is cut here too; a claim word
        // anywhere else on the page — headings, titles, metas, body copy — still fails.
        const claim = textOnly(placeHtml).replace(/What is your success rate\?/g, '').match(BANNED_CLAIMS);
        check(`${label} no claim words${restored ? ' (restored copy: listed in reports/claims-to-review.md)' : ''}`, restored || !claim, claim && claim[0]);
        check(`${label} no testimonials section`, !/speciality-testimonials|testimonial-slider/.test(html));
        // No clock-time slot picker anywhere. Round 8's booking band asks for a Morning / Evening
        // preference (the approved design), which is carried in the same appointment_time field —
        // that one select is allowed; a time input or a "Preferred Time Slot" list is not.
        const bandDay = /<select id="band_day" name="appointment_time">\s*<option value="Morning">Morning<\/option>\s*<option value="Evening">Evening<\/option>\s*<\/select>/;
        const slotHtml = html.replace(bandDay, ' ');
        check(`${label} no time slots`, !/Preferred Time Slot|appointment_time"|type="time"/.test(slotHtml));
        check(`${label} no Montserrat font`, !/Montserrat/i.test(html));
        check(`${label} logo only on white (no white logo)`, !/logo-white/.test(html));
    }

    // Speciality pages: hero + form once, section order
    for (const d of visible) {
        const html = await (await fetch(BASE + '/' + d.slug)).text();
        const forms = (html.match(/id="book-appointment-form-step-1"/g) || []).length;
        const v4 = !!(d.content && d.content.version === 4);
        const v5 = !!(d.content && d.content.version === 5);
        check(`/${d.slug} booking form appears once`, forms === 1, String(forms));
        check(`/${d.slug} hero present`, (v5 ? /class="rd rd-hero/ : v4 ? /class="v4-hero/ : /class="sp-hero /).test(html));
        // Round 22 (version 5): hero, then the key-facts band, then the page's own sections in the
        // order the approved design sets. The anchors are read from the stored content rather than
        // hard-coded, so each rebuilt page is checked against its own section order.
        const v5Anchors = v5 ? Object.values(d.content)
            .filter(v => v && typeof v === 'object' && !Array.isArray(v) && v.anchor)
            .map(v => `id="${v.anchor}"`) : [];
        const order = v5
            ? ['class="rd rd-hero', 'class="rd rd-band"', ...v5Anchors].map(k => html.indexOf(k))
            : v4
                // Round 8: the approved design's order — hero, jump links, key facts, intro + what we look
                // after, cards, facility + alert, FAQs + doctors, booking band, contact + heritage
                ? ['class="v4-hero', 'class="v4-facts"', 'id="overview"', 'id="care"', 'id="facility"', 'id="faqs"', 'id="doctors"', 'class="v4-book"', 'class="v4-section v4-shared"'].map(k => html.indexOf(k))
                : (d.content && d.content.version === 3)
                    ? ['id="overview"', 'id="services"', 'id="highlight"', 'id="urgent"', 'id="faqs"', 'id="doctors"', 'class="cta-band cta-band--v3', 'class="v3-legal"'].map(k => html.indexOf(k))   // Round 5: document order
                    : ['id="overview"', 'id="care"', 'id="journey"', 'id="faqs"', 'class="cta-band"'].map(k => html.indexOf(k));
        const seen = order.filter(i => i !== -1);
        check(`/${d.slug} sections in order (${seen.length} of ${order.length} present)`, seen.length >= 4 && seen.every((v, i, a) => i === 0 || v > a[i - 1]), order.join(','));
        // A page the document gives no FAQs for (Fertility care) has no FAQPage block, by design
        const wantsFaq = (d.faqs || []).some(f => f && f.question && f.answer);
        check(`/${d.slug} ${wantsFaq ? 'FAQPage + ' : 'no FAQPage (no FAQs in the document), '}MedicalWebPage`,
            /"@type":"MedicalWebPage"/.test(html) && wantsFaq === /"@type":"FAQPage"/.test(html));
        check(`/${d.slug} department pre-selected`, new RegExp(`value="${d.id}##[^"]*" selected`).test(html));
    }

    // Doctor pre-selection through Quick Booking (Round 7 roster)
    const q = await (await fetch(BASE + '/book-an-appointment?doctor=dr-veronica-yuel')).text();
    check('Quick Booking pre-selects the doctor', /value="1##Dr\. Veronica Yuel" selected/.test(q));
    check('Quick Booking pre-selects the department (Maternity & Obstetrics, the first of the doctor departments)', /value="26##Maternity &amp; Obstetrics" selected/.test(q));
    /* ROUND-22 HIDDEN: doctor profile pages. The client's final list gives no bio, so there is no
       profile to show and every /doctor/<slug> URL 301s to Find a Doctor. What used to be checked
       here was the profile page's structure; what is checked now is that the page is gone, that
       nothing links to it and that the redirect lands somewhere real. The profile view and its
       tests can come back together: see the commented route in backend/server.js. */
    for (const [slug, onTheList] of [['dr-veronica-yuel', true], ['dr-anuj-gautam', true],
    ['dr-nikita-agarwal', true], ['dr-parul-koumarya', false],
    ['dr-ritu-s-haripriya', false]]) {
        const r = await fetch(BASE + '/doctor/' + slug, { redirect: 'manual' });
        const to = r.headers.get('location') || '';
        check(`/doctor/${slug} 301s to Find a Doctor`, r.status === 301 && to.startsWith('/find-a-doctor'), r.status + ' ' + to);
        check(`/doctor/${slug} lands ${onTheList ? 'on the doctor\'s own card' : 'on the list (no card: not on the list)'}`,
            to === '/find-a-doctor' + (onTheList ? '#' + slug : ''), to);
    }
    check('an unknown doctor slug still 404s rather than redirecting',
        (await fetch(BASE + '/doctor/not-a-real-doctor', { redirect: 'manual' })).status === 404);
    {
        const fad = await (await fetch(BASE + '/find-a-doctor')).text();
        check('every doctor on the list has an anchor to land on',
            ['dr-veronica-yuel', 'dr-geeta-agrawal', 'dr-aanchal-agrawal', 'dr-anuj-gautam', 'dr-nikita-agarwal']
                .every(s => fad.includes(`id="${s}"`)));
        check('the doctor not on the list has no card', !/dr-parul-koumarya|dr-ritu-s-haripriya/.test(fad));
        check('the sitemap lists no doctor profile',
            !(await (await fetch(BASE + '/sitemap.xml')).text()).includes('/doctor/'));
        for (const p of ['/', '/find-a-doctor', '/gynaecology', '/paediatrics-and-neonatology', '/specialities']) {
            check(`${p} links to no doctor profile`, !(await (await fetch(BASE + p)).text()).includes('href="/doctor/'));
        }
    }
    const home = await (await fetch(BASE + '/')).text();
    // Round 21: the hero film was replaced by the Woman Care / Child Care image slides (developer, 7 Dec 2026)
    check('home: image hero (Woman + Child Care slides, desktop + mobile sources)',
        /hero_img\/hero-woman-desktop\.webp/.test(home) && /hero_img\/hero-child-desktop\.webp/.test(home)
        && /hero_img\/hero-woman-mobile\.webp/.test(home) && /hero_img\/hero-child-mobile\.webp/.test(home)
        && !/banner_video\.mp4/.test(home));
    // Round 21 fix: the CMS-driven "Ongoing Campaigns" section auto-slides both active campaigns.
    // ROUND-22 HIDDEN: while index.ejs keeps it commented out it must not render at all (its markup is
    // checked from the data in tests/test_round21.js)
    const homeSrc = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'views', 'index.ejs'), 'utf8');
    if (homeSrc.includes('ROUND-22 HIDDEN: Ongoing Campaigns (restore')) {
        check('home: Ongoing Campaigns hidden (ROUND-22), no section or carousel script', !/id="campaigns"|Ongoing Campaigns|campaignCarousel|data-camp-/.test(home));
    } else {
        check('home: Ongoing Campaigns carousel with two active campaigns', /id="campaigns"/.test(home)
            && /Ongoing Campaigns/.test(home) && (home.match(/class="campaign campaign--/g) || []).length === 2
            && /campaignCarousel/.test(home));
    }
    check('home: Rainbow Bridge slider present', /data-rb-slider/.test(home) && /Rainbow Bridge/.test(home));
    // Round 21: the Awards section renders exactly when at least one award is active (no placeholders in any mode)
    // ROUND-22 HIDDEN: while index.ejs keeps the Awards section commented out it renders in no case
    const awardsHidden = homeSrc.includes('ROUND-22 HIDDEN: Awards (restore');
    check(awardsHidden ? 'home: awards section hidden (ROUND-22)' : 'home: awards section shown only when an award is active',
        /awards-section/.test(home) === (!awardsHidden && (db.getAwards() || []).some(a => a && a.active && a.name))
        && !/award-card--placeholder|to be provided/.test(home));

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
