/**
 * Doctor update, 18 Dec 2026.
 *  1. Dr. Rupesh Kumar Jain, Dr. Shalini Jain Agrawal and Dr. Shilpa Pawar are unpublished with the
 *     site's existing switch (status "draft"): their records stay in the data, and they appear on no
 *     public page, list, dropdown, search result, sitemap or structured data.
 *  2. Dr. Anuj Gautam and Dr. Devraj Singh Rathore get their own photos, made like the four of 15 Dec
 *     (960x720 JPEG + WebP twin in /upload/fileManager/doctor/, alt text in imageAlt).
 *
 * Read-only: needs the server on localhost:3000 (PORT overrides), like the other suites.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BASE = 'http://localhost:' + (process.env.PORT || 3000);
let passed = 0, failures = 0;
function check(name, ok, detail) {
    if (ok) { passed++; console.log('  ok   ' + name); }
    else { failures++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); }
}
const get = async p => (await fetch(BASE + p)).text();

const HIDDEN = [
    { slug: 'dr-rupesh-kumar-jain', name: 'Dr. Rupesh Kumar Jain', words: ['Rupesh'] },
    { slug: 'dr-shalini-jain-agrawal', name: 'Dr. Shalini Jain Agrawal', words: ['Shalini'] },
    { slug: 'dr-shilpa-pawar', name: 'Dr. Shilpa Pawar', words: ['Shilpa', 'Pawar'] },
    { slug: 'dr-parul-koumarya', name: 'Dr. Parul Koumarya', words: ['Parul', 'Koumarya'] },
    { slug: 'dr-avan-suryavanshi', name: 'Dr. Avan Suryavanshi', words: ['Avan', 'Suryavanshi'] },
    { slug: 'dr-anamika-gupta', name: 'Dr. Anamika Gupta', words: ['Anamika', 'Gupta'] },
];
const PHOTOS = [
    { slug: 'dr-anuj-gautam', name: 'Dr. Anuj Gautam' },
    { slug: 'dr-devraj-singh-rathore', name: 'Dr. Devraj Singh Rathore' },
];
// a hidden doctor's name or slug in a page's HTML (cards, dropdowns, JSON-LD, links)
const leaks = html => HIDDEN.filter(h => html.includes(h.slug) || h.words.some(w => new RegExp('\\b' + w + '\\b').test(html)))
    .map(h => h.name);

// JPEG width x height from its SOF marker
function jpegSize(buf) {
    let i = 2;
    while (i < buf.length) {
        if (buf[i] !== 0xFF) { i++; continue; }
        const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
        if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
            return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        }
        i += 2 + len;
    }
    return null;
}

(async () => {
    // ---- the data: hidden, not deleted; photos set in both files ----
    for (const file of ['database.seed.json', 'database.json']) {
        const docs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', file), 'utf8')).doctors || [];
        for (const h of HIDDEN) {
            const d = docs.find(x => x.slug === h.slug);
            check(`${file}: ${h.name} is kept, with status "draft"`, !!d && d.name === h.name && d.status === 'draft',
                d ? String(d.status) : 'record missing');
        }
        for (const p of PHOTOS) {
            const d = docs.find(x => x.slug === p.slug) || {};
            check(`${file}: ${p.name} is published, with the new photo and alt text`,
                d.status !== 'draft' && d.image === `/upload/fileManager/doctor/${p.slug}.jpg`
                && typeof d.imageAlt === 'string' && d.imageAlt.startsWith(p.name + ', '), d.image);
        }
    }

    // ---- the photo files: same size and formats as the 15 Dec photos ----
    for (const p of PHOTOS) {
        const jpg = path.join(ROOT, 'frontend', 'public', 'upload', 'fileManager', 'doctor', p.slug + '.jpg');
        const size = fs.existsSync(jpg) ? jpegSize(fs.readFileSync(jpg)) : null;
        check(`${p.name}: the JPEG is 960x720 (4:3), like the other doctor photos`, !!size && size.w === 960 && size.h === 720,
            JSON.stringify(size));
        for (const [ext, type] of [['jpg', 'image/jpeg'], ['webp', 'image/webp']]) {
            const r = await fetch(`${BASE}/upload/fileManager/doctor/${p.slug}.${ext}`);
            const len = (await r.arrayBuffer()).byteLength;
            check(`${p.name}: /upload/fileManager/doctor/${p.slug}.${ext} loads (${type})`,
                r.status === 200 && (r.headers.get('content-type') || '').startsWith(type) && len > 10000, r.status + ' ' + len);
        }
    }

    // ---- public pages: no hidden doctor anywhere; the two photos on the cards ----
    const pages = ['/', '/find-a-doctor', '/paediatrics-and-neonatology', '/gynaecology', '/maternity-and-obstetrics',
        '/ivf-and-reproductive-medicine', '/specialities', '/book-an-appointment', '/about', '/contact', '/events'];
    const html = {};
    for (const p of pages) {
        const r = await fetch(BASE + p);
        html[p] = await r.text();
        const found = leaks(html[p]);
        check(`${p}: no hidden doctor (cards, dropdowns, pop-up, schema)`, r.status === 200 && !found.length, r.status + ' ' + found.join(', '));
    }
    for (const p of PHOTOS) {
        for (const page of ['/', '/find-a-doctor', '/paediatrics-and-neonatology']) {
            const h = html[page];
            check(`${page}: ${p.name}'s card shows the photo (WebP twin, alt text, placeholder fallback)`,
                h.includes(`/upload/fileManager/doctor/${p.slug}.jpg`) && h.includes(`/upload/fileManager/doctor/${p.slug}.webp`)
                && h.includes(`alt="${p.name}, `));
        }
    }
    // the speciality cards and the homepage cards crop to the top of the photo, so the face stays in
    const redesign = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'css', 'redesign.css'), 'utf8');
    check('speciality-page photo frame keeps the top of the photo (object-position: top center)',
        /\.rd-doc-ph--photo img \{[^}]*object-fit: cover; object-position: top center;/.test(redesign));

    // ---- the appointment pop-up and booking dropdowns, as the browser loads them ----
    const departments = (JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'database.json'), 'utf8')).departments || [])
        .filter(d => d.status !== 'draft');
    const lists = [];
    for (const extra of [{}, { matched_only: '1' }]) {
        for (const d of [{ id: '', name: '' }, ...departments]) {
            const body = new URLSearchParams({ department_id: d.name ? `${d.id}##${d.name}` : '', ...extra });
            lists.push(await (await fetch(BASE + '/form-sub/get_doctors.php', { method: 'POST', body })).text());
        }
    }
    const listLeaks = lists.flatMap(leaks);
    check(`doctor dropdowns (${lists.length} lists, every speciality): no hidden doctor`, !listLeaks.length, [...new Set(listLeaks)].join(', '));
    check('doctor dropdowns still offer Dr. Anuj Gautam and Dr. Devraj Singh Rathore',
        PHOTOS.every(p => lists.some(l => l.includes(p.name))));
    for (const h of HIDDEN) {
        const pop = await get('/book-an-appointment-popup/dr-veronica-yuel');
        check(`appointment pop-up (a published doctor's) does not list ${h.name}`, !leaks(pop).includes(h.name));
    }

    // ---- search: neither the page nor the suggestions find them ----
    for (const h of HIDDEN) {
        for (const q of [h.name, ...h.words]) {
            const sug = await (await fetch(BASE + '/form-sub/search_suggestions.php?keyword=' + encodeURIComponent(q))).json();
            const page = await get('/search?q=' + encodeURIComponent(q));
            const inSug = JSON.stringify(sug).includes(h.slug) || (sug.Doctors || []).some(d => d.display_name === h.name);
            check(`search "${q}": ${h.name} is not a result (suggestions and /search)`, !inSug && !page.includes(h.slug));
        }
    }
    for (const p of PHOTOS) {
        const sug = await (await fetch(BASE + '/form-sub/search_suggestions.php?keyword=' + encodeURIComponent(p.name))).json();
        check(`search "${p.name}": still found`, (sug.Doctors || []).some(d => d.display_name === p.name));
    }

    // ---- sitemap, and the old profile URLs ----
    const sitemap = await get('/sitemap.xml');
    check('sitemap: no hidden doctor', !leaks(sitemap).length);
    for (const h of HIDDEN) {
        const r = await fetch(BASE + '/doctor/' + h.slug, { redirect: 'manual' });
        // the profile pages are switched off for every doctor (Round 22); a hidden one's URL lands on the
        // list without the card fragment, as Dr. Ritu S Haripriya's always has
        check(`/doctor/${h.slug} 301s to /find-a-doctor, with no card anchor`,
            r.status === 301 && r.headers.get('location') === '/find-a-doctor', r.status + ' ' + r.headers.get('location'));
    }
    for (const p of PHOTOS) {
        const r = await fetch(BASE + '/doctor/' + p.slug, { redirect: 'manual' });
        check(`/doctor/${p.slug} 301s to the doctor's card on /find-a-doctor`,
            r.status === 301 && r.headers.get('location') === '/find-a-doctor#' + p.slug);
        check(`/find-a-doctor has the card anchor #${p.slug}`, html['/find-a-doctor'].includes(`id="${p.slug}"`));
    }

    console.log(`\nDOCTOR UPDATE 18 DEC: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
