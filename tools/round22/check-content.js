/**
 * Round 22 faithfulness check: every piece of copy stored for a redesigned page must appear
 * in that page's approved design file, word for word. Guards against rewording during the
 * conversion. Run after editing tools/round22/content/<page>.json.
 *   node tools/round22/check-content.js [page]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DESIGN = {
    gynaecology: 'gynaecology/Gynaecology.dc.html',
    'maternity-and-obstetrics': 'maternity-and-obstetrics/Maternity.dc.html',
    'paediatrics-and-neonatology': 'paediatrics-and-neonatology/Paediatrics.dc.html',
    about: 'about/About.dc.html'
};

// Keys that hold machine values, not copy on the page. 'k' is a card's filter category and
// 'tint' its background name: both are internal ids. They have to be skipped explicitly, because
// a short id can appear inside an unrelated design word by chance ('preg' inside 'pregnancy')
// and would then pass this check without ever having been proved.
const SKIP_KEYS = new Set(['version', 'source', 'importedOn', 'anchor', 'id', 'icon', 'href',
    'image', 'src', 'alt', 'width', 'height', 'lap', 'k', 'tint', 'style', '_note']);

const decode = s => s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&middot;/g, '\u00b7').replace(/&rsquo;/g, '\u2019').replace(/&times;/g, '\u00d7');

function strings(node, key, out) {
    if (typeof node === 'string') {
        if (!SKIP_KEYS.has(key) && node.trim() && !/^[#/]/.test(node)) out.push(node);
        return out;
    }
    if (Array.isArray(node)) { node.forEach(v => strings(v, key, out)); return out; }
    if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) if (!SKIP_KEYS.has(k)) strings(v, k, out);
    }
    return out;
}

const pages = process.argv[2] ? [process.argv[2]] : Object.keys(DESIGN);
let bad = 0, checked = 0;

for (const page of pages) {
    const cfile = path.join(__dirname, 'content', page + '.json');
    if (!fs.existsSync(cfile)) { console.log(`-- ${page}: no content file yet, skipped`); continue; }
    const design = path.join(ROOT, 'import', 'redesign', DESIGN[page]);
    if (!fs.existsSync(design)) { console.log(`-- ${page}: design file missing, skipped`); continue; }

    const hay = decode(fs.readFileSync(design, 'utf8')).replace(/\s+/g, ' ');
    const data = JSON.parse(fs.readFileSync(cfile, 'utf8'));
    const list = strings(data, null, []);
    const missing = list.filter(s => !hay.includes(decode(s).replace(/\s+/g, ' ').trim()));
    checked += list.length;
    bad += missing.length;
    console.log(`${missing.length ? 'FAIL' : 'PASS'}  ${page}: ${list.length - missing.length}/${list.length} strings found verbatim in the design`);
    missing.forEach(s => console.log('        NOT IN DESIGN: ' + JSON.stringify(s.slice(0, 100))));
}

console.log(`\n${checked} string(s) checked, ${bad} not found.`);
process.exit(bad ? 1 : 0);
