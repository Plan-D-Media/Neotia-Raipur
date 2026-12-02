/*
 * Round 2 data migration. Idempotent. Run with the server STOPPED:
 *   node tools/round2/migrate.js            -> updates data/database.seed.json and data/database.json
 *   node tools/round2/migrate.js --seed-only
 * Also writes reports/speciality-content.md, public/js/i18n-content.js and data/seo-keywords.json
 * from tools/round2/content.js, so the data, the client doc and the Hindi strings never drift apart.
 */
const fs = require('fs');
const path = require('path');
const { DEPARTMENTS, UI, DEFAULT_JOURNEY } = require('./content');

const ROOT = path.join(__dirname, '..', '..');
const files = [path.join(ROOT, 'data', 'database.seed.json')];
if (!process.argv.includes('--seed-only')) files.push(path.join(ROOT, 'data', 'database.json'));

// SEO for the static pages (pages[] CMS records): <= 60 / <= 155 characters, Raipur-focused, claim-free
const STATIC_SEO = {
    '/': ['Woman and Child Care Centre in Raipur | Neotia Bhagirathi', 'Neotia Bhagirathi Woman and Child Care Centre, Raipur: care for women and children, from pregnancy and childbirth to your child’s growth.'],
    '/specialities': ['Specialities for Women and Children in Raipur | Neotia', 'Woman care, child care and support services at Neotia Bhagirathi Woman and Child Care Centre, Raipur. Find the right speciality and book an appointment.'],
    '/find-a-doctor': ['Find a Doctor in Raipur | Neotia Bhagirathi', 'Search doctors by name or speciality at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment or request a callback.'],
    '/book-an-appointment': ['Book an Appointment | Neotia Bhagirathi Raipur', 'Book an appointment at Neotia Bhagirathi Woman and Child Care Centre, Raipur. Choose the speciality, doctor and date; our team will call to confirm.'],
    '/about': ['About Us | Neotia Bhagirathi Raipur', 'Neotia Bhagirathi Woman and Child Care Centre, Raipur, is part of Neotia Healthcare, from Ambuja Neotia. Our vision, purpose, values and promise.'],
    '/contact': ['Contact Us | Neotia Bhagirathi Raipur', 'Contact Neotia Bhagirathi Woman and Child Care Centre, Raipur: send a message, request a callback or find our address and location.'],
    '/events': ['Events & Outreach | Neotia Bhagirathi Raipur', 'Health camps, awareness classes and community outreach from Neotia Bhagirathi Woman and Child Care Centre, Raipur. Upcoming and past events.'],
    '/search': ['Search Doctors and Specialities | Neotia Bhagirathi', 'Search doctors and specialities at Neotia Bhagirathi Woman and Child Care Centre, Raipur.'],
    '/experience': ['Your Care Experience | Neotia Bhagirathi Raipur', 'How care is planned around children, mothers and their families at Neotia Bhagirathi Woman and Child Care Centre, Raipur.'],
    '/blog': ['Health Articles | Neotia Bhagirathi Raipur', 'Health articles for parents and families from Neotia Bhagirathi Woman and Child Care Centre, Raipur: pregnancy, newborn care and children’s health.'],
    '/faq': ['Frequently Asked Questions | Neotia Bhagirathi Raipur', 'Answers to common questions about appointments, visiting, emergencies and payments at Neotia Bhagirathi Woman and Child Care Centre, Raipur.'],
    '/privacy-and-policies': ['Privacy & Policies | Neotia Bhagirathi Raipur', 'How Neotia Bhagirathi Woman and Child Care Centre, Raipur, handles the personal information you share through this website.'],
    '/disclaimer': ['Disclaimer | Neotia Bhagirathi Raipur', 'Medical disclaimer for the website of Neotia Bhagirathi Woman and Child Care Centre, Raipur.'],
    '/thank-you-for-appointment': ['Appointment Request Received | Neotia Bhagirathi', 'Your appointment request has reached Neotia Bhagirathi Woman and Child Care Centre, Raipur. Our team will call you to confirm.'],
    '/thank-you-for-enquiry': ['Callback Request Received | Neotia Bhagirathi Raipur', 'Your callback request has reached Neotia Bhagirathi Woman and Child Care Centre, Raipur. Our team will call you back.']
};

const en = t => (t && typeof t === 'object' ? t.en : t);
const hi = t => (t && typeof t === 'object' ? t.hi : null);
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

function doctorSeo(doc) {
    let title = `${doc.name} | Neotia Bhagirathi Raipur`;
    if (title.length > 60) title = `${doc.name} | Neotia Bhagirathi`;
    const description = clip(`${doc.name}, ${doc.speciality} at Neotia Bhagirathi Woman and Child Care Centre, Raipur. Book an appointment.`, 148);
    return { title: clip(title, 60), description };
}

// Width/height of a PNG (IHDR) so hero <img> tags can carry explicit dimensions (no layout shift)
function pngSize(publicPath) {
    try {
        const buf = fs.readFileSync(path.join(ROOT, 'frontend', 'public', publicPath.replace(/^\//, '')));
        if (buf.toString('ascii', 1, 4) !== 'PNG') return null;
        return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    } catch (e) { return null; }
}

function migrate(file) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    const changes = [];

    // Departments
    for (const dept of db.departments) {
        const c = DEPARTMENTS[dept.slug];
        if (!c) continue;
        dept.heroImageSide = c.heroImageSide;
        dept.heroImage = dept.banner || '';
        const size = dept.heroImage ? pngSize(dept.heroImage) : null;
        if (size) { dept.heroImageWidth = size.width; dept.heroImageHeight = size.height; }
        dept.tagline = en(c.tagline);
        dept.overview = c.overview.map(en).join('\n\n');
        dept.careFor = c.careFor.map(([name, line]) => ({ name: en(name), line: line ? en(line) : '' }));
        if (c.journey) dept.journey = c.journey.map(j => ({ icon: j.icon, title: en(j.title), text: en(j.text) }));
        else delete dept.journey;
        if (!Array.isArray(dept.media)) dept.media = [];
        dept.seoTitle = c.seoTitle;
        dept.seoDescription = c.seoDescription;
        delete dept.copyPending;
        changes.push('dept ' + dept.slug);
    }

    // Doctors: availability days only where the data has days (no invention)
    for (const doc of db.doctors) {
        if (!doc.availabilityDays && doc.opdDays) {
            const map = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
            doc.availabilityDays = doc.opdDays.split(/[,\s]+/).filter(Boolean).map(d => map[d.slice(0, 3).toLowerCase()] || d).join(', ');
            changes.push('doctor availability ' + doc.slug);
        }
        if (!Array.isArray(doc.awards)) doc.awards = [];
    }

    // Campaigns and awards (homepage slider, /events, awards slider). Empty until the client supplies them.
    if (!Array.isArray(db.campaigns)) db.campaigns = [];
    if (!Array.isArray(db.awards)) db.awards = [];
    db.careJourney = DEFAULT_JOURNEY.map(j => ({ icon: j.icon, title: en(j.title), text: en(j.text) }));

    // Homepage hero (Part G1): the one existing image in public/ that genuinely shows a woman receiving care
    // from a doctor (the Foetal Medicine banner cut-out). One field; the client can replace it with a Raipur photo.
    if (!db.siteInfo.heroImage) {
        db.siteInfo.heroImage = '/upload/fileManager/banner/foetal-medicine-ban.png';
        db.siteInfo.heroImageAlt = 'A doctor reassuring a pregnant woman during a consultation';
    }
    const heroSize = pngSize(db.siteInfo.heroImage);
    if (heroSize) { db.siteInfo.heroImageWidth = heroSize.width; db.siteInfo.heroImageHeight = heroSize.height; }
    // Site info: every social key present so /admin/settings can edit it
    db.siteInfo.socialLinks = Object.assign({ instagram: '', facebook: '', linkedin: '', youtube: '', twitter: '' }, db.siteInfo.socialLinks || {});

    // CMS page records: canonical = url, SEO title/description per page, new /events and /search pages
    const deptBySlug = Object.fromEntries(db.departments.map(d => [d.slug, d]));
    const doctorBySlug = Object.fromEntries(db.doctors.map(d => [d.slug, d]));
    for (const p of db.pages) {
        if (p.url && p.canonicalUrl !== p.url) p.canonicalUrl = p.url;
        if (STATIC_SEO[p.url]) { [p.seoTitle, p.metaDescription] = STATIC_SEO[p.url]; continue; }
        const slug = (p.url || '').replace(/^\//, '');
        if (deptBySlug[slug] && DEPARTMENTS[slug]) { p.seoTitle = deptBySlug[slug].seoTitle; p.metaDescription = deptBySlug[slug].seoDescription; continue; }
        const docSlug = slug.startsWith('doctor/') ? slug.slice(7) : null;
        if (docSlug && doctorBySlug[docSlug]) { const s = doctorSeo(doctorBySlug[docSlug]); p.seoTitle = s.title; p.metaDescription = s.description; continue; }
        if (slug.startsWith('blog-details/')) { p.seoTitle = clip(`${p.title} | Neotia Bhagirathi`, 60); }
    }
    const nextId = () => Math.max(...db.pages.map(p => Number(p.id) || 0)) + 1;
    for (const [url, title, category] of [['/events', 'Events & Outreach', 'News & Updates'], ['/search', 'Search', 'Other Pages']]) {
        if (!db.pages.some(p => p.url === url)) {
            db.pages.push({
                id: nextId(), slug: url.slice(1), title, url, category, type: 'Core Page', status: 'published',
                thumbnail: '', heroImage: '', seoTitle: STATIC_SEO[url][0], metaDescription: STATIC_SEO[url][1],
                canonicalUrl: url, heading: title, subheading: '', content: '', ctaText: 'Book An Appointment', ctaLink: '/book-an-appointment',
                altText: '', indexing: url === '/search' ? 'noindex, follow' : 'index, follow', lastModified: new Date().toISOString(),
                publishedAt: new Date().toISOString(), lastModifiedBy: 'Hospital Administrator', isSystem: true, revisions: []
            });
            changes.push('page ' + url);
        }
    }
    // Thank-you pages should not be indexed
    db.pages.filter(p => /^\/thank-you/.test(p.url || '')).forEach(p => { p.indexing = 'noindex, follow'; });

    fs.writeFileSync(file, JSON.stringify(db, null, 2), 'utf8');
    console.log(path.relative(ROOT, file) + ': ' + changes.length + ' changes');
    return db;
}

let db;
for (const f of files) db = migrate(f);

// reports/speciality-content.md
const lines = ['# Speciality page content (draft – pending client review)', '',
    'Generated by `tools/round2/migrate.js` from `tools/round2/content.js` on ' + new Date().toISOString().slice(0, 10) + '. Edit the source and re-run; do not edit this file by hand.', '',
    'Rules: corporate, warm, plain tone; general information only; no claims, numbers, equipment or outcome statements; Foetal Medicine says nothing about sex determination; Fertility promises no outcome. Items marked "to be confirmed by the hospital" wait for the client’s service lists.', '',
    'Page order follows the menu (Woman Care → Child Care → Support). FAQs are listed in `reports/speciality-faqs.md`.', ''];
const visible = db.departments.filter(d => d.status !== 'draft').sort((a, b) => a.order - b.order);
for (const d of visible) {
    const c = DEPARTMENTS[d.slug]; if (!c) continue;
    lines.push(`## ${d.name} (/${d.slug})`, '', `**Tagline (hero):** ${en(c.tagline)}`, '', '**Overview**', '', ...c.overview.map(en), '', '**What we care for**', '');
    c.careFor.forEach(([n, l]) => lines.push(`- **${en(n)}**${l ? ' – ' + en(l) : ''}`));
    const j = c.journey || DEFAULT_JOURNEY;
    lines.push('', '**Your care journey**', '', ...j.map((s, i) => `${i + 1}. **${en(s.title)}** – ${en(s.text)}`));
    lines.push('', `**SEO title:** ${c.seoTitle} (${c.seoTitle.length})`, `**Meta description:** ${c.seoDescription} (${c.seoDescription.length})`, '');
}
fs.writeFileSync(path.join(ROOT, 'reports', 'speciality-content.md'), lines.join('\n'), 'utf8');

// public/js/i18n-content.js: Hindi for every speciality string (loaded on speciality pages only)
const dict = {};
const add = t => { if (t && typeof t === 'object' && t.hi) dict[t.en] = { hi: t.hi }; };
for (const c of Object.values(DEPARTMENTS)) {
    add(c.tagline); c.overview.forEach(add); c.careFor.forEach(([n, l]) => { add(n); add(l); });
    (c.journey || []).forEach(s => { add(s.title); add(s.text); });
}
DEFAULT_JOURNEY.forEach(s => { add(s.title); add(s.text); });
fs.writeFileSync(path.join(ROOT, 'frontend', 'public', 'js', 'i18n-content.js'),
    '/* Hindi for the speciality page content (departments[].tagline/overview/careFor/journey). Generated by tools/round2/migrate.js from tools/round2/content.js; keys must match the English text exactly. Loaded on speciality pages before i18n.js. */\n' +
    'window.NEOTIA_I18N_EXTRA = Object.assign(window.NEOTIA_I18N_EXTRA || {}, ' + JSON.stringify(dict, null, 1) + ');\n', 'utf8');

// UI strings for i18n.js are printed so they can be pasted into the DICTIONARY block (kept in i18n.js itself)
const missing = UI.filter(t => !fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'js', 'i18n.js'), 'utf8').includes(JSON.stringify(t.en).slice(1, -1)));
if (missing.length) console.log('UI strings not yet in public/js/i18n.js: ' + missing.length);

// data/seo-keywords.json: empty keyword list per public page, for the SEO team
const kwFile = path.join(ROOT, 'data', 'seo-keywords.json');
const kw = fs.existsSync(kwFile) ? JSON.parse(fs.readFileSync(kwFile, 'utf8')) : {};
const routes = [...Object.keys(STATIC_SEO).filter(r => !/thank-you|search/.test(r)), ...visible.map(d => '/' + d.slug), ...db.doctors.map(d => '/doctor/' + d.slug)];
routes.forEach(r => { if (!Array.isArray(kw[r])) kw[r] = []; });
fs.writeFileSync(kwFile, JSON.stringify(kw, null, 2), 'utf8');
console.log('wrote reports/speciality-content.md, public/js/i18n-content.js, data/seo-keywords.json (' + Object.keys(kw).length + ' pages)');
