/*
 * Round 6: attribution — one place that turns raw touch data (utms, click ids, referrer,
 * landing page, captured client-side in public/js/lead-client.js and kept in the
 * nbr_attr cookie) into Source / Medium, plus the device bucket.
 *
 * Derivation when there are no UTMs:
 *   gclid -> google / cpc           fbclid -> facebook / paid_social
 *   search-engine referrer -> <engine> / organic
 *   AI assistant referrer  -> <name> / ai_referral
 *   any other referrer -> <domain> / referral          none -> direct / none
 */

const SEARCH_ENGINES = [
    { host: /(^|\.)google\./i, name: 'google' },
    { host: /(^|\.)bing\.com$/i, name: 'bing' },
    { host: /(^|\.)search\.yahoo\.com$/i, name: 'yahoo' },
    { host: /(^|\.)duckduckgo\.com$/i, name: 'duckduckgo' },
    { host: /(^|\.)yandex\./i, name: 'yandex' },
    { host: /(^|\.)baidu\.com$/i, name: 'baidu' },
    { host: /(^|\.)ecosia\.org$/i, name: 'ecosia' },
    { host: /(^|\.)brave\.com$/i, name: 'brave' }
];

const AI_ASSISTANTS = [
    { host: /(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/i, name: 'chatgpt' },
    { host: /(^|\.)perplexity\.ai$/i, name: 'perplexity' },
    { host: /(^|\.)gemini\.google\.com$/i, name: 'gemini' },
    { host: /(^|\.)copilot\.microsoft\.com$/i, name: 'copilot' },
    { host: /(^|\.)claude\.ai$/i, name: 'claude' }
];

function hostOf(url) {
    try {
        return new URL(String(url)).hostname.toLowerCase();
    } catch (e) {
        return '';
    }
}

/**
 * touch: { utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid,
 *          landing_page, referrer, at }  (any field may be missing)
 * Returns { source, medium }.
 */
function deriveSourceMedium(touch = {}, ownHost = '') {
    const t = k => String(touch[k] || '').trim();
    if (t('utm_source')) {
        return { source: t('utm_source').toLowerCase(), medium: (t('utm_medium') || 'none').toLowerCase() };
    }
    if (t('gclid')) return { source: 'google', medium: 'cpc' };
    if (t('fbclid')) return { source: 'facebook', medium: 'paid_social' };
    const host = hostOf(t('referrer'));
    if (!host || (ownHost && host === String(ownHost).toLowerCase())) return { source: 'direct', medium: 'none' };
    const engine = SEARCH_ENGINES.find(e => e.host.test(host));
    if (engine) return { source: engine.name, medium: 'organic' };
    const ai = AI_ASSISTANTS.find(a => a.host.test(host));
    if (ai) return { source: ai.name, medium: 'ai_referral' };
    return { source: host.replace(/^www\./, ''), medium: 'referral' };
}

/** mobile | tablet | desktop from the user agent (good enough for reporting). */
function deviceFromUserAgent(ua = '') {
    const s = String(ua);
    if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(s)) return 'tablet';
    if (/Mobi|Android|iPhone|iPod|Opera Mini|IEMobile|BlackBerry/i.test(s)) return 'mobile';
    return 'desktop';
}

/** Parse the attribution JSON the browser sends (the nbr_attr cookie's contents). Never throws. */
function parseTouches(raw) {
    const empty = { first: {}, last: {} };
    if (!raw) return empty;
    try {
        const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const clean = t => {
            if (!t || typeof t !== 'object') return {};
            const out = {};
            for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid', 'landing_page', 'referrer', 'at']) {
                if (t[k] !== undefined) out[k] = String(t[k]).slice(0, 500);
            }
            return out;
        };
        return { first: clean(o.first || o.ft), last: clean(o.last || o.lt) };
    } catch (e) {
        return empty;
    }
}

module.exports = { deriveSourceMedium, deviceFromUserAgent, parseTouches };
