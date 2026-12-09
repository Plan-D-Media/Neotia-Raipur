/*
 * Search index (see reports/search.md): the visible specialities, every published doctor, active / upcoming
 * events (campaigns) and the main pages, each with weighted terms whose tokens carry their precomputed
 * normalised form, phonetic keys, consonant skeleton and trigrams (lib/search/normalize.js).
 *
 * Field weights: name 1.0, alias / abbreviation 0.95, synonym and lay term 0.9 (data/search-synonyms.json),
 * doctor speciality 0.65, page keywords 0.5 (full-results pages only; exact / prefix matching only).
 *
 * getIndex(data) builds once and caches in memory; it rebuilds when the data version changes (every admin
 * save bumps database.js's version), when data/search-synonyms.json is edited, or on a new day (event state).
 */
const fs = require('fs');
const path = require('path');
const { tokenize, normalize } = require('./normalize');

const SYN_PATH = path.join(__dirname, '..', '..', '..', 'data', 'search-synonyms.json');
const VARIANTS_PATH = path.join(__dirname, '..', '..', '..', 'data', 'name-variants.json');
const PRIORS = { speciality: 0.03, doctor: 0.02, page: 0.01, event: 0 };
const MAX_KEYWORDS = 160;

const PAGES = [
    { slug: 'about', title: 'About Us', url: '/about', aliases: ['about', 'about the hospital', 'who we are', 'hospital', 'neotia bhagirathi', 'ambuja neotia', 'हमारे बारे में'] },
    { slug: 'contact', title: 'Contact', url: '/contact', aliases: ['contact us', 'phone number', 'address', 'location', 'map', 'directions', 'how to reach', 'email', 'संपर्क', 'पता',
        // Round 4: no diagnostics or emergency page of their own; the closest page for these is Contact
        'diagnostics', 'diagnostic', 'x-ray', 'x ray', 'blood test', 'lab', 'laboratory', 'pathology', 'radiology', 'mri', 'ct scan', 'scan', 'ultrasound', 'usg', 'sonography', 'report', 'test', 'tests', 'jaanch', 'जांच', 'खून की जांच', 'अल्ट्रासाउंड', 'एक्स-रे',
        'emergency', 'casualty', 'accident', 'urgent', 'urgent care', 'trauma', 'injury', 'ambulance', 'er', 'aapatkal', 'आपातकाल', 'आपातकालीन', 'दुर्घटना', 'एम्बुलेंस'] },
    { slug: 'find-a-doctor', title: 'Find a Doctor', url: '/find-a-doctor', aliases: ['doctors', 'our doctors', 'doctor list', 'consultants', 'specialists', 'डॉक्टर खोजें', 'डॉक्टर'] },
    { slug: 'book-an-appointment', title: 'Book an Appointment', url: '/book-an-appointment', aliases: ['appointment', 'book appointment', 'booking', 'book online', 'opd appointment', 'consultation', 'अपॉइंटमेंट', 'अपॉइंटमेंट बुक करें'] },
    /* ROUND-21 HIDDEN: Events & Outreach (restore by uncommenting)
    { slug: 'events', title: 'Events & Outreach', url: '/events', aliases: ['events', 'outreach', 'health camp', 'camps', 'campaign', 'awareness', 'workshop', 'कार्यक्रम', 'शिविर'] },
    ROUND-21 HIDDEN: Events & Outreach — end */
    { slug: 'specialities', title: 'Specialities', url: '/specialities', aliases: ['specialities', 'specialties', 'departments', 'services', 'treatments', 'our services', 'विशेषज्ञताएं', 'विभाग'] }
];

let synCache = { mtime: 0, data: { specialities: {}, aliases: {} } };
function synonyms() {
    try {
        const mtime = fs.statSync(SYN_PATH).mtimeMs;
        if (mtime !== synCache.mtime) synCache = { mtime, data: JSON.parse(fs.readFileSync(SYN_PATH, 'utf8')) };
    } catch (e) { /* keep the last good copy */ }
    return synCache.data;
}

// ---- name spelling variants (data/name-variants.json) ----
let varCache = { mtime: 0, map: new Map(), rules: {} };
function nameVariantsData() {
    try {
        const mtime = fs.statSync(VARIANTS_PATH).mtimeMs;
        if (mtime !== varCache.mtime) {
            const json = JSON.parse(fs.readFileSync(VARIANTS_PATH, 'utf8'));
            const map = new Map();
            for (const group of json.groups || []) { const g = group.map(w => normalize(w)).filter(Boolean); for (const w of g) map.set(w, g); }
            varCache = { mtime, map, rules: json.rules || {} };
        }
    } catch (e) { /* keep the last good copy */ }
    return varCache;
}
// Every spelling a name token is equivalent to (itself excluded): group members + generic rules
function variantsOf(norm) {
    const { map, rules } = nameVariantsData();
    const out = new Set(map.get(norm) || []);
    if (rules.initialBV && /^[bv]/.test(norm) && norm.length >= 4) out.add((norm[0] === 'b' ? 'v' : 'b') + norm.slice(1));
    const ends = rules.jeeJiGee || [];
    for (const suf of ends) if (norm.endsWith(suf) && norm.length > suf.length + 2) for (const other of ends) if (other !== suf) out.add(norm.slice(0, -suf.length) + other);
    out.delete(norm);
    return [...out];
}

function term(text, field, weight) {
    const tokens = tokenize(text);
    if (!tokens.length) return null;
    const content = tokens.filter(t => !t.stop);
    return { field, weight, raw: String(text), norm: tokens.map(t => t.norm).join(' '), tokens, content: content.length ? content : tokens };
}
function stripHtml(html) { return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' '); }
function keywordTerm(texts) {
    const seen = new Set();
    const tokens = [];
    for (const t of tokenize(texts.filter(Boolean).join(' '))) {
        if (t.stop || t.len < 3 || seen.has(t.norm)) continue;
        seen.add(t.norm); tokens.push(t);
        if (tokens.length >= MAX_KEYWORDS) break;
    }
    return tokens.length ? { field: 'keyword', weight: 0.5, raw: '', norm: '', tokens } : null;
}

// Every part of a doctor's name is its own term (first, middle, last, the bracketed maiden name), plus the full
// name with and without "Dr", initials + surname, first + last, middle + last, and each known spelling variant
function doctorNameTerms(d) {
    const name = String(d.name || '').trim();
    const bracket = (name.match(/\(([^)]+)\)/) || [])[1] || '';
    const bare = name.replace(/^dr\.?\s+/i, '').replace(/\s*\(.*\)\s*$/, '').trim();
    const parts = bare.split(/\s+/).filter(p => p && !/^(nee|née)$/i.test(p));
    const out = [term(name, 'name', 1), term(bare, 'name', 1)];
    for (const p of parts) if (p.length >= 2) out.push(term(p, 'name', 1));
    if (bracket) out.push(term(bracket, 'name', 1));
    if (parts.length > 1) {
        const first = parts[0], last = parts[parts.length - 1];
        out.push(term(first[0] + ' ' + last, 'alias', 0.95));                                  // B Das
        if (parts.length > 2) { out.push(term(parts.slice(1).join(' '), 'name', 1)); out.push(term(first + ' ' + last, 'name', 1)); }
    }
    // spelling variants of each part ("vimla goenka" then matches through "vimla" + the name's own "goenka")
    for (const p of parts) for (const v of variantsOf(normalize(p))) { const t = term(v, 'alias', 0.95); if (t) { t.variant = true; out.push(t); } }
    return out;
}

// doctor id -> [department slug]: the same matching the speciality pages use (db.getDoctors({ speciality }))
function mapDoctorDepartments(departments, doctors, doctorsBySpeciality) {
    const map = new Map();
    const total = doctors.length;
    for (const d of departments) {
        if (d.status === 'draft') continue;
        const list = doctorsBySpeciality(d.name) || [];
        if (!list.length || list.length === total) continue;      // "no match" falls back to everyone: ignore
        for (const doc of list) { const k = String(doc.id); if (!map.has(k)) map.set(k, []); map.get(k).push(d.slug); }
    }
    return map;
}

function buildIndex({ departments = [], doctors = [], campaigns = [], pages = PAGES, doctorDepartments = null } = {}) {
    const syn = synonyms();
    const entities = [];
    const deptDoctors = new Map();   // slug -> [doctor id]
    if (doctorDepartments) for (const [id, slugs] of doctorDepartments) for (const s of slugs) { if (!deptDoctors.has(s)) deptDoctors.set(s, []); deptDoctors.get(s).push(id); }
    const push = e => { e.terms = e.terms.filter(Boolean); e.prior = PRIORS[e.type] || 0; entities.push(e); };

    for (const d of departments) {
        if (d.status === 'draft') continue;
        const terms = [term(d.name, 'name', 1)];
        for (const a of syn.aliases && syn.aliases[d.slug] || []) terms.push(term(a, 'alias', 0.95));
        for (const s of syn.specialities && syn.specialities[d.slug] || []) terms.push(term(s, 'synonym', 0.9));
        const content = d.content || {};
        const keywords = keywordTerm([d.tagline, d.overview, d.careFor && JSON.stringify(d.careFor), content.lead, ...(content.sections || []).map(s => s.heading), ...(d.faqs || []).map(f => f.q || f.question)].map(stripHtml));
        push({ type: 'speciality', id: d.id, slug: d.slug, title: d.name, url: '/' + d.slug, subtitle: d.tagline || '', icon: d.menuIcon || '', group: d.group, terms, keywords, doctorIds: deptDoctors.get(d.slug) || [] });
    }
    for (const d of doctors) {
        if (d.status === 'draft' || d.hidden) continue;
        const terms = doctorNameTerms(d);
        if (d.speciality) terms.push(term(d.speciality, 'speciality', 0.65));
        if (d.designation && d.designation !== d.speciality && !/years?/i.test(d.designation)) terms.push(term(d.designation, 'speciality', 0.65));
        const keywords = keywordTerm([d.qualifications, Array.isArray(d.expertise) ? d.expertise.join(' ') : d.expertise].map(stripHtml));
        push({ type: 'doctor', id: d.id, slug: d.slug, title: d.name, url: '/find-a-doctor#' + d.slug,
            /* ROUND-22 HIDDEN: doctor profile pages (restore by putting back '/doctor/' + d.slug).
               A search result must not land on a redirect, so a doctor result goes straight to their
               card on Find a Doctor. */ subtitle: d.speciality || '', image: d.image ? (d.image.startsWith('http') || d.image.startsWith('/') ? d.image : '/' + d.image) : '/img/about-img.png', departments: doctorDepartments ? (doctorDepartments.get(String(d.id)) || []) : [], terms, keywords });
    }
    for (const c of campaigns) {
        if (!c || c.placeholder || !c.title) continue;
        if (c.state && c.state !== 'active' && c.state !== 'upcoming') continue;
        const terms = [term(c.title, 'name', 1)];
        if (c.subtitle) terms.push(term(c.subtitle, 'alias', 0.95));
        const link = c.ctaLink && c.ctaLink !== '#callback' && !/^https?:/i.test(c.ctaLink) ? c.ctaLink : '/events';
        push({ type: 'event', id: c.id, slug: 'event-' + c.id, title: c.title, url: link, subtitle: [c.state === 'upcoming' ? 'Upcoming event' : 'Current event', c.dateText || c.startDate].filter(Boolean).join(' · '), image: c.image || '', terms, keywords: keywordTerm([c.description, c.subtitle].map(stripHtml)) });
    }
    for (const p of pages) {
        const terms = [term(p.title, 'name', 1), ...(p.aliases || []).map(a => term(a, 'alias', 0.95))];
        push({ type: 'page', id: p.slug, slug: p.slug, title: p.title, url: p.url, subtitle: '', terms, keywords: null });
    }

    // Vocabulary for query correction: every token of every name / alias / synonym, with frequency and a display form
    const vocab = new Map();
    for (const e of entities) {
        for (const t of e.terms) {
            for (const tok of t.tokens) {
                if (tok.stop && t.field !== 'name') continue;
                const v = vocab.get(tok.norm);
                const display = /[\u0900-\u097F]/.test(tok.raw) ? tok.norm : tok.raw.toLowerCase();
                if (v) { v.count++; if (t.field === 'name' && !v.fromName) { v.display = display; v.fromName = true; } }
                else vocab.set(tok.norm, { tok, count: 1, display, fromName: t.field === 'name' });
            }
        }
    }
    const byDoctorId = new Map(entities.filter(e => e.type === 'doctor').map(e => [String(e.id), e]));
    const bySlug = new Map(entities.map(e => [e.type + ':' + e.slug, e]));
    // vocabulary buckets for the spelling candidates: by first letter and by the first three letters of each sound key
    const byLetter = new Map(), bySound = new Map();
    for (const v of vocab.values()) {
        const l = v.tok.norm[0];
        if (!byLetter.has(l)) byLetter.set(l, []);
        byLetter.get(l).push(v);
        for (const k of [...v.tok.dm, v.tok.indic]) { const key = (k || '').slice(0, 3); if (key.length < 2) continue; if (!bySound.has(key)) bySound.set(key, []); bySound.get(key).push(v); }
    }
    return { entities, vocab, byDoctorId, bySlug, byLetter, bySound, builtAt: Date.now() };
}

// ---- cache ----
let cached = null, cachedKey = '';
function signature(data) {
    const deps = (data.departments || []).map(d => d.slug + ':' + d.name + ':' + d.status).join(',');
    const docs = (data.doctors || []).map(d => d.slug + ':' + d.name + ':' + d.speciality).join(',');
    const evs = (data.campaigns || []).map(c => c.id + ':' + c.title + ':' + c.state).join(',');
    return deps.length + ':' + docs.length + ':' + evs + ':' + hash(deps + '|' + docs);
}
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
function getIndex(data = {}) {
    let synMtime = 0, varMtime = 0;
    try { synMtime = fs.statSync(SYN_PATH).mtimeMs; } catch (e) { /* ignore */ }
    try { varMtime = fs.statSync(VARIANTS_PATH).mtimeMs; } catch (e) { /* ignore */ }
    const key = (data.version != null ? 'v' + data.version + ':' + (data.campaigns || []).length : signature(data)) + '|' + synMtime + '|' + varMtime + '|' + (data.doctorDepartments ? data.doctorDepartments.size : 0) + '|' + new Date().toISOString().slice(0, 10);
    if (!cached || key !== cachedKey) { cached = buildIndex(data); cachedKey = key; }
    return cached;
}
function invalidate() { cached = null; cachedKey = ''; }

module.exports = { buildIndex, getIndex, invalidate, PAGES, normalize, mapDoctorDepartments, variantsOf };
