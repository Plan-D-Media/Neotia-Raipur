// Round 5: "[TBC: …]" gaps in the client's draft speciality pages (reports/tbc-register.md).
// Preview mode (PREVIEW_MODE=true): the gaps render as "To be confirmed" chips -> PASS (and every chip is reported).
// Production mode: any gap left in a published page, its SEO fields or its JSON-LD -> FAIL, by design, so the site
// cannot go live with a placeholder. Server on localhost:3000 (PORT=3001 for the preview instance).
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
const path = require('path');
const db = require(path.join(__dirname, '..', 'backend', 'database'));
const { findTbc } = require(path.join(__dirname, '..', 'backend', 'lib', 'tbc'));

(async () => {
    const home = await fetch(BASE + '/');
    const preview = /<meta name="robots" content="noindex, nofollow">/.test(await home.text());
    const visible = db.getDepartments().filter(d => d.status !== 'draft').sort((a, b) => a.order - b.order);
    const doctors = db.getDoctors().filter(d => d.status !== 'draft');
    const dataGaps = findTbc(visible, doctors);
    let rendered = 0, raw = 0, failures = 0;
    const rows = [];
    // Round 7: doctor pages carry [TBC] gaps too (OPD days, one registration number, one experience figure)
    const pages = [
        ...visible.flatMap(d => ['en', 'hi'].map(lang => `/${d.slug}?lang=${lang}`)),
        ...doctors.map(d => `/doctor/${d.slug}`)
    ];
    for (const page of pages) {
        {
            const res = await fetch(BASE + page);
            const html = await res.text();
            if (res.status !== 200) { failures++; console.log(`[FAIL] ${page} -> ${res.status}`); continue; }
            const chips = (html.match(/class="tbc-chip"/g) || []).length;
            const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
            const desc = (html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '';
            const ld = (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || []).join('\n');
            const visibleText = html.replace(/<script[\s\S]*?<\/script>/gi, '');
            const rawVisible = (visibleText.match(/\[TBC/g) || []).length;       // never acceptable: the chip must replace it
            const rawSeo = /\[TBC/.test(title + ' ' + desc);                     // never acceptable: production SEO values are cleaned
            const rawLd = (ld.match(/\[TBC/g) || []).length;                     // mirrors the gaps (FAQ answers) until confirmed
            rendered += chips; raw += rawVisible;
            rows.push({ page, chips, rawVisible, rawSeo, rawLd });
            if (rawVisible || rawSeo) { failures++; console.log(`[FAIL] ${page}: raw "[TBC" in the ${rawSeo ? 'title / description' : 'visible HTML'} (must render as a chip / be cleaned)`); }
            if (!preview && (chips || rawLd)) { failures++; console.log(`[FAIL] ${page}: ${chips} "To be confirmed" chip(s), ${rawLd} in JSON-LD -> production must not ship with [TBC] gaps`); }
        }
    }
    console.table(rows);
    console.log(`Mode: ${preview ? 'PREVIEW' : 'PRODUCTION'} | data gaps (published departments + doctors): ${dataGaps.length} | chips rendered: ${rendered} | raw [TBC in visible HTML: ${raw}`);
    if (!preview && dataGaps.length) { failures++; console.log(`[FAIL] ${dataGaps.length} [TBC] gap(s) in published data (first: ${dataGaps[0].where} ${dataGaps[0].tbc}). See reports/tbc-register.md.`); }
    if (preview) console.log(`[PASS] preview: ${dataGaps.length} gap(s) shown as chips; the production check will fail until the client confirms them`);
    console.log(failures ? `TBC CHECK: ${failures} failure(s)` : 'TBC CHECK PASSED');
    if (failures) process.exitCode = 1;
})();
