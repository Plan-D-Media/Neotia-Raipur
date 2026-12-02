/*
 * Similarity signals and the scoring blend for the site search (see reports/search.md).
 *
 * tokenScore(q, t)          -> 0..1 for two tokens (objects from normalize.tokenize)
 * phraseScore(qTokens, term) -> 0..1 for a query against one indexed term (multi-word, order-free)
 * weightedDistance(a, b)    -> weighted Damerau-Levenshtein (optimal string alignment) cost
 *
 * Signals (each 0..1):
 *   1 exact / prefix / inside-word        5 trigram Dice
 *   2 weighted Damerau-Levenshtein        6 phonetic (Double Metaphone, Indian-English key)
 *   3 prefix-aware distance (type-ahead)  7 consonant-skeleton similarity
 *   4 Jaro-Winkler
 * Term score = max(signal 1, blend of 2-7). WEIGHTS are the tuned blend weights.
 */

const WEIGHTS = { dl: 0.22, prefix: 0.18, jw: 0.13, tri: 0.08, phon: 0.17, phonPrefix: 0.12, skel: 0.10 };

const VOWELS = new Set('aeiou');
const PHONETIC_GROUPS = [['b', 'p'], ['b', 'v'], ['d', 't'], ['g', 'k'], ['s', 'z', 'c'], ['v', 'w', 'f'], ['j', 'z'], ['c', 'k'], ['m', 'n']];
const PHONETIC = new Map();
for (const g of PHONETIC_GROUPS) for (const a of g) for (const b of g) if (a !== b) PHONETIC.set(a + b, true);

const QWERTY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const QWERTY = new Map();
QWERTY_ROWS.forEach((row, r) => {
    [...row].forEach((ch, c) => {
        const near = new Set();
        for (let dr = -1; dr <= 1; dr++) {
            const other = QWERTY_ROWS[r + dr];
            if (!other) continue;
            // rows are staggered by about half a key: neighbours in the next row sit at c-1 .. c+1
            for (let dc = -1; dc <= 1; dc++) { const o = other[c + dc]; if (o && o !== ch) near.add(o); }
        }
        QWERTY.set(ch, near);
    });
});

function subCost(a, b) {
    if (a === b) return 0;
    if (VOWELS.has(a) && VOWELS.has(b)) return 0.4;
    if (PHONETIC.has(a + b)) return 0.4;
    const near = QWERTY.get(a);
    if (near && near.has(b)) return 0.5;
    return 1;
}
function indelCost(ch) { return VOWELS.has(ch) || ch === 'y' || ch === 'h' ? 0.6 : 1; }   // vowels, y and h come and go in Indian-English spellings

// Weighted Damerau-Levenshtein (optimal string alignment). Full DP; strings here are short (<= 40 chars).
// distanceRow(a, b) returns the last DP row: row[L] is the cost of turning a into the first L chars of b,
// so one pass gives the full distance (row[n]) and every prefix distance the type-ahead signal needs.
function distanceRow(a, b) {
    const m = a.length, n = b.length;
    let prev = new Float64Array(n + 1), cur = new Float64Array(n + 1), prev2 = new Float64Array(n + 1);
    prev[0] = 0;
    for (let j = 1; j <= n; j++) prev[j] = prev[j - 1] + indelCost(b[j - 1]);
    for (let i = 1; i <= m; i++) {
        const ai = a[i - 1], del = indelCost(ai);
        cur[0] = prev[0] + del;
        for (let j = 1; j <= n; j++) {
            const bj = b[j - 1];
            let v = prev[j] + del;
            const ins = cur[j - 1] + indelCost(bj); if (ins < v) v = ins;
            const sub = prev[j - 1] + (ai === bj ? 0 : subCost(ai, bj)); if (sub < v) v = sub;
            if (i > 1 && j > 1 && ai === b[j - 2] && a[i - 2] === bj) { const tr = prev2[j - 2] + 0.5; if (tr < v) v = tr; }
            cur[j] = v;
        }
        const tmp = prev2; prev2 = prev; prev = cur; cur = tmp;
    }
    return prev;
}
function weightedDistance(a, b) { return distanceRow(a, b)[b.length]; }
function weightedSim(a, b) {
    const L = Math.max(a.length, b.length);
    if (!L) return 1;
    return Math.max(0, 1 - weightedDistance(a, b) / L);
}

// Plain Levenshtein for the short phonetic keys / skeletons (two reused buffers: no allocation per call)
const LEV_A = new Int32Array(64), LEV_B = new Int32Array(64);
function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    if (n >= 64 || m >= 64) return Math.max(m, n);
    let prev = LEV_A, cur = LEV_B;
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
        cur[0] = i;
        const ai = a.charCodeAt(i - 1);
        for (let j = 1; j <= n; j++) {
            let v = prev[j] + 1;
            if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
            const sub = prev[j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1);
            if (sub < v) v = sub;
            cur[j] = v;
        }
        const t = prev; prev = cur; cur = t;
    }
    return prev[n];
}
function keySim(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    return Math.max(0, 1 - levenshtein(a, b) / Math.max(a.length, b.length));
}

// Prefix-aware: the query may be the (misspelt) beginning of the target word. Uses the DP row of q vs t:
// the minimum cost over prefixes of t of length |q|-2 .. |q|+3, normalised by |q|.
function prefixSimFromRow(row, qLen, tLen) {
    const lo = Math.max(1, qLen - 2), hi = Math.min(tLen, qLen + 3);
    let best = Infinity;
    for (let L = lo; L <= hi; L++) if (row[L] < best) best = row[L];
    if (best === Infinity) best = row[tLen];
    return Math.max(0, 1 - best / qLen);
}
function prefixSim(q, t) { return prefixSimFromRow(distanceRow(q, t), q.length, t.length); }

function jaroWinkler(a, b) {
    if (a === b) return 1;
    const m = a.length, n = b.length;
    if (!m || !n) return 0;
    const range = Math.max(0, Math.floor(Math.max(m, n) / 2) - 1);
    const aM = new Array(m).fill(false), bM = new Array(n).fill(false);
    let matches = 0;
    for (let i = 0; i < m; i++) {
        const lo = Math.max(0, i - range), hi = Math.min(n - 1, i + range);
        for (let j = lo; j <= hi; j++) if (!bM[j] && a[i] === b[j]) { aM[i] = bM[j] = true; matches++; break; }
    }
    if (!matches) return 0;
    let t = 0, k = 0;
    for (let i = 0; i < m; i++) if (aM[i]) { while (!bM[k]) k++; if (a[i] !== b[k]) t++; k++; }
    const jaro = (matches / m + matches / n + (matches - t / 2) / matches) / 3;
    let p = 0;
    while (p < 4 && p < m && p < n && a[p] === b[p]) p++;
    return jaro + p * 0.1 * (1 - jaro);
}

function dice(A, B) {
    if (!A.size || !B.size) return 0;
    let inter = 0;
    const [small, large] = A.size < B.size ? [A, B] : [B, A];
    for (const g of small) if (large.has(g)) inter++;
    return 2 * inter / (A.size + B.size);
}

function phoneticSim(q, t) {
    // equal Double Metaphone keys: a full match for keys of 3+ letters, weaker evidence for very short keys (PS: pizza, bose)
    for (const a of q.dm) for (const b of t.dm) if (a && b && a === b) return a.length >= 3 ? 1 : 0.75;
    let best = 0;
    for (const a of q.dm) for (const b of t.dm) best = Math.max(best, keySim(a, b));
    return Math.max(best, keySim(q.indic, t.indic));
}

// "Sounds like the start of": the query's phonetic key against PREFIXES of the target's keys, so a short or
// half-typed word that sounds like the beginning of a longer one still matches ("gayneko" ~ "gynaeco…")
function prefixKeySim(qk, tk) {
    if (!qk || !tk || tk.length <= qk.length) return 0;
    if (tk.startsWith(qk)) return qk.length >= 3 ? 1 : 0.6;
    return Math.max(keySim(qk, tk.slice(0, qk.length)), keySim(qk, tk.slice(0, qk.length + 1)));
}
function phoneticPrefixSim(q, t) {
    let best = 0;
    for (const a of q.dm) for (const b of t.dm) best = Math.max(best, prefixKeySim(a, b));
    if (q.indic.length >= 3) best = Math.max(best, prefixKeySim(q.indic, t.indic));
    return best;
}

const SHORT_DAMPING = { 1: 0.5, 2: 0.7, 3: 0.82, 4: 0.92 };

// Score one query token against one target token. Scores depend only on the two tokens, so they are cached across
// queries (corrected readings are vocabulary words, so their pairs recur constantly).
const PAIR_CACHE = new Map();
const PAIR_CACHE_MAX = 150000;
function tokenScore(q, t) {
    const key = q.norm + '|' + (q.full || '') + '|' + t.norm + '|' + (t.full || '');
    const hit = PAIR_CACHE.get(key);
    if (hit !== undefined) return hit;
    const s = tokenScoreUncached(q, t);
    if (PAIR_CACHE.size >= PAIR_CACHE_MAX) PAIR_CACHE.clear();
    PAIR_CACHE.set(key, s);
    return s;
}
function tokenScoreUncached(q, t) {
    if (q.norm === t.norm) return 1;
    if (q.len >= 2 && t.norm.startsWith(q.norm)) return 0.95;
    if (q.len >= 4 && q.len >= 0.4 * t.len && t.norm.includes(q.norm)) return 0.85;   // inside a word (cat is not location)
    if (Math.abs(q.len - t.len) > 6) return 0;
    // cheap gates first; most token pairs are unrelated and never reach the dynamic programming
    const tri = dice(q.tri, t.tri);
    if (q.norm[0] !== t.norm[0] && q.norm[1] !== t.norm[0] && q.norm[0] !== t.norm[1] && q.dm[0][0] !== t.dm[0][0] && q.indic[0] !== t.indic[0] && tri < 0.2) return 0;
    // different first letters, few shared trigrams and different sound keys from the first letter: unrelated
    if (tri < 0.12 && q.norm[0] !== t.norm[0] && q.norm[1] !== t.norm[0] && q.norm[0] !== t.norm[1] && q.dm[0][0] !== t.dm[0][0] && q.dm[1][0] !== t.dm[0][0] && q.indic[0] !== t.indic[0]) return 0;
    const phon = phoneticSim(q, t);
    if (tri < 0.12 && phon < 0.6 && q.norm[0] !== t.norm[0]) return 0;
    const jw = jaroWinkler(q.norm, t.norm);
    if (jw < 0.55 && tri < 0.15 && phon < 0.6) return 0;
    let row = distanceRow(q.norm, t.norm), tLen = t.len;
    let cost = row[tLen];
    // a target with doubled letters (dutta, banerjee) is also compared in its uncollapsed spelling
    if (t.full) { const r2 = distanceRow(q.norm, t.full); if (r2[t.full.length] < cost) { row = r2; tLen = t.full.length; cost = r2[tLen]; } }
    if (q.full) { const r3 = distanceRow(q.full, t.full || t.norm); const L3 = (t.full || t.norm).length; if (r3[L3] < cost) { row = r3; tLen = L3; cost = r3[L3]; } }
    const dl = Math.max(0, 1 - cost / Math.max(q.len, tLen));
    const prefix = tLen > q.len - 2 ? prefixSimFromRow(row, q.len, tLen) : dl;
    const skel = q.skel && t.skel ? Math.max(0, 1 - levenshtein(q.skel, t.skel) / Math.max(q.skel.length, t.skel.length)) : 0;   // plain costs: consonant structure, not typing slips
    // half-typed words: the prefix signals matter more than the whole-word distance; when the target is not longer,
    // the phonetic-prefix weight goes to the whole-key phonetic signal
    const typeAhead = t.len >= q.len + 2;
    const pp = typeAhead ? phoneticPrefixSim(q, t) : phon;
    const wDl = typeAhead ? WEIGHTS.dl - 0.10 : WEIGHTS.dl, wPrefix = typeAhead ? WEIGHTS.prefix + 0.10 : WEIGHTS.prefix;
    let blend = wDl * dl + wPrefix * prefix + WEIGHTS.jw * jw + WEIGHTS.tri * tri + WEIGHTS.phon * phon + WEIGHTS.phonPrefix * pp + WEIGHTS.skel * skel;
    // a real misspelling keeps at least one strong trace of the word (close edit, same start, same sound or same
    // skeleton); moderate similarity everywhere (electrician / paediatrician) is coincidence
    if (dl < 0.8 && prefix < 0.85 && phon < 1 && pp < 1 && skel < 0.8) blend *= 0.75;
    const shortest = Math.min(q.len, t.len);
    const damp = SHORT_DAMPING[shortest];
    if (damp) blend *= damp;
    // short words that neither sound alike nor differ by a single soft edit are not typos of each other
    if (shortest <= 4 && phon < 1 && cost > 0.6) blend *= 0.6;
    return Math.min(0.94, blend);
}

/**
 * Score a query (token list) against a term { norm, tokens }.
 * Whole-phrase signal (exact / prefix / inside) OR an order-free token assignment:
 * each query token takes its best unused target token (greedy, counts are tiny), averaged by token length,
 * + a small bonus when every query token is matched, - a small penalty per unmatched target token.
 * memo: a Map shared across one query to avoid rescoring the same token pair.
 */
function phraseScore(qTokens, term, memo) {
    if (!qTokens.length || !term.tokens.length) return { score: 0, matched: [] };
    const qNorm = qTokens.map(t => t.norm).join(' ');
    let phrase = 0;
    if (term.norm === qNorm) phrase = 1;
    else if (qNorm.length >= 2 && term.norm.startsWith(qNorm)) { const n = (term.content || term.tokens).length; phrase = 0.95 - 0.08 * Math.max(0, n - qTokens.length) / Math.max(1, n); }
    else if (qNorm.length >= 3 && (' ' + term.norm + ' ').includes(' ' + qNorm + ' ')) phrase = 0.9;
    else if (qNorm.length >= 3 && term.norm.includes(qNorm)) phrase = 0.85;

    const targets = term.content || term.tokens;
    const pairs = [];
    for (let i = 0; i < qTokens.length; i++) {
        for (let j = 0; j < targets.length; j++) {
            const key = qTokens[i].norm + '\u0001' + targets[j].norm;
            let s = memo && memo.get(key);
            if (s === undefined) { s = tokenScore(qTokens[i], targets[j]); if (memo) memo.set(key, s); }
            if (s > 0) pairs.push([s, i, j]);
        }
    }
    pairs.sort((a, b) => b[0] - a[0]);
    const qUsed = new Array(qTokens.length).fill(0), tUsed = new Array(targets.length).fill(false), matched = [];
    for (const [s, i, j] of pairs) {
        if (qUsed[i] || tUsed[j]) continue;
        qUsed[i] = s; tUsed[j] = true;
        if (s >= 0.5) matched.push(targets[j].raw);
    }
    let num = 0, den = 0;
    qTokens.forEach((t, i) => { num += qUsed[i] * t.len; den += t.len; });
    let score = den ? num / den : 0;
    // coverage: a query that names only part of a long term scores a little lower than a full match
    const coverage = tUsed.filter(Boolean).length / targets.length;
    score *= 0.85 + 0.15 * coverage;
    if (qUsed.every(s => s >= 0.5)) score += 0.03;
    score = Math.max(0, Math.min(1, score));
    return { score: Math.max(phrase, score), matched: phrase >= score ? term.tokens.map(t => t.raw) : matched };
}

module.exports = { WEIGHTS, tokenScore, phraseScore, weightedDistance, weightedSim, prefixSim, distanceRow, jaroWinkler, dice, phoneticSim, phoneticPrefixSim, levenshtein };
