/**
 * Round 21 fix: remove em dashes (U+2014) from the rendered content in both data
 * files, keeping every word. Exact whole-string replacements only — the script
 * refuses to write if a target field holds anything other than the expected
 * before- or after-text, so a client edit in the admin can never be overwritten.
 *
 * Deliberately untouched (reported, not changed): departments[].contentArchive
 * (Round 4/5 provenance, never rendered), seoDescriptionDraftHi (draft fields,
 * not rendered or referenced), sharedBlocks.source (internal provenance note),
 * and every en dash (U+2013).
 *
 * Idempotent; backs up the local DB first. The admin can still edit everything.
 *   node tools/round21/fix-em-dashes.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [path.join(ROOT, 'data', 'database.seed.json'), path.join(ROOT, 'data', 'database.json')];
const BACKUP = path.join(ROOT, 'data', 'database.backup-round21dash-2026-12-08.json');

// get(db) -> [container, key]; before/after are the complete field values.
const EDITS = [
    { what: 'gynaecology hero support line (colon: the dash introduced an explanation)',
      get: db => [db.departments.find(d => d.slug === 'gynaecology'), 'taglineSupport'],
      before: "From a teenager's first period question to care after menopause — gynaecologists who listen first.",
      after: "From a teenager's first period question to care after menopause: gynaecologists who listen first." },
    { what: 'maternity hero support line (comma: mid-sentence aside)',
      get: db => [db.departments.find(d => d.slug === 'maternity-and-obstetrics'), 'taglineSupport'],
      before: 'Obstetricians, labour-room nurses and newborn specialists — with you from the first visit to the first weeks at home.',
      after: 'Obstetricians, labour-room nurses and newborn specialists, with you from the first visit to the first weeks at home.' },
    { what: 'homepage Woman & Child Care sub-heading (comma: mid-sentence aside)',
      get: db => [db.pages.find(p => p.slug === 'homepage') || db.pages[0], 'subheading'],
      before: 'Compassionate care at every stage—from pregnancy and childbirth to your child’s growth.',
      after: 'Compassionate care at every stage, from pregnancy and childbirth to your child’s growth.' }
];
// Blog 35 and 38 (drafts): title separator -> " - " in title, excerpt and content.
for (const [idx, beforeTitle] of [[35, 'Top 5 Child Hospitals in Kolkata — A Parent&#039;s Trusted Guide (2026)'],
                                  [38, 'Best IVF Specialist in Kolkata — Fertility Care at Neotia Bhagirathi Hospital']]) {
    const afterTitle = beforeTitle.replace(' — ', ' - ');
    for (const field of ['title', 'excerpt']) {
        EDITS.push({ what: `blog ${idx} ${field} (title separator -> " - ")`,
            get: db => [db.blogs[idx], field], before: beforeTitle, after: afterTitle });
    }
    EDITS.push({ what: `blog ${idx} content (title separator -> " - ")`,
        get: db => [db.blogs[idx], 'content'], before: `<p>${beforeTitle}</p>`, after: `<p>${afterTitle}</p>` });
}

if (!fs.existsSync(BACKUP)) fs.copyFileSync(FILES[1], BACKUP);

for (const file of FILES) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = 0;
    for (const e of EDITS) {
        const [obj, key] = e.get(db);
        if (!obj) throw new Error(`${path.basename(file)}: target missing for "${e.what}"`);
        if (obj[key] === e.after) continue; // already done
        if (obj[key] !== e.before) throw new Error(`${path.basename(file)}: unexpected value for "${e.what}" — refusing to overwrite:\n${obj[key]}`);
        obj[key] = e.after;
        changed++;
    }
    if (!changed) { console.log(`${path.basename(file)}: already clean, nothing to do`); continue; }
    fs.writeFileSync(file, JSON.stringify(db, null, 2));
    console.log(`${path.basename(file)}: ${changed} field(s) updated`);
}
