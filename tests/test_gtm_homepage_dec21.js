/**
 * 21 Dec 2026 — the site's tracking set and the homepage meta, checked here:
 *
 *   1. EXACTLY TWO GTM containers on every public page, in this order:
 *        GTM-TZ3VGLNS  paid campaigns
 *        GTM-K2MQDSR9  SEO (replaced the old SEO container GTM-NZLLXM8H on 21 Dec 2026)
 *      Each uses Google's standard snippet: a head script that pushes gtm.start / event 'gtm.js'
 *      and loads gtm.js?id=..., plus its own ns.html <noscript> iframe inside <body>.
 *      GTM-NZLLXM8H must appear nowhere. Neither container may load on /admin, nor on a host
 *      that is not the SITE_URL host. Both share one dataLayer; nothing resets it.
 *
 *   2. The things that must survive untouched: the Google Ads conversion
 *      (AW-18624421511/5n0aCLub1MsdEIe96LBF, in js/conversion.js and on the thank-you pages),
 *      the Meta Pixel (40714137618201136, head script + body noscript), the
 *      google-site-verification meta tag, and the gtag() function they depend on.
 *
 *   3. The homepage meta title and description (pages[] id 1) are exactly the agreed text,
 *      with no suffix added by the template.
 *
 * Spawns its own server on port 3212 with SITE_URL pointing at that port, because
 * trackingEnabledFor() (backend/server.js) gates on the request host matching the SITE_URL
 * host. NODE_ENV is deliberately NOT part of that gate, so this suite needs no production
 * secrets. The shared :3000 server is not used. data/database.json is backed up and restored.
 */
const { spawn } = require('child_process');
const path = require('path');
const { backupJsonDb, restoreJsonDb } = require('./helpers/test-harness');

const ROOT = path.join(__dirname, '..');
const PORT = 3212;
const BASE = `http://localhost:${PORT}`;
const OTHER_HOST = `http://127.0.0.1:${PORT}`; // same server, a host that is not SITE_URL's

const PAID_ID = 'GTM-TZ3VGLNS';   // must come first in the head and in the noscript block
const SEO_ID = 'GTM-K2MQDSR9';    // must come second
const REMOVED_ID = 'GTM-NZLLXM8H'; // must appear nowhere at all
const EXPECTED_CONTAINERS = [PAID_ID, SEO_ID];

const ADS_CONVERSION = 'AW-18624421511/5n0aCLub1MsdEIe96LBF';
const PIXEL_ID = '40714137618201136';
const SITE_VERIFICATION = 'google-site-verification';

const HOME_TITLE = 'Maternity & Child Hospital in Raipur | Neotia Bhagirathi';
const HOME_DESC = 'Neotia Bhagirathi Woman and Child Care Centre in Raipur offers maternity care, ' +
    'paediatrician consultations, newborn care and child healthcare services.';

let pass = 0, fail = 0;
function check(name, ok, info) {
    if (ok) { pass++; console.log('  [PASS]', name); }
    else { fail++; console.log('  [FAIL]', name, info === undefined ? '' : '-> ' + String(info).slice(0, 300)); }
}

function count(haystack, needle) {
    return haystack.split(needle).length - 1;
}

// every distinct GTM container id the page mentions, in the order they first appear
function containersIn(html) {
    const ids = (html.match(/GTM-[A-Z0-9]+/g) || []);
    return ids.filter((id, i) => ids.indexOf(id) === i);
}

// What the browser actually shows in the tab: EJS escapes "&" to "&amp;" in <%= %>.
function decodeEntities(s) {
    return s.replace(/&amp;/g, '&').replace(/&#34;/g, '"').replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function startServer() {
    return spawn(process.execPath, ['server.js'], {
        cwd: ROOT,
        env: {
            ...process.env,
            PORT: String(PORT),
            // make this instance believe it IS the live host, so trackingEnabled is true
            SITE_URL: BASE,
            PREVIEW_MODE: 'false',
            VERCEL: '',
            // belt and braces: this child must never reach a live Apps Script / CRM
            NBR_TEST_MODE: 'true',
            CRM_ENABLED: 'false'
        },
        stdio: 'ignore'
    });
}

async function waitUp() {
    for (let i = 0; i < 60; i++) {
        try {
            const r = await fetch(BASE + '/robots.txt');
            if (r.ok) return;
        } catch (e) { /* not up yet */ }
        await new Promise(r => setTimeout(r, 400));
    }
    throw new Error('server did not start on ' + PORT);
}

async function get(url) {
    const res = await fetch(url, { redirect: 'manual' });
    return { status: res.status, html: await res.text() };
}

(async () => {
    console.log('TRACKING SET + HOMEPAGE META CHECKS (21 Dec 2026)');
    backupJsonDb();
    const child = startServer();
    try {
        await waitUp();

        // ---------------------------------------------------------------- 1. public pages
        const publicPages = [
            ['homepage', '/'],
            ['homepage in Hindi', '/?lang=hi'],
            ['a speciality page', '/gynaecology'],
            ['Find a Doctor', '/find-a-doctor'],
            ['thank-you page', '/thank-you-for-appointment'],
            ['404 page', '/no-such-page-dec21']
        ];

        for (const [label, urlPath] of publicPages) {
            const { status, html } = await get(BASE + urlPath);
            const head = html.slice(0, html.indexOf('</head>'));
            const body = html.slice(html.indexOf('</head>'));

            check(`${label}: responds`, status === 200 || status === 404, status);

            // --- exactly two containers, in the agreed order
            const found = containersIn(html);
            check(`${label}: exactly two containers, paid then SEO`,
                found.length === EXPECTED_CONTAINERS.length &&
                found.every((id, i) => id === EXPECTED_CONTAINERS[i]),
                JSON.stringify(found));
            check(`${label}: the old SEO container ${REMOVED_ID} is gone`,
                !html.includes(REMOVED_ID));

            for (const id of EXPECTED_CONTAINERS) {
                // the snippet's own id argument, exactly once, inside <head>
                check(`${label}: ${id} snippet appears once in <head>`,
                    count(html, `'${id}'`) === 1 && head.includes(`'${id}'`),
                    `x${count(html, `'${id}'`)}`);
                // its noscript iframe, exactly once, inside <body>
                const ns = `https://www.googletagmanager.com/ns.html?id=${id}`;
                check(`${label}: ${id} has one <noscript> iframe, after <body>`,
                    count(html, ns) === 1 && html.indexOf(ns) > html.indexOf('<body'),
                    `x${count(html, ns)}`);
            }

            // --- each container pushes the start event its All Pages trigger needs
            check(`${label}: both snippets push gtm.start / gtm.js`,
                count(html, "'gtm.start':") === 2 && count(html, "event:'gtm.js'") === 2,
                `gtm.start x${count(html, "'gtm.start':")}, gtm.js x${count(html, "event:'gtm.js'")}`);
            check(`${label}: both snippets build gtm.js?id=<container>`,
                count(html, "'https://www.googletagmanager.com/gtm.js?id='+i+dl") === 2,
                count(html, "'https://www.googletagmanager.com/gtm.js?id='+i+dl"));
            check(`${label}: no bare async gtm.js loader is left`,
                !/<script async src="https:\/\/www\.googletagmanager\.com\/gtm\.js\?id=/.test(html));

            // --- head order: paid container's snippet before the SEO one's
            check(`${label}: ${PAID_ID} is loaded before ${SEO_ID}`,
                html.indexOf(`'${PAID_ID}'`) < html.indexOf(`'${SEO_ID}'`));
            check(`${label}: the ${PAID_ID} iframe precedes the ${SEO_ID} one`,
                html.indexOf(`ns.html?id=${PAID_ID}`) < html.indexOf(`ns.html?id=${SEO_ID}`));

            // --- one shared dataLayer, never reset
            check(`${label}: dataLayer is only ever created with || []`,
                count(html, 'window.dataLayer = window.dataLayer || []') === 1 &&
                count(html, 'w[l]=w[l]||[]') === 2 &&
                !/dataLayer\s*=\s*\[\s*\]/.test(
                    html.replace(/dataLayer \|\| \[\]/g, '').replace(/w\[l\]\|\|\[\]/g, '')),
                'reset found');

            // --- gtag(), which the Ads conversion and conversion.js both call
            check(`${label}: gtag() is defined exactly once`,
                count(html, 'function gtag()') === 1, count(html, 'function gtag()'));
            check(`${label}: gtag('js', …) is called once`,
                count(html, "gtag('js', new Date())") === 1);

            // --- the Google Ads conversion path and the Meta Pixel, untouched
            check(`${label}: js/conversion.js is loaded`,
                /<script defer src="\/js\/conversion\.js/.test(html));
            check(`${label}: Meta Pixel head script is present`,
                count(html, `fbq('init', '${PIXEL_ID}')`) === 1 &&
                count(html, "fbq('track', 'PageView')") === 1);
            check(`${label}: Meta Pixel <noscript> image is present`,
                count(html, `https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1`) === 1);
            check(`${label}: ${SITE_VERIFICATION} meta is present`,
                count(html, `name="${SITE_VERIFICATION}"`) === 1);
        }

        // --------------------------- the Ads conversion id itself, from the served asset
        {
            const { status, html } = await get(BASE + '/js/conversion.js');
            check('js/conversion.js is served', status === 200, status);
            check('js/conversion.js still sends the exact Ads conversion',
                count(html, `'send_to': '${ADS_CONVERSION}'`) === 1);
            check('js/conversion.js still guards on gtag being a function',
                html.includes("typeof gtag !== 'function'"));
        }

        // ---------------------------------------------------------------- 2. never on /admin
        for (const adminPath of ['/admin/login', '/admin']) {
            const { html } = await get(BASE + adminPath);
            check(`${adminPath}: neither container loads`,
                !html.includes(PAID_ID) && !html.includes(SEO_ID) && !html.includes(REMOVED_ID));
            check(`${adminPath}: no googletagmanager.com at all`,
                !html.includes('googletagmanager.com'));
            check(`${adminPath}: no Pixel, no Ads conversion`,
                !html.includes(PIXEL_ID) && !html.includes('AW-18624421511'));
        }

        // ------------------------------------------------- 3. never on a non-SITE_URL host
        {
            const { html } = await get(OTHER_HOST + '/');
            check('non-live host: neither container loads',
                !html.includes(PAID_ID) && !html.includes(SEO_ID) && !html.includes(REMOVED_ID));
            check('non-live host: no googletagmanager.com at all',
                !html.includes('googletagmanager.com'));
        }

        // ---------------------------------------------------------- 4. homepage title/desc
        {
            const { html } = await get(BASE + '/');
            const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/);
            const title = titleMatch ? decodeEntities(titleMatch[1]) : null;
            check('homepage <title> is exactly the agreed text (no suffix)',
                title === HOME_TITLE, JSON.stringify(title));

            const descMatch = html.match(/<meta name="description" content="([\s\S]*?)"\s*\/?>/);
            const desc = descMatch ? decodeEntities(descMatch[1]) : null;
            check('homepage meta description matches exactly',
                desc === HOME_DESC, JSON.stringify(desc));

            check('homepage has exactly one <title>', count(html, '<title>') === 1, count(html, '<title>'));
            check('homepage has exactly one meta description',
                count(html, 'name="description"') === 1, count(html, 'name="description"'));

            // og:title / og:description do not exist yet; if they are ever added they must
            // reuse the same text, so this will fail loudly rather than drift silently.
            const ogTitle = html.match(/property="og:title" content="([\s\S]*?)"/);
            const ogDesc = html.match(/property="og:description" content="([\s\S]*?)"/);
            check('any og:title reuses the homepage title',
                !ogTitle || decodeEntities(ogTitle[1]) === HOME_TITLE, ogTitle && ogTitle[1]);
            check('any og:description reuses the homepage description',
                !ogDesc || decodeEntities(ogDesc[1]) === HOME_DESC, ogDesc && ogDesc[1]);
        }

        // Hindi homepage: same record, so the same English meta (no seoTitleHi on pages[]).
        {
            const { html } = await get(BASE + '/?lang=hi');
            const title = decodeEntities((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
            check('Hindi homepage shows the same title record (unchanged behaviour)',
                title === HOME_TITLE, JSON.stringify(title));
        }
    } finally {
        child.kill();
        await new Promise(r => setTimeout(r, 300));
        restoreJsonDb();
    }

    console.log(`\nTRACKING SET + HOMEPAGE META: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { try { restoreJsonDb(); } catch (x) {} console.error(e); process.exit(1); });
