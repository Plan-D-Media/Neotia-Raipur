/*
 * Round 4, item 5k: prove that nothing below the doctor page hero changed. Compares the rendered text of <main>
 * (everything after the hero) for three doctor pages against the snapshot taken before the hero work, or writes
 * that snapshot when it does not exist yet.
 *
 *   node tools/round4/check_doctor_hero.js snapshot   (before)      -> tools/round4/doctor-below-hero.before.json
 *   node tools/round4/check_doctor_hero.js            (after)       -> compares, prints a diff summary, exit 1 on change
 */
const fs = require('fs');
const path = require('path');
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
const SLUGS = ['dr-bikramjit-das', 'dr-chandrani-pal', 'dr-nitin-vyas'];
const SNAP = path.join(__dirname, 'doctor-below-hero.before.json');

async function belowHero(slug) {
    const html = await (await fetch(BASE + '/doctor/' + slug)).text();
    let main = html.slice(html.indexOf('<main id="main">'), html.indexOf('</main>'));
    main = main.replace(/<script[\s\S]*?<\/script>/gi, '');
    return main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
(async () => {
    const now = {};
    for (const s of SLUGS) now[s] = await belowHero(s);
    if (process.argv[2] === 'snapshot' || !fs.existsSync(SNAP)) {
        fs.writeFileSync(SNAP, JSON.stringify(now, null, 1), 'utf8');
        console.log('snapshot written:', SNAP);
        return;
    }
    const before = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
    let changed = 0;
    for (const s of SLUGS) {
        const same = before[s] === now[s];
        if (!same) {
            changed++;
            let i = 0; while (i < before[s].length && before[s][i] === now[s][i]) i++;
            console.log(`[CHANGED] ${s}: first difference at char ${i}\n  before: …${before[s].slice(Math.max(0, i - 60), i + 80)}\n  after:  …${now[s].slice(Math.max(0, i - 60), i + 80)}`);
        } else console.log(`[SAME] ${s} (${now[s].length} chars below the hero)`);
    }
    console.log(changed ? `DOCTOR PAGE BELOW-HERO CHECK: ${changed} page(s) changed` : 'DOCTOR PAGE BELOW-HERO CHECK: identical on all three pages');
    if (changed) process.exitCode = 1;
})();
