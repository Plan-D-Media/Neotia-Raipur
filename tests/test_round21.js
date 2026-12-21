/**
 * Round 21 (design uniformity) checks:
 *   1. Homepage "Ongoing Campaigns": only active campaigns render, with the right
 *      heading, button label and URL; inactive campaigns stay off the page.
 *   2. The decorative heading dashes are gone: no dash markup in any rendered
 *      page, no dash rules left in the stylesheets.
 *   3. The "How we care for you" cards: full text in the server HTML, no
 *      Read-more buttons server-side (they are added by JS only), body wrappers
 *      in place for the clamp.
 *   4. The jump-chip row: single-row markup with the scroll wrapper on every
 *      service page that has one. (The one-line-at-1440px geometry check runs in
 *      tools/checks/round21_checks.py with Playwright.)
 *   5. Raipur contact details unchanged on every page; no Guwahati details.
 *   6. tools/round21/sync-content.js is idempotent and touches nothing beyond
 *      siteInfo.homeCampaigns.
 *
 * Needs the server running (PORT, default 3000).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BASE = 'http://localhost:' + (process.env.PORT || 3000);

let pass = 0, fail = 0;
function check(name, ok, info) {
    if (ok) { pass++; console.log('  [PASS]', name); }
    else { fail++; console.log('  [FAIL]', name, info === undefined ? '' : '-> ' + String(info).slice(0, 220)); }
}

const SERVICE_PAGES = ['/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology', '/ivf-and-reproductive-medicine'];
// Round 22: these checks assert Round 21's work on the version-4 speciality markup (v4-card,
// v4-jump, v4-faqs, v4-hero...). A page rebuilt to the approved redesign is on content version 5
// and has a different structure by design, so it is excluded here and covered by
// tests/test_round22.js instead. Nothing is skipped for a page still on version 4.
const seedForVersions = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.json'), 'utf8'));
const isV5 = slugOrPath => {
    const slug = String(slugOrPath).replace(/^\//, '');
    const d = seedForVersions.departments.find(x => x.slug === slug);
    return !!(d && d.content && d.content.version === 5);
};
const V4_SERVICE_PAGES = SERVICE_PAGES.filter(p => !isV5(p));
const ALL_PAGES = ['/', ...SERVICE_PAGES, '/about', '/contact', '/events', '/specialities', '/book-an-appointment', '/find-a-doctor', '/faq', '/blog'];

// ROUND-22 HIDDEN (homepage "Ongoing Campaigns" and "Awards"): while index.ejs keeps a section commented out
// between its markers, the page must not render it, and that section's own checks below run on the same
// template block rendered straight from the data, so they still hold the day the section is restored.
const ejsLib = require(path.join(ROOT, 'node_modules', 'ejs'));
const INDEX_FILE = path.join(ROOT, 'frontend', 'views', 'index.ejs');
const INDEX_SRC = fs.readFileSync(INDEX_FILE, 'utf8');
const hiddenBlock = name => {
    const a = INDEX_SRC.indexOf(`ROUND-22 HIDDEN: ${name} (restore`);
    if (a < 0) return null;
    const end = INDEX_SRC.indexOf(`<% ROUND-22 HIDDEN: ${name} \u2014 end`, a);
    return end < 0 ? null : INDEX_SRC.slice(INDEX_SRC.indexOf('%>', a) + 2, end);
};
const CAMPAIGNS_BLOCK = hiddenBlock('Ongoing Campaigns');
const AWARDS_BLOCK = hiddenBlock('Awards');
const DATA = JSON.parse(fs.readFileSync(fs.existsSync(path.join(ROOT, 'data', 'database.json'))
    ? path.join(ROOT, 'data', 'database.json') : path.join(ROOT, 'data', 'database.seed.json'), 'utf8'));
const PUBLIC = path.join(ROOT, 'frontend', 'public');
const twinFor = ext => src => {   // same rule as webpFor() / avifFor() in backend/server.js
    if (!src || /^https?:/i.test(src) || !/\.(png|jpe?g)$/i.test(src)) return '';
    const c = src.replace(/\.(png|jpe?g)$/i, '.' + ext);
    return fs.existsSync(path.join(PUBLIC, c.replace(/^\//, ''))) ? c : '';
};
const renderHidden = (block, locals) => ejsLib.render(block, locals, { filename: INDEX_FILE });

(async () => {
    console.log('ROUND 21 (design uniformity) CHECKS');

    // ---- 1. Ongoing Campaigns (Round 21 fix: auto-sliding carousel, both campaigns active)
    const home = await (await fetch(BASE + '/')).text();
    if (CAMPAIGNS_BLOCK !== null) {
        check('campaigns (ROUND-22 HIDDEN): no section, heading, slides or carousel script on the homepage (EN + HI)',
            !/id="campaigns"|Ongoing Campaigns|campaignCarousel|class="campaign |data-camp-/.test(home)
            && !/id="campaigns"|campaignCarousel|data-camp-/.test(await (await fetch(BASE + '/?lang=hi')).text()));
        check('campaigns (ROUND-22 HIDDEN): data kept, two active campaigns in siteInfo.homeCampaigns',
            ((DATA.siteInfo.homeCampaigns || {}).items || []).filter(c => c && c.active).length === 2);
    }
    // the section's checks: on the page, or (while hidden) on the block rendered from the data
    const campHome = CAMPAIGNS_BLOCK === null ? home
        : renderHidden(CAMPAIGNS_BLOCK, { siteInfo: DATA.siteInfo, webpFor: twinFor('webp'), avifFor: twinFor('avif') });
    const campSec = campHome.slice(campHome.indexOf('id="campaigns"'), campHome.indexOf('</section>', campHome.indexOf('id="campaigns"')));
    check('campaigns: section present with the CMS heading', /id="campaigns"/.test(campHome) && />Ongoing Campaigns</.test(campHome));
    check('campaigns: two active campaigns render as carousel slides',
        (campHome.match(/class="campaign campaign--/g) || []).length === 2 && campHome.includes('campaignCarousel')
        && /carousel-item active/.test(campHome));
    check('campaigns: Mother Care restored word for word (pre-Round-21 slide)',
        campHome.includes('Care for Mothers, at Every Stage') && campHome.includes('Support through pregnancy, childbirth and beyond.')
        && />Mother Care</.test(campHome) && /href="\/maternity-and-obstetrics"[^>]*>Explore Woman Care</.test(campHome));
    check('campaigns: child-care copy kept word for word',
        campHome.includes('Caring for Your Child’s Health') && campHome.includes('Care for newborns, children and teenagers.') && campHome.includes('>Child Care<'));
    check('campaigns: Child Care button label and URL kept', /href="\/paediatrics-and-neonatology"[^>]*>Explore Paediatrics &amp; Neonatology</.test(campHome));
    check('campaigns: old carousel order, Mother Care first',
        campHome.indexOf('Care for Mothers, at Every Stage') < campHome.indexOf('Caring for Your Child’s Health'));
    check('campaigns: carousel accessibility (roledescription, slide labels, inert, live region)',
        campHome.includes('aria-roledescription="carousel"') && /aria-label="1 of 2"/.test(campHome)
        && /aria-label="2 of 2" inert/.test(campHome) && campHome.includes('aria-live="off"'));
    check('campaigns: labelled button controls (prev, 2 dots, next) and no pause/play button',
        /data-camp-prev aria-label="Previous campaign"/.test(campHome) && /data-camp-next aria-label="Next campaign"/.test(campHome)
        && (campHome.match(/data-camp-dot=/g) || []).length === 2 && !campSec.includes('data-camp-pause')
        && !campSec.includes('hero__pause') && !campSec.includes('pauseBtn'));
    check('campaigns: slide 2 lazy until page load; AVIF + WebP sources; explicit width/height',
        /data-camp-lazy/.test(campSec) && /type="image\/avif" srcset="\/upload\/fileManager\/banner\/foetal-medicine-ban\.avif"/.test(campSec)
        && /type="image\/webp" srcset="\/img\/home-slide-child-care\.webp"/.test(campSec)
        && /width="446" height="440"/.test(campSec) && /width="1920" height="1080"/.test(campSec));
    check('campaigns: internal buttons carry no rel="noopener"', !/rel="noopener"/.test(campSec));
    check('campaigns: old care slider gone', !/data-care-slider|class="care-slide /.test(home));
    // A single active campaign must render the card alone: no carousel, no controls,
    // no autoplay script (proved by rendering the partial directly with mock data).
    const ejs = require(path.join(ROOT, 'node_modules', 'ejs'));
    const partialFile = path.join(ROOT, 'frontend', 'views', 'partials', 'home-campaigns.ejs');
    const mockCamps = (n) => ({
        siteInfo: { homeCampaigns: { heading: 'Ongoing Campaigns', items: [
            { active: true, eyebrow: 'A', title: 'T1', text: 'x', image: '/img/a.jpg', imageSide: 'left', buttonLabel: 'Go', buttonUrl: '/x' },
            { active: n > 1, eyebrow: 'B', title: 'T2', text: 'y', image: '/img/b.jpg', imageSide: 'right', buttonLabel: 'Go2', buttonUrl: '/y' },
            { active: false, title: '' }
        ] } },
        webpFor: () => '', avifFor: () => ''
    });
    const oneActive = await ejs.renderFile(partialFile, mockCamps(1));
    check('campaigns: single active campaign -> card only, no controls or autoplay',
        oneActive.includes('class="campaign campaign--') && !oneActive.includes('campaignCarousel')
        && !oneActive.includes('data-camp-') && !oneActive.includes('carousel-item') && !oneActive.includes('<script>'));
    const twoActive = await ejs.renderFile(partialFile, mockCamps(2));
    check('campaigns: two active campaigns -> carousel with arrows and dots, no pause button',
        twoActive.includes('campaignCarousel') && twoActive.includes('data-camp-next')
        && twoActive.includes('data-camp-dot') && !twoActive.includes('data-camp-pause'));

    // ---- Round 21 fix: back-to-top button removed everywhere; WhatsApp kept with
    // its link and label; Find a Doctor cards use the shared button row
    for (const p of [...ALL_PAGES, '/experience', '/doctor/dr-veronica-yuel', '/find-a-doctor']) {
        const h = await (await fetch(BASE + p)).text();
        check(`no back-to-top button or its script on ${p}`,
            !/class="go-top"|id="goTopBtn"|goTopBtn|Scroll to top button/.test(h));
        if (/class="whatsapp-float"/.test(h)) {
            check(`WhatsApp link and label unchanged on ${p}`,
                /href="https:\/\/wa\.me\/919147246111[^"]*" class="whatsapp-float"[^>]*aria-label="Chat on WhatsApp"/.test(h));
        }
    }
    const fad = await (await fetch(BASE + '/find-a-doctor')).text();
    /* ROUND-22 HIDDEN: doctor profile pages. The shared action row is still the one this round
       introduced, but View Profile is gone from it, so Quick Booking is the only action and the
       row holds exactly one button per card. The old per-card classes must still be absent. */
    check('Find a Doctor: cards use the shared action row, Quick Booking only',
        (fad.match(/class="dc-card__actions"/g) || []).length > 0
        && !/View Profile/.test(fad)
        && /class="btn btn-brand-primary btn-sm" aria-label="Quick Booking with /.test(fad)
        && !/class="profile-link"|class="book-app"/.test(fad));
    // BLOGS HIDDEN: while index.ejs keeps What's New commented out, the section must not render at all
    const whatsNewHidden = INDEX_SRC.includes("BLOGS HIDDEN: What's New (restore");
    check(whatsNewHidden ? "What's New: hidden (BLOGS HIDDEN)" : "What's New: no flush-bottom, contains its cards",
        /<section class="whats-new section-padding">/.test(home) === !whatsNewHidden);

    // ---- Round 21 fix: no em dash renders anywhere public (visible output; HTML
    // comments stripped — code comments are allowed to keep them)
    const DASH_PAGES = [...ALL_PAGES, '/experience', '/doctor/dr-veronica-yuel',
        '/maternity-and-obstetrics?lang=hi', '/gynaecology?lang=hi',
        '/paediatrics-and-neonatology?lang=hi', '/ivf-and-reproductive-medicine?lang=hi'];
    for (const p of DASH_PAGES) {
        const h = (await (await fetch(BASE + p)).text()).replace(/<!--[\s\S]*?-->/g, '');
        check(`no em dash rendered on ${p}`,
            !h.includes('—') && !h.includes('&mdash;') && !h.includes('&#8212;'),
            h.includes('—') ? '...' + h.split('—')[0].slice(-80) + ' —' : '');
    }

    // ---- Round 21 fix: Events & Outreach hidden (commented out, data untouched),
    // contact band on the section token, hero pause button removed
    for (const p of [...ALL_PAGES, '/experience', '/doctor/dr-veronica-yuel', '/search?q=events']) {
        const h = await (await fetch(BASE + p)).text();
        // the hidden page may still state its own name; nothing anywhere may link to it
        const ok = !h.includes('href="/events"') && (p === '/events' || !/Events &amp; Outreach/.test(h));
        check(`no link to the events pages on ${p}`, ok);
    }
    const evRes = await fetch(BASE + '/events');
    const evHtml = await evRes.text();
    check('events page still works (route kept) but carries noindex', evRes.status === 200
        && /<meta name="robots" content="noindex">/.test(evHtml));
    const sitemap = await (await fetch(BASE + '/sitemap.xml')).text();
    check('sitemap has no /events entry', !sitemap.includes('/events'));
    check('home: Rainbow Bridge banner kept, event slides hidden (single slide, no controls)',
        home.includes('data-rb-slider') && home.includes('Rainbow Bridge')
        && !home.includes('rb-slider--multi') && !home.includes('rb-slide--event'));
    check('home: hero has no pause/play button (hover/focus pause handled in script)',
        !home.includes('banner-pauseplay') && !home.includes('data-hero-pause'));

    // ---- 2. Heading dashes gone
    for (const p of ALL_PAGES) {
        const h = await (await fetch(BASE + p)).text();
        check(`no dash markup on ${p}`, !/v4-rule/.test(h));
    }
    const cssDir = path.join(ROOT, 'frontend', 'public', 'css');
    for (const f of ['speciality-v4.css', 'brand.css', 'style.css', 'responsive.css', 'brand-tokens.css']) {
        const css = fs.readFileSync(path.join(cssDir, f), 'utf8');
        check(`no dash rule in ${f}`, !/\.v4-rule\s*\{/.test(css) && !/\.hero__eyebrow::before/.test(css));
    }

    // ---- 3. Cards: full text server-side, clamp/buttons are JS-only
    for (const p of V4_SERVICE_PAGES) {
        const h = await (await fetch(BASE + p)).text();
        check(`cards on ${p}: no Read-more button in the server HTML`, !/v4-card__more/.test(h));
        check(`cards on ${p}: body wrappers with ids for aria-controls`, /class="v4-card__body" id="cardBody0"/.test(h));
    }
    const mat = await (await fetch(BASE + '/maternity-and-obstetrics')).text();
    check('cards: full card text present in the HTML (no server-side truncation)',
        mat.includes('Painless Delivery'));

    // ---- 4. Chip row markup (geometry asserted in round21_checks.py)
    for (const p of V4_SERVICE_PAGES.filter(x => x !== '/ivf-and-reproductive-medicine')) { // IVF has <3 jump links, so no row there
        const h = await (await fetch(BASE + p)).text();
        check(`chips on ${p}: scroll wrapper + single row`, /data-jump-scroll/.test(h) && /v4-jump__row/.test(h));
    }

    // ---- 5. Raipur contact details on every page, no Guwahati leftovers
    const BANNED = ['0361', '361 711', '361-711', 'nbwcccgw', 'Beltola', 'Jayanagar', 'Tripura Road', '9147716299', '91477 16299'];
    for (const p of ALL_PAGES) {
        const h = await (await fetch(BASE + p)).text();
        check(`contacts on ${p}: Raipur email + phone + WhatsApp + address`,
            h.includes('connect.nbwcccrpr@neotiahealthcare.com')
            && h.includes('tel:+917716515000')
            && h.includes('0771 651 5000')
            && h.includes('wa.me/919147246111')
            && h.includes('Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001'));
        const hit = BANNED.find(b => h.includes(b));
        check(`contacts on ${p}: no Guwahati details`, !hit, hit);
    }

    // ---- Round 21 fix: FAQ + doctors two-column section restored
    // (geometry — FAQ left of doctors at >=1024px, stacked at 375 — is asserted in
    // tools/checks/round21_checks.py with Playwright; here: content, order, schema, chips)
    const dbNow = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.json'), 'utf8'));
    const FAQ_COUNTS = { 'maternity-and-obstetrics': 5, 'gynaecology': 3, 'paediatrics-and-neonatology': 3, 'ivf-and-reproductive-medicine': 6 };
    for (const [slug, n] of Object.entries(FAQ_COUNTS)) {
        if (isV5(slug)) continue;   // Round 22: rebuilt page, covered by test_round22.js
        const dept = dbNow.departments.find(d => d.slug === slug);
        const h = await (await fetch(BASE + '/' + slug)).text();
        check(`faqs /${slug}: ${n} accordion items render`, (h.match(/faq-accordion-button/g) || []).length === n, (h.match(/faq-accordion-button/g) || []).length);
        // IVF has no Raipur doctor assigned (pre-existing, Round 19), so its doctors half
        // is absent by data and the FAQs take the full width there.
        if (h.includes('id="doctors"')) {
            check(`faqs /${slug}: two-column section, FAQs before doctors in source order`,
                /v4-faq-section[\s\S]{0,600}?v4-two-col/.test(h) && h.indexOf('id="faqs"') > -1 && h.indexOf('id="doctors"') > h.indexOf('id="faqs"'));
        } else {
            check(`faqs /${slug}: no doctors assigned — FAQ section renders full width`,
                /v4-faq-section[\s\S]{0,600}?v4-one-col/.test(h) && h.includes('id="faqs"'));
        }
        check(`faqs /${slug}: accordion buttons carry aria-expanded + aria-controls`,
            (h.match(/faq-accordion-button" id="faqButton\d+" aria-expanded="false" aria-controls="faqPanel\d+"/g) || []).length === n);
        // FAQPage JSON-LD must equal the visible FAQs and the stored data exactly
        const ldRaw = (h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [])
            .map(s => s.replace(/<\/?script[^>]*>/g, '')).find(t => t.includes('FAQPage'));
        let ldOk = false;
        if (ldRaw) {
            const ld = JSON.parse(ldRaw);
            ldOk = Array.isArray(ld.mainEntity) && ld.mainEntity.length === dept.faqs.length
                && ld.mainEntity.every((q, i) => q.name === dept.faqs[i].question && q.acceptedAnswer.text === dept.faqs[i].answer);
        }
        check(`faqs /${slug}: FAQPage JSON-LD matches the visible FAQs exactly`, ldOk);
        // every chip must jump to a section that exists on the page
        const chipHrefs = [...h.matchAll(/v4-jump__link" href="#([^"]+)"/g)].map(m => m[1]);
        const missing = chipHrefs.filter(id => !h.includes(`id="${id}"`));
        check(`chips /${slug}: every chip target exists (${chipHrefs.length} chips)`, !missing.length, missing.join(', '));
    }
    // the restored wording is byte-identical to the Round-17 archive (= the pre-Round-17 seed)
    for (const slug of ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology']) {
        if (isV5(slug)) continue;   // Round 22: this page carries its own approved FAQs now
        const dept = dbNow.departments.find(d => d.slug === slug);
        check(`faqs /${slug}: restored wording identical to the Round-17 archive`,
            JSON.stringify(dept.faqs) === JSON.stringify(dept.faqsArchiveRound17));
    }

    // ---- Round 21 fix: cross badge, WhatsApp green, Rainbow Bridge, mobile specialities, hero gap
    // (geometry, colours, contrast and scrolling are checked in the browser: tools/checks/round21_checks.py)
    {
        const h = await (await fetch(BASE + '/')).text();
        const campH = CAMPAIGNS_BLOCK === null ? h : campHome;   // ROUND-22 HIDDEN: the campaign markup rendered from the data
        const slides = [...campH.matchAll(/<div class="carousel-item[^"]*" role="group"[\s\S]*?<\/article>/g)].map(m => m[0]);
        // Round 21 fix (campaign cross removed): no cross badge in any slide, and nothing left of it
        // in the styles (geometry and clipping at each width: tools/checks/round21_checks.py)
        const campSecHtml = campH.slice(campH.indexOf('id="campaigns"'), campH.indexOf('</section>', campH.indexOf('id="campaigns"')));
        const brandCss = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'css', 'brand.css'), 'utf8');
        check(`campaign cross removed: no badge or cross image in the campaign section (${slides.length} slides), none left in brand.css`,
            slides.length >= 2 && !/campaign__badge|big-plus|plus-mnemonic/.test(campSecHtml)
            && !/campaign__badge|--badge-(w|h|room)/.test(brandCss));
        // Round 22: read the badge from a page still on version 4; a rebuilt page keeps the same
        // badge through the version-5 markup (.rd-hero-badge), which test_round22.js asserts.
        const badgePage = V4_SERVICE_PAGES[0] || '/maternity-and-obstetrics';
        check(`campaign cross removed: white cross badge on the speciality heroes (${badgePage}) and the header logo kept`,
            /class="v4-hero__badge"/.test(await (await fetch(BASE + badgePage)).text())
            && /<img[^>]+src="\/img\/neotia-raipur-logo\.svg"/.test(h));
        // Round 21 fix (IVF FAQs in two columns): a page with FAQs and no doctors column renders two
        // stacks in one accordion (first half left; DOM order 1..n), the FAQ + doctors pages one stack
        for (const slug of ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology', 'ivf-and-reproductive-medicine']) {
            if (isV5(slug)) continue;   // Round 22: rebuilt page, covered by test_round22.js
            const ph = await (await fetch(BASE + '/' + slug)).text();
            const acc = ph.slice(ph.indexOf('<div class="faq-accordion v4-faqs'), ph.indexOf('</section>', ph.indexOf('<div class="faq-accordion v4-faqs')));
            const hasDocs = /<div id="doctors">/.test(ph);
            const ids = [...acc.matchAll(/id="faqButton(\d+)"/g)].map(m => +m[1]);
            const n = ids.length, half = Math.ceil(n / 2);
            const cols = acc.split('<div class="v4-faqs__col">').slice(1).map(c => [...c.matchAll(/id="faqButton(\d+)"/g)].map(m => +m[1]));
            const ok = hasDocs
                ? !/v4-faqs--split|v4-faqs__col/.test(acc) && /<div class="faq-accordion v4-faqs" data-faq-accordion>/.test(acc)
                : /<div class="faq-accordion v4-faqs v4-faqs--split" data-faq-accordion>/.test(acc) && cols.length === 2
                  && JSON.stringify(cols) === JSON.stringify([ids.slice(0, half), ids.slice(half)]);
            check(`FAQ columns /${slug}: ${hasDocs ? 'with doctors, one stack (unchanged)' : `no doctors, two stacks ${cols.map(c => c.length).join(' + ')} in one accordion`}; ids 0..${n - 1} in DOM order`,
                ok && JSON.stringify(ids) === JSON.stringify([...Array(n).keys()]), JSON.stringify(cols));
        }
        const v4Css = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'css', 'speciality-v4.css'), 'utf8');
        check('IVF FAQs: from 1024px the split accordion is two equal columns with the 48px gap, each column its own stack',
            /\.v4-faq-section \.v4-one-col \.v4-faqs--split \{ max-width: none; display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); gap: 0 48px; align-items: start; \}/.test(v4Css));
        check('IVF FAQs: single-column FAQ accordion left-aligned, two-column width from 1024px (shared rule, v4-one-col only)',
            /\.v4-faq-section \.v4-one-col \.faq-accordion \{ margin-left: 0; margin-right: 0; \}/.test(v4Css)
            && /@media \(min-width: 1024px\) \{\s*\.v4-faq-section \.v4-one-col \.faq-accordion \{ max-width: calc\(\(100% - 48px\) \/ 2\); \}/.test(v4Css));
        check('cross badge: the old about-section cross (abs-1) is gone, the faint plus (abs-2) stays',
            !/class="abs-1"/.test(h) && /class="abs-2"/.test(h));
        const tokens = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'css', 'brand-tokens.css'), 'utf8');
        const header = fs.readFileSync(path.join(ROOT, 'frontend', 'views', 'partials', 'header.ejs'), 'utf8');
        check('WhatsApp green: tokens #25D366 / #1EBE5D, used by the floating button',
            /--whatsapp-green: #25D366;/.test(tokens) && /--whatsapp-green-hover: #1EBE5D;/.test(tokens)
            && /background-color: var\(--whatsapp-green\);/.test(header) && /background-color: var\(--whatsapp-green-hover\);/.test(header));
        check('WhatsApp: link, label and target unchanged',
            /<a href="https:\/\/wa\.me\/919147246111[^"]*" class="whatsapp-float" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">/.test(h));
        const rb = h.slice(h.indexOf('full-banner--rb'), h.indexOf('</picture>', h.indexOf('full-banner--rb')));
        check('Rainbow Bridge: art-directed picture (mobile crop AVIF/WebP srcset, desktop AVIF, WebP fallback), lazy, width/height',
            /<source media="\(max-width: 991px\)" type="image\/avif" srcset="\/img\/rainbow-bridge-m-360\.avif 360w, \/img\/rainbow-bridge-m-479\.avif 479w"/.test(rb)
            && /<source media="\(max-width: 991px\)" type="image\/webp" srcset="\/img\/rainbow-bridge-m-360\.webp 360w, \/img\/rainbow-bridge-m-479\.webp 479w"/.test(rb)
            && /<source type="image\/avif" srcset="\/img\/rainbow-bridge-1039\.avif">/.test(rb)
            && /<img src="\/img\/landing\.webp" alt="Rainbow Bridge community outreach activities" class="full-banner__img" width="1039" height="241" loading="lazy"/.test(rb));
        const imgs = ['rainbow-bridge-1039.avif', 'rainbow-bridge-m-360.avif', 'rainbow-bridge-m-479.avif', 'rainbow-bridge-m-360.webp', 'rainbow-bridge-m-479.webp'];
        const codes = await Promise.all(imgs.map(f => fetch(BASE + '/img/' + f).then(r => r.status)));
        check('Rainbow Bridge: every image in the set is served', codes.every(c => c === 200), codes.join(','));
        check('Rainbow Bridge: wording unchanged',
            h.includes('<h2 class="section-heading fadeInUp animatable">Rainbow Bridge</h2>')
            && h.includes('<p class="rb-subtitle fadeInUp animatable">Social Welfare Initiative</p>')
            && h.includes('To extend support to the needy and underprivileged through comprehensive healthcare services focusing on mothers and children, our initiative encompasses three key wings providing hope, medical care, and developmental support.')
            && h.includes('>Explore Rainbow Bridge</a>'));
        check('specialities: the swipe-row script is loaded on the homepage only',
            /<script src="\/js\/home-specialities\.js[^"]*" defer><\/script>/.test(h)
            && !/home-specialities\.js/.test(await (await fetch(BASE + '/specialities')).text()));
        check('specialities: four specialities, each card one link',
            ['Gynaecology', 'Maternity &amp; Obstetrics', 'IVF &amp; Reproductive Medicine', 'Paediatrics &amp; Neonatology']
                .every(n => new RegExp(`<a class="spl" href="/[a-z-]+" aria-label="${n}">`).test(h)));
    }

    // ---- Round 21 fix: footer links left-aligned, mobile hero order (geometry, alignment and
    // focus order are checked in the browser: tools/checks/round21_checks.py)
    {
        const HERO_SIZES = 'sizes="(max-width: 991px) min(calc(100vw - 24px), 346px), 488px"';
        for (const p of V4_SERVICE_PAGES) {
            const h = await (await fetch(BASE + p)).text();
            const hero = h.slice(h.indexOf('id="specialityHero"'), h.indexOf('</section>', h.indexOf('id="specialityHero"')));
            const img = (hero.match(/<div class="v4-hero__photo">[\s\S]*?<\/picture>/) || [''])[0];
            if (!img) {
                check(`hero ${p}: no photo (brand panel), so no image preload`, /v4-hero__panel/.test(hero) && !/<link rel="preload" as="image"/.test(h));
                continue;
            }
            const avif = (img.match(/<source type="image\/avif" srcset="([^"]+)"/) || [])[1];
            const pre = (h.match(/<link rel="preload" as="image" type="image\/avif" imagesrcset="([^"]+)" imagesizes="([^"]+)" fetchpriority="high">/) || []);
            check(`hero ${p}: AVIF + WebP srcsets with sizes; the img is eager, fetchpriority=high, width/height set`,
                !!avif && img.includes(HERO_SIZES) && /<source type="image\/webp" srcset="[^"]+ \d+w"/.test(img)
                && /<img src="[^"]+" alt="[^"]*" width="\d+" height="\d+" fetchpriority="high"/.test(img) && !/loading="lazy"/.test(img));
            check(`hero ${p}: preload = the same AVIF srcset and sizes (type-gated, one preload only)`,
                pre[1] === avif && 'sizes="' + pre[2] + '"' === HERO_SIZES && (h.match(/<link rel="preload" as="image"/g) || []).length === 1);
            check(`hero ${p}: DOM order kept (breadcrumb -> H1 -> form -> call line -> image)`,
                hero.indexOf('class="crumbs') < hero.indexOf('v4-hero__title') && hero.indexOf('v4-hero__title') < hero.indexOf('v4-hero__card')
                && hero.indexOf('v4-hero__card') < hero.indexOf('v4-hero__call') && hero.indexOf('v4-hero__call') < hero.indexOf('v4-hero__visual'));
        }
        const h = await (await fetch(BASE + '/about')).text();
        const foot = h.slice(h.indexOf('<footer'), h.indexOf('</footer>'));
        const quick = [...foot.slice(foot.indexOf('>Quick Links<')).matchAll(/<li><a href="([^"]+)">/g)].map(m => m[1]);
        // BLOGS HIDDEN: while footer.ejs keeps the Blog link commented out, the list is the same minus /blog
        const blogLinkHidden = fs.readFileSync(path.join(ROOT, 'frontend', 'views', 'partials', 'footer.ejs'), 'utf8').includes('BLOGS HIDDEN: Blog footer link (restore');
        const quickWant = ['/book-an-appointment', '/specialities', '/find-a-doctor', '/about', '/experience', '/blog', '/faq', '/contact', '/admin/login']
            .filter(u => !(blogLinkHidden && u === '/blog'));
        check('footer: Quick Links wording, links and order unchanged' + (blogLinkHidden ? ' (Blog link BLOGS HIDDEN)' : ''),
            JSON.stringify(quick.slice(0, quickWant.length)) === JSON.stringify(quickWant), quick.join(' '));
        // ROUND-22 HIDDEN: the footer Doctors column (no heading, no doctor names); the others share the row evenly
        check('footer: column headings Specialities + Quick Links, no Doctors column (ROUND-22 HIDDEN)',
            ['Specialities', 'Quick Links'].every(t => foot.includes(`<h2 class="footer-title">${t}</h2>`))
            && !foot.includes('<h2 class="footer-title">Doctors</h2>')
            && !(DATA.doctors || []).some(d => d.name && foot.includes(d.name)));
        check('footer: three equal columns from 992px (col-lg-4 x 3), contact full width on tablets',
            (foot.match(/class="col-lg-4 col-md-(?:6|12) mb-4"/g) || []).length === 3 && foot.includes('class="col-lg-4 col-md-12 mb-4"')
            && !/col-lg-[235] col-md/.test(foot));
    }

    // ---- Round 21 (Awards): the three brand-level awards from awards[] (tools/round21/sync-awards.js),
    // source wording from https://neotiahospital.com/awards. Layout is checked in the browser
    // (tools/checks/round21_checks.py).
    {
        const AWARDS = [
            { name: 'Times Brand Icon', detail: 'for leading women & children Healthcare in the eastern region', meta: '2021' },
            { name: 'Top Rated Healthcare Destination in Eastern India for women & children', detail: '', meta: 'The Times Health Survey · 2022' },
            // JOYEE 2026 replaced JOYEE 2023 in place (tools/round21/sync-joyee-2026.js): the headline printed on
            // the client's photo, which is the image of the "Recognition of Excellence for Caregivers by
            // Confederation of Indian Industries (CII)" entry on neotiahospital.com/awards
            { name: 'JOYEE 2026', detail: 'Recognition of Excellence for Caregivers', meta: 'Confederation of Indian Industries (CII) · 2026' }
        ];
        const esc = t => t.replace(/&/g, '&amp;');
        const sectionOf = h => { const i = h.indexOf('awards-section'); return i < 0 ? '' : h.slice(i, h.indexOf('</section>', i)); };
        const awardsHome = AWARDS_BLOCK === null ? home : renderHidden(AWARDS_BLOCK, {
            awards: (DATA.awards || []).filter(a => a && a.active && a.name),
            awardImageSet: img => require(path.join(ROOT, 'backend', 'lib', 'award-images')).sources(img, PUBLIC) });
        if (AWARDS_BLOCK !== null) {
            for (const p of ['/', '/?lang=hi']) {
                check(`awards (ROUND-22 HIDDEN): no Awards section or heading on ${p}`,
                    !/awards-section|award-card|id="awardsTitle"|>Awards</.test(await (await fetch(BASE + p)).text()));
            }
            check('awards (ROUND-22 HIDDEN): data kept, the three awards still active in awards[]',
                (DATA.awards || []).filter(a => a && a.active).length === 3);
        }
        for (const p of AWARDS_BLOCK === null ? ['/', '/?lang=hi'] : ['/ (rendered from the data while hidden)']) {
            const sec = sectionOf(AWARDS_BLOCK === null ? await (await fetch(BASE + p)).text() : awardsHome);
            const cards = [...sec.matchAll(/<li class="award-card">([\s\S]*?)<\/li>/g)].map(m => ({
                name: (m[1].match(/<h3 class="award-card__title">([^<]*)<\/h3>/) || [])[1],
                detail: (m[1].match(/<p class="award-card__detail">([^<]*)<\/p>/) || [, ''])[1],
                meta: (m[1].match(/<p class="award-card__meta">([^<]*)<\/p>/) || [])[1] }));
            check(`awards ${p}: exactly the three awards, source wording, in order (Times Brand Icon, Times Health Survey, JOYEE 2026)`,
                JSON.stringify(cards) === JSON.stringify(AWARDS.map(a => ({ name: esc(a.name), detail: esc(a.detail), meta: esc(a.meta) }))), JSON.stringify(cards));
            check(`awards ${p}: heading "Awards" + the intro line, no carousel`,
                /<h2 class="section-heading mb-1" id="awardsTitle">Awards<\/h2>/.test(sec)
                && sec.includes('<p class="awards-section__intro mb-0">Recognition earned by Neotia Bhagirathi Woman and Child Care Centre</p>')
                && !/owl|data-awards-slider/.test(sec));
            // Round 21 (award images): a photo on every card (JOYEE 2026: the client's photo, alt with the recognition name)
            const lis = [...sec.matchAll(/<li class="award-card">([\s\S]*?)<\/li>/g)].map(m => m[1]);
            const PHOTOS = [['times-brand-icon-2021', 'Times Brand Icon 2021 award', 800, 800],
                ['times-health-survey-2022', 'Top Rated Healthcare Destination in Eastern India for women &amp; children 2022 award', 800, 999],
                ['joyee-2026', 'JOYEE 2026 award, Recognition of Excellence for Caregivers', 800, 1070]];
            PHOTOS.forEach(([slug, alt, w, h], i) => {
                const li = lis[i] || '';
                const ok = li.includes(`<source type="image/avif" srcset="/img/awards/${slug}-400.avif 400w, /img/awards/${slug}-800.avif 800w"`)
                    && li.includes(`<source type="image/webp" srcset="/img/awards/${slug}-400.webp 400w, /img/awards/${slug}-800.webp 800w"`)
                    && li.includes(`src="/img/awards/${slug}-800.jpg" srcset="/img/awards/${slug}-400.jpg 400w, /img/awards/${slug}-800.jpg 800w"`)
                    && li.includes(`alt="${alt}" width="${w}" height="${h}" loading="lazy" decoding="async"`) && !/award-card__icon/.test(li);
                check(`awards ${p}: card ${i + 1} photo, AVIF + WebP + JPEG srcsets, alt "${alt.replace(/&amp;/g, '&')}", width/height, lazy, no icon`, ok, li.slice(0, 200));
            });
            check(`awards ${p}: no icon frame left (every card has its photo)`, !/award-card__media--icon|award-card__icon/.test(sec));
            check(`awards ${p}: no "Raipur", unit name, city or placeholder inside the section`,
                !/Raipur|New Town|Newtown|Rawdon|Kolkata|Guwahati|placeholder|to be provided/i.test(sec.replace(/<[^>]+>/g, ' ')));
        }
        // the award text is word for word on the downloaded source page (import/ is git-ignored: skipped on a fresh clone)
        const srcFile = path.join(ROOT, 'import', 'awards', 'neotia-awards.html');
        if (fs.existsSync(srcFile)) {
            const raw = fs.readFileSync(srcFile, 'utf8');
            const src = raw.replace(/&amp;/g, '&').replace(/\s+/g, ' ');
            // the JOYEE 2026 entry's only image is the client's photo (byte-identical; checked in the report)
            check('awards: the source entry "Recognition of Excellence for Caregivers by ... (CII)" is followed by the joyee-awards-2026 image',
                /<p>Recognition of Excellence for Caregivers by Confederation of Indian Industries \(CII\)<\/p>\s*<div class="row">\s*<div class="col-md-6"><a class="glightbox" href="[^"]*joyee-awards-2026-zoom-jpg\.jpg"/.test(raw));
            const phrases = ['Times Brand Icon 2021 for leading women & children Healthcare in the eastern region',
                'Top Rated Healthcare Destination in Eastern India for women & children by The Times Health Survey 2022',
                '<p>Recognition of Excellence for Caregivers by Confederation of Indian Industries (CII)</p>'];
            const missing = phrases.filter(t => !src.includes(t));
            check('awards: every card phrase is on the source page word for word', !missing.length, missing.join(' | '));
        }
        // every award image file referenced on the homepage is served
        const homeImgs = [...new Set([...sectionOf(awardsHome).matchAll(/\/img\/awards\/[a-z0-9-]+\.(?:avif|webp|jpg)/g)].map(m => m[0]))];
        const missingImgs = [];
        for (const u of homeImgs) { const r = await fetch(BASE + u); if (r.status !== 200 || !/^image\//.test(r.headers.get('content-type') || '')) missingImgs.push(u + ' ' + r.status); }
        check(`awards: all ${homeImgs.length} award image files served (3 awards x 2 widths x AVIF/WebP/JPEG)`, homeImgs.length === 18 && !missingImgs.length, missingImgs.join(' '));
        const seedAw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.seed.json'), 'utf8')).awards;
        check('awards: seed holds the three (name, body, year, icon, active), same order',
            Array.isArray(seedAw) && seedAw.length === 3 && seedAw.every(a => a.active === true && a.icon === 'award' && 'body' in a && 'year' in a)
            && seedAw.map(a => a.name).join('|') === AWARDS.map(a => a.name).join('|'));
        // only the homepage has an awards section (no new sections elsewhere)
        for (const p of ALL_PAGES.filter(x => x !== '/').concat(['/experience', '/doctor/dr-veronica-yuel'])) {
            check(`no awards section on ${p}`, !/awards-section|award-card/.test(await (await fetch(BASE + p)).text()));
        }
        // no placeholder text renders anywhere (every sitemap page + the main pages; tags, scripts,
        // styles and comments stripped, so input placeholder attributes and ::placeholder CSS don't count)
        const smUrls = [...(await (await fetch(BASE + '/sitemap.xml')).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
        const crawl = [...new Set([...smUrls, ...ALL_PAGES, '/experience', '/search?q=ivf'])];
        const withPlaceholder = [], withJoyee2023 = [];
        for (const p of crawl) {
            const h = (await (await fetch(BASE + p)).text()).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
            if (/placeholder|to be provided/i.test(h.replace(/<[^>]+>/g, ' ')) || /placeholder-frame|award-card--placeholder|event-card--placeholder/.test(h)) withPlaceholder.push(p);
            if (/JOYEE 2023/i.test(h)) withJoyee2023.push(p);
        }
        check(`no "Placeholder" / "to be provided" text on any of ${crawl.length} pages`, !withPlaceholder.length, withPlaceholder.join(' '));
        check(`"JOYEE 2023" renders on none of the ${crawl.length} pages (nor in the Hindi homepage)`,
            !withJoyee2023.length && !/JOYEE 2023/i.test(await (await fetch(BASE + '/?lang=hi')).text()), withJoyee2023.join(' '));
    }

    // ---- Round 21 (IVF hero image): the couple cut-out in the same v4 hero frame as the other pages
    {
        const h = await (await fetch(BASE + '/ivf-and-reproductive-medicine')).text();
        const hero = h.slice(h.indexOf('id="specialityHero"'), h.indexOf('</section>', h.indexOf('id="specialityHero"')));
        check('IVF hero: the photo frame (no brand panel), same blocks + badge as the other pages',
            !/v4-hero--no-image|v4-hero__panel/.test(hero) && /v4-hero__block--blue/.test(hero) && /v4-hero__block--sand/.test(hero) && /v4-hero__badge/.test(hero));
        check('IVF hero: AVIF + WebP srcsets (360w + 620w), PNG fallback, alt, 620x538, fetchpriority high, not lazy',
            hero.includes('<source type="image/avif" srcset="/img/ivf-hero-360.avif 360w, /img/ivf-hero.avif 620w"')
            && hero.includes('<source type="image/webp" srcset="/img/ivf-hero-360.webp 360w, /img/ivf-hero.webp 620w"')
            && hero.includes('<img src="/img/ivf-hero.png" alt="Couple smiling together while holding a pregnancy test" width="620" height="538" fetchpriority="high" decoding="async">')
            && !/loading="lazy"/.test(hero));
        check('IVF hero: preload = the same AVIF srcset (one image preload)',
            h.includes('<link rel="preload" as="image" type="image/avif" imagesrcset="/img/ivf-hero-360.avif 360w, /img/ivf-hero.avif 620w"')
            && (h.match(/<link rel="preload" as="image"/g) || []).length === 1);
        const bad = [];
        for (const f of ['ivf-hero.png', 'ivf-hero.webp', 'ivf-hero.avif', 'ivf-hero-360.avif', 'ivf-hero-360.webp']) {
            const r = await fetch(BASE + '/img/' + f); if (r.status !== 200) bad.push(f + ' ' + r.status);
        }
        check('IVF hero: all five image files served', !bad.length, bad.join(' '));
        check('IVF page text unchanged (H1 "Fertility care", form, call line)', /<h1 class="v4-hero__title">Fertility care<\/h1>/.test(hero)
            && /v4-hero__card/.test(hero) && /Prefer to talk\?/.test(hero));
    }

    // ---- 6. Sync script idempotence + siteInfo safety
    const dbFile = path.join(ROOT, 'data', 'database.json');
    const seedFile = path.join(ROOT, 'data', 'database.seed.json');
    const before = { db: fs.readFileSync(dbFile, 'utf8'), seed: fs.readFileSync(seedFile, 'utf8') };
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'sync-content.js')], { stdio: 'pipe' });
    check('sync: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    const si = JSON.parse(before.db).siteInfo;
    check('sync: contact details in siteInfo untouched',
        si.email === 'connect.nbwcccrpr@neotiahealthcare.com' && si.appointmentNumber === '0771 651 5000'
        && si.whatsappNumber === '+91 91472 46111' && si.address === 'Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001');
    check('sync: homeCampaigns carousel state (2 active of 3 slots, Mother Care first)',
        si.homeCampaigns && si.homeCampaigns.items.length === 3 && si.homeCampaigns.items.filter(c => c.active).length === 2
        && si.homeCampaigns.items[0].title === 'Care for Mothers, at Every Stage'
        && si.homeCampaigns.items[1].title === 'Caring for Your Child’s Health');
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'restore-faqs.js')], { stdio: 'pipe' });
    check('restore-faqs: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'restore-campaign-slider.js')], { stdio: 'pipe' });
    check('restore-campaign-slider: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'fix-em-dashes.js')], { stdio: 'pipe' });
    check('fix-em-dashes: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'sync-awards.js')], { stdio: 'pipe' });
    check('sync-awards: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'sync-award-images.js')], { stdio: 'pipe' });
    check('sync-award-images: second run changes nothing in the data (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'sync-joyee-2026.js')], { stdio: 'pipe' });
    check('sync-joyee-2026: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'round21', 'sync-ivf-hero.js')], { stdio: 'pipe' });
    check('sync-ivf-hero: second run changes nothing (idempotent)',
        fs.readFileSync(dbFile, 'utf8') === before.db && fs.readFileSync(seedFile, 'utf8') === before.seed);

    console.log(`\nROUND 21 CHECKS: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
