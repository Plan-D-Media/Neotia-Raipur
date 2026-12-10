/**
 * Round 22, Phase 3a: the client's final doctor list.
 *
 * Reads tools/round22/content/doctors.json (the client's table, typed once, nothing inferred) and
 * applies it to BOTH data files:
 *   data/database.json       the live/local file
 *   data/database.seed.json  what ships with the repo and what Vercel preview serves
 *
 * What it changes, and nothing else:
 *   - adds `expertise` to each of the five confirmed doctors;
 *   - blanks `overview`: the client left the bio blank, so none is shown and none is invented;
 *   - drops the OPD *days*, keeping the time, because the client gave no days. The designs'
 *     "All days" / "Mon to Sat" is the designer's filler, not the client's data;
 *   - sets Dr. Nikita Agarwal's experience to the client's 6 years;
 *   - sets each OPD time from `opdTime` in the content file (the client's sheet), where given;
 *   - hides the two doctors who are not on the list (status: "draft"), which is how the rest of
 *     the site already hides a doctor. Nothing is deleted.
 *
 * Every record as it stands first goes to import/redesign/old-doctors-backup.json (git-ignored),
 * so any of this is reversible, and the whole live file is backed up next to it.
 *
 * Idempotent: re-running writes the same result and never re-overwrites the saved originals.
 * The server must be stopped, or it may write its in-memory copy back over this.
 *   node tools/round22/sync-doctors.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LIVE = path.join(ROOT, 'data', 'database.json');
const SEED = path.join(ROOT, 'data', 'database.seed.json');
const KEEP_DIR = path.join(ROOT, 'import', 'redesign');
const OLD_FILE = path.join(KEEP_DIR, 'old-doctors-backup.json');

const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'doctors.json'), 'utf8'));
const KEEP = spec.doctors;                       // the five, in the client's order
const HIDE = spec.hide;                          // the two not on the list
const bySlug = Object.fromEntries(KEEP.map(d => [d.slug, d]));

fs.mkdirSync(KEEP_DIR, { recursive: true });
const stamp = new Date().toISOString().slice(0, 10);
const backup = path.join(KEEP_DIR, `database-before-doctors-sync-${stamp}.json`);
if (!fs.existsSync(backup)) {
    fs.copyFileSync(LIVE, backup);
    console.log('backed up live data -> ' + path.relative(ROOT, backup));
}

// the records exactly as they stand, kept once, from the live file
if (!fs.existsSync(OLD_FILE)) {
    const before = JSON.parse(fs.readFileSync(LIVE, 'utf8')).doctors || [];
    fs.writeFileSync(OLD_FILE, JSON.stringify({ savedOn: stamp, doctors: before }, null, 2), 'utf8');
    console.log('kept the doctor records as they were -> ' + path.relative(ROOT, OLD_FILE)
        + ' (' + before.length + ' doctors)');
}

let problems = 0;
for (const target of [{ p: LIVE, n: 'data/database.json' }, { p: SEED, n: 'data/database.seed.json' }]) {
    const db = JSON.parse(fs.readFileSync(target.p, 'utf8'));
    const doctors = db.doctors || [];
    let kept = 0, hidden = 0;

    for (const slug of [...Object.keys(bySlug), ...HIDE]) {
        if (!doctors.some(d => d.slug === slug)) {
            console.error(`  ${target.n}: no doctor "${slug}"`); problems++;
        }
    }

    for (const doc of doctors) {
        const want = bySlug[doc.slug];
        if (want) {
            doc.expertise = want.expertise;
            if (want.experience) doc.experience = want.experience;
            doc.overview = '';                                   // the client left the bio blank
            doc.opdSchedule = want.opdTime                       // the client's sheet: one OPD time, no days
                ? [{ days: '', time: want.opdTime, type: '' }]
                : (doc.opdSchedule || [])
                    .filter(s => s && s.time && !/^closed$/i.test(String(s.time).trim()))
                    .map(s => ({ days: '', time: s.time, type: s.type || '' }));
            if (doc.status === 'draft') delete doc.status;       // in case it was hidden before
            kept++;
        } else if (HIDE.includes(doc.slug)) {
            doc.status = 'draft';                                // hidden, not deleted
            hidden++;
        }
    }

    fs.writeFileSync(target.p, JSON.stringify(db, null, 2), 'utf8');
    console.log(`  ${target.n}: ${kept} doctor(s) on the list, ${hidden} hidden`);
}

process.exit(problems ? 1 : 0);
