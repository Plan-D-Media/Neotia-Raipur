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
     * opts: { noCsrf, noConsent, origin, headers, raw } — raw skips JSON parsing.
     *
     * 30 Dec 2026 (client audit, point 3): the forms now carry a consent checkbox, and a visitor
     * who submits one has ticked it — the browser will not post until they do. So this stand-in
     * ticks it too, which is what keeps every suite testing the thing it is about rather than the
     * checkbox. A suite that is ABOUT the checkbox passes `noConsent: true` to leave it off;
     * tests/test_client_points_dec30.js does exactly that. When the setting is off the field is
     * simply ignored, so sending it changes nothing there.
     */
    async function post(path, fields, opts = {}) {
        const withConsent = opts.noConsent ? fields : { nbr_consent: '1', ...fields };
        const body = new URLSearchParams(withConsent).toString();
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
