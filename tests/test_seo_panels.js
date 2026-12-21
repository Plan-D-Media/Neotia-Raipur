/*
 * Phase 3 — Checkpoint A: the two shared panels, and Health Articles wired to them.
 *
 * Audit findings covered: H7 (the blog form had no seoTitle / seoDescription / imageAlt field
 * at all, although blog-detail.ejs reads all three) and H9 (the site had no Open Graph or
 * Twitter tags, so every share of every page was a bare link).
 *
 * The two rules this suite exists to hold, from the brief:
 *
 *   1. No existing SEO value is lost or duplicated. Every value already in the document shows
 *      up inside the new panels, bound to the field it was already stored in — not beside a
 *      second, empty field for the same thing.
 *   2. An empty new field changes nothing in public. A record with none of the new fields set
 *      renders the same <title>, description, canonical and robots it rendered before.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const {
    migrateAndWipeTestDb, readContentDocument, adminSession, startServer, makeChecker
} = require('./helpers/test-harness');
const seoFields = require('../backend/lib/seo-fields');

const PORT = 3223;
const { check, summary } = makeChecker();

const form = obj => new URLSearchParams(obj).toString();
const POST = { 'Content-Type': 'application/x-www-form-urlencoded' };

const decodeEntities = s => String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&rsquo;/g, '\u2019');

/** One meta tag's content, decoded. */
function meta(html, selector) {
    const re = new RegExp('<meta\\s+(?:name|property)="' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s+content="([\\s\\S]*?)"', 'i');
    const m = html.match(re);
    return m ? decodeEntities(m[1]) : null;
}
function titleOf(html) {
    const m = html.match(/<title>([\s\S]*?)<\/title>/);
    return m ? decodeEntities(m[1]) : null;
}
function canonicalOf(html) {
    const m = html.match(/<link rel="canonical" href="([\s\S]*?)"/);
    return m ? decodeEntities(m[1]) : null;
}
/** Count occurrences, to prove a tag is emitted exactly once. */
const count = (html, needle) => html.split(needle).length - 1;

async function storedBlog(db, id) {
    const { doc } = await readContentDocument(db);
    return doc.blogs.find(b => String(b.id) === String(id));
}

(async () => {
    console.log('PHASE 3 / A — SHARED SEO + HERO PANELS, HEALTH ARTICLES, OG/TWITTER\n');

    // =========================================================================================
    // 1. The shared module, on its own. No server needed: these are the rules every form
    //    inherits, so they are worth pinning down before any HTTP is involved.
    // =========================================================================================
    console.log('-- 1. backend/lib/seo-fields.js');
    {
        // Each type binds to the name it ALREADY uses. Getting one of these wrong is how a
        // stored value gets stranded behind an empty box.
        check('blog meta description binds to seoDescription (what blog-detail.ejs reads)',
            seoFields.seoMap('blog').description === 'seoDescription');
        check('page meta description binds to metaDescription (its historic name)',
            seoFields.seoMap('page').description === 'metaDescription');
        check('department meta description binds to seoDescription, not the inert metaDescription',
            seoFields.seoMap('department').description === 'seoDescription');
        check('only departments offer the Hindi fields',
            seoFields.seoMap('department').titleHi === 'seoTitleHi'
            && seoFields.seoMap('blog').titleHi === null
            && seoFields.seoMap('page').titleHi === null
            && seoFields.seoMap('doctor').titleHi === null);

        // The speciality hero mapping, per content version. This is the one mapping that could
        // blank a live hero if it were wrong.
        const v5 = seoFields.heroMapFor({ content: { version: 5 } });
        const v4 = seoFields.heroMapFor({ content: { version: 4 } });
        const legacy = seoFields.heroMapFor({});
        check('a version-5 speciality hero writes content.hero.image',
            v5.image === 'content.hero.image' && v5.alt === 'content.hero.alt', JSON.stringify(v5.image));
        check('a version-4 speciality hero writes heroImage',
            v4.image === 'heroImage' && v4.alt === 'heroImageAlt', JSON.stringify(v4.image));
        check('a CMS-created speciality (no version) writes heroImage',
            legacy.image === 'heroImage', JSON.stringify(legacy.image));

        // A field the form did not carry must stay out of the patch — the C2 lesson, applied
        // to every panel from the start.
        const partial = seoFields.readPanels('blog', { seo_title: 'Only the title' }, { seoDescription: 'kept' });
        check('a control absent from the post is absent from the patch',
            Object.keys(partial.patch).length === 1 && partial.patch.seoTitle === 'Only the title',
            JSON.stringify(partial.patch));

        // But an empty submitted field DOES clear, or the editor could never remove a value.
        const cleared = seoFields.readPanels('blog', { seo_title: '' }, { seoTitle: 'old' });
        check('a control submitted empty clears the stored value',
            cleared.patch.seoTitle === '', JSON.stringify(cleared.patch));

        /*
         * A patch must never touch the record it was built from. nestInto() takes a shallow copy
         * at each level, and a shallow copy of `content` still points at the stored record's own
         * `hero` object -- so writing content.hero.alt went straight into the live in-memory
         * document, before validation and before anyone chose to save. A refused save then left
         * the document already changed, with the change sitting in memory until an unrelated
         * save wrote the whole thing to the database.
         */
        {
            const record = {
                id: 1, slug: 'x',
                content: { version: 5, h1: 'Heading', hero: { image: '/a.webp', alt: 'Alt text', width: 620, height: 538 } }
            };
            const frozen = JSON.stringify(record);
            const out = seoFields.readPanels('department',
                { hero_image: '/b.webp', hero_alt: 'A new alt', hero_heading: 'New heading' }, record);
            check('building a patch does not touch the record it came from',
                JSON.stringify(record) === frozen, JSON.stringify(record.content.hero));
            check('and the patch holds the new values, with the siblings carried over',
                out.patch.content.hero.image === '/b.webp' && out.patch.content.hero.alt === 'A new alt'
                && out.patch.content.hero.width === 620 && out.patch.content.h1 === 'New heading',
                JSON.stringify(out.patch.content));
            // The same must hold when the panel REFUSES the save.
            const refused = seoFields.readPanels('department',
                { hero_image: '/a.webp', hero_alt: '' }, record);
            check('a refused save leaves the record exactly as it was',
                refused.errors.length === 1 && JSON.stringify(record) === frozen,
                JSON.stringify(record.content.hero.alt));
            check('clearing alt text that exists is what was refused',
                /required when an image is set/.test(refused.errors[0]), refused.errors[0]);
            // …and a picture already stored without alt text does not lock the record.
            const gapRecord = { id: 2, slug: 'y', image: '/p.png' };
            const gap = seoFields.readPanels('doctor', { hero_image: '/p.png', hero_alt: '' }, gapRecord);
            check('but carrying an existing no-alt picture through is allowed, and flagged',
                gap.errors.length === 0 && gap.altMissing === true, JSON.stringify(gap.errors));
            const changed = seoFields.readPanels('doctor', { hero_image: '/q.png', hero_alt: '' }, gapRecord);
            check('while putting a NEW picture in with no alt text is refused',
                changed.errors.length === 1, JSON.stringify(changed.errors));
        }

        // An empty control with nothing stored writes nothing at all. Opening a record in the
        // editor and pressing Save is the most innocent thing anyone can do; it must not add a
        // row of empty keys, or a page full of changes nobody made to Content History.
        const untouched = seoFields.readPanels('blog', {
            seo_title: '', seo_description: '', seo_canonical: '',
            seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '',
            hero_image: '', hero_alt: '', robotsIndex: 'index', robotsFollow: 'follow'
        }, { id: 1, title: 'A post' });
        check('opening a record and pressing Save writes nothing when every box is empty',
            Object.keys(untouched.patch).length === 0, JSON.stringify(untouched.patch));
        check('and "index, follow" is not written onto a record that never had an indexing value',
            untouched.patch.indexing === undefined, untouched.patch.indexing);
        const unNoindex = seoFields.readPanels('blog',
            { robotsIndex: 'index', robotsFollow: 'follow' }, { indexing: 'noindex, nofollow' });
        check('but a page CAN be put back to index, follow once it has a stored value',
            unNoindex.patch.indexing === 'index, follow', unNoindex.patch.indexing);

        // Protocol allow-list. These values land in src= and og:image on a public page.
        for (const bad of ['javascript:alert(1)', 'data:text/html,<script>x</script>', '//evil.test/x.jpg', 'file:///etc/passwd']) {
            const r = seoFields.readPanels('blog', { hero_image: bad, hero_alt: 'a' }, {});
            check(`an image value of ${JSON.stringify(bad.slice(0, 28))} is refused`,
                r.errors.length === 1 && r.patch.image === undefined, JSON.stringify(r.patch));
        }
        for (const ok of ['/img/a.webp', 'https://cdn.test/a.jpg', '']) {
            const r = seoFields.readPanels('blog', { hero_image: ok, hero_alt: 'a' }, {});
            check(`an image value of ${JSON.stringify(ok)} is accepted`, r.errors.length === 0, r.errors.join('; '));
        }
        const badCanon = seoFields.readPanels('blog', { seo_canonical: 'javascript:alert(1)' }, {});
        check('a canonical with a refused protocol is rejected', badCanon.errors.length === 1, badCanon.errors.join('; '));

        // Alt text is required whenever an image is set — including when the image is already
        // stored and only the alt is being cleared.
        const noAlt = seoFields.readPanels('blog', { hero_image: '/img/a.webp' }, {});
        check('setting an image with no alt text is refused', noAlt.errors.length === 1, noAlt.errors.join('; '));
        const clearAlt = seoFields.readPanels('blog', { hero_alt: '' }, { image: '/img/a.webp', imageAlt: 'was here' });
        check('clearing the alt of a stored image is refused', clearAlt.errors.length === 1, clearAlt.errors.join('; '));
        const removeBoth = seoFields.readPanels('blog', { hero_image: '', hero_alt: '' }, { image: '/img/a.webp', imageAlt: 'x' });
        check('removing the image and its alt together is allowed', removeBoth.errors.length === 0, removeBoth.errors.join('; '));

        // Lengths: advise, do not refuse. The client's own titles already run past 60.
        const long = seoFields.readPanels('blog', { seo_title: 'x'.repeat(93) }, {});
        check('a 93-character title (the longest in the document today) still saves',
            long.errors.length === 0 && long.patch.seoTitle.length === 93, long.errors.join('; '));
        const absurd = seoFields.readPanels('blog', { seo_title: 'x'.repeat(201) }, {});
        check('a 201-character title is refused by the hard cap', absurd.errors.length === 1, absurd.errors.join('; '));

        // Indexing: two controls in, one stored string out, and the old single field still works.
        check('the two robots controls compose one stored string',
            seoFields.composeIndexing({ robotsIndex: 'noindex', robotsFollow: 'nofollow' }) === 'noindex, nofollow');
        check('a form that posts `indexing` directly still works (the page editor, and the suites)',
            seoFields.composeIndexing({ indexing: 'noindex, follow' }) === 'noindex, follow');
        check('a form that posts neither leaves the stored value alone',
            seoFields.composeIndexing({}) === undefined);
        check('a stored string splits back into the two controls',
            seoFields.splitIndexing('noindex, follow').index === 'noindex'
            && seoFields.splitIndexing('noindex, follow').follow === 'follow');
        check('an unknown robots value falls back to the safe default rather than storing junk',
            seoFields.composeIndexing({ robotsIndex: 'nonsense', robotsFollow: '' }) === 'index, follow');
        // The default must stay silent: the site has only ever emitted a robots tag when it
        // restricts something, so storing "index, follow" must not add a tag to every page.
        check('"index, follow" emits no robots tag, exactly as no value does',
            seoFields.robotsMeta('index, follow') === '' && seoFields.robotsMeta('') === '');
        check('a restricting value does emit a robots tag',
            seoFields.robotsMeta('noindex, follow') === 'noindex, follow'
            && seoFields.robotsMeta('index, nofollow') === 'index, nofollow');

        // Writing into content.hero.* must keep the siblings. Assigning the object would throw
        // away the page's whole section copy.
        const dept = { content: { version: 5, h1: 'Keep me', hero: { image: '/old.webp', alt: 'old alt', width: 100 } } };
        const nested = seoFields.readPanels('department', { hero_image: '/new.webp' }, dept);
        check('writing content.hero.image keeps content.hero.alt and width',
            nested.patch.content.hero.image === '/new.webp'
            && nested.patch.content.hero.alt === 'old alt'
            && nested.patch.content.hero.width === 100,
            JSON.stringify(nested.patch.content.hero));
        check('writing content.hero.image keeps content.h1 and content.version',
            nested.patch.content.h1 === 'Keep me' && nested.patch.content.version === 5,
            JSON.stringify(Object.keys(nested.patch.content)));

        // The public fallback chain — the whole of rule 2.
        const bare = seoFields.resolveHead({
            title: 'Page title', description: 'Page description',
            origin: 'https://x.test', path: '/p', siteName: 'Hospital', defaultImage: '/img/og-default.jpg'
        });
        check('with no OG fields, og:title is the page title',
            bare.ogTitle === 'Page title', bare.ogTitle);
        check('with no OG fields, og:description is the meta description',
            bare.ogDescription === 'Page description', bare.ogDescription);
        check('with no image anywhere, og:image is the site default, made absolute',
            bare.ogImage === 'https://x.test/img/og-default.jpg', bare.ogImage);
        const withHero = seoFields.resolveHead({
            title: 'T', description: 'D', heroImage: '/img/hero.webp', heroImageAlt: 'Hero alt',
            origin: 'https://x.test', path: '/p', defaultImage: '/img/og-default.jpg'
        });
        check("the page's own image beats the site default",
            withHero.ogImage === 'https://x.test/img/hero.webp' && withHero.ogImageAlt === 'Hero alt',
            withHero.ogImage);
        const override = seoFields.resolveHead({
            title: 'T', description: 'D', ogTitle: 'Share me', ogDescription: 'Share text',
            ogImage: 'https://cdn.test/share.jpg', heroImage: '/img/hero.webp',
            origin: 'https://x.test', path: '/p'
        });
        check('an explicit OG value beats every fallback',
            override.ogTitle === 'Share me' && override.ogDescription === 'Share text'
            && override.ogImage === 'https://cdn.test/share.jpg', JSON.stringify(override.ogImage));
        check('an absolute image URL is not re-prefixed with the origin',
            override.ogImage === 'https://cdn.test/share.jpg');
        const noImage = seoFields.resolveHead({ title: 'T', origin: 'https://x.test', path: '/p', defaultImage: '' });
        check('with no image at all, twitter:card drops to summary rather than claiming a large image',
            noImage.twitterCard === 'summary' && noImage.ogImage === '', noImage.twitterCard);
    }

    // =========================================================================================
    // Everything below needs the real server and the real document.
    // =========================================================================================
    const db = await migrateAndWipeTestDb();
    const server = startServer({ port: PORT });
    await server.ready;
    const session = await adminSession(server.base);
    const GET = async url => {
        const res = await fetch(server.base + url);
        return { status: res.status, html: await res.text() };
    };

    try {
        const { doc } = await readContentDocument(db);
        const live = doc.blogs.filter(b => b.status !== 'draft');
        if (!live.length) throw new Error('no published blog post in the seed to test against');

        // =====================================================================================
        // 2. Rule 1 — every stored SEO value appears inside the new panels
        // =====================================================================================
        console.log('\n-- 2. The editor shows every value that is already stored');
        for (const post of live) {
            const res = await session(`/admin/blogs/${post.id}/edit`);
            const html = await res.text();
            check(`article ${post.id}: the editor still opens`, res.status === 200, 'status ' + res.status);

            check(`article ${post.id}: both panels are on the form`,
                html.includes('SEO &amp; Meta Tags') && html.includes('Hero Banner &amp; Media'));

            const field = (name) => {
                const m = html.match(new RegExp('name="' + name + '"[^>]*value="([\\s\\S]*?)"'));
                return m ? decodeEntities(m[1]) : null;
            };
            const area = (name) => {
                const m = html.match(new RegExp('name="' + name + '"[^>]*>([\\s\\S]*?)</textarea>'));
                return m ? decodeEntities(m[1]) : null;
            };
            check(`article ${post.id}: the stored seoTitle is in the Meta title box`,
                field('seo_title') === (post.seoTitle || ''), JSON.stringify(field('seo_title')));
            check(`article ${post.id}: the stored seoDescription is in the Meta description box`,
                area('seo_description') === (post.seoDescription || ''), JSON.stringify((area('seo_description') || '').slice(0, 40)));
            check(`article ${post.id}: the stored imageAlt is in the alt box`,
                field('hero_alt') === (post.imageAlt || ''), JSON.stringify(field('hero_alt')));
            check(`article ${post.id}: the stored image path is in the Featured image box`,
                field('hero_image') === (post.image || ''), JSON.stringify(field('hero_image')));

            // Rule 1's second half: ONE box per thing.
            check(`article ${post.id}: exactly one Meta title input`, count(html, 'name="seo_title"') === 1);
            check(`article ${post.id}: exactly one Meta description input`, count(html, 'name="seo_description"') === 1);
            check(`article ${post.id}: exactly one alt-text input`, count(html, 'name="hero_alt"') === 1);
            check(`article ${post.id}: exactly one editable slug input`,
                count(html, 'name="slug"') === 1, count(html, 'name="slug"'));
            check(`article ${post.id}: no leftover raw seoTitle / imageAlt field beside the panel`,
                !/name="seoTitle"/.test(html) && !/name="imageAlt"/.test(html) && !/name="seoDescription"/.test(html));
        }
        {
            const res = await session('/admin/blogs/new');
            const html = await res.text();
            check('a brand-new article gets both panels too',
                res.status === 200 && html.includes('SEO &amp; Meta Tags') && html.includes('Hero Banner &amp; Media'),
                'status ' + res.status);
            check('the Phase 2 upload note is on the hero panel',
                html.includes('Image upload is coming soon. Ask the tech team to add new images.'));
            check('the character counters declare the ideal ranges',
                html.includes('ideal 50') && html.includes('ideal 150'));
            check('the Google result preview is on the form', html.includes('How this looks in a Google result'));
            check('plain-English help sits under the fields, not jargon',
                html.includes('The blue clickable line in a Google result'));
        }

        // =====================================================================================
        // 3. Rule 2 — before/after on the live articles: an untouched record renders the
        //    same head it rendered before this phase. The "before" values come from the
        //    stored document, which Phase 3 did not migrate.
        // =====================================================================================
        console.log('\n-- 3. The public article: existing values unchanged, new tags added');
        for (const post of live) {
            const { status, html } = await GET('/blog-details/' + post.slug);
            check(`${post.slug}: still renders`, status === 200, 'status ' + status);

            const expectedTitle = post.seoTitle || (post.title + ' | Neotia Bhagirathi Hospital Blog');
            const expectedDesc = post.seoDescription || post.excerpt || post.title;
            check(`${post.slug}: <title> is the stored seoTitle, exactly as before`,
                titleOf(html) === expectedTitle, JSON.stringify(titleOf(html)));
            check(`${post.slug}: meta description is the stored seoDescription, exactly as before`,
                meta(html, 'description') === expectedDesc, JSON.stringify((meta(html, 'description') || '').slice(0, 50)));
            check(`${post.slug}: no robots tag, because the article has no indexing value`,
                meta(html, 'robots') === null, meta(html, 'robots'));
            check(`${post.slug}: exactly one <title> and one meta description`,
                count(html, '<title>') === 1 && count(html, 'name="description"') === 1);

            // The new tags, all with fallbacks.
            check(`${post.slug}: og:title reuses the page title`,
                meta(html, 'og:title') === expectedTitle, meta(html, 'og:title'));
            check(`${post.slug}: og:description reuses the meta description`,
                meta(html, 'og:description') === expectedDesc);
            check(`${post.slug}: og:type is article`, meta(html, 'og:type') === 'article', meta(html, 'og:type'));
            check(`${post.slug}: og:image falls back to the article's featured image, absolute`,
                meta(html, 'og:image') === server.base + post.image, meta(html, 'og:image'));
            check(`${post.slug}: og:image:alt is the article's stored imageAlt`,
                meta(html, 'og:image:alt') === post.imageAlt, meta(html, 'og:image:alt'));
            check(`${post.slug}: og:url is this article's address`,
                meta(html, 'og:url') === server.base + '/blog-details/' + post.slug, meta(html, 'og:url'));
            check(`${post.slug}: twitter:card is summary_large_image`,
                meta(html, 'twitter:card') === 'summary_large_image');
            check(`${post.slug}: twitter:title and description match the OG pair`,
                meta(html, 'twitter:title') === expectedTitle && meta(html, 'twitter:description') === expectedDesc);
            check(`${post.slug}: twitter:image matches og:image`,
                meta(html, 'twitter:image') === meta(html, 'og:image'));

            // Exactly once each — a duplicated og:title is worse than none.
            for (const tag of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'twitter:card']) {
                check(`${post.slug}: ${tag} appears exactly once`,
                    count(html, '"' + tag + '"') === 1, count(html, '"' + tag + '"'));
            }
        }
        {
            // The list page, and the site-wide default.
            const { status, html } = await GET('/blog');
            check('/blog renders with OG tags', status === 200 && !!meta(html, 'og:title'), 'status ' + status);
            check('/blog shares the newest article\'s picture',
                meta(html, 'og:image') === server.base + live[0].image, meta(html, 'og:image'));
            const home = await GET('/');
            check('a page with no image of its own falls back to /img/og-default.jpg',
                meta(home.html, 'og:image') === server.base + '/img/og-default.jpg', meta(home.html, 'og:image'));
            const img = await fetch(server.base + '/img/og-default.jpg');
            check('the default sharing image is actually served', img.ok, 'status ' + img.status);
        }

        // =====================================================================================
        // 4. Saving through the panels
        // =====================================================================================
        console.log('\n-- 4. Saving an article through the panels');
        const target = live[0];
        const before = await storedBlog(db, target.id);
        const basePost = {
            title: before.title, slug: before.slug, date: before.date || '', status: before.status,
            excerpt: before.excerpt || '', content: before.content || '',
            hero_image: before.image || '', hero_alt: before.imageAlt || '',
            seo_title: before.seoTitle || '', seo_description: before.seoDescription || '',
            seo_canonical: '', robotsIndex: 'index', robotsFollow: 'follow',
            seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: ''
        };
        {
            const res = await session(`/admin/blogs/${target.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({ ...basePost, seo_title: 'Phase 3 round trip', seo_canonical: '/blog-details/' + before.slug,
                    robotsIndex: 'noindex', robotsFollow: 'nofollow',
                    seo_ogTitle: 'Share heading', seo_ogDescription: 'Share summary',
                    seo_ogImage: '/img/og-default.jpg' })
            });
            check('the save is accepted', res.status === 302, 'status ' + res.status);
            const after = await storedBlog(db, target.id);
            check('seoTitle round-trips', after.seoTitle === 'Phase 3 round trip', after.seoTitle);
            check('canonicalUrl round-trips', after.canonicalUrl === '/blog-details/' + before.slug, after.canonicalUrl);
            check('the two robots controls stored one string',
                after.indexing === 'noindex, nofollow', after.indexing);
            check('the OG fields round-trip',
                after.ogTitle === 'Share heading' && after.ogDescription === 'Share summary'
                && after.ogImage === '/img/og-default.jpg', JSON.stringify(after.ogTitle));
            check('the article body and excerpt were not touched',
                after.content === before.content && after.excerpt === before.excerpt);
            check('none of the panel control names leaked into the document',
                !Object.keys(after).some(k => /^(seo|hero)_/.test(k) || k === 'robotsIndex' || k === 'robotsFollow'),
                Object.keys(after).filter(k => /^(seo|hero)_/.test(k)).join(', '));

            // and the public page now renders them
            const { html } = await GET('/blog-details/' + before.slug);
            check('the saved robots value reaches the page',
                meta(html, 'robots') === 'noindex, nofollow', meta(html, 'robots'));
            check('the saved OG title reaches the page, overriding the <title>',
                meta(html, 'og:title') === 'Share heading' && titleOf(html) === 'Phase 3 round trip',
                meta(html, 'og:title'));
            check('the saved canonical reaches the page when a site domain is set',
                canonicalOf(html) === null || canonicalOf(html).endsWith('/blog-details/' + before.slug),
                canonicalOf(html));
        }
        {
            // Refusals keep the typed values on screen, and change nothing in the document.
            const snapshot = await storedBlog(db, target.id);
            const res = await session(`/admin/blogs/${target.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({ ...basePost, seo_title: 'Should not be saved', hero_image: 'javascript:alert(1)' })
            });
            const html = await res.text();
            check('an image with a refused protocol does not save', res.status === 200, 'status ' + res.status);
            check('the refusal is explained in plain English',
                html.includes('This article was not saved') && /must be a path that starts with/.test(html));
            check('the typed meta title is still in the box after a refusal',
                /name="seo_title"[^>]*value="Should not be saved"/.test(html));
            const after = await storedBlog(db, target.id);
            check('nothing in the document changed',
                JSON.stringify(after) === JSON.stringify(snapshot));
        }
        {
            const snapshot = await storedBlog(db, target.id);
            const res = await session(`/admin/blogs/${target.id}/edit`, {
                method: 'POST', headers: POST, body: form({ ...basePost, hero_alt: '' })
            });
            const html = await res.text();
            check('clearing the alt of an article that has an image is refused',
                res.status === 200 && /is required when an image is set/.test(html), 'status ' + res.status);
            const after = await storedBlog(db, target.id);
            check('and the stored alt text survives', after.imageAlt === snapshot.imageAlt, after.imageAlt);
        }
        {
            // Put the article back as it was, and prove the restore is complete.
            await session(`/admin/blogs/${target.id}/edit`, {
                method: 'POST', headers: POST,
                body: form({ ...basePost, indexing: '', seo_ogTitle: '', seo_ogDescription: '', seo_ogImage: '', seo_canonical: '' })
            });
            const after = await storedBlog(db, target.id);
            check('the article is back to its stored title and description',
                after.seoTitle === before.seoTitle && after.seoDescription === before.seoDescription,
                after.seoTitle);
            const { html } = await GET('/blog-details/' + before.slug);
            check('with every new field emptied, the page renders its original head again',
                titleOf(html) === before.seoTitle
                && meta(html, 'description') === before.seoDescription
                && meta(html, 'robots') === null,
                JSON.stringify({ t: titleOf(html), r: meta(html, 'robots') }));
        }
        {
            // A partial post must not blank the SEO record — finding C2, for blogs.
            const snapshot = await storedBlog(db, target.id);
            await session(`/admin/blogs/${target.id}/edit`, {
                method: 'POST', headers: POST, body: form({ status: 'published' })
            });
            const after = await storedBlog(db, target.id);
            const lost = ['seoTitle', 'seoDescription', 'imageAlt', 'image', 'title', 'slug', 'content']
                .filter(f => JSON.stringify(snapshot[f]) !== JSON.stringify(after[f]));
            check('a post carrying only `status` leaves every SEO field alone (C2, for articles)',
                lost.length === 0, lost.join(', '));
        }

        // =====================================================================================
        // 5. The admin screen itself keeps working
        // =====================================================================================
        console.log('\n-- 5. Regression: the rest of the article admin');
        {
            const res = await session('/admin/blogs');
            check('the article list still renders', res.status === 200, 'status ' + res.status);
            const create = await session('/admin/blogs/new', {
                method: 'POST', headers: POST,
                body: form({
                    title: 'Phase 3 temporary article', slug: 'phase-3-temporary-article',
                    status: 'draft', excerpt: 'temp', content: 'temp',
                    hero_image: '', hero_alt: '', seo_title: 'Temp title', seo_description: 'Temp description',
                    seo_canonical: '', robotsIndex: 'index', robotsFollow: 'follow'
                })
            });
            check('a new article can be created through the panels', create.status === 302, 'status ' + create.status);
            const { doc: after } = await readContentDocument(db);
            const made = after.blogs.find(b => b.slug === 'phase-3-temporary-article');
            check('the new article stored its SEO fields',
                !!made && made.seoTitle === 'Temp title' && made.seoDescription === 'Temp description',
                made && made.seoTitle);
            check('an article with no image needs no alt text', !!made && !made.image);
            if (made) await session(`/admin/blogs/${made.id}/delete`, { method: 'POST', headers: POST });
        }
        {
            const noJs = await session('/admin/blogs/' + target.id + '/edit');
            const html = await noJs.text();
            check('every panel field is a real form control, so it saves with JavaScript off',
                /name="seo_title"/.test(html) && /name="hero_image"/.test(html)
                && !/data-seo-panel[^>]*hidden/.test(html));
        }
    } finally {
        await server.stop();
    }

    summary('PHASE 3 / A');
})().catch(err => { console.error(err); process.exit(1); });
