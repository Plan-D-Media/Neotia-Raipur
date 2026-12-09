/**
 * Round 22: store the approved redesign copy for a speciality page in the content database.
 *
 * Reads tools/round22/content/<page>.json (copy taken word for word from the design; proved
 * by tools/round22/check-content.js) and writes it to BOTH data files:
 *   data/database.json       the live/local file
 *   data/database.seed.json  what ships with the repo and what Vercel preview serves
 * Content that should ship with the repo belongs in the seed as well, so preview and a fresh
 * clone show the same pages (see the project instructions, "Data and files that must not be
 * committed").
 *
 * The page's previous content and FAQs are written to import/redesign/old-content-backup.json
 * (git-ignored) before the first overwrite, and the whole live file is backed up next to it.
 * seoTitle, seoDescription, metaDescription and every other field are left exactly as they are:
 * this round does not change SEO.
 *
 * Idempotent: re-running writes the same result and never re-overwrites the saved old content.
 * The server must be stopped, or it may write its in-memory copy back over this.
 *   node tools/round22/sync-content.js             every page with a content file
 *   node tools/round22/sync-content.js gynaecology one page
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LIVE = path.join(ROOT, 'data', 'database.json');
const SEED = path.join(ROOT, 'data', 'database.seed.json');
const KEEP_DIR = path.join(ROOT, 'import', 'redesign');
const OLD_FILE = path.join(KEEP_DIR, 'old-content-backup.json');

const only = process.argv[2];
const files = fs.readdirSync(path.join(__dirname, 'content'))
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace(/\.json$/, ''))
    .filter(p => !only || p === only);
if (!files.length) { console.error('no content file for: ' + (only || '(any)')); process.exit(1); }

fs.mkdirSync(KEEP_DIR, { recursive: true });
const stamp = new Date().toISOString().slice(0, 10);
const backup = path.join(KEEP_DIR, `database-before-content-sync-${stamp}.json`);
if (!fs.existsSync(backup)) {
    fs.copyFileSync(LIVE, backup);
    console.log('backed up live data -> ' + path.relative(ROOT, backup));
}

const old = fs.existsSync(OLD_FILE) ? JSON.parse(fs.readFileSync(OLD_FILE, 'utf8')) : {};

for (const target of [{ p: LIVE, n: 'data/database.json' }, { p: SEED, n: 'data/database.seed.json' }]) {
    const db = JSON.parse(fs.readFileSync(target.p, 'utf8'));
    let touched = 0;
    for (const slug of files) {
        const payload = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', slug + '.json'), 'utf8'));
        // About Us is not a department: its copy goes on the pages[] entry, as `redesign`.
        // The Round 20 CMS `content` blob on that entry is deliberately left where it is, so the
        // client's own words are not lost and the page reverts by deleting `redesign`.
        if (slug === 'about') {
            const page = (db.pages || []).find(x => x.slug === 'about');
            if (!page) { console.error(`  ${target.n}: no page "about", skipped`); process.exitCode = 1; continue; }
            if (target.p === LIVE && !old[slug]) {
                old[slug] = { redesign: page.redesign || null, savedOn: stamp };
            }
            page.redesign = payload.redesign;
            touched++;
            continue;
        }

        const dept = (db.departments || []).find(d => d.slug === slug);
        if (!dept) { console.error(`  ${target.n}: no department "${slug}", skipped`); process.exitCode = 1; continue; }

        // keep the pre-Round-22 content once, from the live file only
        if (target.p === LIVE && !old[slug]) {
            old[slug] = { content: dept.content || null, faqs: dept.faqs || null, savedOn: stamp };
        }

        dept.content = payload.content;
        if (Array.isArray(payload.faqs)) dept.faqs = payload.faqs;
        touched++;
    }
    fs.writeFileSync(target.p, JSON.stringify(db, null, 2), 'utf8');
    console.log(`  ${target.n}: ${touched} page(s) updated`);
}

fs.writeFileSync(OLD_FILE, JSON.stringify(old, null, 2), 'utf8');
console.log('previous content kept in ' + path.relative(ROOT, OLD_FILE) + ' (pages: ' + Object.keys(old).join(', ') + ')');
