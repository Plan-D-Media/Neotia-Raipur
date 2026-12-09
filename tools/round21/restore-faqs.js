/**
 * Round 21 fix (client instruction): restore the FAQ sections that Round 17 removed
 * from Maternity & Obstetrics, Gynaecology and Paediatrics & Neonatology.
 *
 * Source of truth: departments[].faqsArchiveRound17 — verified byte-identical to the
 * pre-Round-17 committed seed (git show HEAD:data/database.seed.json). The questions
 * and answers go back into departments[].faqs EXACTLY as archived (same wording, same
 * order). The archive stays in place as provenance. IVF keeps its own Round-19 FAQs.
 *
 * Safe + idempotent: backs up the local DB first, touches nothing but the three
 * departments' faqs arrays, throws if an archive is missing or empty, and a second
 * run changes nothing.
 *
 * Round 22: skips any department already rebuilt to the approved redesign (content
 * version 5), which supplies its own approved FAQs.
 *
 * Usage: node tools/round21/restore-faqs.js   (server stopped)
 */
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', '..', 'data');
const SLUGS = ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology'];

function syncFile(file, isLocal) {
    const raw = fs.readFileSync(file, 'utf8');
    const db = JSON.parse(raw);
    let changed = false;
    for (const slug of SLUGS) {
        const dept = db.departments.find(d => d.slug === slug);
        if (!dept) throw new Error(slug + ' not found in ' + path.basename(file));
        // Round 22: a page rebuilt to the approved redesign (content version 5) carries its own
        // client-approved FAQs from tools/round22/content/<slug>.json. Restoring the Round-17
        // archive over them would undo that, so a converted page is left alone. The pages still
        // on version 4 keep being restored exactly as before.
        if (dept.content && dept.content.version === 5) {
            console.log('  ' + slug + ': content version 5 (Round 22) — FAQs left as they are');
            continue;
        }
        const archive = dept.faqsArchiveRound17;
        if (!Array.isArray(archive) || !archive.length) throw new Error(slug + ': faqsArchiveRound17 missing or empty in ' + path.basename(file));
        if (archive.some(f => !f || !f.question || !f.answer)) throw new Error(slug + ': malformed archived FAQ in ' + path.basename(file));
        const restored = JSON.parse(JSON.stringify(archive));
        if (JSON.stringify(dept.faqs || []) === JSON.stringify(restored)) continue;
        dept.faqs = restored;
        changed = true;
    }
    if (!changed) { console.log(path.basename(file) + ': already restored — unchanged'); return; }
    if (isLocal) {
        const backup = path.join(DATA, 'database.backup-round21fix-' + new Date().toISOString().slice(0, 10) + '.json');
        if (!fs.existsSync(backup)) { fs.writeFileSync(backup, raw); console.log('backup written: ' + path.basename(backup)); }
    }
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
    console.log(path.basename(file) + ': FAQs restored on ' + SLUGS.join(', '));
}

syncFile(path.join(DATA, 'database.seed.json'), false);
const local = path.join(DATA, 'database.json');
if (fs.existsSync(local)) syncFile(local, true);
