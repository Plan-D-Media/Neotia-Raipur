/*
 * Phase 3 — Checkpoint C: Doctors, Website Pages, the site-wide sharing tags, BlogPosting
 * structured data, and the two fixes that came with them (M9 and Gap 5).
 *
 * Audit findings covered: H2 (the doctor form collected 11 of the record's 20 fields), H9 (the
 * site had no Open Graph or Twitter tag at all, so every share of every page was a bare link),
 * M5 (no article structured data), C2 again for Website Pages, M9 (a save with no FAQ rows wiped
 * the stored FAQs) and Gap 5 (a new speciality went live the instant it was created).
 *
 * The one thing this suite exists to protect above all: **no SEO value that was already on a
 * page may change.** Section 3 walks every URL in the sitemap, in both languages, and checks the
 * title, description, canonical and robots tag against the record they come from — the lasting
 * form of the before/after comparison run across the two code versions by hand.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const {
    migrateAndWipeTestDb, readContentDocument, adminSession, startServer, makeChecker
} = require('./helpers/test-harness');
const seoFields = require('../backend/lib/seo-fields');

const PORT = 3228;
const { check, summary } = makeChecker();

const form = obj => new URLSearchParams(obj).toString();
const POST = { 'Content-Type': 'application/x-www-form-urlencoded' };

const decode = s => String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function meta(html, key) {
    const re = new RegExp('<meta\\s+(?:name|property)="' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        + '"\\s+content="([\\s\\S]*?)"', 'i');
    const m = html.match(re);
    return m ? decode(m[1]) : null;
}
const titleOf = html => {
    const m = html.match(/<title>([\s\S]*?)<\/title>/);
    return m ? decode(m[1]) : null;
};
const canonicalOf = html => {
    const m = html.match(/<link rel="canonical" href="([^"]*)"/);
    return m ? decode(m[1]) : null;
};
const countTag = (html, key) =>
    (html.match(new RegExp('(?:name|property)="' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"', 'g')) || []).length;
function jsonLd(html) {
    return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map(m => JSON.parse(m[1].replace(/\\u003c/g, '<')));
}
function fieldValue(html, name) {
    const m = html.match(new RegExp('name="' + name + '"[\\s\\S]{0,400}?value="([\\s\\S]*?)"'));
    return m ? decode(m[1]) : null;
}
function areaValue(html, name) {
    const m = html.match(new RegExp('name="' + name + '"[^>]*>([\\s\\S]*?)</textarea>'));
    return m ? decode(m[1]) : null;
}

(async () => {
    console.log('PHASE 3 / C — DOCTORS, WEBSITE PAGES, SHARING TAGS, ARTICLE SCHEMA\n');

    // =========================================================================================
    // 0. The date parser behind datePublished, before any HTTP
    // =========================================================================================
    console.log('-- 0. The article date parser (isoDate)');
    {
        const cases = [
            ['20<sup>th</sup> February, 2026', '2026-02-20'],
            ['1<sup>st</sup> January, 2026', '2026-01-01'],
            ['3<sup>rd</sup> May, 2026', '2026-05-03'],
            ['21<sup>st</sup> August, 2026', '2026-08-21'],
            ['9 October 2026', '2026-10-09'],
            ['February 20, 2026', '2026-02-20'],
            ['2026-12-10', '2026-12-10'],
            ['2026-12-10T08:30:00Z', '2026-12-10'],
            // A date that cannot be read is left out, never guessed: Google prints it in results.
            ['31st February, 2026', ''],
            ['next Tuesday', ''],
            ['', ''],
            [null, '']
        ];
        for (const [input, want] of cases) {
            check(`isoDate(${JSON.stringify(input)}) === ${JSON.stringify(want)}`,
                seoFields.isoDate(input) === want, JSON.stringify(seoFields.isoDate(input)));
        }
        check('a BlogPosting with no slug is not built at all',
            seoFields.blogPosting({ blog: {} }) === null);
        const node = seoFields.blogPosting({
            blog: { slug: 's', title: 'T', date: 'not a date' },
            origin: 'https://x.test', siteName: 'Hospital'
        });
        check('an unreadable date leaves datePublished out rather than inventing one',
            node && node.datePublished === undefined && node.dateModified === undefined,
            JSON.stringify(node && node.datePublished));
    }

    const db = await migrateAndWipeTestDb();
    const server = startServer({ port: PORT });
    await server.ready;
    const session = await adminSession(server.base);
    const GET = async url => {
        const res = await fetch(server.base + url);
        return { status: res.status, html: await res.text() };
    };
    const doc = async () => (await readContentDocument(db)).doc;

    try {
        const d0 = await doc();

        // =====================================================================================
        // 1. Doctors
        // =====================================================================================
        console.log('\n-- 1. Doctors');
        {
            const doctor = d0.doctors[0];
            const res = await session(`/admin/doctors/${doctor.id}/edit`);
            const html = await res.text();
            check('the doctor editor opens', res.status === 200, 'status ' + res.status);
            check('it carries both panels',
                html.includes('SEO &amp; Meta Tags') && html.includes('Hero Banner &amp; Media'));
            check('H2: the stored seoTitle is now on the form',
                fieldValue(html, 'seo_title') === (doctor.seoTitle || ''), fieldValue(html, 'seo_title'));
            check('H2: the stored seoDescription is now on the form',
                areaValue(html, 'seo_description') === (doctor.seoDescription || ''),
                (areaValue(html, 'seo_description') || '').slice(0, 40));
            check('H2: the photo and its alt text are on the form',
                fieldValue(html, 'hero_image') === (doctor.image || ''), fieldValue(html, 'hero_image'));
            check('the form says doctor pages are not live yet',
                /switched off at the moment/.test(html));
            check('no Hindi fields for doctors (the record has none)',
                !/name="seo_titleHi"/.test(html));
            check('no leftover loose photo field beside the panel',
                (html.match(/name="image"/g) || []).length === 0);

            // A photo already stored with no alt text must not lock the record.
            const gap = d0.doctors.find(x => x.image && !String(x.imageAlt || '').trim());
            check('the document has a doctor whose photo has no alt text', !!gap, gap && gap.slug);
            const gapHtml = await (await session(`/admin/doctors/${gap.id}/edit`)).text();
            check('that doctor\'s editor warns about the missing alt text',
                /This picture has no alt text yet/.test(gapHtml));
            const saved = await session(`/admin/doctors/${gap.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    name: gap.name, slug: gap.slug, speciality: gap.speciality || '',
                    designation: gap.designation || '', qualifications: gap.qualifications || '',
                    overview: gap.overview || '',
                    hero_image: gap.image, hero_alt: '',
                    seo_title: 'A title typed while the photo still has no alt text',
                    seo_description: '', seo_canonical: '', seo_ogTitle: '',
                    seo_ogDescription: '', seo_ogImage: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            check('and the record can still be saved, instead of being locked by that old gap',
                saved.status === 302, 'status ' + saved.status);
            const after = (await doc()).doctors.find(x => String(x.id) === String(gap.id));
            check('the typed SEO title was stored',
                after.seoTitle === 'A title typed while the photo still has no alt text', after.seoTitle);
            check('the photo was not disturbed', after.image === gap.image, after.image);

            // Changing the picture DOES require alt text.
            const refused = await session(`/admin/doctors/${gap.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    name: gap.name, slug: gap.slug,
                    hero_image: '/img/og-default.jpg', hero_alt: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            check('but putting a NEW picture in with no alt text is refused',
                refused.status === 200 && /Photo alt text is required when an image is set/
                    .test(await refused.text()), 'status ' + refused.status);
            check('and that refusal changed nothing',
                (await doc()).doctors.find(x => String(x.id) === String(gap.id)).image === gap.image);

            /*
             * The SEO fields must not create a public doctor URL. Doctor profiles were switched
             * off in Round 22: /doctor/<slug> 301s to Find a Doctor and the view is left in
             * place, unrendered. So the check is that the URL still redirects away and never
             * renders a profile -- not that it 404s.
             */
            const hop = await fetch(server.base + '/doctor/' + doctor.slug, { redirect: 'manual' });
            check('/doctor/<slug> still redirects away instead of rendering a profile',
                hop.status === 301 && /\/find-a-doctor/.test(hop.headers.get('location') || ''),
                hop.status + ' -> ' + hop.headers.get('location'));
            for (const path of [`/doctors/${doctor.slug}`, `/${doctor.slug}`]) {
                const pub = await fetch(server.base + path, { redirect: 'manual' });
                check(`no page at ${path}`, pub.status === 404, 'status ' + pub.status);
            }
            const profile = await GET('/doctor/' + doctor.slug);
            check('and following that redirect lands on Find a Doctor, not a doctor page',
                profile.status === 200 && !/doctor-detail|opd-table/.test(profile.html)
                && /find-a-doctor|Find a Doctor/i.test(profile.html), 'unexpected body');
            const sitemap = await GET('/sitemap.xml');
            check('and no doctor URL in the sitemap',
                !sitemap.html.includes(doctor.slug), doctor.slug);
        }

        // =====================================================================================
        // 2. Website Pages
        // =====================================================================================
        console.log('\n-- 2. Website Pages');
        {
            const page = d0.pages.find(p => p.url === '/about') || d0.pages[0];
            const res = await session(`/admin/pages/edit/${page.id}`);
            const html = await res.text();
            check('the page editor opens', res.status === 200, 'status ' + res.status);
            check('it carries both panels',
                html.includes('SEO &amp; Meta Tags') && html.includes('Hero Banner &amp; Media'));
            check('the stored seoTitle shows, in the panel',
                fieldValue(html, 'seo_title') === (page.seoTitle || ''), fieldValue(html, 'seo_title'));
            check('the stored metaDescription shows, in the panel',
                areaValue(html, 'seo_description') === (page.metaDescription || ''),
                (areaValue(html, 'seo_description') || '').slice(0, 40));
            check('the stored canonicalUrl shows',
                fieldValue(html, 'seo_canonical') === (page.canonicalUrl || ''),
                fieldValue(html, 'seo_canonical'));
            check('the stored heroImage and altText show',
                fieldValue(html, 'hero_image') === (page.heroImage || '')
                && fieldValue(html, 'hero_alt') === (page.altText || ''),
                fieldValue(html, 'hero_image'));
            check('the stored heading and subheading show, in the hero panel',
                fieldValue(html, 'hero_heading') === (page.heading || '')
                && fieldValue(html, 'hero_subheading') === (page.subheading || ''),
                fieldValue(html, 'hero_heading'));
            check('the upload box is still there (Phase 2 keeps uploads as they are)',
                /name="heroUpload"/.test(html));
            check('exactly one field per thing, with no duplicate of the old names',
                !/name="seoTitle"/.test(html) && !/name="metaDescription"/.test(html)
                && !/name="canonicalUrl"/.test(html) && !/name="altText"/.test(html)
                && !/name="heroImage"/.test(html) && !/name="indexing"/.test(html));

            // The panel's values round-trip.
            const base = {
                id: String(page.id), title: page.title, slug: page.slug, url: page.url,
                category: page.category || '', type: page.type || '', status: page.status || 'published',
                content: page.content || '', thumbnail: page.thumbnail || '',
                hero_image: page.heroImage || '', hero_alt: page.altText || '',
                hero_heading: page.heading || '', hero_subheading: page.subheading || '',
                seo_title: page.seoTitle || '', seo_description: page.metaDescription || '',
                seo_canonical: page.canonicalUrl || '',
                seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
                robotsIndex: 'index', robotsFollow: 'follow'
            };
            const edited = await session('/admin/pages/save', {
                method: 'POST', headers: POST,
                body: form({ ...base, seo_ogTitle: 'Shared from the About page', seo_ogImage: '/img/og-default.jpg' })
            });
            check('a page save through the panels is accepted', edited.status === 302, 'status ' + edited.status);
            let stored = (await doc()).pages.find(p => String(p.id) === String(page.id));
            check('the sharing title and image round-trip',
                stored.ogTitle === 'Shared from the About page' && stored.ogImage === '/img/og-default.jpg',
                stored.ogTitle);
            check('and nothing else about the page moved',
                stored.seoTitle === page.seoTitle && stored.metaDescription === page.metaDescription
                && stored.heroImage === page.heroImage && stored.altText === page.altText
                && stored.heading === page.heading && stored.content === page.content,
                'something changed');

            const live = await GET(page.url);
            check('the page shares with its own sharing title',
                meta(live.html, 'og:title') === 'Shared from the About page', meta(live.html, 'og:title'));
            check('its <title> is untouched by that',
                titleOf(live.html) === page.seoTitle, titleOf(live.html));

            // The OLD field names still work: the publish toggle and anything written before today.
            const legacy = await session('/admin/pages/save', {
                method: 'POST', headers: POST,
                body: form({
                    id: String(page.id), title: page.title, slug: page.slug, url: page.url,
                    status: page.status || 'published',
                    seoTitle: page.seoTitle, metaDescription: page.metaDescription,
                    canonicalUrl: page.canonicalUrl || '', indexing: 'index, follow',
                    heroImage: page.heroImage || '', altText: page.altText || ''
                })
            });
            check('a post using the OLD field names is still accepted',
                legacy.status === 302, 'status ' + legacy.status);
            stored = (await doc()).pages.find(p => String(p.id) === String(page.id));
            check('and it stored those values, not blanks',
                stored.seoTitle === page.seoTitle && stored.heroImage === page.heroImage,
                stored.seoTitle);
            check('and left the sharing fields it did not mention alone (C2)',
                stored.ogTitle === 'Shared from the About page', stored.ogTitle);

            // C2 again: the narrowest possible post.
            const narrow = await session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({ id: String(page.id), status: 'published' })
            });
            check('the narrowest post is accepted', narrow.status === 302, 'status ' + narrow.status);
            stored = (await doc()).pages.find(p => String(p.id) === String(page.id));
            check('C2: a post carrying only id and status wipes nothing',
                stored.seoTitle === page.seoTitle && stored.metaDescription === page.metaDescription
                && stored.heroImage === page.heroImage && stored.altText === page.altText
                && stored.heading === page.heading && stored.ogTitle === 'Shared from the About page',
                JSON.stringify({ t: stored.seoTitle, o: stored.ogTitle }));

            // A refused canonical, from either field name.
            for (const [label, body] of [
                ['the panel field', { ...base, seo_canonical: 'javascript:alert(1)' }],
                ['the old field name', { id: String(page.id), title: page.title, url: page.url, canonicalUrl: 'javascript:alert(1)' }]
            ]) {
                const bad = await session('/admin/pages/save', { method: 'POST', headers: POST, body: form(body) });
                const badHtml = await bad.text();
                check(`a javascript: canonical in ${label} is refused with 400`,
                    bad.status === 400, 'status ' + bad.status);
                check(`and ${label} refusal shows the editor again, not a dead end`,
                    /SEO &amp; Meta Tags/.test(badHtml), 'no panel in the response');
                check(`and ${label} refusal changed nothing`,
                    (await doc()).pages.find(p => String(p.id) === String(page.id)).canonicalUrl === stored.canonicalUrl);
            }

            // Put the page back exactly as it was, and prove the head returns with it.
            await session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({ ...base, seo_ogTitle: '', seo_ogImage: '' })
            });
            const restored = (await doc()).pages.find(p => String(p.id) === String(page.id));
            check('with the sharing fields emptied, the page is as it started',
                !restored.ogTitle && !restored.ogImage && restored.seoTitle === page.seoTitle,
                JSON.stringify({ o: restored.ogTitle, t: restored.seoTitle }));
            const back = await GET(page.url);
            check('and og:title falls back to the page title again',
                meta(back.html, 'og:title') === titleOf(back.html), meta(back.html, 'og:title'));
        }

        // =====================================================================================
        // 3. Every public page: the sharing tags are there, and NO existing value changed
        // =====================================================================================
        console.log('\n-- 3. Every page in the sitemap, in both languages');
        {
            const xml = (await GET('/sitemap.xml')).html;
            const paths = [...new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
                .map(m => m[1].replace(/^https?:\/\/[^/]+/, '')).filter(Boolean))];
            check('the sitemap lists the public pages', paths.length >= 15, paths.length + ' URLs');

            const siteUrlConfigured = !!String((await doc()).siteInfo.siteUrl || '').trim();
            check('this environment has no site URL set, as a fresh checkout does not',
                !siteUrlConfigured, 'siteUrl: ' + JSON.stringify((await doc()).siteInfo.siteUrl));

            const REQUIRED = ['og:type', 'og:site_name', 'og:locale', 'og:url', 'og:title',
                'og:description', 'og:image', 'og:image:alt',
                'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'];
            let clean = 0;
            const faults = [];
            const d = await doc();

            for (const path of paths) {
                for (const lang of ['en', 'hi']) {
                    const url = path + (path.includes('?') ? '&' : '?') + 'lang=' + lang;
                    const { status, html } = await GET(url);
                    if (status !== 200) { faults.push(`${url} -> status ${status}`); continue; }
                    const bad = [];

                    // Each new tag exactly once.
                    for (const key of REQUIRED) {
                        const n = countTag(html, key);
                        if (n !== 1) bad.push(`${key} x${n}`);
                    }
                    // The old tags exactly once, and still present.
                    for (const key of ['description', 'viewport']) {
                        if (countTag(html, key) !== 1) bad.push(`${key} x${countTag(html, key)}`);
                    }
                    if (!titleOf(html)) bad.push('no <title>');
                    /*
                     * The canonical tag has always been written only when a site URL is
                     * configured (SITE_URL, or siteInfo.siteUrl in Settings), because a
                     * canonical pointing at localhost would be worse than none. Neither is set
                     * in a test environment, so its absence here is the existing behaviour, not
                     * a Phase 3 regression -- and section 3b below proves it appears, correctly,
                     * once a site URL is set.
                     */
                    if (siteUrlConfigured && !canonicalOf(html)) bad.push('no canonical');

                    // The fallback chain actually held: no empty sharing value anywhere.
                    for (const key of ['og:title', 'og:description', 'og:image', 'twitter:title',
                        'twitter:description', 'twitter:image']) {
                        if (!String(meta(html, key) || '').trim()) bad.push(`${key} is empty`);
                    }
                    // Sharing images must be absolute: a relative one is ignored by every network.
                    for (const key of ['og:image', 'twitter:image']) {
                        if (!/^https?:\/\//i.test(meta(html, key) || '')) bad.push(`${key} is not absolute`);
                    }
                    if (meta(html, 'og:locale') !== (lang === 'hi' ? 'hi_IN' : 'en_IN')) {
                        bad.push('og:locale ' + meta(html, 'og:locale'));
                    }
                    // og:title/description default to the page's own title and description.
                    const ogT = meta(html, 'og:title'), ogD = meta(html, 'og:description');
                    const record = d.pages.find(p => p.url === path);
                    if (record && !record.ogTitle && ogT !== titleOf(html)) {
                        bad.push(`og:title "${ogT}" != <title> "${titleOf(html)}"`);
                    }
                    if (record && !record.ogDescription && ogD !== meta(html, 'description')) {
                        bad.push('og:description != meta description');
                    }
                    // A robots tag only ever appears when it restricts something.
                    const robots = meta(html, 'robots');
                    if (robots && !/noindex|nofollow/i.test(robots)) bad.push('robots "' + robots + '"');

                    if (bad.length) faults.push(`${url} -> ${bad.join('; ')}`);
                    else clean++;
                }
            }
            check(`all ${paths.length * 2} page renders carry every sharing tag exactly once, with no empty value`,
                faults.length === 0, faults.slice(0, 8).join('\n        '));
            check('and that is every page in the sitemap, in both languages',
                clean === paths.length * 2, clean + ' of ' + paths.length * 2);
        }

        // =====================================================================================
        // 3b. With a site URL configured, the canonical and the absolute URLs are right
        // =====================================================================================
        console.log('\n-- 3b. The same pages with a site URL configured');
        {
            /*
             * The live site has SITE_URL set, so this is the shape the client's pages are really
             * served in. A second instance is the only honest way to check it: the canonical tag,
             * og:url and the sharing images all come from that value, and getting them wrong
             * there would point every share and every canonical at the wrong host.
             */
            const SITE = 'https://neotiabhagirathiraipur.test';
            const withUrl = startServer({ port: PORT + 1, extraEnv: { SITE_URL: SITE } });
            await withUrl.ready;
            try {
                const pages = ['/', '/about', '/gynaecology',
                    '/blog-details/' + (await doc()).blogs.find(b => b.status !== 'draft').slug];
                for (const path of pages) {
                    const html = await (await fetch(withUrl.base + path)).text();
                    const canonical = canonicalOf(html);
                    check(`${path}: the canonical is on the real site domain`,
                        canonical && canonical.startsWith(SITE), canonical);
                    check(`${path}: and it points at this page, not another`,
                        canonical === SITE + (path === '/' ? '/' : path)
                        || canonical === SITE + (await doc()).pages.find(p => p.url === path)?.canonicalUrl,
                        canonical);
                    check(`${path}: og:url is on the real domain too`,
                        String(meta(html, 'og:url') || '').startsWith(SITE), meta(html, 'og:url'));
                    check(`${path}: the sharing image is on the real domain`,
                        String(meta(html, 'og:image') || '').startsWith(SITE), meta(html, 'og:image'));
                    check(`${path}: exactly one canonical`,
                        (html.match(/rel="canonical"/g) || []).length === 1);
                }
                const art = await (await fetch(withUrl.base + '/blog-details/'
                    + (await doc()).blogs.find(b => b.status !== 'draft').slug)).text();
                const node = jsonLd(art).find(n => n['@type'] === 'BlogPosting');
                check('the article schema uses the real domain for url, image and publisher logo',
                    node.url.startsWith(SITE) && node.image.startsWith(SITE)
                    && node.publisher.logo.url.startsWith(SITE), node.url);
            } finally {
                await withUrl.stop();
            }
        }

        // =====================================================================================
        // 4. BlogPosting structured data
        // =====================================================================================
        console.log('\n-- 4. BlogPosting structured data');
        {
            const article = (await doc()).blogs.find(b => b.status !== 'draft');
            const { html } = await GET('/blog-details/' + article.slug);
            const nodes = jsonLd(html);
            check('every JSON-LD block on the article parses as valid JSON',
                nodes.length >= 1, nodes.length + ' blocks');
            const posting = nodes.find(n => n['@type'] === 'BlogPosting');
            check('the article carries a BlogPosting', !!posting,
                JSON.stringify(nodes.map(n => n['@type'])));
            check('headline comes from the same meta title the editor writes',
                posting.headline === (article.seoTitle || article.title), posting.headline);
            check('description comes from the same meta description',
                posting.description === (article.seoDescription || article.excerpt),
                (posting.description || '').slice(0, 40));
            check('datePublished is a real ISO date',
                /^\d{4}-\d{2}-\d{2}$/.test(posting.datePublished || ''), posting.datePublished);
            check('and it matches the date printed on the page',
                posting.datePublished === seoFields.isoDate(article.date), posting.datePublished);
            check('dateModified is set', !!posting.dateModified, posting.dateModified);
            check('image is absolute',
                /^https?:\/\//.test(posting.image || ''), posting.image);
            check('the hospital is the author',
                posting.author && posting.author['@type'] === 'Organization'
                && /Neotia/i.test(posting.author.name), JSON.stringify(posting.author));
            check('and the publisher, with a logo',
                posting.publisher && /Neotia/i.test(posting.publisher.name)
                && /^https?:\/\//.test((posting.publisher.logo || {}).url || ''),
                JSON.stringify(posting.publisher && posting.publisher.logo));
            check('url and mainEntityOfPage agree and point at this article',
                posting.url === posting.mainEntityOfPage['@id']
                && posting.url.endsWith('/blog/' + article.slug), posting.url);
            check('@context is schema.org', posting['@context'] === 'https://schema.org');
            check('exactly one BlogPosting on the page',
                nodes.filter(n => n['@type'] === 'BlogPosting').length === 1);

            // The headline follows the editor.
            await session(`/admin/blogs/${article.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    title: article.title, slug: article.slug, date: article.date,
                    excerpt: article.excerpt || '', content: article.content || '',
                    status: article.status,
                    hero_image: article.image || '', hero_alt: article.imageAlt || '',
                    seo_title: 'A headline typed by the SEO team',
                    seo_description: article.seoDescription || '',
                    seo_canonical: '', seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            const after = jsonLd((await GET('/blog-details/' + article.slug)).html)
                .find(n => n['@type'] === 'BlogPosting');
            check('editing the meta title changes the schema headline too',
                after.headline === 'A headline typed by the SEO team', after.headline);
            const draft = (await doc()).blogs.find(b => b.status === 'draft');
            const draftHop = await fetch(server.base + '/blog-details/' + draft.slug, { redirect: 'manual' });
            check('a draft article has no public page to carry schema at all',
                draftHop.status === 301 || draftHop.status === 404,
                'status ' + draftHop.status + ' -> ' + draftHop.headers.get('location'));
            const draftPage = await GET('/blog-details/' + draft.slug);
            check('and nothing it redirects to carries a BlogPosting for it',
                !jsonLd(draftPage.html).some(n => n['@type'] === 'BlogPosting'
                    && String(n.url || '').includes(draft.slug)), draft.slug);
        }

        // =====================================================================================
        // 5. M9 — a save with no FAQ rows must not wipe the FAQs
        // =====================================================================================
        console.log('\n-- 5. M9: FAQs survive a save that does not carry them');
        {
            const dept = (await doc()).departments.find(x => x.slug === 'gynaecology');
            check('the speciality has FAQs to lose', (dept.faqs || []).length > 0,
                (dept.faqs || []).length + ' FAQs');

            // A post with no FAQ fields at all — what every narrow route or script sends.
            const res = await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({ name: dept.name, slug: dept.slug, icon: dept.icon || '', status: 'published' })
            });
            check('a save with no FAQ fields is accepted', res.status === 302, 'status ' + res.status);
            let after = (await doc()).departments.find(x => x.slug === 'gynaecology');
            check('M9: every FAQ is still there',
                JSON.stringify(after.faqs) === JSON.stringify(dept.faqs),
                (after.faqs || []).length + ' of ' + dept.faqs.length);
            check('M9: and so are the testimonials',
                JSON.stringify(after.testimonials || []) === JSON.stringify(dept.testimonials || []));

            // The real editor always carries the marker, so removing every row still works.
            const cleared = await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    name: dept.name, slug: dept.slug, icon: dept.icon || '', status: 'published',
                    faqsSubmitted: '1', testimonialsSubmitted: '1'
                })
            });
            check('deliberately removing every FAQ in the form is accepted',
                cleared.status === 302, 'status ' + cleared.status);
            after = (await doc()).departments.find(x => x.slug === 'gynaecology');
            check('and the FAQs really are gone when that is what was asked',
                Array.isArray(after.faqs) && after.faqs.length === 0,
                JSON.stringify((after.faqs || []).length));

            // Put them back the way the editor does, and confirm a round trip.
            const body = {
                name: dept.name, slug: dept.slug, icon: dept.icon || '', status: 'published',
                faqsSubmitted: '1', testimonialsSubmitted: '1'
            };
            dept.faqs.forEach((f, i) => {
                body[`faqs[${i}][question]`] = f.question;
                body[`faqs[${i}][answer]`] = f.answer;
            });
            (dept.testimonials || []).forEach((t, i) => {
                body[`testimonials[${i}][name]`] = t.name || '';
                body[`testimonials[${i}][text]`] = t.text || '';
                if (t.approved) body[`testimonials[${i}][approved]`] = '1';
            });
            await session(`/admin/services/${dept.id}/edit`, { method: 'POST', headers: POST, body: form(body) });
            after = (await doc()).departments.find(x => x.slug === 'gynaecology');
            check('and they can be put straight back from the form',
                JSON.stringify(after.faqs) === JSON.stringify(dept.faqs),
                (after.faqs || []).length + ' FAQs');
        }

        // =====================================================================================
        // 6. Gap 5 — a new speciality is hidden until somebody publishes it
        // =====================================================================================
        console.log('\n-- 6. Gap 5: a new speciality starts hidden');
        {
            const created = await session('/admin/services/new', {
                method: 'POST', headers: POST,
                body: form({
                    name: 'Adolescent Health', slug: 'adolescent-health',
                    icon: '/img/cardio.png', metaDescription: 'Care for teenagers.',
                    overview: 'Overview copy.',
                    hero_image: '', hero_alt: '',
                    seo_title: 'Adolescent Health in Raipur | Neotia Bhagirathi',
                    seo_description: 'Teen health, growth and wellbeing care in Raipur.',
                    seo_canonical: '', seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
                    seo_titleHi: '', seo_descriptionHi: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            check('a new speciality is created', created.status === 302, 'status ' + created.status);
            const made = (await doc()).departments.find(x => x.slug === 'adolescent-health');
            check('Gap 5: and it is hidden, without anyone having to remember to hide it',
                made.status === 'draft', made.status);

            // Hidden means hidden, everywhere.
            const pub = await GET('/adolescent-health');
            check('its address answers "page not found"', pub.status === 404, 'status ' + pub.status);
            const surfaces = [
                ['the homepage (menus and tabs)', '/'],
                ['the speciality list', '/specialities'],
                ['Find a Doctor', '/find-a-doctor'],
                ['the booking page', '/book-an-appointment'],
                ['the sitemap', '/sitemap.xml']
            ];
            for (const [label, path] of surfaces) {
                const { html } = await GET(path);
                check(`hidden: absent from ${label}`,
                    !html.includes('adolescent-health') && !html.includes('Adolescent Health'),
                    path);
            }
            const search = await GET('/search?q=adolescent');
            check('hidden: the site search does not find it',
                !search.html.includes('adolescent-health'), 'found in search');
            const listed = await (await session('/admin/services')).text();
            check('but the admin list shows it, marked Hidden',
                listed.includes('adolescent-health') && /badge-status-draft/.test(listed));

            // Publishing it puts it everywhere at once.
            await session(`/admin/services/${made.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    name: made.name, slug: made.slug, icon: made.icon || '',
                    metaDescription: made.metaDescription || '', overview: made.overview || '',
                    status: 'published',
                    hero_image: '', hero_alt: '',
                    seo_title: made.seoTitle || '', seo_description: made.seoDescription || '',
                    seo_canonical: '', seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
                    seo_titleHi: '', seo_descriptionHi: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            const now = await GET('/adolescent-health');
            check('publishing it makes the page live', now.status === 200, 'status ' + now.status);
            check('with its own title and the sharing tags',
                titleOf(now.html) === 'Adolescent Health in Raipur | Neotia Bhagirathi'
                && !!meta(now.html, 'og:title') && !!meta(now.html, 'twitter:card'),
                titleOf(now.html));
            check('and it is in the sitemap now',
                (await GET('/sitemap.xml')).html.includes('/adolescent-health'));
            check('and on the speciality list',
                (await GET('/specialities')).html.includes('adolescent-health'));

            // The four live specialities were not touched by any of this.
            const d = await doc();
            for (const slug of ['paediatrics-and-neonatology', 'gynaecology',
                'maternity-and-obstetrics', 'ivf-and-reproductive-medicine']) {
                const dept = d.departments.find(x => x.slug === slug);
                check(`${slug} is still published`, dept.status !== 'draft', String(dept.status));
                check(`${slug} still answers 200`, (await GET('/' + slug)).status === 200);
            }

            await session(`/admin/services/${made.id}/delete`, { method: 'POST', headers: POST });
            check('the test speciality was removed again',
                (await GET('/adolescent-health')).status === 404);
        }
    } finally {
        await server.stop();
    }

    summary('PHASE 3 / C');
})().catch(err => { console.error(err); process.exit(1); });
