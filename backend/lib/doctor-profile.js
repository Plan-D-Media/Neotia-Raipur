/*
 * Doctor profile view-model.
 * sectionsOf(doctor): the pre-Round-2 content of the page, section by section, with no text changed:
 *   the `overview` HTML is split at its own <h4> headings (Overview / Experience / Education / Key Skills ...);
 *   each section keeps its paragraphs' inner HTML exactly, plus a presentation hint (`kind`):
 *     timeline  - Experience / Education: one timeline item per paragraph
 *     chips     - skills / expertise / procedures / certifications: the paragraph's comma-separated phrases as chips
 *     list      - Memberships
 *     prose     - everything else
 *   Doctors without an overview get the same fallback paragraphs the page showed before Round 2.
 * build(doctor): facts for the banner tiles (experience, languages, awards, availability) from the data only.
 */

function stripTags(html) {
    return String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, '’').replace(/[ \t]+/g, ' ').trim();
}

// Split the overview HTML into { title, html } at each <h4>, keeping any text before the first heading
function sections(overviewHtml) {
    const html = String(overviewHtml || '');
    const parts = html.split(/<h4[^>]*>/i);
    const out = [];
    const intro = parts.shift();
    if (intro && stripTags(intro)) out.push({ title: '', html: intro });
    for (const p of parts) {
        const end = p.indexOf('</h4>');
        const title = end === -1 ? '' : p.slice(0, end).trim();
        const body = end === -1 ? p : p.slice(end + 5);
        out.push({ title, html: body });
    }
    return out;
}

// Paragraph inner HTML in order (p, li); falls back to the raw text when the section has no <p>
function paragraphs(html) {
    const ps = [...String(html || '').matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => m[2].trim()).filter(p => stripTags(p));
    if (ps.length) return ps;
    const t = String(html || '').replace(/<\/?div[^>]*>/gi, '').trim();
    return stripTags(t) ? [t] : [];
}

// Comma-separated phrases (commas inside parentheses stay), text untouched otherwise
function chips(html) {
    return stripTags(html).split(/,(?![^(]*\))/).map(s => s.trim()).filter(Boolean);
}

function kindOf(title) {
    const t = stripTags(title).toLowerCase();
    if (!t) return 'prose';
    if (/experience|career|appointment/.test(t) && !/philosophy/.test(t)) return 'timeline';
    if (/education|qualification|training/.test(t)) return 'timeline';
    if (/skill|expertise|procedur|certif|interest|special/.test(t)) return 'chips';
    if (/membership|affiliation/.test(t)) return 'list';
    return 'prose';
}

function fallbackSections(doctor) {
    const name = doctor.name, spec = doctor.speciality || '';
    return [
        { title: '', kind: 'prose', paras: [
            `${name} is a dedicated and highly respected ${spec} at Neotia Bhagirathi Woman and Child Care Centre, Raipur.`,
            `With comprehensive clinical training and extensive experience handling complex paediatric and maternal cases, ${name} is committed to providing compassionate, evidence-based healthcare for every patient.`
        ] },
        { title: 'Areas of Clinical Expertise', kind: 'list', paras: [
            `Specialised consultations in ${spec}`,
            'Advanced paediatric diagnostic evaluation &amp; management',
            'Pre-operative and post-operative critical patient care',
            'Preventive health guidance and long-term care plans'
        ] }
    ];
}

function sectionsOf(doctor) {
    if (!doctor.overview || doctor.overview.length <= 30) return fallbackSections(doctor);
    return sections(doctor.overview).map(s => {
        const kind = kindOf(s.title);
        const paras = paragraphs(s.html);
        return {
            title: s.title,
            kind,
            paras,
            chips: kind === 'chips' ? paras.flatMap(chips) : []
        };
    }).filter(s => s.paras.length || s.title);
}

function build(doctor) {
    const awards = (doctor.awards || []).filter(a => a && (a.title || typeof a === 'string')).map(a => (typeof a === 'string' ? { title: a } : a));
    return {
        sections: sectionsOf(doctor),
        experienceYears: (doctor.experience || '').trim(),
        languages: Array.isArray(doctor.languages) ? doctor.languages.join(', ') : (doctor.languages || '').trim(),
        awards,
        availabilityDays: (doctor.availabilityDays || '').trim(),
        aboutText: stripTags((sections(doctor.overview)[0] || {}).html || '')
    };
}

module.exports = { build, sectionsOf, stripTags };
