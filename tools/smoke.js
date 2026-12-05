/**
 * Smoke test for a deployed or local instance (Round 16).
 *   npm run smoke -- --base=https://<preview>.vercel.app
 * Checks every public page for: HTTP 200, an <h1>, every local CSS/JS it references
 * loading (200), cache + security headers, no mixed content, and the care-video,
 * its poster and the contact-page map URL responding. Exits 1 on any failure.
 */
const BASE = (process.argv.find(a => a.startsWith('--base=')) || '--base=http://localhost:3000')
    .slice('--base='.length).replace(/\/+$/, '');

const PAGES = ['/', '/maternity-and-obstetrics', '/gynaecology', '/paediatrics-and-neonatology',
    '/ivf-and-reproductive-medicine', '/find-a-doctor', '/doctor/dr-ritu-s-haripriya',
    '/doctor/dr-veronica-yuel', '/contact', '/about', '/events'];

let failures = 0, passed = 0;
const check = (label, ok, detail) => {
    if (ok) passed++; else failures++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${ok ? '' : ' -> ' + (detail || '')}`);
};

async function head(url, withRange) {
    try {
        const res = await fetch(url, { headers: withRange ? { Range: 'bytes=0-99' } : {}, redirect: 'follow' });
        if (res.body) { try { await res.arrayBuffer(); } catch (e) { /* drained best-effort */ } }
        return res;
    } catch (e) { return { status: 0, headers: new Map(), error: e.message }; }
}

(async () => {
    console.log('Smoke test against', BASE);
    const assetsSeen = new Set();
    for (const p of PAGES) {
        const res = await fetch(BASE + p).catch(e => null);
        if (!res) { check(`${p} reachable`, false, 'network error'); continue; }
        const html = await res.text();
        check(`${p} status 200`, res.status === 200, String(res.status));
        check(`${p} has <h1>`, /<h1[\s>]/i.test(html));
        check(`${p} security headers`, !!res.headers.get('content-security-policy') && res.headers.get('x-content-type-options') === 'nosniff',
            'CSP or nosniff missing');
        const cc = String(res.headers.get('cache-control') || '');
        check(`${p} HTML not long-cached`, !/max-age=[1-9]\d{3,}/.test(cc) || /no-cache|must-revalidate/.test(cc), cc);
        if (BASE.startsWith('https://')) {
            const mixed = html.match(/(?:src|href)="http:\/\/(?!localhost)[^"]+"/);
            check(`${p} no mixed content`, !mixed, mixed && mixed[0]);
        }
        // every local stylesheet / script the page references
        const refs = [...html.matchAll(/(?:href|src)="(\/(?:css|js)\/[^"]+)"/g)].map(m => m[1]);
        for (const r of refs) {
            if (assetsSeen.has(r)) continue;
            assetsSeen.add(r);
            const a = await head(BASE + r);
            check(`asset ${r.split('?')[0]}`, a.status === 200, String(a.status));
            if (a.status === 200) {
                const acc = String(a.headers.get('cache-control') || '');
                check(`asset ${r.split('?')[0]} long cache`, /max-age=\d{5,}/.test(acc), acc || 'no cache-control');
            }
        }
    }
    // media endpoints
    const vid = await head(BASE + '/video/neotia-raipur-care.mp4', true);
    check('care video responds (range)', vid.status === 206 || vid.status === 200, String(vid.status));
    check('care video accepts ranges', vid.status === 206 || String(vid.headers.get('accept-ranges')).includes('bytes'), String(vid.status));
    const hero = await head(BASE + '/img/home-banner-1920.webp');
    check('hero poster responds', hero.status === 200, String(hero.status));
    const thumb = await head(BASE + '/img/video-thumb-care-1600.webp');
    check('care thumbnail responds', thumb.status === 200, String(thumb.status));
    const contact = await (await fetch(BASE + '/contact')).text();
    const mapSrc = (contact.match(/<iframe src="([^"]+google[^"]+)"/) || [])[1];
    check('map iframe present on /contact', !!mapSrc, 'iframe missing');
    if (mapSrc) {
        const map = await head(mapSrc.replace(/&amp;/g, '&'));
        check('map URL responds', map.status === 200, String(map.status));
    }
    console.log(`\nSMOKE: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})();
