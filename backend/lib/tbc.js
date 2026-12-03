/*
 * [TBC] gaps (Round 5). The client's draft pages carry "[TBC: …]" where a fact is still to be confirmed. The gaps are
 * never filled: in preview mode they render as a small "To be confirmed" chip (the note in a tooltip), in production
 * the chip renders too but `findTbc()` reports every one so start-up warns and `npm run test:tbc` fails until the
 * client resolves them (reports/tbc-register.md).
 */
const TBC_RE = /\[TBC[^\]]*\]/g;
const LABEL = { en: 'To be confirmed', hi: 'पुष्टि होना बाकी' };

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function hasTbc(text) {
    return TBC_RE.test(String(text || '')) && !!String(text).match(TBC_RE);
}

/** Text -> escaped HTML with every [TBC: …] replaced by a chip. */
function renderTbc(text, lang = 'en') {
    const s = String(text == null ? '' : text);
    let out = '', last = 0;
    for (const m of s.matchAll(TBC_RE)) {
        out += esc(s.slice(last, m.index));
        const note = m[0].replace(/^\[TBC:?\s*/, '').replace(/\]$/, '').trim();
        out += `<span class="tbc-chip" data-tbc="${esc(note || 'TBC')}" title="${esc(note ? 'TBC: ' + note : 'TBC')}" tabindex="0" role="note" aria-label="${esc((LABEL[lang] || LABEL.en) + (note ? ': ' + note : ''))}"><i class="fa-regular fa-circle-question" aria-hidden="true"></i>${LABEL[lang] || LABEL.en}</span>`;
        last = m.index + m[0].length;
    }
    out += esc(s.slice(last));
    // the chip is a gap, so the space left around it is tidied
    return out.replace(/\s{2,}/g, ' ');
}

/**
 * Every [TBC] in a published department's content, SEO fields and FAQs (both languages),
 * and (Round 7) in every published doctor's profile fields.
 */
function findTbc(departments, doctors) {
    const found = [];
    const walk = (v, where) => {
        if (typeof v === 'string') { for (const m of v.matchAll(TBC_RE)) found.push({ where, tbc: m[0] }); }
        else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
        else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], where ? `${where}.${k}` : k);
    };
    for (const d of departments || []) {
        if (d.status === 'draft') continue;
        for (const k of ['name', 'nameHi', 'tagline', 'taglineSupport', 'taglineHi', 'taglineSupportHi', 'seoTitle', 'seoDescription', 'metaDescription', 'seoTitleHi', 'seoDescriptionHi', 'faqs', 'content']) {
            walk(d[k], `/${d.slug} ${k}`);
        }
    }
    for (const d of doctors || []) {
        if (d.status === 'draft') continue;
        for (const k of ['name', 'designation', 'speciality', 'experience', 'qualifications', 'regNo', 'opdSchedule', 'overview', 'seoTitle', 'seoDescription']) {
            walk(d[k], `/doctor/${d.slug} ${k}`);
        }
    }
    return found;
}

module.exports = { TBC_RE, renderTbc, hasTbc, findTbc, LABEL };
