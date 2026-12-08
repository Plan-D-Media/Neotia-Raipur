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
const ALL_PAGES = ['/', ...SERVICE_PAGES, '/about', '/contact', '/events', '/specialities', '/book-an-appointment', '/find-a-doctor', '/faq', '/blog'];

(async () => {
    console.log('ROUND 21 (design uniformity) CHECKS');

    // ---- 1. Ongoing Campaigns (Round 21 fix: auto-sliding carousel, both campaigns active)
    const home = await (await fetch(BASE + '/')).text();
    const campSec = home.slice(home.indexOf('id="campaigns"'), home.indexOf('</section>', home.indexOf('id="campaigns"')));
    check('campaigns: section present with the CMS heading', /id="campaigns"/.test(home) && />Ongoing Campaigns</.test(home));
    check('campaigns: two active campaigns render as carousel slides',
        (home.match(/class="campaign campaign--/g) || []).length === 2 && home.includes('campaignCarousel')
        && /carousel-item active/.test(home));
    check('campaigns: Mother Care restored word for word (pre-Round-21 slide)',
        home.includes('Care for Mothers, at Every Stage') && home.includes('Support through pregnancy, childbirth and beyond.')
        && />Mother Care</.test(home) && /href="\/maternity-and-obstetrics"[^>]*>Explore Woman Care</.test(home));
    check('campaigns: child-care copy kept word for word',
        home.includes('Caring for Your Child’s Health') && home.includes('Care for newborns, children and teenagers.') && home.includes('>Child Care<'));
    check('campaigns: Child Care button label and URL kept', /href="\/paediatrics-and-neonatology"[^>]*>Explore Paediatrics &amp; Neonatology</.test(home));
    check('campaigns: old carousel order, Mother Care first',
        home.indexOf('Care for Mothers, at Every Stage') < home.indexOf('Caring for Your Child’s Health'));
    check('campaigns: carousel accessibility (roledescription, slide labels, inert, live region)',
        home.includes('aria-roledescription="carousel"') && /aria-label="1 of 2"/.test(home)
        && /aria-label="2 of 2" inert/.test(home) && home.includes('aria-live="off"'));
    check('campaigns: labelled button controls (prev, 2 dots, next) and no pause/play button',
        /data-camp-prev aria-label="Previous campaign"/.test(home) && /data-camp-next aria-label="Next campaign"/.test(home)
        && (home.match(/data-camp-dot=/g) || []).length === 2 && !campSec.includes('data-camp-pause')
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
    check('Find a Doctor: cards use the shared View Profile + Quick Booking row',
        (fad.match(/class="dc-card__actions"/g) || []).length > 0
        && /class="btn btn-brand-secondary btn-sm">View Profile</.test(fad)
        && /class="btn btn-brand-primary btn-sm" aria-label="Quick Booking with /.test(fad)
        && !/class="profile-link"|class="book-app"/.test(fad));
    check("What's New: no flush-bottom, contains its cards", /<section class="whats-new section-padding">/.test(home));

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
    for (const p of SERVICE_PAGES) {
        const h = await (await fetch(BASE + p)).text();
        check(`cards on ${p}: no Read-more button in the server HTML`, !/v4-card__more/.test(h));
        check(`cards on ${p}: body wrappers with ids for aria-controls`, /class="v4-card__body" id="cardBody0"/.test(h));
    }
    const mat = await (await fetch(BASE + '/maternity-and-obstetrics')).text();
    check('cards: full card text present in the HTML (no server-side truncation)',
        mat.includes('Painless Delivery'));

    // ---- 4. Chip row markup (geometry asserted in round21_checks.py)
    for (const p of SERVICE_PAGES.slice(0, 3)) { // IVF has <3 jump links, so no row there
        const h = await (await fetch(BASE + p)).text();
        check(`chips on ${p}: scroll wrapper + single row`, /data-jump-scroll/.test(h) && /v4-jump__row/.test(h));
    }

    // ---- 5. Raipur contact details on every page, no Guwahati leftovers
    const BANNED = ['0361', '361 711', '361-711', 'nbwcccgw', 'Beltola', 'Jayanagar', 'Tripura Road', '9147716299', '91477 16299'];
    for (const p of ALL_PAGES) {
        const h = await (await fetch(BASE + p)).text();
        check(`contacts on ${p}: Raipur email + phone + WhatsApp + address`,
            h.includes('connect.nbwcccrpr@neotiahealthcare.com')
            && (h.includes('tel:+917716515000') || h.includes('tel:07716515000'))
            && h.includes('0771 6515000')
            && h.includes('wa.me/919147246111')
            && h.includes('Mandi Gate, Devendra Nagar'));
        const hit = BANNED.find(b => h.includes(b));
        check(`contacts on ${p}: no Guwahati details`, !hit, hit);
    }

    // ---- Round 21 fix: FAQ + doctors two-column section restored
    // (geometry — FAQ left of doctors at >=1024px, stacked at 375 — is asserted in
    // tools/checks/round21_checks.py with Playwright; here: content, order, schema, chips)
    const dbNow = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.json'), 'utf8'));
    const FAQ_COUNTS = { 'maternity-and-obstetrics': 5, 'gynaecology': 3, 'paediatrics-and-neonatology': 3, 'ivf-and-reproductive-medicine': 6 };
    for (const [slug, n] of Object.entries(FAQ_COUNTS)) {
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
        const dept = dbNow.departments.find(d => d.slug === slug);
        check(`faqs /${slug}: restored wording identical to the Round-17 archive`,
            JSON.stringify(dept.faqs) === JSON.stringify(dept.faqsArchiveRound17));
    }

    // ---- Round 21 fix: cross badge, WhatsApp green, Rainbow Bridge, mobile specialities, hero gap
    // (geometry, colours, contrast and scrolling are checked in the browser: tools/checks/round21_checks.py)
    {
        const h = await (await fetch(BASE + '/')).text();
        const slides = [...h.matchAll(/<div class="carousel-item[^"]*" role="group"[\s\S]*?<\/article>/g)].map(m => m[0]);
        check(`cross badge: one decorative badge per campaign slide (${slides.length} slides)`,
            slides.length >= 2 && slides.every(s => (s.match(/class="campaign__badge"/g) || []).length === 1
                && /<img src="\/img\/big-plus\.png" alt="" class="campaign__badge"[^>]*aria-hidden="true"/.test(s)));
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
        for (const p of SERVICE_PAGES) {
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
        check('footer: Quick Links wording, links and order unchanged',
            JSON.stringify(quick.slice(0, 9)) === JSON.stringify(['/book-an-appointment', '/specialities', '/find-a-doctor', '/about', '/experience', '/blog', '/faq', '/contact', '/admin/login']), quick.join(' '));
        check('footer: column headings unchanged',
            ['Specialities', 'Doctors', 'Quick Links'].every(t => foot.includes(`<h2 class="footer-title">${t}</h2>`)));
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
        si.email === 'connect.nbwcccrpr@neotiahealthcare.com' && si.appointmentNumber === '0771 6515000'
        && si.whatsappNumber === '+91 9147246111' && /Mandi Gate, Devendra Nagar/.test(si.address));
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

    console.log(`\nROUND 21 CHECKS: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
