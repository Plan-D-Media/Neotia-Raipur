/*
 * Shared "SEO & Meta Tags" and "Hero Banner & Media" fields — Phase 3 (21 December 2026).
 *
 * Audit: reports/cms-audit-dec21.md findings H2, H3, H4, H7, H9, M4, M5.
 *
 * ONE place decides, for every content type, which stored field each panel control writes to.
 * The two admin partials (admin/partials/seo-panel.ejs, admin/partials/hero-panel.ejs) are
 * dumb: they render whatever this module hands them. Adding a fifth content type means adding
 * one entry to FIELD_MAPS and calling panels() — the forms and the validation come with it.
 *
 * The hard rule this file exists to keep (brief, 21 Dec 2026): **no existing SEO value may be
 * lost or duplicated.** So the panels bind to the names each type ALREADY uses —
 * pages[].metaDescription, departments[].seoDescription, blogs[].seoDescription — rather than
 * to a new `seo` object that would strand every stored value behind a second, empty field.
 *
 * The second rule: **an empty new field must leave the public page exactly as it is today.**
 * Nothing here writes a default into the document. A field the editor leaves blank is stored
 * blank and the public fallback chains (resolveHead below, and the views) carry on using the
 * same values they used before this phase.
 */

'use strict';

// ---------------------------------------------------------------------------------------------
// Advisory lengths (the counters) and hard caps (what the server refuses).
//
// These are deliberately far apart. The client's own SEO titles and descriptions run past
// Google's display length on purpose and are kept verbatim (reports/round-5-progress.md), and
// the longest value in the document today is a 93-character doctor title. A server that
// enforced "60" would refuse to save content that is already live. So the counter advises and
// the cap only stops something absurd — a pasted article in the title field.
// ---------------------------------------------------------------------------------------------
const LIMITS = {
    title: { ideal: [50, 60], max: 200 },
    description: { ideal: [150, 160], max: 400 },
    alt: { max: 300 },
    heading: { max: 300 },
    url: { max: 500 }
};

const INDEX_CHOICES = ['index', 'noindex'];
const FOLLOW_CHOICES = ['follow', 'nofollow'];

// ---------------------------------------------------------------------------------------------
// Field maps.
//
// `null` means "this type has no such field" and the control is not rendered at all, rather
// than rendered against a key nothing reads. That is the difference between this panel and the
// three inert fields on the old service form (finding H4).
// ---------------------------------------------------------------------------------------------
const FIELD_MAPS = {
    // Website Pages — pages[]. The only type that already had a real SEO tab; every name here
    // is the name it has used since before this phase.
    page: {
        seo: {
            title: 'seoTitle',
            description: 'metaDescription',
            slug: 'slug',
            canonical: 'canonicalUrl',
            indexing: 'indexing',
            ogTitle: 'ogTitle',
            ogDescription: 'ogDescription',
            ogImage: 'ogImage',
            titleHi: null,
            descriptionHi: null
        },
        hero: {
            image: 'heroImage',
            imageMobile: 'heroImageMobile',
            alt: 'altText',
            width: 'heroImageWidth',
            height: 'heroImageHeight',
            heading: 'heading',
            subheading: 'subheading'
        }
    },

    // Health Articles — blogs[]. seoTitle, seoDescription and imageAlt are read by
    // blog-detail.ejs today and had no field at all (finding H7).
    blog: {
        seo: {
            title: 'seoTitle',
            description: 'seoDescription',
            slug: 'slug',
            canonical: 'canonicalUrl',
            indexing: 'indexing',
            ogTitle: 'ogTitle',
            ogDescription: 'ogDescription',
            ogImage: 'ogImage',
            titleHi: null,
            descriptionHi: null
        },
        hero: {
            image: 'image',
            imageMobile: null,
            alt: 'imageAlt',
            width: null,
            height: null,
            heading: null,      // the article's <h1> is its title; a second heading would be a lie
            subheading: null
        }
    },

    // Clinical Services — departments[]. The hero half is version-dependent; see heroMapFor().
    department: {
        seo: {
            title: 'seoTitle',
            description: 'seoDescription',   // NOT metaDescription: that is the card summary (H4)
            slug: 'slug',
            canonical: 'canonicalUrl',
            indexing: 'indexing',
            ogTitle: 'ogTitle',
            ogDescription: 'ogDescription',
            ogImage: 'ogImage',
            titleHi: 'seoTitleHi',
            descriptionHi: 'seoDescriptionHi'
        },
        hero: {
            image: 'heroImage',
            imageMobile: 'heroImageMobile',
            alt: 'heroImageAlt',
            width: 'heroImageWidth',
            height: 'heroImageHeight',
            heading: null,       // v4/v5 take the H1 from content.h1; see heroMapFor()
            subheading: null
        }
    },

    // Doctors — doctors[]. Individual profiles are OFF (server.js 301s /doctor/<slug> to
    // /find-a-doctor), so the SEO half is stored and not rendered anywhere yet. imageAlt is
    // the exception: it is live on every doctor card right now (finding H2).
    doctor: {
        seo: {
            title: 'seoTitle',
            description: 'seoDescription',
            slug: 'slug',
            canonical: 'canonicalUrl',
            indexing: 'indexing',
            ogTitle: 'ogTitle',
            ogDescription: 'ogDescription',
            ogImage: 'ogImage',
            titleHi: null,
            descriptionHi: null
        },
        hero: {
            image: 'image',
            imageMobile: null,
            alt: 'imageAlt',
            width: null,
            height: null,
            heading: null,
            subheading: null
        }
    }
};

/*
 * The speciality hero, per content version. Getting this wrong is the one way this phase could
 * damage a live page: an editor fills in "Hero image", the form writes `heroImage`, and the v5
 * template goes on reading `content.hero.image` — so the editor sees no change and, worse,
 * believes the field is broken. Or the reverse: the form writes content.hero.image on a v4 page
 * and the hero disappears.
 *
 *   version 5 (paediatrics, gynaecology, maternity)  -> content.hero.{image,alt,width,height}
 *   version 4 (IVF)                                  -> heroImage, heroImageAlt, heroImage{Width,Height}
 *   no version / legacy (a CMS-created speciality)   -> heroImage, heroImageAlt  (sections.ejs)
 *
 * A dotted name means "a path inside the record"; get()/set() below walk it.
 */
function heroMapFor(department) {
    const version = department && department.content && Number(department.content.version);
    if (version === 5) {
        return {
            image: 'content.hero.image',
            imageMobile: 'content.hero.imageMobile',
            alt: 'content.hero.alt',
            width: 'content.hero.width',
            height: 'content.hero.height',
            heading: 'content.h1',
            subheading: null,
            version: 5
        };
    }
    if (version === 4) {
        return {
            image: 'heroImage',
            imageMobile: 'heroImageMobile',
            alt: 'heroImageAlt',
            width: 'heroImageWidth',
            height: 'heroImageHeight',
            heading: 'content.h1',
            subheading: null,
            version: 4
        };
    }
    return { ...FIELD_MAPS.department.hero, version: version || 0 };
}

/** The hero map actually in force for one record of one type. */
function heroMap(type, record) {
    if (type === 'department') return heroMapFor(record);
    return { ...FIELD_MAPS[type].hero, version: null };
}

function seoMap(type) {
    const map = FIELD_MAPS[type];
    if (!map) throw new Error(`seo-fields: unknown content type "${type}"`);
    return map.seo;
}

// ---------------------------------------------------------------------------------------------
// Reading and writing a dotted path, so content.hero.image can be a field name.
// ---------------------------------------------------------------------------------------------
function get(record, pathName) {
    if (!pathName || !record) return undefined;
    return String(pathName).split('.').reduce((node, key) =>
        (node === null || node === undefined) ? undefined : node[key], record);
}

/**
 * Build the nested patch for one dotted field, merging the record's existing siblings so a
 * save never replaces a whole object. `content.hero.image` must not drop content.hero.alt,
 * and assigning content wholesale would throw away the page's entire section copy.
 */
function nestInto(patch, record, pathName, value) {
    const keys = String(pathName).split('.');
    if (keys.length === 1) { patch[keys[0]] = value; return patch; }
    let target = patch;
    let source = record;
    for (let i = 0; i < keys.length - 1; i++) {
        const key = keys[i];
        const existing = (source && typeof source[key] === 'object' && source[key] !== null) ? source[key] : {};
        /*
         * The patch must own every level it descends through.
         *
         * `{ ...existing }` is a SHALLOW copy: the copy of `content` still points at the stored
         * record's own `hero` object. Descending into that without copying it again wrote the
         * new value straight into the live in-memory document -- before the value had been
         * validated and before anyone decided to save. A refused save then left the document
         * already changed, and the change sat in memory until some unrelated save flushed the
         * whole document to the database. `target[key] === existing` is how that shared child is
         * spotted; it is then copied too, so a patch is only ever a patch.
         */
        if (!Object.prototype.hasOwnProperty.call(target, key)
            || typeof target[key] !== 'object' || target[key] === null
            || target[key] === existing) {
            target[key] = { ...existing };
        }
        target = target[key];
        source = existing;
    }
    target[keys[keys.length - 1]] = value;
    return patch;
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

/*
 * What the Canonical URL field is allowed to contain (finding H1).
 *
 * Returns the cleaned value, '' for empty, `undefined` when the form did not carry the field
 * at all (so a partial save leaves the stored value alone), or `false` when it is invalid.
 * Moved here from backend/server.js so the four forms validate identically; server.js now
 * re-exports this one.
 */
function canonicalValue(value) {
    if (value === undefined) return undefined;
    const raw = value === null ? '' : String(value).trim();
    if (!raw) return '';
    if (raw.length > LIMITS.url.max) return false;
    if (/^\/\//.test(raw)) return false;              // protocol-relative: ambiguous, refuse it
    if (raw.startsWith('/')) return /\s/.test(raw) ? false : raw;
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
        return url.toString();
    } catch (e) {
        return false;
    }
}

/*
 * An image reference: a site path, or an http(s) URL. The protocol allow-list matters because
 * these values end up in src= and in og:image — a javascript: or data: value in an admin field
 * is exactly the stored-XSS shape finding H12 describes, under a CSP that allows inline script.
 */
function imageValue(value) {
    if (value === undefined) return undefined;
    const raw = value === null ? '' : String(value).trim();
    if (!raw) return '';
    if (raw.length > LIMITS.url.max) return false;
    if (/^\/\//.test(raw)) return false;
    if (/[\s<>"']/.test(raw)) return false;
    if (raw.startsWith('/')) return raw;
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
        return url.toString();
    } catch (e) {
        return false;
    }
}

function textValue(value, max) {
    if (value === undefined) return undefined;
    const raw = value === null ? '' : String(value).replace(/\s+/g, ' ').trim();
    return raw.length > max ? false : raw;
}

function intValue(value) {
    if (value === undefined) return undefined;
    const raw = String(value).trim();
    if (!raw) return '';
    if (!/^\d{1,5}$/.test(raw)) return false;
    return Number(raw);
}

/**
 * Compose the stored `indexing` string from the panel's two controls.
 *
 * The panel shows them separately ("Index / No-index" and "Follow / No-follow") because that is
 * how an SEO person thinks about it, but the document has always held one string and every
 * public template and test reads that one string — so a form that posts `indexing` directly
 * (the page editor did, and the suites still do) keeps working untouched.
 */
function composeIndexing(body) {
    const idx = body.robotsIndex === undefined ? undefined : String(body.robotsIndex).trim();
    const fol = body.robotsFollow === undefined ? undefined : String(body.robotsFollow).trim();
    if (idx === undefined && fol === undefined) {
        return body.indexing === undefined ? undefined : String(body.indexing).trim();
    }
    const a = INDEX_CHOICES.includes(idx) ? idx : 'index';
    const b = FOLLOW_CHOICES.includes(fol) ? fol : 'follow';
    return `${a}, ${b}`;
}

/**
 * The value for <meta name="robots">, or '' for no tag at all.
 *
 * The site has always emitted a robots tag only when it RESTRICTS something: server.js sets
 * res.locals.robots from a managed page only `if (/noindex/i.test(page.indexing))`. An explicit
 * "index, follow" means exactly what no tag means, so emitting one would put a new tag into the
 * head of every page for no gain — and the brief's rule is that filling a new field in with its
 * default must leave the page exactly as it is today. So the default stays silent.
 */
function robotsMeta(indexing) {
    const s = String(indexing || '').trim();
    if (!s) return '';
    return /noindex|nofollow/i.test(s) ? s : '';
}

/** Split a stored `indexing` string back into the panel's two controls. */
function splitIndexing(stored) {
    const s = String(stored || '').toLowerCase();
    return {
        index: /noindex/.test(s) ? 'noindex' : 'index',
        follow: /nofollow/.test(s) ? 'nofollow' : 'follow'
    };
}

// ---------------------------------------------------------------------------------------------
// Reading a submitted form
// ---------------------------------------------------------------------------------------------

/*
 * The panels post under neutral control names (seo_title, hero_image …) and this translates
 * them to the type's own stored field names. That indirection is what lets one partial serve
 * four editors whose stored names differ.
 *
 * A control that is absent from the body yields `undefined` and is left out of the patch
 * entirely, so a partial post can never blank a stored value — the same rule savePage() learned
 * the hard way in finding C2. A control that is present but empty yields '' and DOES clear the
 * field, because clearing a field in the editor has to work.
 *
 * But an empty control whose field is not stored at all writes nothing. Absent and empty mean
 * the same thing to every reader of this document, and writing '' for each untouched box would
 * mean that opening a page in the editor and pressing Save — the most innocent thing anyone can
 * do — added eight empty keys to the record, one of them inside a redesigned page's content
 * block, and filled that page's entry in Content History with changes nobody made.
 */
const SEO_INPUTS = {
    title: { input: 'seo_title', read: v => textValue(v, LIMITS.title.max), label: 'Meta title' },
    description: { input: 'seo_description', read: v => textValue(v, LIMITS.description.max), label: 'Meta description' },
    canonical: { input: 'seo_canonical', read: canonicalValue, label: 'Canonical URL' },
    ogTitle: { input: 'seo_ogTitle', read: v => textValue(v, LIMITS.title.max), label: 'Social sharing title' },
    ogDescription: { input: 'seo_ogDescription', read: v => textValue(v, LIMITS.description.max), label: 'Social sharing description' },
    ogImage: { input: 'seo_ogImage', read: imageValue, label: 'Social sharing image' },
    titleHi: { input: 'seo_titleHi', read: v => textValue(v, LIMITS.title.max), label: 'Hindi meta title' },
    descriptionHi: { input: 'seo_descriptionHi', read: v => textValue(v, LIMITS.description.max), label: 'Hindi meta description' }
};

const HERO_INPUTS = {
    image: { input: 'hero_image', read: imageValue, label: 'Hero image' },
    imageMobile: { input: 'hero_imageMobile', read: imageValue, label: 'Mobile hero image' },
    alt: { input: 'hero_alt', read: v => textValue(v, LIMITS.alt.max), label: 'Image alt text' },
    width: { input: 'hero_width', read: intValue, label: 'Image width' },
    height: { input: 'hero_height', read: intValue, label: 'Image height' },
    heading: { input: 'hero_heading', read: v => textValue(v, LIMITS.heading.max), label: 'Hero heading' },
    subheading: { input: 'hero_subheading', read: v => textValue(v, LIMITS.heading.max), label: 'Hero subheading' }
};

const INVALID = {
    title: 'is too long.',
    description: 'is too long.',
    canonical: 'must be a path that starts with "/" (for example /experience), a full https:// address, or empty.',
    ogTitle: 'is too long.',
    ogDescription: 'is too long.',
    ogImage: 'must be a path that starts with "/" (for example /img/share.jpg), a full https:// address, or empty.',
    titleHi: 'is too long.',
    descriptionHi: 'is too long.',
    image: 'must be a path that starts with "/" (for example /img/hero.webp), a full https:// address, or empty.',
    imageMobile: 'must be a path that starts with "/" (for example /img/hero-mobile.webp), a full https:// address, or empty.',
    alt: 'is too long.',
    width: 'must be a whole number of pixels, or empty.',
    height: 'must be a whole number of pixels, or empty.',
    heading: 'is too long.',
    subheading: 'is too long.'
};

/**
 * Read both panels out of a submitted form.
 *
 * @param  {string} type    page | blog | department | doctor
 * @param  {object} body    req.body
 * @param  {object} record  the stored record (for nested merges and the alt-text rule)
 * @param  {object} labels  the same per-type wording the form shows, so a refusal names the box
 *                          the editor is looking at ("Featured image", not "Hero image")
 * @return {{patch: object, errors: string[]}}  patch holds ONLY the keys the form carried.
 */
function readPanels(type, body, record = {}, labels = {}) {
    const sMap = seoMap(type);
    const hMap = heroMap(type, record);
    const patch = {};
    const errors = [];

    const take = (inputs, map, key) => {
        const spec = inputs[key];
        const field = map[key];
        if (!spec || !field) return undefined;                      // not offered for this type
        if (!(spec.input in body)) return undefined;                // form did not carry it
        const value = spec.read(body[spec.input]);
        if (value === false) { errors.push(`${labels[key] || spec.label} ${INVALID[key]}`); return undefined; }
        if (value === undefined) return undefined;
        // Nothing to clear: leave the key out rather than inventing an empty one.
        if (value === '' && get(record, field) === undefined) return '';
        nestInto(patch, record, field, value);
        return value;
    };

    for (const key of Object.keys(SEO_INPUTS)) take(SEO_INPUTS, sMap, key);

    const heroImage = take(HERO_INPUTS, hMap, 'image');
    take(HERO_INPUTS, hMap, 'imageMobile');
    const heroAlt = take(HERO_INPUTS, hMap, 'alt');
    take(HERO_INPUTS, hMap, 'width');
    take(HERO_INPUTS, hMap, 'height');
    take(HERO_INPUTS, hMap, 'heading');
    take(HERO_INPUTS, hMap, 'subheading');

    /*
     * Alt text is required whenever an image is set — but a gap that was already in the
     * document does not make the record unsavable.
     *
     * The reason it matters at all is not pedantry: blog-detail.ejs and doctor-card.ejs fall
     * back to the headline or the doctor's name, so a missing alt is invisible in review and
     * simply wrong for someone using a screen reader.
     *
     * The reason for the exemption is that the document is full of this gap already — 7 of the
     * 13 doctors, 62 of the 65 articles and 10 of the 27 departments have a picture with no alt
     * text. A flat rule would mean the SEO team opens a doctor to fix a title, and cannot save
     * at all until they also write alt text for a photo they were not touching. That is how a
     * CMS stops being used.
     *
     * So: setting or changing a picture requires alt text, and clearing alt text that exists is
     * refused. Carrying an existing gap through untouched is allowed, and the panel shows a
     * warning about it (altMissing below) rather than a locked Save button.
     */
    const same = (a, b) => String(a === undefined || a === null ? '' : a).trim()
        === String(b === undefined || b === null ? '' : b).trim();
    let altMissing = false;
    if (hMap.image && hMap.alt) {
        const storedImage = get(record, hMap.image);
        const storedAlt = get(record, hMap.alt);
        const finalImage = heroImage !== undefined ? heroImage : storedImage;
        const finalAlt = heroAlt !== undefined ? heroAlt : storedAlt;
        if (finalImage && !String(finalAlt || '').trim()) {
            const preExisting = storedImage && !String(storedAlt || '').trim()
                && same(finalImage, storedImage) && same(finalAlt, storedAlt);
            if (preExisting) {
                altMissing = true;
            } else {
                errors.push(`${labels.alt || 'Image alt text'} is required when an image is set. `
                    + 'Describe what is in the picture, for someone who cannot see it.');
            }
        }
    }

    /*
     * `indexing` is composed from the panel's two controls (or passed straight through).
     *
     * "index, follow" on a record that has no stored value writes nothing, for the same reason
     * robotsMeta() emits no tag for it: it is what no value already means, and storing it on
     * every save would put a change nobody made into Content History for every page.
     */
    const indexing = composeIndexing(body);
    if (indexing !== undefined && sMap.indexing
        && !(indexing === 'index, follow' && get(record, sMap.indexing) === undefined)) {
        patch[sMap.indexing] = indexing;
    }

    return { patch, errors, altMissing };
}

// ---------------------------------------------------------------------------------------------
// Building the panels for a form
// ---------------------------------------------------------------------------------------------

/**
 * Everything admin/partials/seo-panel.ejs and hero-panel.ejs need.
 *
 * @param {string} type
 * @param {object} record         the stored record ({} for a new one)
 * @param {object} ctx
 * @param {string} ctx.siteUrl    for the Google preview's green URL line
 * @param {string} ctx.urlPrefix  what sits before the slug, e.g. '/blog-details/'
 * @param {string} ctx.publicPath the record's live path, when it has one
 * @param {boolean} ctx.published whether a slug change would move a live URL
 * @param {object} ctx.labels     per-type wording overrides for the hero panel
 * @param {string} ctx.heroNote   a plain-English note shown at the top of the hero panel
 * @param {string} ctx.seoNote    the same for the SEO panel
 */
function panels(type, record = {}, ctx = {}) {
    const sMap = seoMap(type);
    const hMap = heroMap(type, record);
    const value = field => {
        const v = get(record, field);
        return v === undefined || v === null ? '' : String(v);
    };

    const seoValues = {};
    for (const key of Object.keys(SEO_INPUTS)) {
        seoValues[key] = sMap[key] ? value(sMap[key]) : '';
    }
    const heroValues = {};
    for (const key of Object.keys(HERO_INPUTS)) {
        heroValues[key] = hMap[key] ? value(hMap[key]) : '';
    }
    // A picture already in the document with no alt text. Not an error — it would make the
    // record unsavable (see readPanels) — but the panel says so, every time it is opened.
    const altMissing = !!(hMap.image && hMap.alt && heroValues.image && !heroValues.alt.trim());

    return {
        seo: {
            type,
            names: sMap,
            inputs: Object.fromEntries(Object.entries(SEO_INPUTS).map(([k, v]) => [k, v.input])),
            values: seoValues,
            slug: value(sMap.slug),
            indexing: splitIndexing(value(sMap.indexing)),
            indexingStored: value(sMap.indexing),
            hindi: !!(sMap.titleHi || sMap.descriptionHi),
            limits: LIMITS,
            siteUrl: ctx.siteUrl || '',
            urlPrefix: ctx.urlPrefix || '/',
            publicPath: ctx.publicPath || '',
            published: !!ctx.published,
            note: ctx.seoNote || '',
            hindiNote: ctx.hindiNote || ''
        },
        hero: {
            type,
            names: hMap,
            inputs: Object.fromEntries(Object.entries(HERO_INPUTS).map(([k, v]) => [k, v.input])),
            values: heroValues,
            labels: ctx.labels || {},
            limits: LIMITS,
            note: ctx.heroNote || '',
            altMissing,
            version: hMap.version
        }
    };
}

// ---------------------------------------------------------------------------------------------
// The public side
// ---------------------------------------------------------------------------------------------

/**
 * The head-tag values for one page, with every fallback the brief asks for.
 *
 * Called from backend/server.js to fill res.locals, and from the views that have a record of
 * their own. Every output is a plain string; the templates escape it.
 *
 * The fallback chain is the whole point of "an empty new field changes nothing":
 *   og:title       <- ogTitle || title
 *   og:description <- ogDescription || description
 *   og:image       <- ogImage || the page's hero/featured image || the site default
 * so a record with no OG fields at all still shares correctly, with the same title and
 * description it has rendered since before this phase.
 */
function resolveHead({ title, description, ogTitle, ogDescription, ogImage, ogImageAlt,
                       heroImage, heroImageAlt, ogType, origin, path: urlPath,
                       siteName, defaultImage, robots, canonical } = {}) {
    const clean = v => String(v === undefined || v === null ? '' : v).trim();
    const absolute = v => {
        const raw = clean(v);
        if (!raw) return '';
        if (/^https?:\/\//i.test(raw)) return raw;
        if (!raw.startsWith('/')) return '';
        return clean(origin) + raw;
    };

    const resolvedTitle = clean(ogTitle) || clean(title);
    const resolvedDescription = clean(ogDescription) || clean(description);
    const image = clean(ogImage) || clean(heroImage) || clean(defaultImage);
    const imageAbsolute = absolute(image);
    const imageAlt = clean(ogImageAlt) || (clean(ogImage) ? '' : clean(heroImageAlt)) || resolvedTitle;

    return {
        title: clean(title),
        description: clean(description),
        canonical: clean(canonical),
        robots: clean(robots),
        ogTitle: resolvedTitle,
        ogDescription: resolvedDescription,
        ogImage: imageAbsolute,
        ogImageAlt: imageAbsolute ? imageAlt : '',
        ogUrl: absolute(urlPath || '/'),
        ogType: clean(ogType) || 'website',
        ogSiteName: clean(siteName),
        twitterCard: imageAbsolute ? 'summary_large_image' : 'summary',
        twitterTitle: resolvedTitle,
        twitterDescription: resolvedDescription,
        twitterImage: imageAbsolute
    };
}

// ---------------------------------------------------------------------------------------------
// Dates for structured data
// ---------------------------------------------------------------------------------------------

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'];

/**
 * An ISO 8601 date (YYYY-MM-DD) from whatever a record actually holds, or '' if it cannot be
 * read with confidence.
 *
 * Health articles store their date as display text with markup in it --
 * `20<sup>th</sup> February, 2026` -- because that string is printed straight onto the page.
 * schema.org needs a real date, and a wrong one is worse than none: Google shows it next to the
 * headline in search results. So this parses only shapes it is sure of and returns '' otherwise,
 * and the caller leaves the property out rather than guessing.
 *
 * Deliberately not `new Date(text)`: that accepts almost anything and invents a value, and its
 * reading of an ambiguous date depends on the machine's locale.
 */
function isoDate(value) {
    if (!value) return '';
    // Tags come out with nothing in their place, so `20<sup>th</sup> February` reads as
    // `20th February` and the ordinal stays attached to its number.
    const text = String(value).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return '';

    // Already ISO, possibly with a time after it.
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

    // "20th February, 2026" / "20 February 2026" / "February 20, 2026"
    const dmy = text.match(/^(\d{1,2})\s*(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})$/i);
    const mdy = text.match(/^([A-Za-z]+)\s+(\d{1,2})\s*(?:st|nd|rd|th)?,?\s+(\d{4})$/i);
    const m = dmy || mdy;
    if (!m) return '';
    const day = Number(dmy ? m[1] : m[2]);
    const monthName = String(dmy ? m[2] : m[1]).toLowerCase();
    const year = Number(m[3]);
    const month = MONTHS.indexOf(monthName) + 1;
    if (!month || !(day >= 1 && day <= 31) || !(year >= 1900 && year <= 2200)) return '';
    // Reject a day the month does not have (31 February), rather than rolling it into March.
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return '';
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The BlogPosting JSON-LD for one health article, or null when there is not enough to describe.
 *
 * Built from the same fields the editor's panels write, so what the SEO team types in the
 * article's "Meta title" is what search engines read as its headline. Every property that cannot
 * be filled honestly is left out: an absent property is read as "not stated", a wrong one is
 * read as fact.
 */
function blogPosting({ blog = {}, origin = '', siteName = '', logo = '', headline = '', description = '', image = '' } = {}) {
    if (!blog || !blog.slug) return null;
    const abs = u => (!u ? '' : (/^https?:\/\//i.test(u) ? u : (origin ? origin + (u.startsWith('/') ? u : '/' + u) : u)));
    const url = abs('/blog/' + blog.slug);
    const published = isoDate(blog.date);

    const node = {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: String(headline || blog.title || '').slice(0, 110),   // Google ignores it past ~110
        description: String(description || blog.excerpt || ''),
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        inLanguage: 'en',
        author: { '@type': 'Organization', name: siteName, url: abs('/') },
        publisher: {
            '@type': 'Organization',
            name: siteName,
            ...(logo ? { logo: { '@type': 'ImageObject', url: abs(logo) } } : {})
        }
    };
    if (image) node.image = abs(image);
    if (published) {
        node.datePublished = published;
        // The record keeps no separate modification date, so the published date stands for both
        // rather than a date being invented for dateModified.
        node.dateModified = published;
    }
    if (!node.description) delete node.description;
    return node;
}

module.exports = {
    isoDate, blogPosting,
    LIMITS,
    FIELD_MAPS,
    seoMap,
    heroMap,
    heroMapFor,
    panels,
    readPanels,
    canonicalValue,
    imageValue,
    composeIndexing,
    splitIndexing,
    robotsMeta,
    resolveHead,
    get,
    nestInto
};
