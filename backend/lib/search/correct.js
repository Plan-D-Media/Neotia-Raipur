/*
 * Google-style query correction (noisy channel): for each query token q the vocabulary words w that
 * maximise P(w) x P(q | w), where P(w) grows with how often w appears in the index and P(q | w) falls
 * with the weighted edit cost between them and rises when they sound the same.
 *
 * Several spellings are kept, not one: up to 3 candidates per token within MARGIN of the best, so an
 * ambiguous query ("gayneko": Goenka? gynae?) is searched under every reading and the results merged.
 *
 * correctQuery(qTokens, index) -> { hypotheses: [{ text, tokens, score, words }], dominant }
 *   hypotheses are sorted best first and never include the original spelling; `dominant` is true when every
 *   corrected token has one candidate clearly ahead of the others (then the caller may auto-replace the query).
 */
const { weightedDistance, distanceRow, phoneticSim } = require('./score');
const { tokenize } = require('./normalize');

const MAX_COST = 2.0;        // absolute cap: beyond this a word is not a misspelling of w (3.0 when they sound identical)
const REL_COST = 0.22;       // and no more than 0.22 x the word's length (football is not foetal, score is not care)
const COST_WEIGHT = 1.2;     // log P(q|w) ~ -COST_WEIGHT x cost
const FREQ_WEIGHT = 0.3;     // log P(w)   ~  FREQ_WEIGHT x log(1 + count)
const MAX_CANDIDATES = 3;
const MARGIN = 1.2;          // candidates within this of the best posterior are kept
const DOMINANT_GAP = 0.8;    // the best candidate must lead the runner-up by this to count as the only reading

// Is w a believable spelling of q? Same first letter (or identical sound with a key long enough to mean something),
// and an edit cost that stays small relative to the word length.
function soundsSame(q, w) {
    for (const a of q.dm) for (const b of w.dm) if (a && b && a === b && a.length >= 3) return true;
    return q.indic === w.indic && q.indic.length >= 4;
}
// q sounds like the beginning of the longer word w ("gayneko" ~ "gynaeco…")
function soundsLikeStart(q, w) {
    if (w.len <= q.len || w.len > q.len + 5) return false;
    for (const a of q.dm) for (const b of w.dm) if (a && b && a.length >= 3 && b.length > a.length && b.startsWith(a)) return true;
    return q.indic.length >= 4 && w.indic.length > q.indic.length && w.indic.startsWith(q.indic);
}
function plausible(q, w, cost, same) {
    const firstSame = w.norm[0] === q.norm[0];
    if (!firstSame && !same) return false;
    if (q.len <= 4) return cost <= (same && firstSame ? 1.0 : 0.4);   // short words: a vowel slip at most, unless they sound the same
    const cap = same ? Math.min(3.0, 0.35 * Math.max(q.len, w.len)) : Math.min(MAX_COST, REL_COST * Math.max(q.len, w.len));
    return cost <= cap;
}
function accepted(c) { return c.score >= 0.6 || (c.same && c.cost <= 2.5); }

// Up to MAX_CANDIDATES plausible spellings of q, best first; [] when q is a known word or nothing is confident
function candidatePool(q, index) {
    const seen = new Set(), pool = [];
    const add = list => { for (const v of list || []) if (!seen.has(v.tok.norm)) { seen.add(v.tok.norm); pool.push(v); } };
    if (index.byLetter) {
        add(index.byLetter.get(q.norm[0]));
        for (const k of [...q.dm, q.indic]) add(index.bySound.get((k || '').slice(0, 3)));
        return pool;
    }
    return [...index.vocab.values()];
}

function correctCandidates(q, index) {
    const vocab = index.vocab;
    if (vocab.has(q.norm)) return [];
    if (q.len < 3) return [];
    const cands = [];
    for (const v of candidatePool(q, index)) {
        const w = v.tok;
        if (w.len < 3 || Math.abs(w.len - q.len) > 3) continue;
        const same = soundsSame(q, w);
        const start = !same && w.norm[0] === q.norm[0] && soundsLikeStart(q, w);
        if (w.norm[0] !== q.norm[0] && !same) continue;          // cheap gate before the dynamic programming
        // a word that sounds like the start of w is compared with w's beginning (its best-matching prefix length)
        let cost;
        if (start) { const row = distanceRow(q.norm, w.norm); cost = Math.min(row[q.len - 1], row[q.len], row[Math.min(w.len, q.len + 1)]); }
        else cost = weightedDistance(q.norm, w.norm);
        if (!plausible(q, w, cost, same || start)) continue;
        const phon = same ? 1 : phoneticSim(q, w);
        let score = FREQ_WEIGHT * Math.log(1 + v.count) - COST_WEIGHT * cost;
        score += same ? 1.2 : start ? 0.9 : 0.5 * phon;
        if (w.norm[0] === q.norm[0]) score += 0.4;
        if (w.len === q.len) score += 0.1;
        cands.push({ score, cost, same: same || start, v, display: /[ऀ-ॿ]/.test(v.display) ? v.tok.norm : v.display });
    }
    cands.sort((a, b) => b.score - a.score);
    if (!cands.length || !accepted(cands[0])) return [];
    const best = cands[0].score;
    return cands.filter(c => c.score >= best - MARGIN).slice(0, MAX_CANDIDATES);
}

function correctQuery(qTokens, index, maxHypotheses = 3) {
    const perToken = qTokens.map(q => correctCandidates(q, index));
    if (!perToken.some(c => c.length)) return { hypotheses: [], dominant: false };
    const build = choice => {
        const words = qTokens.map((q, i) => (choice[i] >= 0 ? perToken[i][choice[i]].display : q.raw));
        const score = choice.reduce((s, c, i) => s + (c >= 0 ? perToken[i][c].score : 0), 0);
        const text = words.join(' ');
        return { text, words, score, tokens: tokenize(text) };
    };
    const base = perToken.map(c => (c.length ? 0 : -1));
    const hyps = [build(base)];
    perToken.forEach((cands, i) => {
        for (let j = 1; j < cands.length; j++) { const ch = base.slice(); ch[i] = j; hyps.push(build(ch)); }
    });
    const seen = new Set();
    const unique = hyps.filter(h => { if (seen.has(h.text) || h.text === qTokens.map(q => q.raw).join(' ')) return false; seen.add(h.text); return true; });
    unique.sort((a, b) => b.score - a.score);
    unique.splice(maxHypotheses);   // bounded number of extra searches per query (latency budget)
    const dominant = perToken.every(c => c.length < 2 || c[0].score >= c[1].score + DOMINANT_GAP);
    return { hypotheses: unique, dominant };
}

module.exports = { correctQuery, correctCandidates };
