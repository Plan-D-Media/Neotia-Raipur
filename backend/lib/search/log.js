/*
 * Zero-result and corrected queries are appended to logs/search-queries.log (one JSON object per line:
 * time, query text, mode, correction) so synonyms can be added later. Query text only, nothing personal.
 * In preview mode (read-only hosting) they go to the console instead.
 */
const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'search-queries.log');

function logQuery(entry, { preview = false } = {}) {
    if (!entry || !entry.q) return;
    const line = JSON.stringify({ t: new Date().toISOString(), q: String(entry.q).slice(0, 100), mode: entry.mode, corrected: entry.corrected || null, source: entry.source || '' });
    if (preview) { console.log('[search] ' + line); return; }
    try {
        if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.appendFile(LOG_FILE, line + '\n', () => {});
    } catch (e) { /* logging never breaks a search */ }
}

module.exports = { logQuery, LOG_FILE };
