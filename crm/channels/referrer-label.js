/*
 * Round 8: the plain-English "Referrer" label for the Google Sheet.
 *
 * The sheet no longer carries Source / Medium / Campaign / Term / Content — the hospital reads one
 * column that says where the lead came from in words: "Google Ads", "Google – organic",
 * "Facebook / Instagram", "ChatGPT", "Direct", or the referring site's domain.
 *
 * Everything the label is built from is still stored in full in PostgreSQL and still shown in the
 * admin; this only changes what the Sheet displays.
 *
 * The rules live in crm/config/referrer-labels.json so they can be changed without touching code.
 * The file is re-read when it changes, like the other config files in this project.
 */
const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, '..', 'config', 'referrer-labels.json');

let cache = null;
let cacheMtime = 0;

function config() {
    try {
        const mtime = fs.statSync(CONFIG_FILE).mtimeMs;
        if (!cache || mtime !== cacheMtime) {
            cache = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
            cacheMtime = mtime;
        }
    } catch (e) {
        // A missing or broken config must never stop a lead reaching the sheet: fall back to the domain.
        if (!cache) cache = { rules: [], fallback: { use: 'referrerDomain' } };
    }
    return cache;
}

function hostOf(url) {
    try {
        return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, '');
    } catch (e) {
        return '';
    }
}

function matches(when, lead) {
    if (!when || typeof when !== 'object') return false;
    if (when.hasClickId) {
        return !!String(lead[when.hasClickId] || '').trim();
    }
    const test = (pattern, value) => {
        if (pattern === undefined) return true;
        try {
            return new RegExp(pattern, 'i').test(String(value || '').trim().toLowerCase());
        } catch (e) {
            return false;
        }
    };
    if (!test(when.source, lead.source)) return false;
    if (!test(when.medium, lead.medium)) return false;
    return true;
}

/**
 * lead: { source, medium, gclid, fbclid, referrer } — the fields the pipeline already stores.
 * Returns the label for the sheet's Referrer column, or '' when there is nothing to say.
 */
function labelFor(lead = {}) {
    const cfg = config();
    for (const rule of cfg.rules || []) {
        if (rule && rule.label && matches(rule.when, lead)) return rule.label;
    }
    // fallback: the referring site's domain, else the derived source, else blank
    const domain = hostOf(lead.referrer);
    if (domain) return domain;
    const source = String(lead.source || '').trim();
    return source && source !== 'direct' ? source : (source === 'direct' ? 'Direct' : '');
}

module.exports = { labelFor, CONFIG_FILE };
