/**
 * Round 21 follow-up: asset-cache behaviour per mode.
 *
 * Production (NODE_ENV=production): the ?v= hash is computed once per process and
 * versioned statics are served `public, max-age=31536000, immutable` — editing a
 * CSS file must NOT change the served URL until restart (the deploy restarts).
 *
 * Development (NODE_ENV unset): the hash is recomputed when the file changes and
 * versioned statics are served `no-cache`, so an edit shows after a normal refresh
 * without restarting the server.
 *
 * Spawns its own servers on ports 3210/3211 (the shared :3000 server is not used),
 * appends a comment to brand-tokens.css to simulate an edit, and always restores
 * the file byte-for-byte.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CSS = path.join(ROOT, 'frontend', 'public', 'css', 'brand-tokens.css');

let pass = 0, fail = 0;
function check(name, ok, info) {
    if (ok) { pass++; console.log('  [PASS]', name); }
    else { fail++; console.log('  [FAIL]', name, info === undefined ? '' : '-> ' + String(info).slice(0, 200)); }
}

function startServer(port, env) {
    const child = spawn(process.execPath, ['server.js'], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(port), ...env },
        stdio: 'ignore'
    });
    return child;
}

async function waitUp(port) {
    for (let i = 0; i < 60; i++) {
        try {
            const r = await fetch(`http://localhost:${port}/`, { redirect: 'manual' });
            if (r.status) return;
        } catch (e) { /* not up yet */ }
        await new Promise(r => setTimeout(r, 500));
    }
    throw new Error('server on ' + port + ' never came up');
}

function cssVersion(html) {
    const m = html.match(/\/css\/brand-tokens\.css\?v=([0-9a-f]{8})/);
    return m && m[1];
}

(async () => {
    console.log('ASSET CACHE CHECKS (dev vs production)');
    const original = fs.readFileSync(CSS);
    const DEV_PORT = 3210, PROD_PORT = 3211;
    const dev = startServer(DEV_PORT, {});
    const prod = startServer(PROD_PORT, { NODE_ENV: 'production' });
    try {
        await waitUp(DEV_PORT);
        await waitUp(PROD_PORT);

        // baseline hashes from both modes
        const devV1 = cssVersion(await (await fetch(`http://localhost:${DEV_PORT}/`)).text());
        const prodV1 = cssVersion(await (await fetch(`http://localhost:${PROD_PORT}/`)).text());
        check('both modes emit a ?v= hash', !!devV1 && !!prodV1, { devV1, prodV1 });
        check('same file bytes -> same hash in both modes', devV1 === prodV1, { devV1, prodV1 });

        // header behaviour for a versioned static
        const devRes = await fetch(`http://localhost:${DEV_PORT}/css/brand-tokens.css?v=${devV1}`);
        const prodRes = await fetch(`http://localhost:${PROD_PORT}/css/brand-tokens.css?v=${prodV1}`);
        check('dev: versioned static is no-cache (not immutable)', devRes.headers.get('cache-control') === 'no-cache', devRes.headers.get('cache-control'));
        check('production: versioned static is immutable for a year', prodRes.headers.get('cache-control') === 'public, max-age=31536000, immutable', prodRes.headers.get('cache-control'));

        // simulate an edit (also bump mtime explicitly: FAT/exFAT timestamps are coarse)
        fs.appendFileSync(CSS, '\n/* cache-test */\n');
        const later = new Date(Date.now() + 2000);
        fs.utimesSync(CSS, later, later);

        const devV2 = cssVersion(await (await fetch(`http://localhost:${DEV_PORT}/`)).text());
        const prodV2 = cssVersion(await (await fetch(`http://localhost:${PROD_PORT}/`)).text());
        check('dev: an edit changes the hash without a restart', !!devV2 && devV2 !== devV1, { devV1, devV2 });
        check('production: the hash stays fixed for the process', prodV2 === prodV1, { prodV1, prodV2 });

        // restore and confirm dev goes back to the original hash
        fs.writeFileSync(CSS, original);
        const later2 = new Date(Date.now() + 4000);
        fs.utimesSync(CSS, later2, later2);
        const devV3 = cssVersion(await (await fetch(`http://localhost:${DEV_PORT}/`)).text());
        check('dev: restoring the file restores the original hash', devV3 === devV1, { devV1, devV3 });
    } finally {
        fs.writeFileSync(CSS, original);
        dev.kill();
        prod.kill();
    }

    console.log(`\nASSET CACHE CHECKS: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { fs.writeFileSync(CSS, fs.readFileSync(CSS)); console.error(e); process.exit(1); });
