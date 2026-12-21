/*
 * Phase 3 — Checkpoint B: Clinical Services on the shared panels.
 *
 * Audit findings covered: H3 (the content type the business is built on had no SEO field and no
 * hero field at all) and H4 (the three fields the form did offer are inert on all four live
 * speciality pages, with nothing to say so).
 *
 * The risk this suite exists to contain is narrow and real: the speciality hero lives in a
 * DIFFERENT field depending on the page's content version — version 5 keeps it in
 * content.hero.*, version 4 in heroImage*. Map it wrongly and an editor who fills in "Hero
 * image" either sees no change at all, or replaces a live hero with nothing. So:
 *
 *   - every live page's editor is checked against the field its own template reads;
 *   - saving a page back unchanged through the real form must leave the rendered page
 *     byte-identical, head, body, JSON-LD and all;
 *   - writing content.hero.image must not disturb one word of the page's section copy.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const {
    migrateAndWipeTestDb, readContentDocument, adminSession, startServer, makeChecker
} = require('./helpers/test-harness');
const seoFields = require('../backend/lib/seo-fields');

const PORT = 3227;
const { check, summary } = makeChecker();

const form = obj => new URLSearchParams(obj).toString();
const POST = { 'Content-Type': 'application/x-www-form-urlencoded' };

const decodeEntities = s => String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function meta(html, selector) {
    const re = new RegExp('<meta\\s+(?:name|property)="' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s+content="([\\s\\S]*?)"', 'i');
    const m = html.match(re);
    return m ? decodeEntities(m[1]) : null;
}
const titleOf = html => {
    const m = html.match(/<title>([\s\S]*?)<\/title>/);
    return m ? decodeEntities(m[1]) : null;
};
/** Every JSON-LD block on the page, parsed. Proves the structured data is valid as well as equal. */
function jsonLd(html) {
    return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map(m => JSON.parse(m[1].replace(/\\u003c/g, '<')));
}
/** CSRF tokens are minted per request; everything else must match exactly. */
const normalise = html => String(html)
    .replace(/name="csrf_token" value="[0-9a-f]+"/g, 'name="csrf_token" value="CSRF"')
    .replace(/NEOTIA_CSRF\s*=\s*"[0-9a-f]+"/g, 'NEOTIA_CSRF="CSRF"');

/** A form value read back out of a rendered admin page. */
function fieldValue(html, idOrName, { byId = false } = {}) {
    const re = byId
        ? new RegExp('id="' + idOrName + '"[\\s\\S]{0,400}?value="([\\s\\S]*?)"')
        : new RegExp('name="' + idOrName + '"[\\s\\S]{0,400}?value="([\\s\\S]*?)"');
    const m = html.match(re);
    return m ? decodeEntities(m[1]) : null;
}
function areaValue(html, name) {
    const m = html.match(new RegExp('name="' + name + '"[^>]*>([\\s\\S]*?)</textarea>'));
    return m ? decodeEntities(m[1]) : null;
}

const LIVE_SLUGS = [
    'paediatrics-and-neonatology', 'gynaecology', 'maternity-and-obstetrics',
    'ivf-and-reproductive-medicine'
];

/**
 * Rebuild the exact form post the browser would send for a department, from the stored record.
 * Including the FAQ and testimonial rows, because the real editor always carries them and a
 * post without them replaces the stored lists with empty ones (finding M9, a known open issue
 * this phase does not change).
 */
function postBodyFor(dept) {
    const hero = seoFields.heroMap('department', dept);
    const seo = seoFields.seoMap('department');
    const val = f => {
        const v = f ? seoFields.get(dept, f) : undefined;
        return v === undefined || v === null ? '' : String(v);
    };
    const body = {
        name: dept.name || '',
        slug: dept.slug || '',
        icon: dept.icon || '',
        metaDescription: dept.metaDescription || '',
        overview: dept.overview || '',
        hero_image: val(hero.image),
        hero_imageMobile: val(hero.imageMobile),
        hero_alt: val(hero.alt),
        hero_width: val(hero.width),
        hero_height: val(hero.height),
        seo_title: val(seo.title),
        seo_description: val(seo.description),
        seo_canonical: val(seo.canonical),
        seo_ogTitle: val(seo.ogTitle),
        seo_ogDescription: val(seo.ogDescription),
        seo_ogImage: val(seo.ogImage),
        seo_titleHi: val(seo.titleHi),
        seo_descriptionHi: val(seo.descriptionHi),
        ...seoFields.splitIndexing(val(seo.indexing)).index === 'noindex'
            ? { robotsIndex: 'noindex' } : { robotsIndex: 'index' },
        ...seoFields.splitIndexing(val(seo.indexing)).follow === 'nofollow'
            ? { robotsFollow: 'nofollow' } : { robotsFollow: 'follow' }
    };
    if (hero.heading) body.hero_heading = val(hero.heading);
    // Gap 5: the real form always carries the publish switch, so a round-trip must too.
    body.status = dept.status === 'draft' ? 'draft' : 'published';
    // M9: and the markers that say "this post carries the FAQ and testimonial sections".
    body.faqsSubmitted = '1';
    body.testimonialsSubmitted = '1';
    (dept.faqs || []).forEach((f, i) => {
        body[`faqs[${i}][question]`] = f.question;
        body[`faqs[${i}][answer]`] = f.answer;
    });
    (dept.testimonials || []).forEach((t, i) => {
        body[`testimonials[${i}][name]`] = t.name || '';
        body[`testimonials[${i}][text]`] = t.text || '';
        if (t.approved) body[`testimonials[${i}][approved]`] = '1';
    });
    return body;
}

(async () => {
    console.log('PHASE 3 / B — CLINICAL SERVICES: HERO + SEO PANELS, v4 / v5 MAPPING\n');

    // =========================================================================================
    // 1. The mapping, before any HTTP
    // =========================================================================================
    console.log('-- 1. The version-dependent hero mapping');
    {
        const cases = [
            [5, 'content.hero.image', 'content.hero.alt', 'content.h1'],
            [4, 'heroImage', 'heroImageAlt', 'content.h1'],
            [3, 'heroImage', 'heroImageAlt', null],
            [0, 'heroImage', 'heroImageAlt', null]
        ];
        for (const [version, image, alt, heading] of cases) {
            const map = seoFields.heroMapFor(version ? { content: { version } } : {});
            check(`content version ${version || 'none'}: hero image -> ${image}`,
                map.image === image, map.image);
            check(`content version ${version || 'none'}: hero alt -> ${alt}`, map.alt === alt, map.alt);
            check(`content version ${version || 'none'}: heading -> ${heading || '(not offered)'}`,
                map.heading === heading, String(map.heading));
        }
        // Hindi is offered for specialities and nothing else.
        check('specialities offer Hindi meta title and description',
            seoFields.seoMap('department').titleHi === 'seoTitleHi'
            && seoFields.seoMap('department').descriptionHi === 'seoDescriptionHi');
    }

    const db = await migrateAndWipeTestDb();
    const server = startServer({ port: PORT });
    await server.ready;
    const session = await adminSession(server.base);
    const GET = async url => {
        const res = await fetch(server.base + url);
        return { status: res.status, html: await res.text() };
    };
    const stored = async slug => {
        const { doc } = await readContentDocument(db);
        return doc.departments.find(d => d.slug === slug);
    };

    try {
        const { doc } = await readContentDocument(db);
        const live = LIVE_SLUGS.map(slug => doc.departments.find(d => d.slug === slug));
        for (let i = 0; i < LIVE_SLUGS.length; i++) {
            if (!live[i]) throw new Error('missing live speciality in the seed: ' + LIVE_SLUGS[i]);
        }

        // =====================================================================================
        // 2. The editor shows the field the page actually reads
        // =====================================================================================
        console.log('\n-- 2. Each live speciality editor is bound to its own template\'s field');
        for (const dept of live) {
            const res = await session(`/admin/services/${dept.id}/edit`);
            const html = await res.text();
            const version = Number(dept.content && dept.content.version) || 0;
            check(`${dept.slug} (v${version}): the editor opens`, res.status === 200, 'status ' + res.status);
            check(`${dept.slug}: both panels are on the form`,
                html.includes('SEO &amp; Meta Tags') && html.includes('Hero Banner &amp; Media'));

            const map = seoFields.heroMap('department', dept);
            const expectedImage = String(seoFields.get(dept, map.image) || '');
            const expectedAlt = String(seoFields.get(dept, map.alt) || '');
            check(`${dept.slug}: the hero box holds the picture the live page shows (${map.image})`,
                fieldValue(html, 'hero-image', { byId: true }) === expectedImage,
                fieldValue(html, 'hero-image', { byId: true }));
            check(`${dept.slug}: the alt box holds the live alt text (${map.alt})`,
                fieldValue(html, 'hero-alt', { byId: true }) === expectedAlt, expectedAlt.slice(0, 40));

            if (version === 5) {
                // The three redesigned pages still carry an old, unused heroImage banner path.
                // Showing THAT in the editor would be the trap: the person edits it, saves, and
                // the live hero does not move.
                check(`${dept.slug}: the stale unused heroImage is NOT what the box shows`,
                    !!dept.heroImage && fieldValue(html, 'hero-image', { byId: true }) !== dept.heroImage,
                    'stale: ' + dept.heroImage);
            }

            check(`${dept.slug}: the stored seoTitle is in the Meta title box`,
                fieldValue(html, 'seo_title') === (dept.seoTitle || ''), fieldValue(html, 'seo_title'));
            check(`${dept.slug}: the stored seoDescription is in the Meta description box`,
                areaValue(html, 'seo_description') === (dept.seoDescription || ''),
                (areaValue(html, 'seo_description') || '').slice(0, 40));
            check(`${dept.slug}: the Hindi title and description boxes are offered`,
                /name="seo_titleHi"/.test(html) && /name="seo_descriptionHi"/.test(html));

            // H4: the inert fields are kept, but labelled for what they are, and the form says
            // which of its boxes this page actually shows.
            check(`${dept.slug}: metaDescription is kept and relabelled "Card summary"`,
                html.includes('Card summary') && areaValue(html, 'metaDescription') === (dept.metaDescription || ''),
                (areaValue(html, 'metaDescription') || '').slice(0, 30));
            check(`${dept.slug}: it says the card summary is not the search description`,
                html.includes('<strong>This is not the search description.</strong>'));
            check(`${dept.slug}: overview is kept and marked as older-layout only`,
                html.includes('older layout only')
                && areaValue(html, 'overview') === (dept.overview || ''));
            check(`${dept.slug}: a "what is live on this page" note is shown`,
                html.includes('What is live on this page'));

            // One box per thing.
            for (const name of ['seo_title', 'seo_description', 'hero_alt', 'slug', 'metaDescription']) {
                check(`${dept.slug}: exactly one ${name} field`,
                    html.split('name="' + name + '"').length - 1 === 1,
                    html.split('name="' + name + '"').length - 1);
            }
            check(`${dept.slug}: no leftover raw seoTitle / heroImage field beside the panels`,
                !/name="seoTitle"/.test(html) && !/name="heroImage"/.test(html)
                && !/name="seoDescription"/.test(html) && !/name="heroImageAlt"/.test(html));
        }

        // =====================================================================================
        // 3. The four live pages are byte-identical after a no-op save through the real form
        // =====================================================================================
        console.log('\n-- 3. Saving a page back unchanged leaves the rendered page identical');
        for (const dept of live) {
            const before = {};
            for (const lang of ['en', 'hi']) {
                before[lang] = normalise((await GET(`/${dept.slug}?lang=${lang}`)).html);
            }
            const ldBefore = JSON.stringify(jsonLd(before.en));

            const res = await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST, body: form(postBodyFor(dept))
            });
            check(`${dept.slug}: the no-op save is accepted`, res.status === 302, 'status ' + res.status);

            for (const lang of ['en', 'hi']) {
                const after = normalise((await GET(`/${dept.slug}?lang=${lang}`)).html);
                const same = after === before[lang];
                let detail = '';
                if (!same) {
                    const a = before[lang].split('\n'), b = after.split('\n');
                    const lines = [];
                    for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) lines.push(i + 1);
                    detail = 'lines ' + lines.slice(0, 10).join(', ') + ' | '
                        + (b[lines[0] - 1] || '').trim().slice(0, 120);
                }
                check(`${dept.slug} (${lang}): rendered HTML is byte-identical after the save`, same, detail);
            }
            check(`${dept.slug}: the JSON-LD is unchanged and still valid`,
                JSON.stringify(jsonLd(normalise((await GET('/' + dept.slug)).html))) === ldBefore);

            // and the document itself kept its content block whole
            const after = await stored(dept.slug);
            check(`${dept.slug}: the page's content block is untouched`,
                JSON.stringify(after.content) === JSON.stringify(dept.content),
                'content changed');
            check(`${dept.slug}: the FAQs survived the save`,
                JSON.stringify(after.faqs || []) === JSON.stringify(dept.faqs || []),
                (after.faqs || []).length + ' vs ' + (dept.faqs || []).length);
        }

        // =====================================================================================
        // 4. Editing the hero actually moves the picture on the page — per version
        // =====================================================================================
        console.log('\n-- 4. A hero edit reaches the live page, for both layouts');
        {
            const v5dept = live.find(d => Number(d.content && d.content.version) === 5);
            const sections = JSON.stringify(v5dept.content.sections || v5dept.content);
            const res = await session(`/admin/services/${v5dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    ...postBodyFor(v5dept),
                    hero_image: '/img/og-default.jpg',
                    hero_alt: 'A replacement hero for the test'
                })
            });
            check('v5: the hero edit is accepted', res.status === 302, 'status ' + res.status);
            const after = await stored(v5dept.slug);
            check('v5: the new picture went into content.hero.image, not heroImage',
                after.content.hero.image === '/img/og-default.jpg' && after.heroImage === v5dept.heroImage,
                JSON.stringify({ hero: after.content.hero.image, legacy: after.heroImage }));
            check('v5: content.hero kept its width and height',
                after.content.hero.width === v5dept.content.hero.width
                && after.content.hero.height === v5dept.content.hero.height);
            check('v5: NOT ONE WORD of the page\'s section copy was disturbed',
                JSON.stringify(after.content.sections || after.content).length > 0
                && JSON.stringify(after.content.sections || '') === JSON.stringify(v5dept.content.sections || ''),
                'sections changed');
            const { html } = await GET('/' + v5dept.slug);
            check('v5: the new picture is on the page',
                html.includes('/img/og-default.jpg'), 'not found in HTML');
            check('v5: and in og:image',
                meta(html, 'og:image') === server.base + '/img/og-default.jpg', meta(html, 'og:image'));
            check('v5: the new alt text is on the page',
                html.includes('A replacement hero for the test'));

            // put it back and prove the page returns to exactly what it was
            const backBefore = normalise((await GET('/' + v5dept.slug)).html);
            await session(`/admin/services/${v5dept.id}/edit`, {
                method: 'POST', headers: POST, body: form(postBodyFor(v5dept))
            });
            const restored = await stored(v5dept.slug);
            check('v5: the original hero can be put straight back',
                restored.content.hero.image === v5dept.content.hero.image
                && restored.content.hero.alt === v5dept.content.hero.alt,
                restored.content.hero.image);
            check('v5: and the page is no longer showing the test picture',
                !(await GET('/' + v5dept.slug)).html.includes('/img/og-default.jpg')
                && backBefore.includes('/img/og-default.jpg'));
        }
        {
            const v4dept = live.find(d => Number(d.content && d.content.version) === 4);
            check('there is a version-4 page to test (IVF)', !!v4dept, v4dept && v4dept.slug);
            const res = await session(`/admin/services/${v4dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    ...postBodyFor(v4dept),
                    hero_image: '/img/og-default.jpg',
                    hero_alt: 'A replacement v4 hero for the test'
                })
            });
            check('v4: the hero edit is accepted', res.status === 302, 'status ' + res.status);
            const after = await stored(v4dept.slug);
            check('v4: the new picture went into heroImage, and content.hero was not invented',
                after.heroImage === '/img/og-default.jpg'
                && !(after.content && after.content.hero),
                JSON.stringify({ heroImage: after.heroImage, hero: after.content && after.content.hero }));
            check('v4: the new alt went into heroImageAlt',
                after.heroImageAlt === 'A replacement v4 hero for the test', after.heroImageAlt);
            const { html } = await GET('/' + v4dept.slug);
            check('v4: the new picture is on the page', html.includes('/img/og-default.jpg'));
            await session(`/admin/services/${v4dept.id}/edit`, {
                method: 'POST', headers: POST, body: form(postBodyFor(v4dept))
            });
            const restored = await stored(v4dept.slug);
            check('v4: the original hero can be put straight back',
                restored.heroImage === v4dept.heroImage && restored.heroImageAlt === v4dept.heroImageAlt,
                restored.heroImage);
        }

        // =====================================================================================
        // 5. The SEO fields reach the page, including Hindi
        // =====================================================================================
        console.log('\n-- 5. The SEO fields reach the speciality page');
        {
            const dept = live[1];                       // gynaecology, version 5
            const englishBefore = titleOf((await GET('/' + dept.slug)).html);
            await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    ...postBodyFor(dept),
                    seo_titleHi: 'स्त्री रोग विशेषज्ञ रायपुर | नियोटिया भागीरथी',
                    seo_descriptionHi: 'रायपुर में स्त्री रोग, लेप्रोस्कोपी और पीसीओएस देखभाल।',
                    seo_ogTitle: 'Share me from the speciality page',
                    seo_canonical: '/' + dept.slug,
                    robotsIndex: 'noindex', robotsFollow: 'follow'
                })
            });
            const after = await stored(dept.slug);
            check('the Hindi title and description round-trip',
                after.seoTitleHi === 'स्त्री रोग विशेषज्ञ रायपुर | नियोटिया भागीरथी'
                && after.seoDescriptionHi.startsWith('रायपुर में'), after.seoTitleHi);
            check('canonicalUrl and indexing round-trip',
                after.canonicalUrl === '/' + dept.slug && after.indexing === 'noindex, follow',
                JSON.stringify({ c: after.canonicalUrl, i: after.indexing }));

            const hi = await GET(`/${dept.slug}?lang=hi`);
            check('the Hindi page now uses the Hindi title',
                titleOf(hi.html) === 'स्त्री रोग विशेषज्ञ रायपुर | नियोटिया भागीरथी', titleOf(hi.html));
            check('the Hindi page uses the Hindi description',
                (meta(hi.html, 'description') || '').startsWith('रायपुर में'),
                (meta(hi.html, 'description') || '').slice(0, 30));
            const en = await GET('/' + dept.slug);
            check('the English page is untouched by the Hindi fields',
                titleOf(en.html) === englishBefore, titleOf(en.html));
            check('the saved robots value reaches both languages',
                meta(en.html, 'robots') === 'noindex, follow' && meta(hi.html, 'robots') === 'noindex, follow',
                meta(en.html, 'robots'));
            check('the saved sharing title reaches the page',
                meta(en.html, 'og:title') === 'Share me from the speciality page', meta(en.html, 'og:title'));
            check('the JSON-LD is still valid after the SEO edit', jsonLd(en.html).length > 0);

            // back to normal, and prove it
            await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({ ...postBodyFor(dept), robotsIndex: 'index', robotsFollow: 'follow' })
            });
            const back = await GET(`/${dept.slug}?lang=hi`);
            check('with the Hindi fields emptied again, the Hindi page falls back to English, as before',
                titleOf(back.html) === englishBefore && meta(back.html, 'robots') === null,
                JSON.stringify({ t: titleOf(back.html), r: meta(back.html, 'robots') }));
        }

        // =====================================================================================
        // 6. Validation on the service form
        // =====================================================================================
        console.log('\n-- 6. Validation');
        {
            const dept = live[0];
            const snapshot = await stored(dept.slug);
            const res = await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({ ...postBodyFor(dept), hero_image: 'javascript:alert(1)' })
            });
            const html = await res.text();
            check('a hero image with a refused protocol does not save',
                res.status === 200 && html.includes('This speciality was not saved'), 'status ' + res.status);
            const after = await stored(dept.slug);
            check('and nothing in the document changed',
                JSON.stringify(after) === JSON.stringify(snapshot));

            const noAlt = await session(`/admin/services/${dept.id}/edit`, {
                method: 'POST', headers: POST, body: form({ ...postBodyFor(dept), hero_alt: '' })
            });
            check('clearing the alt of a page that has a hero is refused',
                noAlt.status === 200 && /is required when an image is set/.test(await noAlt.text()),
                'status ' + noAlt.status);
            check('and the stored alt survives',
                JSON.stringify(await stored(dept.slug)) === JSON.stringify(snapshot));
        }

        // =====================================================================================
        // 7. A fifth speciality, created from the CMS
        // =====================================================================================
        console.log('\n-- 7. A new speciality created from the CMS');
        {
            const blank = await session('/admin/services/new');
            const blankHtml = await blank.text();
            check('the Add form carries both panels',
                blank.status === 200 && blankHtml.includes('SEO &amp; Meta Tags')
                && blankHtml.includes('Hero Banner &amp; Media'), 'status ' + blank.status);
            check('the Add form offers the Hindi fields too',
                /name="seo_titleHi"/.test(blankHtml));

            const created = await session('/admin/services/new', {
                method: 'POST', headers: POST,
                body: form({
                    name: 'Paediatric Nutrition', slug: 'paediatric-nutrition',
                    icon: '/img/cardio.png', metaDescription: 'Card summary for the new speciality.',
                    overview: 'Overview copy for the new speciality, long enough to render on the older layout.',
                    hero_image: '/img/og-default.jpg', hero_alt: 'A dietitian talking with a parent and child',
                    seo_title: 'Paediatric Nutrition in Raipur | Neotia Bhagirathi',
                    seo_description: 'Child nutrition and dietetics at Neotia Bhagirathi Woman and Child Care Centre, Raipur.',
                    seo_canonical: '', seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
                    seo_titleHi: '', seo_descriptionHi: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            check('a fifth speciality can be created', created.status === 302, 'status ' + created.status);

            let made = await stored('paediatric-nutrition');
            /*
             * Gap 5 (added in Checkpoint C): a new speciality starts hidden, so it is not on the
             * public site until somebody publishes it. The rest of this section is about the head
             * tags of a live speciality page, so it is published here first; the hiding itself is
             * covered end to end in tests/test_seo_sitewide.js section 6.
             */
            check('it starts hidden, as a half-written page should',
                made.status === 'draft', String(made.status));
            check('and while hidden its address answers "page not found"',
                (await GET('/paediatric-nutrition')).status === 404);
            await session(`/admin/services/${made.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({
                    name: made.name, slug: made.slug, icon: made.icon || '',
                    metaDescription: made.metaDescription || '', overview: made.overview || '',
                    status: 'published',
                    hero_image: made.heroImage || '', hero_alt: made.heroImageAlt || '',
                    seo_title: made.seoTitle || '', seo_description: made.seoDescription || '',
                    seo_canonical: '', seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
                    seo_titleHi: '', seo_descriptionHi: '',
                    robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            made = await stored('paediatric-nutrition');
            check('publishing it puts it on the site', made.status === 'published', String(made.status));
            check('it stored its SEO title and description',
                !!made && made.seoTitle === 'Paediatric Nutrition in Raipur | Neotia Bhagirathi'
                && made.seoDescription.startsWith('Child nutrition'), made && made.seoTitle);
            check('it stored its hero in heroImage (the field the older layout reads)',
                made.heroImage === '/img/og-default.jpg' && made.heroImageAlt === 'A dietitian talking with a parent and child',
                made.heroImage);
            check('no content block was invented for it', !made.content, JSON.stringify(made.content));

            const page = await GET('/paediatric-nutrition');
            check('its page renders', page.status === 200, 'status ' + page.status);
            check('its <title> is the SEO title it was given',
                titleOf(page.html) === 'Paediatric Nutrition in Raipur | Neotia Bhagirathi', titleOf(page.html));
            check('its meta description is the one it was given',
                (meta(page.html, 'description') || '').startsWith('Child nutrition'),
                (meta(page.html, 'description') || '').slice(0, 30));
            check('og:title and og:description fall back to them',
                meta(page.html, 'og:title') === titleOf(page.html)
                && meta(page.html, 'og:description') === meta(page.html, 'description'));
            check('og:image is its own hero picture',
                meta(page.html, 'og:image') === server.base + '/img/og-default.jpg', meta(page.html, 'og:image'));
            check('twitter:card is set', meta(page.html, 'twitter:card') === 'summary_large_image');
            check('its JSON-LD parses and names the new speciality',
                jsonLd(page.html).some(x => x['@type'] === 'MedicalWebPage' && x.specialty === 'Paediatric Nutrition'),
                JSON.stringify(jsonLd(page.html).map(x => x['@type'])));
            check('its editor reopens with every value in the panels',
                fieldValue(await (await session(`/admin/services/${made.id}/edit`)).text(), 'seo_title')
                === 'Paediatric Nutrition in Raipur | Neotia Bhagirathi');

            // It is reachable from the places that are data-driven…
            const list = await GET('/specialities');
            check('it appears on /specialities', list.html.includes('paediatric-nutrition'));
            const sitemap = await GET('/sitemap.xml');
            check('it is in the sitemap', sitemap.html.includes('/paediatric-nutrition'));

            // …and these are the gaps, reported rather than fixed in this checkpoint.
            const home = await GET('/');
            check('KNOWN GAP: it is absent from the desktop mega-menu (no `group` field)',
                !/mega-item[^>]*paediatric-nutrition/.test(home.html), 'see the report');

            // clean up
            await session(`/admin/services/${made.id}/delete`, { method: 'POST', headers: POST });
            const gone = await GET('/paediatric-nutrition');
            check('the test speciality was removed again', gone.status === 404, 'status ' + gone.status);
        }
    } finally {
        await server.stop();
    }

    summary('PHASE 3 / B');
})().catch(err => { console.error(err); process.exit(1); });
