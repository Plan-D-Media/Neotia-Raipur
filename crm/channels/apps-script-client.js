/*
 * Round 6: client for the Google Apps Script "lead hub" (tools/apps-script/lead-hub.gs).
 * Only the server ever calls it — the URL and secret live in .env, never in browser code.
 *
 * Protocol:
 *   POST { payload: "<json string>", sig: "<hex HMAC-SHA256 of that exact string>" }
 *   payload = {"action": "...", "ts": <ms>, "nonce": "...", "data": {...}}
 *   The script rejects a bad signature or a clock difference over 5 minutes.
 *   Apps Script answers a POST with a 302 to script.googleusercontent.com — fetch follows it —
 *   and anything other than {ok:true} is a failure for the caller to retry.
 */
const crypto = require('crypto');
const testGuard = require('./test-guard');

const env = name => (process.env[name] || '').trim();

function isConfigured() {
    return !!(env('APPS_SCRIPT_URL') && env('APPS_SCRIPT_SECRET'));
}

/**
 * call('sheet', {...}) -> the parsed JSON response (already checked for ok:true).
 * Throws on HTTP errors, bad JSON, ok:false or timeout — every throw means "retry later".
 */
async function call(action, data, { timeoutMs = 20000, url = null } = {}) {
    // Hard lock: the review link (preview mode / Vercel) must never reach live targets
    if (process.env.VERCEL || process.env.PREVIEW_MODE === 'true') {
        throw new Error('Preview mode: live targets are never called');
    }
    const target = url || env('APPS_SCRIPT_URL');
    const secret = env('APPS_SCRIPT_SECRET');
    if (!target || !secret) throw new Error('Apps Script not configured (APPS_SCRIPT_URL / APPS_SCRIPT_SECRET)');
    // Hard lock: real delivery needs LIVE_DELIVERY=true, and an automated test never reaches
    // the real hub, whatever .env holds (crm/channels/test-guard.js)
    testGuard.assertDeliveryAllowed('Apps Script', target);

    // Apps Script's Utilities.computeHmacSha256Signature(string, …) disagrees with Node's
    // UTF-8 HMAC for non-ASCII characters, so the signed string must stay pure ASCII.
    const payload = JSON.stringify({
        action,
        ts: Date.now(),
        nonce: crypto.randomBytes(12).toString('hex'),
        data: data || {}
    }).replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    const sig = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');

    const res = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload, sig }),
        redirect: 'follow', // the 302 to script.googleusercontent.com carries the real response
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) throw new Error(`Apps Script HTTP ${res.status}`);
    let json;
    const text = await res.text();
    try {
        json = JSON.parse(text);
    } catch (e) {
        throw new Error(`Apps Script returned non-JSON (${text.slice(0, 80).replace(/\s+/g, ' ')}…)`);
    }
    if (!json || json.ok !== true) {
        throw new Error(`Apps Script error: ${json && json.error ? String(json.error).slice(0, 200) : 'ok:false'}`);
    }
    return json;
}

module.exports = { isConfigured, call };
