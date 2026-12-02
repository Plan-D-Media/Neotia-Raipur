/*
 * Site search: the ONE engine behind the header / hero / action-bar / mobile autocomplete
 * (/form-sub/search_suggestions.php) and the /search?q= results page. Design notes: reports/search.md.
 *
 *   search(query, { departments, doctors, campaigns, doctorDepartments, version }, options)
 *   search(query, departments, doctors, options)          // older call shape, still supported
 *
 * options:
 *   limit     per group (default 8; ignored in recall mode)
 *   exact     skip spelling correction (the "Search instead for" link)
 *   keywords  also match page keywords (results page)
 *   recall    results page: everything above the recall floor, no cap
 *   expand    results page: add every doctor of each matched speciality ("Doctors in …")
 *
 * The query is searched as typed AND under every plausible spelling (lib/search/correct.js); the results are
 * merged, best score per entity. The query is replaced ("Showing results for X") only when the typed query matches
 * nothing strongly and one spelling clearly dominates; otherwise the alternatives come back as `spellings`.
 *
 * Returns {
 *   query, mode: 'results' | 'dym' | 'none', corrected: null | { from, to },
 *   spellings: [{ text, url }],                 // other readings of the query ("Did you mean: Gynaecology · Goenka")
 *   didYouMean, didYouMeanUrl, alternatives,    // entity-level "Did you mean" when nothing is strong
 *   specialities, doctors, events, pages, all,  // listed results, best first ({ type, title, url, score, via, hypothesis, ... })
 *   fallback, tookMs
 * }
 */
const { queryTokens } = require('./search/normalize');
const { phraseScore, tokenScore } = require('./search/score');
const { getIndex, buildIndex, invalidate, mapDoctorDepartments } = require('./search/index');
const { correctQuery } = require('./search/correct');

// SHOW: listed in the autocomplete; STRONG: no "Did you mean" needed; DYM: below this nothing is shown;
// RECALL / RECALL_SPAN: results page floor = max(RECALL, best - RECALL_SPAN), applied only once the best hit is credible (>= DYM)
const THRESHOLDS = { SHOW: 0.62, STRONG: 0.80, DYM: 0.60, RECALL: 0.50, RECALL_SPAN: 0.30 };
const CHILD_WORDS = new Set(['pediatric', 'pediatrics', 'pediatrician', 'child', 'children', 'kid', 'kids', 'baby', 'babies', 'infant', 'toddler', 'bacha', 'bache', 'bachon', 'bachchon', 'shishu']);
const NAME_FIELDS = new Set(['name', 'alias']);

// Score every entity against the query tokens (brute force: the dataset is small)
function run(qTokens, index, { keywords = false, memo = new Map() } = {}) {
    const out = [];
    for (const e of index.entities) {
        let best = 0, via = '', matched = [];
        for (const t of e.terms) {
            const r = phraseScore(qTokens, t, memo);
            const s = r.score * t.weight;
            if (s > best) { best = s; via = t.field; matched = r.matched; }
        }
        if (keywords && e.keywords && best < THRESHOLDS.SHOW) {
            let hit = 0;
            for (const q of qTokens) {
                if (q.len < 3) continue;
                for (const k of e.keywords.tokens) {
                    if (k.norm === q.norm) { hit = Math.max(hit, 1); break; }
                    if (k.norm.startsWith(q.norm)) hit = Math.max(hit, 0.95);
                }
            }
            const s = hit * e.keywords.weight * (qTokens.length > 1 ? 0.9 : 1);
            if (s > best) { best = s; via = 'keyword'; matched = []; }
        }
        if (best > 0) out.push({ entity: e, score: Math.min(1, best + e.prior), via, matched });
    }
    out.sort((a, b) => b.score - a.score || a.entity.title.localeCompare(b.entity.title));
    return out;
}

const HYPOTHESIS_DISCOUNT = 0.97;   // results reached through a corrected reading rank just below the typed query's own hits
function merge(lists) {
    const byId = new Map();
    for (const { hypothesis, results } of lists) {
        for (const r of results) {
            const key = r.entity.type + ':' + r.entity.slug;
            const score = hypothesis ? r.score * HYPOTHESIS_DISCOUNT : r.score;
            const prev = byId.get(key);
            if (!prev || score > prev.score) byId.set(key, { ...r, score, hypothesis });
        }
    }
    return [...byId.values()].sort((a, b) => b.score - a.score || a.entity.title.localeCompare(b.entity.title));
}

function toResult(r) {
    const e = r.entity;
    return {
        type: e.type, id: e.id, slug: e.slug, title: e.title, url: e.url, subtitle: e.subtitle || '', image: e.image || '', icon: e.icon || '', group: e.group,
        score: Math.round(r.score * 1000) / 1000, via: r.via, viaTitle: r.viaTitle || '', matched: r.matched || [], hypothesis: r.hypothesis || null,
        kind: r.score >= THRESHOLDS.STRONG ? 'exact' : 'fuzzy'
    };
}

function normaliseArgs(dataOrDepartments, maybeDoctors) {
    if (Array.isArray(dataOrDepartments)) return { departments: dataOrDepartments, doctors: maybeDoctors || [], campaigns: [] };
    return dataOrDepartments || {};
}

function search(rawQuery, dataOrDepartments, maybeDoctors, maybeOptions) {
    const options = (Array.isArray(dataOrDepartments) ? maybeOptions : maybeDoctors) || {};
    const { limit = 8, exact = false, keywords = false, raw = false, recall = false, expand = false } = options;
    const started = process.hrtime.bigint();
    const query = String(rawQuery || '').trim().slice(0, 100);
    const index = getIndex(normaliseArgs(dataOrDepartments, maybeDoctors));
    const out = { query, mode: 'none', corrected: null, spellings: [], didYouMean: null, didYouMeanUrl: null, alternatives: [], specialities: [], doctors: [], events: [], pages: [], all: [], fallback: null, tookMs: 0 };
    const qTokens = queryTokens(query);
    if (!qTokens.length || qTokens.map(t => t.norm).join('').length < 2) return out;   // "a", "oooo" (collapsed to "o")

    const memo = new Map();
    const base = run(qTokens, index, { keywords, memo });
    const baseTop = base.length ? base[0].score : 0;
    let ranked = base, top = baseTop;

    // Spelling hypotheses: search under every plausible reading, merge; auto-replace only when one reading clearly wins
    if (!exact && baseTop < 0.97 && (recall || baseTop < 0.90)) {
        // extra searches per query: results page 3; autocomplete 2 when the typed query found nothing credible, 1 when
        // it did, none when it is already very strong (>= 0.90)
        const c = correctQuery(qTokens, index, recall ? 3 : baseTop >= 0.90 ? 0 : baseTop >= THRESHOLDS.DYM ? 1 : 2);
        const runs = c.hypotheses.map(h => ({ hypothesis: h.text, results: run(h.tokens, index, { keywords, memo }) }))
            .map(r => ({ ...r, top: r.results.length ? r.results[0].score : 0 }))
            .filter(r => r.top >= THRESHOLDS.DYM)
            .sort((a, b) => b.top - a.top);
        if (runs.length) {
            const lead = runs[0], second = runs[1] ? runs[1].top : 0;
            const clearlyOne = (c.dominant && runs.length === 1) || lead.top >= second + 0.15;
            if (baseTop < THRESHOLDS.DYM && clearlyOne) {
                ranked = lead.results.map(r => ({ ...r, hypothesis: lead.hypothesis })); top = lead.top;
                out.corrected = { from: query, to: lead.hypothesis };
                out.spellings = runs.slice(1, 3).map(r => ({ text: r.hypothesis, url: '/search?q=' + encodeURIComponent(r.hypothesis) + '&exact=1' }));
            } else {
                ranked = merge([{ hypothesis: null, results: base }, ...runs]);
                top = ranked.length ? ranked[0].score : 0;
                // other readings are offered when the typed query is not itself a confident match, or when a reading
                // brings in an entity the typed query did not reach
                const baseKeys = new Map(base.map(r => [r.entity.type + ':' + r.entity.slug, r.score]));
                const useful = runs.filter(r => baseTop < THRESHOLDS.STRONG || r.results.some(x => x.score >= THRESHOLDS.SHOW && x.score - (baseKeys.get(x.entity.type + ':' + x.entity.slug) || 0) >= 0.15));
                out.spellings = useful.slice(0, 3).map(r => ({ text: r.hypothesis, url: '/search?q=' + encodeURIComponent(r.hypothesis) + '&exact=1' }));
            }
        }
    }

    if (raw) out.ranked = ranked.slice(0, 10).map(toResult);   // unfiltered ranking (tuning scripts)
    out.mode = top >= THRESHOLDS.STRONG ? 'results' : top >= THRESHOLDS.DYM ? 'dym' : 'none';
    if (out.mode !== 'none') {
        const best = ranked[0];
        if (out.mode === 'dym') { out.didYouMean = best.entity.title; out.didYouMeanUrl = best.entity.url; }
        out.alternatives = ranked.filter(r => r.score >= THRESHOLDS.DYM && best.score - r.score <= 0.05).slice(0, 3).map(r => ({ title: r.entity.title, url: r.entity.url, type: r.entity.type }));
        if (out.alternatives.length < 2) out.alternatives = [];
        // listed: above the floor and not far behind the best hit (a strong match hides distant fuzzy noise)
        // recall floor follows the typed query's own best score (a corrected reading's perfect score must not hide
        // the sound-alikes the typed query reached)
        const floor = recall
            ? Math.max(THRESHOLDS.RECALL, Math.min(baseTop, best.score) - THRESHOLDS.RECALL_SPAN)
            : Math.max(THRESHOLDS.SHOW, best.score - (out.mode === 'results' ? 0.40 : 0.10));
        let shown = ranked.filter((r, i) => i === 0 || r.score >= floor);

        // Speciality -> its doctors ("Doctors in Obstetrics & Gynaecology"), below the doctors matched by name;
        // every speciality listed on the results page is expanded, in the order of their scores
        if (expand) {
            const present = new Set(shown.map(r => r.entity.type + ':' + r.entity.slug));
            for (const s of shown.filter(r => r.entity.type === 'speciality' && r.entity.doctorIds && r.entity.doctorIds.length)) {
                for (const id of s.entity.doctorIds) {
                    const e = index.byDoctorId.get(String(id));
                    if (!e || present.has('doctor:' + e.slug)) continue;
                    present.add('doctor:' + e.slug);
                    shown.push({ entity: e, score: s.score * 0.75, via: 'department', viaTitle: s.entity.title, matched: [], hypothesis: s.hypothesis || null });
                }
            }
        }
        for (const r of shown) {
            if (r.entity.type === 'doctor' && r.via === 'speciality' && !r.viaTitle) {
                const dept = (r.entity.departments || []).map(slug => index.bySlug.get('speciality:' + slug)).find(Boolean);
                r.viaTitle = dept ? dept.title : r.entity.subtitle;
            }
        }
        const nameRank = r => (r.entity.type !== 'doctor' ? 0 : NAME_FIELDS.has(r.via) ? 0 : r.via === 'department' ? 2 : 1);
        shown.sort((a, b) => nameRank(a) - nameRank(b) || b.score - a.score || a.entity.title.localeCompare(b.entity.title));
        const cap = recall ? Infinity : limit;
        const results = shown.map(toResult);
        out.all = results;
        out.specialities = results.filter(r => r.type === 'speciality').slice(0, cap);
        out.doctors = results.filter(r => r.type === 'doctor').slice(0, recall ? Infinity : limit * 2);
        out.events = results.filter(r => r.type === 'event').slice(0, cap);
        out.pages = results.filter(r => r.type === 'page').slice(0, cap);
    }

    // Child-related words with no specific speciality -> Paediatrics
    if (!out.specialities.length && qTokens.some(t => CHILD_WORDS.has(t.norm) || /^pediatric/.test(t.norm) || /^bach/.test(t.norm))) {
        const paed = index.entities.find(e => e.type === 'speciality' && (e.slug === 'paediatrics-and-neonatology' || e.slug === 'paediatric' || e.slug === 'paediatrics'));
        if (paed) {
            out.fallback = { slug: paed.slug, title: paed.title, name: paed.title, url: paed.url };
            out.specialities.push({ type: 'speciality', slug: paed.slug, title: paed.title, url: paed.url, subtitle: paed.subtitle, icon: paed.icon, score: 0.5, via: 'fallback', viaTitle: '', matched: [], hypothesis: null, kind: 'exact' });
            if (out.mode === 'none') out.mode = 'results';
        }
    }
    out.tookMs = Number(process.hrtime.bigint() - started) / 1e6;
    return out;
}

module.exports = { search, THRESHOLDS, getIndex, buildIndex, invalidate, tokenScore, mapDoctorDepartments };
