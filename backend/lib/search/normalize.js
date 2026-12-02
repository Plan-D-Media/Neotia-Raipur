/*
 * Text normalisation for the site search (see reports/search.md).
 *
 * normalize(text)  -> "obstetrics and gynecology"  (lowercase, accents stripped, "&" -> "and", punctuation gone,
 *                      Devanagari transliterated, British/American folded (ae/oe -> e), doubled letters collapsed)
 * tokenize(text)   -> [{ raw, norm, len, stop, dm: [primary, secondary], indic, skel, tri: Set }]
 * Every term in the index and every query go through the same functions, so "paediatric" and "pediatric",
 * "vaccination" and "vacination", "टीकाकरण" and "tikakaran" normalise to the same strings.
 */
const doubleMetaphone = require('double-metaphone');

// Words that carry no intent on their own ("dr das" -> "das"); kept when they are the whole query
const STOP_WORDS = new Set(['dr', 'doctor', 'doctors', 'the', 'a', 'an', 'and', 'of', 'in', 'for', 'at', 'to', 'clinic', 'hospital', 'raipur', 'neotia', 'bhagirathi', 'near', 'me', 'best', 'top', 'good', 'ka', 'ki', 'ke', 'mein', 'specialist', 'specialists', 'department', 'dept']);

// ---- Devanagari -> Latin (ITRANS-like, with final-schwa deletion) ----
const DEV_VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e' };
const DEV_MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
const DEV_CONSONANTS = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y' };
const DEV_SIGNS = { 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
const VIRAMA = '्', NUKTA = '़';
const DEV_DIGITS = '०१२३४५६७८९';

function hasDevanagari(s) { return /[ऀ-ॿ]/.test(s); }

function transliterate(word) {
    // word: a run of Devanagari characters
    let out = '';
    const chars = [...word];
    for (let i = 0; i < chars.length; i++) {
        let ch = chars[i];
        if (chars[i + 1] === NUKTA) { ch = ch + NUKTA; i++; }
        if (DEV_VOWELS[ch]) { out += DEV_VOWELS[ch]; continue; }
        if (DEV_DIGITS.includes(ch)) { out += DEV_DIGITS.indexOf(ch); continue; }
        if (DEV_SIGNS[ch]) { out += DEV_SIGNS[ch]; continue; }
        const cons = DEV_CONSONANTS[ch] || DEV_CONSONANTS[ch.replace(NUKTA, '')];
        if (!cons) continue; // matra without consonant, zero-width marks, unknown
        out += cons;
        const next = chars[i + 1];
        if (next === VIRAMA) { i++; continue; }           // conjunct: no vowel
        if (next && DEV_MATRAS[next]) { out += DEV_MATRAS[next]; i++; continue; }
        // inherent "a", except at the end of the word (schwa deletion: डॉक्टर -> doktar, not doktara)
        const rest = chars.slice(i + 1).filter(c => !DEV_SIGNS[c]);
        if (rest.length) out += 'a';
    }
    return out;
}

function foldLatin(tok) {
    return tok
        .replace(/ae/g, 'e').replace(/oe/g, 'e')     // paediatric -> pediatric, gynaecology -> gynecology, foetal -> fetal
        .replace(/(.)\1+/g, '$1')                    // vaccination -> vacination, banerjee -> banerje
        .replace(/^([a-z]{4,}[^aeiousu])s$/, '$1');   // pediatrics -> pediatric, periods -> period (uterus, pcos, das, biswas untouched)
}
// the same folding without the doubled-letter collapse ("dutta"): kept on the token so an insertion inside a double
// letter ("dutyta") is still one edit away
function foldLatinFull(tok) {
    return tok.replace(/ae/g, 'e').replace(/oe/g, 'e').replace(/^([a-z]{4,}[^aeiousu])s$/, '$1');
}

function normalize(text) {
    let s = String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'`´]/g, '');
    s = s.replace(/&|\+/g, ' and ');
    if (hasDevanagari(s)) s = s.replace(/[ऀ-ॿ]+/g, m => ' ' + transliterate(m) + ' ');
    s = s.replace(/[^a-z0-9]+/g, ' ').trim();
    return s.split(' ').filter(Boolean).map(foldLatin).join(' ');
}
function normalizeFull(text) {
    let s = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`´]/g, '');
    s = s.replace(/&|\+/g, ' and ');
    if (hasDevanagari(s)) s = s.replace(/[\u0900-\u097F]+/g, m => ' ' + transliterate(m) + ' ');
    s = s.replace(/[^a-z0-9]+/g, ' ').trim();
    return s.split(' ').filter(Boolean).map(foldLatinFull).join(' ');
}

// ---- Indian-English phonetic key ----
function indicKey(norm) {
    let s = norm;
    s = s.replace(/tion/g, 'shun');   // vaccination ~ vaccinashun
    s = s.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/sh/g, 's').replace(/th/g, 't').replace(/dh/g, 'd').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/bh/g, 'b').replace(/ch/g, 'c');
    s = s.replace(/x/g, 'ks').replace(/q/g, 'k').replace(/z/g, 'j').replace(/v/g, 'w');
    s = s.replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k');
    s = s.replace(/au|aw/g, 'o').replace(/ee/g, 'i').replace(/y/g, 'i').replace(/oo/g, 'u');
    s = s.replace(/(?!^)h/g, '');       // silent h dropped (not the leading one)
    s = s.replace(/(.)\1+/g, '$1');
    return s;
}

// ---- consonant skeleton ----
function skeleton(norm) {
    return norm.replace(/[aeiou]/g, '').replace(/(.)\1+/g, '$1');
}

// ---- padded character trigrams ----
function trigrams(norm) {
    const padded = '  ' + norm + ' ';
    const set = new Set();
    for (let i = 0; i + 3 <= padded.length; i++) set.add(padded.slice(i, i + 3));
    return set;
}

const tokenCache = new Map();
function makeToken(raw, norm, full) {
    const key = norm + '|' + (full || '');
    let t = tokenCache.get(key);
    if (!t) {
        const dm = norm ? doubleMetaphone(norm) : ['', ''];
        t = { norm, full: full && full !== norm ? full : '', len: norm.length, stop: STOP_WORDS.has(norm), dm: [dm[0] || '', dm[1] || ''], indic: indicKey(norm), skel: skeleton(norm), tri: trigrams(norm) };
        if (tokenCache.size < 20000) tokenCache.set(key, t);
    }
    return { raw, ...t };
}

// Tokens of a text: raw words aligned with their normalised forms (a raw word can become 0..n tokens)
function tokenize(text) {
    const words = String(text || '').split(/[\s\-\/&+,.;:()\[\]"]+/).filter(Boolean);
    const out = [];
    for (const w of words) {
        const n = normalize(w);
        if (!n) continue;
        const parts = n.split(' '), fulls = normalizeFull(w).split(' ');
        parts.forEach((part, i) => out.push(makeToken(w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || w, part, fulls.length === parts.length ? fulls[i] : '')));
    }
    return out;
}

// Misspelt stop-words ("klinic", "doktor", "awnd") sound like the stop word: same Double Metaphone key, similar length
const STOP_KEYS = new Map();
for (const w of STOP_WORDS) if (w.length >= 3) { const k = doubleMetaphone(w)[0]; if (k) STOP_KEYS.set(k, w); }
function stopLike(t) {
    if (t.stop) return true;
    if (t.len < 3) return false;
    const w = STOP_KEYS.get(t.dm[0]);
    return !!w && Math.abs(w.length - t.len) <= 2;
}

// Query tokens: stop-words (and misspelt stop-words) dropped unless they are the whole query
function queryTokens(text) {
    const all = tokenize(text);
    const content = all.filter(t => !stopLike(t));
    return content.length ? content : all;
}

module.exports = { normalize, tokenize, queryTokens, transliterate, indicKey, skeleton, trigrams, STOP_WORDS, hasDevanagari };
