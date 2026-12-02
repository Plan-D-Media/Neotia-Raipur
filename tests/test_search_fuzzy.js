/*
 * Fuzzy search accuracy (reports/search.md, Step 6): npm run test:search:fuzzy
 *
 * Generates misspellings of EVERY indexed name and alias (deletions, insertions, substitutions - random and
 * keyboard-adjacent - transpositions, vowel swaps, Indian-English phonetic rewrites, truncations, word-order
 * swaps, "Dr" added / removed, British / American variants), adds a hand-written list of real-world queries and
 * 50 nonsense / out-of-scope queries, and measures top-1 / top-3 accuracy per typo type, the false-positive
 * rate, and p50 / p95 latency. Runs against lib/search directly (no server needed). Campaign data is usually
 * empty, so three in-memory fixture events are indexed for this test only (nothing is written anywhere).
 *
 * Targets: top-3 >= 97 % (single-edit, phonetic, truncation), top-1 >= 90 % overall, top-3 >= 90 % (double
 * edits), false positives <= 5 %, p95 < 20 ms. Exit code 1 when a target is missed.
 * With WRITE_DOC=1 the summary table is written to reports/search-metrics.md.
 */
const path = require('path');
const fs = require('fs');
const { search, buildIndex, THRESHOLDS, mapDoctorDepartments } = require(path.join(__dirname, '..', 'backend', 'lib', 'search'));
const { normalize } = require(path.join(__dirname, '..', 'backend', 'lib', 'search', 'normalize'));
const db = require(path.join(__dirname, '..', 'backend', 'database'));

const FIXTURE_EVENTS = [
    { id: 'fx-1', title: 'PCOS awareness class', subtitle: 'Free session for women', state: 'upcoming', startDate: '2026-12-05', ctaLink: '/events' },
    { id: 'fx-2', title: "Children's Day vaccination drive", subtitle: 'Free vaccination camp', state: 'active', startDate: '2026-11-14', ctaLink: '/book-an-appointment/vaccination' },
    { id: 'fx-3', title: 'Breastfeeding week workshop', subtitle: 'Lactation counselling', state: 'upcoming', startDate: '2026-12-20', ctaLink: '/events' }
];
const doctorDepartments = mapDoctorDepartments(db.getDepartments(), db.getDoctors(), name => db.getDoctors({ speciality: name }));
const data = { departments: db.getDepartments(), doctors: db.getDoctors(), campaigns: FIXTURE_EVENTS, doctorDepartments, version: 'fuzzy-test' };
const index = buildIndex(data);

// ---- seeded PRNG so the run is reproducible ----
let seed = 20261119;
function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const VOWELS = ['a', 'e', 'i', 'o', 'u'];
const VOWEL_GROUPS = ['a', 'e', 'i', 'o', 'u', 'au', 'ee', 'oo'];
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
function adjacent(ch) {
    for (let r = 0; r < ROWS.length; r++) {
        const c = ROWS[r].indexOf(ch);
        if (c === -1) continue;
        const near = [];
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const o = ROWS[r + dr] && ROWS[r + dr][c + dc]; if (o && o !== ch) near.push(o); }
        return near;
    }
    return null;
}
const letterPositions = w => [...w].map((ch, i) => (/[a-z]/.test(ch) ? i : -1)).filter(i => i >= 0);

const TYPOS = {
    del1: w => { const p = letterPositions(w); if (p.length < 5) return null; const i = pick(p); return w.slice(0, i) + w.slice(i + 1); },
    del2: w => { const p = letterPositions(w); if (p.length < 7) return null; let a = pick(p), b = pick(p); if (a === b) b = p[(p.indexOf(a) + 2) % p.length]; [a, b] = [Math.min(a, b), Math.max(a, b)]; return w.slice(0, a) + w.slice(a + 1, b) + w.slice(b + 1); },
    ins1: w => { const p = letterPositions(w); if (p.length < 4) return null; const i = pick(p); return w.slice(0, i) + pick(LETTERS) + w.slice(i); },
    ins2: w => { const p = letterPositions(w); if (p.length < 6) return null; let s = w; for (let k = 0; k < 2; k++) { const i = pick(letterPositions(s)); s = s.slice(0, i) + pick(LETTERS) + s.slice(i); } return s; },
    sub1: w => { const p = letterPositions(w); if (p.length < 4) return null; const i = pick(p); let c = pick(LETTERS); if (c === w[i]) c = 'x'; return w.slice(0, i) + c + w.slice(i + 1); },
    sub1_kbd: w => { const p = letterPositions(w).filter(i => adjacent(w[i])); if (p.length < 4) return null; const i = pick(p); return w.slice(0, i) + pick(adjacent(w[i])) + w.slice(i + 1); },
    sub2: w => { const p = letterPositions(w); if (p.length < 7) return null; let s = w; const used = new Set(); for (let k = 0; k < 2; k++) { let i = pick(p); while (used.has(i)) i = pick(p); used.add(i); let c = pick(LETTERS); if (c === s[i]) c = 'q'; s = s.slice(0, i) + c + s.slice(i + 1); } return s; },
    transpose: w => { const p = letterPositions(w).filter(i => /[a-z]/.test(w[i + 1] || '') && w[i] !== w[i + 1]); if (!p.length || w.length < 4) return null; const i = pick(p); return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); },
    vowel_swap: w => { const p = [...w].map((ch, i) => (VOWELS.includes(ch) ? i : -1)).filter(i => i >= 0); if (p.length < 1 || w.length < 4) return null; const i = pick(p); let v = pick(VOWEL_GROUPS); if (v === w[i]) v = w[i] === 'a' ? 'e' : 'a'; return w.slice(0, i) + v + w.slice(i + 1); },
    phonetic: w => { const rules = [[/ph/g, 'f'], [/ck/g, 'k'], [/c(?=[^eiyh])/g, 'k'], [/c(?=[eiy])/g, 's'], [/v/g, 'w'], [/z/g, 'j'], [/ee/g, 'i'], [/y(?=[a-z])/g, 'i'], [/oo/g, 'u'], [/tion/g, 'shun'], [/ae/g, 'e'], [/x/g, 'ks'], [/th/g, 't'], [/au/g, 'o'], [/sh/g, 's']]; let s = w; for (const [re, to] of rules) if (re.test(s) && rnd() < 0.7) s = s.replace(re, to); return s === w ? null : s; },
    truncate: w => { if (w.length < 5) return null; const n = Math.max(3, Math.round(w.length * (0.4 + rnd() * 0.5))); return n >= w.length ? null : w.slice(0, n); },
    word_swap: w => { const parts = w.split(' ').filter(Boolean); if (parts.length < 2) return null; const i = Math.floor(rnd() * (parts.length - 1)); [parts[i], parts[i + 1]] = [parts[i + 1], parts[i]]; return parts.join(' '); },
    british_american: w => { let s = w.replace(/paediatric/g, 'pediatric').replace(/gynaecolog/g, 'gynecolog').replace(/foetal/g, 'fetal').replace(/haemat/g, 'hemat').replace(/anaesth/g, 'anesth').replace(/orthopaed/g, 'orthoped').replace(/immunis/g, 'immuniz'); if (s === w) s = w.replace(/pediatric/g, 'paediatrics-and-neonatology').replace(/gynecolog/g, 'gynaecolog').replace(/fetal/g, 'foetal'); return s === w ? null : s; }
};
const DOCTOR_TYPOS = { dr_toggle: w => (/^dr\.? /i.test(w) ? w.replace(/^dr\.? /i, '') : 'dr ' + w) };

function cleanName(s) { return String(s).toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ').trim(); }

// ---- cases ----
const cases = []; // { q, type, expect: 'type:slug', label }
const seen = new Set();
// Every name and alias gets the exact case. Mutations are generated for names and aliases of 5+ letters that are not
// "initial + surname" (B Das): one edit in a 2-4 letter abbreviation or a one-letter initial is ambiguous by nature.
// ALL_BASES=1 mutates everything (numbers for both runs are in reports/search.md).
const ALL_BASES = !!process.env.ALL_BASES;
const MIN_BASE = ALL_BASES ? 0 : Number(process.env.MIN_BASE || 5);
const isInitials = b => /^[a-z] [a-z]+$/.test(b);
// short abbreviation phrases ("ob gyn", "obs & gynae", "o&g"): a token of three letters or fewer cannot survive an edit
const isAbbrevPhrase = b => { const core = b.replace(/^dr\.? /, ''); const parts = core.split(/\s+/); return parts.length > 1 && core.replace(/[^a-z]/g, '').length <= 10 && parts.some(t => t.replace(/[^a-z]/g, '').length <= 3); };
const add = (q, type, entity, label, base) => { q = String(q).trim(); if (!q || q.length < 2) return; const key = q + '|' + entity.type + ':' + entity.slug; if (seen.has(key)) return; seen.add(key); cases.push({ q, type, expect: entity.type + ':' + entity.slug, label: label || entity.title, base: base || q }); };
const nameOf = new Map(); // normalised name -> entity (to skip typos that equal another real name)
const owners = new Map(); // normalised name / alias -> every entity that carries it (shared surnames: Das, Banerjee, Ghosh …)
for (const e of index.entities) for (const t of e.terms) if (t.field === 'name' || t.field === 'alias') { nameOf.set(t.norm, e); if (!owners.has(t.norm)) owners.set(t.norm, new Set()); owners.get(t.norm).add(e.url); }

for (const e of index.entities) {
    const bases = [cleanName(e.title)];
    const variantBases = new Set();
    for (const t of e.terms) if (t.field === 'alias' && t.raw.length >= 3) { bases.push(cleanName(t.raw)); if (t.variant) variantBases.add(cleanName(t.raw)); }
    for (const base of [...new Set(bases)]) {
        add(base, 'exact', e, null, base);
        // alternate spellings of a name (data/name-variants.json) are misspellings already: exact case only
        if (base.replace(/[^a-z]/g, '').length < MIN_BASE || (!ALL_BASES && (isInitials(base) || isAbbrevPhrase(base) || variantBases.has(base)))) continue;
        for (const [type, fn] of Object.entries(TYPOS)) {
            const v = fn(base);
            if (!v || v === base) continue;
            const other = nameOf.get(v.replace(/&/g, 'and').replace(/\s+/g, ' ').trim());
            if (other && other !== e) continue;
            add(v, type, e, null, base);
        }
        if (e.type === 'doctor') { const v = DOCTOR_TYPOS.dr_toggle(e.title.toLowerCase()); add(v, 'dr_toggle', e); }
    }
}

// ---- hand-written real-world cases ----
const HAND = [
    ['obeste', 'speciality:gynaecology'], ['aubstetrics', 'speciality:gynaecology'], ['obstratics', 'speciality:gynaecology'], ['obstretics', 'speciality:gynaecology'],
    ['gynacology', 'speciality:gynaecology'], ['gaynecology', 'speciality:gynaecology'], ['gyno', 'speciality:gynaecology'], ['gynae', 'speciality:gynaecology'], ['gaini', 'speciality:gynaecology'], ['gainee', 'speciality:gynaecology'],
    ['lady doctor', 'speciality:gynaecology'], ['women doctor', 'speciality:gynaecology'], ['pregnancy doctor', 'speciality:gynaecology'], ['pregnency', 'speciality:gynaecology'], ['obg', 'speciality:gynaecology'], ['ob gyn', 'speciality:gynaecology'],
    ['pedeatric', 'speciality:paediatrics-and-neonatology'], ['pediatrition', 'speciality:paediatrics-and-neonatology'], ['peadiatrics', 'speciality:paediatrics-and-neonatology'], ['pediatrics', 'speciality:paediatrics-and-neonatology'], ['paeds', 'speciality:paediatrics-and-neonatology'], ['child doctor', 'speciality:paediatrics-and-neonatology'], ['child specialist', 'speciality:paediatrics-and-neonatology'], ['baby doctor', 'speciality:paediatrics-and-neonatology'], ['bacchon ka doctor', 'speciality:paediatrics-and-neonatology'], ['bache ka doctor', 'speciality:paediatrics-and-neonatology'],
    ['nicu', 'speciality:paediatrics-and-neonatology'], ['neonatal', 'speciality:paediatrics-and-neonatology'], ['neonatolgy', 'speciality:paediatrics-and-neonatology'], ['newborn icu', 'speciality:paediatrics-and-neonatology'], ['baby icu', 'speciality:paediatrics-and-neonatology'], ['premature baby', 'speciality:paediatrics-and-neonatology'],
    ['picu', 'speciality:paediatrics-and-neonatology'], ['child icu', 'speciality:paediatrics-and-neonatology'],
    ['fertilty', 'speciality:ivf-and-reproductive-medicine'], ['ivf', 'speciality:ivf-and-reproductive-medicine'], ['test tube baby', 'speciality:ivf-and-reproductive-medicine'], ['infertility', 'speciality:ivf-and-reproductive-medicine'], ['not conceiving', 'speciality:ivf-and-reproductive-medicine'], ['ivf centre', 'speciality:ivf-and-reproductive-medicine'],
    ['vacination', 'speciality:paediatrics-and-neonatology'], ['vaccinaton', 'speciality:paediatrics-and-neonatology'], ['tika', 'speciality:paediatrics-and-neonatology'], ['teeka', 'speciality:paediatrics-and-neonatology'], ['vaccine', 'speciality:paediatrics-and-neonatology'], ['imunisation', 'speciality:paediatrics-and-neonatology'], ['injection for baby', 'speciality:paediatrics-and-neonatology'],
    ['lactashun', 'speciality:maternity-and-obstetrics'], ['lactaton', 'speciality:maternity-and-obstetrics'], ['breastfeeding', 'speciality:maternity-and-obstetrics'], ['brest feeding', 'speciality:maternity-and-obstetrics'], ['feeding problem', 'speciality:maternity-and-obstetrics'],
    ['ultrasond', 'speciality:maternity-and-obstetrics'], ['ultrasound', 'speciality:maternity-and-obstetrics'], ['sonography', 'speciality:maternity-and-obstetrics'], ['usg', 'speciality:gynaecology'], ['x ray', 'page:contact'], ['blood test', 'page:contact'], ['pathology lab', 'page:contact'],
    ['emergancy', 'page:contact'], ['emergency', 'page:contact'], ['casualty', 'page:contact'], ['ambulance', 'page:contact'], ['accident', 'page:contact'],
    ['fetal medicine', 'speciality:maternity-and-obstetrics'], ['foetal', 'speciality:maternity-and-obstetrics'], ['anomaly scan', 'speciality:maternity-and-obstetrics'],
    ['c section', 'speciality:maternity-and-obstetrics'], ['caesarean', 'speciality:maternity-and-obstetrics'], ['normal delivery', 'speciality:maternity-and-obstetrics'], ['labour', 'speciality:maternity-and-obstetrics'], ['maternity', 'speciality:maternity-and-obstetrics'],
    ['pcos', 'speciality:gynaecology'], ['pap smear', 'speciality:gynaecology'], ['cancer screening', 'speciality:gynaecology'], ['irregular periods', 'speciality:gynaecology'],
    ['pediatric surgen', 'speciality:paediatrics-and-neonatology'], ['child surgery', 'speciality:paediatrics-and-neonatology'], ['hernia', 'speciality:paediatrics-and-neonatology'],
    ['bikramjit das', 'doctor:dr-bikramjit-das'], ['das bikramjit', 'doctor:dr-bikramjit-das'], ['bikram', 'doctor:dr-bikramjit-das'], ['bikramjeet das', 'doctor:dr-bikramjit-das'], ['vikramjit das', 'doctor:dr-bikramjit-das'], ['dr bikramjit', 'doctor:dr-bikramjit-das'], ['b das', 'doctor:dr-bikramjit-das'],
    ['chandrni pal', 'doctor:dr-chandrani-pal'], ['chandrani paul', 'doctor:dr-chandrani-pal'], ['pal chandrani', 'doctor:dr-chandrani-pal'],
    ['nitin vyas', 'doctor:dr-nitin-vyas'], ['nithin vyas', 'doctor:dr-nitin-vyas'], ['vyas', 'doctor:dr-nitin-vyas'],
    ['sayan banerji', 'doctor:dr-sayan-banerjee'], ['sayan bannerjee', 'doctor:dr-sayan-banerjee'],
    ['sanjiban gosh', 'doctor:dr-sanjiban-ghosh'], ['sanjivan ghosh', 'doctor:dr-sanjiban-ghosh'],
    ['aritra mukherjee', 'doctor:dr-aritra-mukherji'], ['aritra mukerji', 'doctor:dr-aritra-mukherji'],
    ['nilanjan dutta', 'doctor:dr-nilanjan-dutta'], ['nilanjan datta', 'doctor:dr-nilanjan-dutta'],
    ['prosun bera', 'doctor:dr-prosun-bera'], ['prasun bera', 'doctor:dr-prosun-bera'],
    ['subhamoy das', 'doctor:dr-subhamoy-das'], ['shubhamoy das', 'doctor:dr-subhamoy-das'],
    ['debapriya roy', 'doctor:dr-debapriya-roy'], ['debopriya roy', 'doctor:dr-debapriya-roy'],
    ['poonam guha', 'doctor:dr-poonam-guha-vaze'], ['punam guha vaze', 'doctor:dr-poonam-guha-vaze'],
    ['somenath gorain', 'doctor:dr-somenath-gorain'], ['somnath gorain', 'doctor:dr-somenath-gorain'],
    ['pcos awareness', 'event:event-fx-1'], ['pcos awarenes class', 'event:event-fx-1'], ['pcod class', 'event:event-fx-1'],
    ['childrens day vacination drive', 'event:event-fx-2'], ['children day vaccination', 'event:event-fx-2'], ['vaccination drive', 'event:event-fx-2'],
    ['breastfeeding week', 'event:event-fx-3'], ['brestfeeding workshop', 'event:event-fx-3'],
    ['book apointment', 'page:book-an-appointment'], ['appointment', 'page:book-an-appointment'], ['contact us', 'page:contact'], ['phone number', 'page:contact'], ['about us', 'page:about'], ['find doctor', 'page:find-a-doctor'], ['events', 'page:events'], ['specialities', 'page:specialities'], ['specialties', 'page:specialities'],
    ['बच्चों का डॉक्टर', 'speciality:paediatrics-and-neonatology'], ['टीकाकरण', 'speciality:paediatrics-and-neonatology'], ['गर्भावस्था', 'speciality:gynaecology'], ['स्त्री रोग', 'speciality:gynaecology'], ['प्रसूति', 'speciality:gynaecology'], ['नवजात', 'speciality:paediatrics-and-neonatology'], ['स्तनपान', 'speciality:maternity-and-obstetrics']
];
HAND.forEach(([q, expect]) => { const [type, slug] = expect.split(':'); const e = index.entities.find(x => x.type === type && x.slug === slug); if (!e) throw new Error('hand case entity missing: ' + expect); add(q, 'hand', e); });

const NONSENSE = ['pizza', 'cricket score', 'asdfgh', 'xqzt', 'qwertyuiop', 'zzzz', 'lorem ipsum', 'football', 'weather today', 'hello', 'how are you', 'train timings', 'movie tickets', 'car insurance', 'stock market', 'python tutorial', 'recipe for biryani', 'nearest petrol pump', 'laptop repair', 'hotel booking', 'flight to delhi', 'plumber', 'electrician', 'mobile recharge', 'bitcoin price', 'ipl live', 'wifi password', 'dog food', 'guitar lessons', 'tax return', 'passport office', 'jhgfdsa', 'mnbvcxz', 'poiuytrewq', '12345', 'xyzxyz', 'zqxwv', 'kjhgf', 'qqqqqq', 'bnmbnm', 'tyuiop', 'wxyz', 'gfdsa', 'vbnm', 'aaaa', 'ooooo', 'zz top', 'qwop', 'xkcd', 'rfvtgb'];

// ---- multi-intent recall set: every expected entity must appear on the results page (recall + expand mode) ----
const deptDoctors = slug => [...doctorDepartments.entries()].filter(([, slugs]) => slugs.includes(slug)).map(([id]) => 'doctor:' + index.byDoctorId.get(id).slug);
const doctorsMatching = re => index.entities.filter(e => e.type === 'doctor' && re.test(e.title)).map(e => 'doctor:' + e.slug);
const RECALL_CASES = [
    ['gayneko', ['speciality:gynaecology', 'doctor:dr-bimla-goenka', ...deptDoctors('gynaecology')]],
    ['gyni', ['speciality:gynaecology', ...deptDoctors('gynaecology')]],
    ['gaini', ['speciality:gynaecology', ...deptDoctors('gynaecology')]],
    ['ginaecologist', ['speciality:gynaecology', ...deptDoctors('gynaecology')]],
    ['bimla', ['doctor:dr-bimla-goenka']], ['vimla', ['doctor:dr-bimla-goenka']], ['goyenka', ['doctor:dr-bimla-goenka']], ['b goenka', ['doctor:dr-bimla-goenka']], ['vimla goenka', ['doctor:dr-bimla-goenka']], ['dr goenka', ['doctor:dr-bimla-goenka']],
    ['mukerji', doctorsMatching(/mukh|muker/i)], ['mukhopadhyay', doctorsMatching(/mukh|muker/i)], ['mukharjee', doctorsMatching(/mukh|muker/i)],
    ['banerji', doctorsMatching(/banerj/i)], ['chaterji', doctorsMatching(/chatterj/i).length ? doctorsMatching(/chatterj/i) : []],
    ['peadiatrishun', ['speciality:paediatrics-and-neonatology', ...deptDoctors('paediatrics-and-neonatology')]],
    ['obste', ['speciality:maternity-and-obstetrics', ...deptDoctors('maternity-and-obstetrics')]],
    // middle-name-only searches
    ['ray', ['doctor:dr-indrasish-ray-chaudhuri']], ['kumar', ['doctor:dr-sumantra-kumar-raut']], ['sohail', ['doctor:dr-ryan-sohail-kaiser']], ['guha', ['doctor:dr-poonam-guha-vaze']],
    ['chakrabarti', ['doctor:dr-nandini-chakrabarti-bhattacharyya']], ['sharan', ['doctor:dr-rupa-sharan-ganguli']], ['das mahapatra', ['doctor:dr-sankar-das-mahapatra']], ['ghosh paul', ['doctor:dr-shubhra-ghosh-paul']],
    ['chandra', ['doctor:dr-subhas-chandra-biswas']], ['deb', ['doctor:dr-susmita-deb-majumder']], ['kaul', ['doctor:dr-vineeta-kaul-nee-verma']], ['krishna', ['doctor:dr-somak-krishna-biswas']], ['mitra', ['doctor:dr-jayeeta-roy-mitra']]
].filter(([, exp]) => exp.length);
RECALL_CASES.forEach(([q, exp]) => { exp.forEach(e => { if (!urlOfAll(e)) throw new Error('recall case entity missing: ' + e); }); });
function urlOfAll(key) { const [type, slug] = key.split(':'); const e = index.entities.find(x => x.type === type && x.slug === slug); return e && e.url; }
let recallExpected = 0, recallFound = 0; const recallMisses = []; const recallTimes = [];
for (const [q] of RECALL_CASES) search(q, data, { recall: true, expand: true, keywords: true });   // warm pass (production caches are warm)
for (const [q, exp] of RECALL_CASES) {
    const t0 = process.hrtime.bigint();
    const r = search(q, data, { recall: true, expand: true, keywords: true });
    recallTimes.push(Number(process.hrtime.bigint() - t0) / 1e6);
    const urls = new Set([...r.all.map(x => x.url), r.fallback && r.fallback.url].filter(Boolean));
    for (const e of exp) { recallExpected++; if (urls.has(urlOfAll(e))) recallFound++; else recallMisses.push(q + ' -> ' + e); }
}
let recallFp = 0; const recallFpList = [];
for (const q of NONSENSE) { const r = search(q, data, { recall: true, expand: true, keywords: true }); if (r.mode !== 'none' || r.all.length || r.didYouMean) { recallFp++; recallFpList.push(q + ' -> ' + (r.didYouMean || (r.all[0] && r.all[0].title))); } }

// ---- evaluation ----
function ranking(r) {
    const out = [];
    if (r.didYouMean && r.didYouMeanUrl) out.push(r.didYouMeanUrl);
    for (const x of r.all) if (!out.includes(x.url)) out.push(x.url);
    if (r.fallback && !out.includes(r.fallback.url)) out.push(r.fallback.url);
    return out;
}
const urlOf = new Map(index.entities.map(e => [e.type + ':' + e.slug, e.url]));
const perType = {};
const failures = [];
const times = [];
for (const c of cases) {
    const t0 = process.hrtime.bigint();
    const r = search(c.q, data);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    const ranks = ranking(r);
    const want = urlOf.get(c.expect);
    // a base shared by several entities (a surname) is answered correctly by any of its owners
    const shared = owners.get(normalize(c.base)) || new Set([want]);
    const accept = shared.has(want) ? shared : new Set([want]);
    let pos = -1;
    for (let i = 0; i < ranks.length; i++) if (accept.has(ranks[i])) { pos = i; break; }
    const row = perType[c.type] || (perType[c.type] = { n: 0, top1: 0, top3: 0 });
    row.n++;
    if (pos === 0) row.top1++;
    if (pos >= 0 && pos < 3) row.top3++;
    else failures.push({ ...c, got: ranks.slice(0, 3), mode: r.mode, corrected: r.corrected && r.corrected.to });
}
let fp = 0; const fpList = [];
for (const q of NONSENSE) {
    const t0 = process.hrtime.bigint();
    const r = search(q, data);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    if (r.mode !== 'none' || r.all.length || r.didYouMean) { fp++; fpList.push(q + ' -> ' + (r.didYouMean || (r.all[0] && r.all[0].title)) + ' (' + r.mode + (r.corrected ? ', corrected to ' + r.corrected.to : '') + ')'); }
}
times.sort((a, b) => a - b);
const p50 = times[Math.floor(times.length * 0.5)], p95 = times[Math.floor(times.length * 0.95)];
const total = Object.values(perType).reduce((a, r) => ({ n: a.n + r.n, top1: a.top1 + r.top1, top3: a.top3 + r.top3 }), { n: 0, top1: 0, top3: 0 });
const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '-');
const group = types => types.reduce((a, t) => { const r = perType[t]; if (r) { a.n += r.n; a.top1 += r.top1; a.top3 += r.top3; } return a; }, { n: 0, top1: 0, top3: 0 });
const single = group(['del1', 'ins1', 'sub1', 'sub1_kbd', 'transpose', 'vowel_swap']);
const dbl = group(['del2', 'ins2', 'sub2']);
const phon = group(['phonetic']);
const trunc = group(['truncate']);

const lines = [];
lines.push('| Typo type | Cases | Top-1 | Top-3 |', '|---|---|---|---|');
for (const [type, r] of Object.entries(perType).sort()) lines.push(`| ${type} | ${r.n} | ${pct(r.top1, r.n)} % | ${pct(r.top3, r.n)} % |`);
lines.push(`| **all** | ${total.n} | **${pct(total.top1, total.n)} %** | **${pct(total.top3, total.n)} %** |`);
lines.push('', '| Metric | Result | Target |', '|---|---|---|');
const targets = [
    ['Top-3, single-edit typos', pct(single.top3, single.n) + ' %', '>= 97 %', single.top3 / single.n >= 0.97],
    ['Top-3, phonetic rewrites', pct(phon.top3, phon.n) + ' %', '>= 97 %', phon.top3 / phon.n >= 0.97],
    ['Top-3, truncations (type-ahead)', pct(trunc.top3, trunc.n) + ' %', '>= 97 %', trunc.top3 / trunc.n >= 0.97],
    ['Top-1, overall', pct(total.top1, total.n) + ' %', '>= 90 %', total.top1 / total.n >= 0.90],
    ['Top-3, double-edit typos', pct(dbl.top3, dbl.n) + ' %', '>= 90 %', dbl.top3 / dbl.n >= 0.90],
    ['False positives on ' + NONSENSE.length + ' nonsense queries', fp + ' (' + pct(fp, NONSENSE.length) + ' %)', '<= 5 %', fp / NONSENSE.length <= 0.05],
    ['Latency p50 / p95', p50.toFixed(1) + ' ms / ' + p95.toFixed(1) + ' ms', 'p95 < 20 ms', p95 < 20],
    ['Recall @ results page (' + RECALL_CASES.length + ' multi-intent queries, ' + recallExpected + ' expected entities)', pct(recallFound, recallExpected) + ' %', '>= 95 %', recallFound / recallExpected >= 0.95],
    ['False positives, results page (recall mode)', recallFp + ' (' + pct(recallFp, NONSENSE.length) + ' %)', '<= 5 %', recallFp / NONSENSE.length <= 0.05],
    ['Latency p95, results page (recall + expansion)', (recallTimes.sort((a, b) => a - b)[Math.floor(recallTimes.length * 0.95)] || 0).toFixed(1) + ' ms', 'p95 < 20 ms', (recallTimes[Math.floor(recallTimes.length * 0.95)] || 0) < 20]
];
for (const [name, result, target, ok] of targets) lines.push(`| ${name} | ${result} | ${target} | ${ok ? 'met' : 'MISSED'} |`);
const summary = lines.join('\n');
console.log(summary);
console.log(`\nThresholds: SHOW ${THRESHOLDS.SHOW}, STRONG ${THRESHOLDS.STRONG}, DYM ${THRESHOLDS.DYM}. Mutated bases: ${ALL_BASES ? 'all names and aliases' : 'names and aliases of 5+ letters; initials aliases, short abbreviation phrases and spelling variants get the exact case only'} (ALL_BASES=1 for everything).`);
if (fpList.length) console.log('\nFalse positives:\n  ' + fpList.join('\n  '));
if (recallFpList.length) console.log('\nFalse positives (results page):\n  ' + recallFpList.join('\n  '));
if (recallMisses.length) console.log('\nRecall misses (' + recallMisses.length + '):\n  ' + recallMisses.slice(0, 40).join('\n  '));
const showN = process.env.FAILS ? failures.length : Math.min(25, failures.length);
console.log(`\nFailures (${failures.length}); first ${showN}:`);
failures.slice(0, showN).forEach(f => console.log(`  [${f.type}] "${f.q}" (from "${f.base}") wanted ${f.label} got ${f.got.join(', ') || 'nothing'} (${f.mode}${f.corrected ? ', corrected to ' + f.corrected : ''})`));
if (process.env.WRITE_DOC) {
    const doc = `# Search accuracy (generated by tests/test_search_fuzzy.js on ${new Date().toISOString().slice(0, 10)})\n\n${cases.length} generated + hand-written queries, ${NONSENSE.length} nonsense queries. Mutated bases: ${ALL_BASES ? 'all names and aliases' : 'names and aliases of 5+ letters; initials aliases, short abbreviation phrases and spelling variants get the exact case only'}. "Top-1" counts the first clickable row (a "Did you mean" suggestion counts as rank 1).\n\n${summary}\n\n## False positives\n\n${fpList.length ? fpList.map(x => '- ' + x).join('\n') : 'none'}\n\n## Recall misses (results page)\n\n${recallMisses.length ? recallMisses.map(x => '- ' + x).join('\n') : 'none'}\n\n## Remaining failures (first 40)\n\n${failures.slice(0, 40).map(f => `- [${f.type}] "${f.q}" wanted ${f.label}, got ${f.got.join(', ') || 'nothing'} (${f.mode}${f.corrected ? ', corrected to ' + f.corrected : ''})`).join('\n') || 'none'}\n`;
    fs.writeFileSync(path.join(__dirname, '..', 'reports', 'search-metrics.md'), doc, 'utf8');
    console.log('\nwritten reports/search-metrics.md');
}
const missed = targets.filter(t => !t[3]).map(t => t[0]);
console.log(`\nFUZZY SEARCH: ${cases.length} cases, ${failures.length} outside top-3, ${fp} false positives, p95 ${p95.toFixed(1)} ms. ${missed.length ? 'TARGETS MISSED: ' + missed.join('; ') : 'All targets met.'}`);
if (missed.length) process.exitCode = 1;

module.exports = { cases, NONSENSE, data };
