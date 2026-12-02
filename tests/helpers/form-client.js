/*
 * Round 6 test helper: a tiny browser stand-in — cookie jar, CSRF dance, form posts.
 * Every lead endpoint requires same-origin + the nbr_csrf double-submit token, so tests
 * must do what the real pages do: GET once, then POST with the cookie and header.
 */

function createClient(base) {
    const jar = new Map(); // name -> value

    function cookieHeader() {
        return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }

    function storeCookies(res) {
        for (const line of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
            const [pair] = line.split(';');
            const eq = pair.indexOf('=');
            if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
    }

    async function get(path, headers = {}) {
        const res = await fetch(base + path, { headers: { Cookie: cookieHeader(), ...headers }, redirect: 'manual' });
        storeCookies(res);
        return res;
    }

    /** Prime the jar (CSRF cookie) exactly like a page view does. */
    async function visit(path = '/contact') {
        await get(path);
        if (!jar.get('nbr_csrf')) throw new Error('no nbr_csrf cookie after visiting ' + path);
        return jar.get('nbr_csrf');
    }

    /**
     * POST form fields the way the site's JS does (urlencoded + CSRF header + Origin).
     * opts: { noCsrf, origin, headers, raw } — raw skips JSON parsing.
     */
    async function post(path, fields, opts = {}) {
        const body = new URLSearchParams(fields).toString();
        const headers = {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'application/json',
            'Origin': opts.origin !== undefined ? opts.origin : base,
            'Cookie': cookieHeader(),
            ...(opts.noCsrf ? {} : { 'X-NBR-CSRF': jar.get('nbr_csrf') || '' }),
            ...(opts.headers || {})
        };
        if (opts.origin === null) delete headers.Origin;
        const res = await fetch(base + path, { method: 'POST', headers, body, redirect: 'manual' });
        storeCookies(res);
        if (opts.raw) return res;
        let json = null;
        const text = await res.text();
        try { json = JSON.parse(text); } catch (e) { /* non-JSON (redirect pages) */ }
        return { status: res.status, json, text, headers: res.headers };
    }

    function key(prefix = 't') {
        return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    return { visit, get, post, key, jar };
}

module.exports = { createClient };
