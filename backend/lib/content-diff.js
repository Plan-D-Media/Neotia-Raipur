/*
 * Phase 1, Checkpoint B (21 Dec 2026): turn two versions of the content document into lines a
 * non-technical person can read.
 *
 * The history screen is for the SEO team and the hospital's administrator, not for a developer.
 * "changed: pages" tells them nothing; "Homepage: SEO title changed" tells them everything they
 * need to decide whether to restore. Everything here exists to produce that second sentence.
 *
 * Rules this file keeps:
 *   - Never emit a credential. The admins array holds a password hash; it is reported only as
 *     "Admin accounts changed", never by field and never by value.
 *   - Never throw. A history screen that 500s because a doctor has no name is worse than a
 *     history screen that says "1 item changed", so every lookup is defensive.
 *   - Plain words. No key names, no camelCase, no "array", no "object", no version numbers.
 */

/** Longest a list of lines gets before it is summarised. */
const MAX_LINES = 8;

/*
 * How each top-level key is described.
 *   area   what the CMS calls this section, for a line about the section as a whole
 *   noun   what one item is called, so a line reads like a sentence
 *   key    how to tell two items apart across versions (a stable id, never the array position)
 *   label  what to call one item on screen
 *   fields field name -> plain words; a field that is not listed is reported as "details"
 */
const COLLECTIONS = {
    pages: {
        noun: 'Page',
        area: 'Website pages',
        key: p => p.id,
        label: p => p.title || p.url || p.slug,
        fields: {
            seoTitle: 'SEO title', metaDescription: 'meta description',
            canonicalUrl: 'canonical URL', indexing: 'search-engine indexing',
            title: 'page name', slug: 'web address', url: 'web address',
            content: 'page content', heroImage: 'hero image', thumbnail: 'thumbnail'
        }
    },
    doctors: {
        noun: 'Doctor',
        area: 'Doctors',
        key: d => d.id,
        label: d => d.name,
        fields: {
            name: 'name', designation: 'designation', qualification: 'qualifications',
            experience: 'experience', overview: 'profile text', image: 'photo',
            departments: 'specialities', opdSchedule: 'OPD timings',
            seoTitle: 'SEO title', seoDescription: 'meta description'
        }
    },
    departments: {
        noun: 'Speciality',
        area: 'Specialities',
        key: d => d.slug,
        label: d => d.name,
        fields: {
            name: 'name', tagline: 'tagline', content: 'page content',
            faqs: 'FAQs', testimonials: 'testimonials', heroImage: 'hero image',
            seoTitle: 'SEO title', seoDescription: 'meta description',
            order: 'position in the menu', group: 'menu group'
        }
    },
    blogs: {
        noun: 'Blog post',
        area: 'Blog posts',
        key: b => b.id,
        label: b => b.title,
        fields: {
            title: 'title', content: 'post text', excerpt: 'summary', image: 'image',
            category: 'category', author: 'author',
            seoTitle: 'SEO title', metaDescription: 'meta description'
        }
    },
    campaigns: {
        noun: 'Campaign',
        area: 'Campaigns and events',
        key: c => c.id,
        label: c => c.title || c.name,
        fields: { title: 'title', detail: 'details', startDate: 'start date', endDate: 'end date' }
    },
    awards: {
        noun: 'Award',
        area: 'Awards',
        key: a => a.id || a.name,
        label: a => a.name,
        fields: { name: 'name', detail: 'details', body: 'awarding body', year: 'year', image: 'photo' }
    },
    homeSlides: {
        noun: 'Homepage slide',
        area: 'Homepage slider',
        key: s => s.id || s.title,
        label: s => s.title || s.heading,
        fields: { title: 'title', heading: 'heading', image: 'image', link: 'link' }
    },
    faqs: {
        noun: 'FAQ',
        area: 'FAQs',
        key: f => f.id || f.question,
        label: f => f.question,
        fields: { question: 'question', answer: 'answer' }
    },
    categories: {
        noun: 'Blog category',
        area: 'Blog categories',
        key: c => c.id || c.slug || c.name,
        label: c => c.name,
        fields: { name: 'name', slug: 'web address' }
    },
    careJourney: {
        noun: 'Care journey step',
        area: 'Care journey',
        key: c => c.id || c.title,
        label: c => c.title,
        fields: { title: 'title', detail: 'details' }
    },
    sharedBlocks: {
        noun: 'Content block',
        area: 'Shared content blocks',
        key: b => b.id || b.name,
        label: b => b.name || b.title,
        fields: { name: 'name', content: 'content' }
    }
};

/** Hospital Settings: one object, so its fields are named directly. */
const SITE_INFO_FIELDS = {
    hospitalName: 'hospital name', tagline: 'tagline',
    appointmentNumber: 'appointment number', emergencyNumber: 'emergency number',
    phone: 'phone number', whatsapp: 'WhatsApp number', email: 'email address',
    address: 'address', pincode: 'pin code', mapEmbed: 'map',
    siteUrl: 'website address', facebook: 'Facebook link', instagram: 'Instagram link',
    youtube: 'YouTube link', linkedin: 'LinkedIn link', twitter: 'X (Twitter) link'
};

/*
 * Keys that hold records or credentials rather than content. They are reported by count, never
 * by field or value, and Checkpoint B's restore never rolls them back (see RESTORE_PROTECTED in
 * content-store.js) — an enquiry that arrived after a version was saved must not disappear
 * because somebody restored that version.
 */
const RECORD_KEYS = {
    appointments: { one: 'appointment', many: 'appointments' },
    enquiries: { one: 'enquiry', many: 'enquiries' }
};

const asArray = v => (Array.isArray(v) ? v : []);

/**
 * JSON with object keys in a fixed order, so two documents can be compared.
 *
 * Required, not a nicety: jsonb does not preserve object key order, so the document read back
 * from PostgreSQL has its keys in a different order from the one built in memory. Comparing them
 * with plain JSON.stringify reports every object as changed, which is how a password hash that
 * nobody touched ends up announced as "Admin accounts changed" on every single save.
 * Array order is preserved — here it is display order, which is content.
 */
function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value === undefined ? null : value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    const keys = Object.keys(value).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

const same = (a, b) => stableStringify(a) === stableStringify(b);

/** "a", "a and b", "a, b and c" — the way a person writes a list. */
function joinWords(list) {
    if (list.length <= 1) return list[0] || '';
    if (list.length === 2) return `${list[0]} and ${list[1]}`;
    return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

function quoted(label) {
    const text = String(label == null ? '' : label).trim();
    if (!text) return 'an item';
    return `"${text.length > 60 ? text.slice(0, 57) + '…' : text}"`;
}

/** Publish-state changes read as actions, not as a field called "status". */
function statusLine(itemLabel, before, after) {
    const from = String(before || '').toLowerCase();
    const to = String(after || '').toLowerCase();
    if (from === to) return null;
    const wording = {
        published: 'published', draft: 'unpublished',
        trashed: 'moved to trash', archived: 'archived'
    };
    return `${itemLabel}: ${wording[to] || `status set to ${to || 'none'}`}`;
}

/** One collection: what was added, removed, or edited, in plain words. */
function describeCollection(key, spec, before, after) {
    const lines = [];
    const keyOf = item => {
        try { const k = spec.key(item); return k === undefined || k === null ? null : String(k); }
        catch (e) { return null; }
    };
    const labelOf = item => {
        try { return quoted(spec.label(item)); } catch (e) { return 'an item'; }
    };

    const beforeItems = new Map();
    asArray(before).forEach((item, i) => beforeItems.set(keyOf(item) ?? `#${i}`, item));
    const afterItems = new Map();
    asArray(after).forEach((item, i) => afterItems.set(keyOf(item) ?? `#${i}`, item));

    for (const [k, item] of afterItems) {
        if (!beforeItems.has(k)) lines.push(`${spec.noun} ${labelOf(item)}: added to the website`);
    }
    for (const [k, item] of beforeItems) {
        if (!afterItems.has(k)) lines.push(`${spec.noun} ${labelOf(item)}: removed from the website`);
    }

    for (const [k, afterItem] of afterItems) {
        const beforeItem = beforeItems.get(k);
        if (!beforeItem || same(beforeItem, afterItem)) continue;

        const itemLabel = `${spec.noun} ${labelOf(afterItem)}`;
        const changedFields = [];
        let statusText = null;

        const names = new Set([...Object.keys(beforeItem || {}), ...Object.keys(afterItem || {})]);
        for (const field of names) {
            if (same(beforeItem[field], afterItem[field])) continue;
            if (field === 'status') { statusText = statusLine(itemLabel, beforeItem.status, afterItem.status); continue; }
            // bookkeeping the CMS writes by itself: never worth a line of its own
            if (['lastModified', 'lastModifiedBy', 'revisions', 'updatedAt', 'changeNote'].includes(field)) continue;
            changedFields.push(spec.fields[field] || null);
        }

        if (statusText) lines.push(statusText);
        const named = changedFields.filter(Boolean);
        const unnamed = changedFields.length - named.length;
        if (named.length) {
            lines.push(`${itemLabel}: ${joinWords(named)} changed`);
        } else if (unnamed > 0) {
            lines.push(`${itemLabel}: details changed`);
        }
        // else: only lastModified / revisions and the like moved. Nothing a person needs to read,
        // so this item contributes no line at all.
    }
    return lines;
}

/**
 * Plain-English lines describing what changed between two documents, newest meaning first.
 * `before` may be null, which means the document was created.
 */
function describeChanges(before, after) {
    if (!after || typeof after !== 'object') return [];
    if (!before) return ['Website content created from the starting content'];

    const lines = [];
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

    for (const key of keys) {
        if (same(before[key], after[key])) continue;

        if (key === 'siteInfo') {
            const a = before.siteInfo || {}, b = after.siteInfo || {};
            const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])]
                .filter(f => !same(a[f], b[f]));
            const named = fields.map(f => SITE_INFO_FIELDS[f]).filter(Boolean);
            lines.push(named.length
                ? `Hospital Settings: ${joinWords(named)} changed`
                : 'Hospital Settings: details changed');
            continue;
        }

        if (key === 'admins') {
            // Never by field and never by value: this array holds a password hash.
            lines.push('Admin accounts changed');
            continue;
        }

        if (RECORD_KEYS[key]) {
            const delta = asArray(after[key]).length - asArray(before[key]).length;
            const word = RECORD_KEYS[key];
            if (delta > 0) lines.push(`${delta} new ${delta === 1 ? word.one : word.many}`);
            else if (delta < 0) lines.push(`${-delta} ${-delta === 1 ? word.one : word.many} removed`);
            else lines.push(`${word.many.replace(/^./, c => c.toUpperCase())} updated`);
            continue;
        }

        const spec = COLLECTIONS[key];
        if (spec) {
            /*
             * No fallback line when this comes back empty. describeCollection already reports an
             * add, a removal, a labelled field and an unlabelled one ("details changed"), so
             * nothing left means nothing but CMS bookkeeping moved — and "Website pages changed"
             * beside the real change is noise, not information.
             */
            lines.push(...describeCollection(key, spec, before[key], after[key]));
            continue;
        }

        lines.push(`${key} changed`);
    }

    if (!lines.length) return ['Saved with no change to the content'];
    if (lines.length <= MAX_LINES) return lines;
    const rest = lines.length - MAX_LINES;
    return [...lines.slice(0, MAX_LINES), `…and ${rest} more ${rest === 1 ? 'change' : 'changes'}`];
}

/**
 * A timestamp in Indian Standard Time, e.g. "21 Dec 2026, 4:35 pm IST".
 *
 * Render runs in UTC, so toLocaleString() on the server shows UTC and the team would read every
 * save as five and a half hours earlier than it happened. The zone is named in the output so
 * nobody has to wonder which clock it is.
 */
function formatIST(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!date || isNaN(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
        hour: 'numeric', minute: '2-digit', hour12: true
    }).formatToParts(date).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
    const period = (parts.dayPeriod || '').toLowerCase().replace(/\s/g, '');
    return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${period} IST`;
}

/** "2 minutes ago", "yesterday" — for the newest rows, where it is the quickest read. */
function relativeTime(value, now = Date.now()) {
    const date = value instanceof Date ? value : new Date(value);
    if (!date || isNaN(date.getTime())) return '';
    const secs = Math.round((now - date.getTime()) / 1000);
    if (secs < 45) return 'just now';
    const mins = Math.round(secs / 60);
    if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.round(hours / 24);
    if (days === 1) return 'yesterday';
    if (days < 30) return `${days} days ago`;
    return '';
}

module.exports = { describeChanges, stableStringify, formatIST, relativeTime, COLLECTIONS, SITE_INFO_FIELDS, MAX_LINES };
