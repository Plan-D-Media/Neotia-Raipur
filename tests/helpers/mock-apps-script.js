/*
 * Round 6 test helper: a local stand-in for the Apps Script lead hub.
 * Re-implements the hub's contract — HMAC-SHA256 over the exact payload string, ±5 min
 * timestamp, the 302-redirect answer, duplicate skipping, formula-injection prefixing —
 * so the whole delivery pipeline can be tested without ever calling real Google.
 *
 * Round 8: it also enforces the sheet's 22-column layout the way the real script does — it maps
 * the incoming row onto HEADERS, blanks the six staff columns, and records any header the website
 * sent that the sheet does not have (state.unknownColumns). A test can therefore catch a row
 * builder that drifts from the script's header row.
 *
 * Failure injection (per channel) via POST /__config:
 *   { fail: { sheet: 'http500' | 'reset' | 'badjson' | 'quota' | 'flaky' | null, email: …, fallback: … },
 *   (a 'sheet' failure mode covers action=sheet-update as well — it is the same channel),
 *     emailQuota: <number> }
 *   'flaky' fails the FIRST attempt for each distinct lead id, then succeeds (retry testing).
 * Inspect state: GET /__state. Reset: POST /__reset. Edit a cell as the staff would:
 *   POST /__set-cell { index, column, value }.
 */
const http = require('http');
const crypto = require('crypto');

// The same header row as crm/apps-script/lead-hub.gs. Kept here literally, not imported from the
// server code, so a change on one side and not the other shows up as a test failure.
const HEADERS = [
    'Timestamp (IST)', 'Lead ID', 'Priority', 'Name', 'Phone', 'Concern', 'Duration',
    'Preferred Doctor', 'Form Location', 'GCLID', 'FBCLID', 'Landing Page', 'Referrer',
    'Device', 'Status', 'Preferred Booking Date',
    'Called?', 'Outcome', 'Notes', 'Reminder 1', 'Reminder 2', 'Reminder 3'
];
const WEBSITE_COLUMNS = 16; // Timestamp (IST) … Preferred Booking Date; the rest belong to the staff

function start({ port = 0, secret = 'test-apps-script-secret' } = {}) {
    const state = freshState();
    const pending = new Map(); // redirect id -> JSON string

    function freshState() {
        return {
            rows: [],            // appended sheet rows (objects, keyed by header)
            rowValues: [],       // the same rows as ordered 22-cell arrays, as the sheet stores them
            updates: [],         // { leadId, written } per sheet-update that changed something
            unknownColumns: [],  // headers the website sent that the sheet does not have
            emailLog: [],        // lead ids emailed
            alerts: [],
            fallback: [],        // { key, record, sheetDelivered, emailDelivered, imported }
            requests: [],        // every verified action, in order
            unauthorized: 0,
            config: { fail: {}, emailQuota: 95 },
            flakySeen: new Set()
        };
    }

    function sanitizeCell(value) {
        const s = String(value == null ? '' : value);
        return /^[=+\-@]/.test(s) ? "'" + s : s;
    }

    function maybeFail(channel, id, res) {
        const mode = state.config.fail[channel];
        if (!mode) return false;
        if (mode === 'flaky') {
            const k = channel + ':' + id;
            if (state.flakySeen.has(k)) return false;
            state.flakySeen.add(k);
            res.writeHead(500);
            res.end('flaky failure');
            return true;
        }
        if (mode === 'http500') { res.writeHead(500); res.end('boom'); return true; }
        if (mode === 'reset') { res.destroy(); return true; }
        if (mode === 'badjson') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html>not json</html>'); return true; }
        if (mode === 'quota') { answer(res, { ok: false, error: 'Service invoked too many times for one day: email.' }); return true; }
        return false;
    }

    // Apps Script answers a POST with a 302 to script.googleusercontent.com; we mimic that
    // with a local redirect the client must follow to get the JSON.
    function answer(res, obj) {
        const id = crypto.randomBytes(8).toString('hex');
        pending.set(id, JSON.stringify(obj));
        setTimeout(() => pending.delete(id), 30000).unref();
        res.writeHead(302, { Location: `http://localhost:${server.address().port}/__r/${id}` });
        res.end();
    }

    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', c => body += c);
        req.on('end', () => {
            try {
                route(req, res, body);
            } catch (e) {
                res.writeHead(500);
                res.end(String(e.message));
            }
        });
    });

    function route(req, res, body) {
        const url = new URL(req.url, 'http://local');

        if (url.pathname.startsWith('/__r/')) {
            const json = pending.get(url.pathname.slice(5));
            if (!json) { res.writeHead(404); return res.end('gone'); }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(json);
        }
        if (url.pathname === '/__state') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ...state, flakySeen: [...state.flakySeen] }));
        }
        if (url.pathname === '/__config' && req.method === 'POST') {
            const cfg = JSON.parse(body || '{}');
            if (cfg.fail) state.config.fail = cfg.fail;
            if (cfg.emailQuota !== undefined) state.config.emailQuota = cfg.emailQuota;
            res.writeHead(200);
            return res.end('ok');
        }
        // Stand in for a person typing in the sheet: a test uses this to set a cell the way the
        // care team would, so it can prove a later delivery does not overwrite their work.
        if (url.pathname === '/__set-cell' && req.method === 'POST') {
            const { index, column, value } = JSON.parse(body || '{}');
            const i = HEADERS.indexOf(String(column));
            if (!state.rows[index] || i < 0) { res.writeHead(400); return res.end('no such row or column'); }
            state.rows[index][HEADERS[i]] = String(value);
            state.rowValues[index][i] = String(value);
            res.writeHead(200);
            return res.end('ok');
        }
        if (url.pathname === '/__reset' && req.method === 'POST') {
            Object.assign(state, freshState());
            res.writeHead(200);
            return res.end('ok');
        }

        // --- the signed hub endpoint ------------------------------------------------
        if (req.method !== 'POST') { res.writeHead(200); return res.end('Neotia lead hub mock'); }
        let parsed;
        try { parsed = JSON.parse(body || '{}'); } catch (e) { return answer(res, { ok: false, error: 'bad request' }); }
        const { payload, sig } = parsed;
        if (typeof payload !== 'string' || typeof sig !== 'string') {
            state.unauthorized++;
            return answer(res, { ok: false, error: 'bad request' });
        }
        const expected = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
        const a = Buffer.from(expected), b = Buffer.from(String(sig).toLowerCase().padEnd(expected.length).slice(0, expected.length));
        if (!crypto.timingSafeEqual(a, b)) {
            state.unauthorized++;
            return answer(res, { ok: false, error: 'bad signature' });
        }
        const inner = JSON.parse(payload);
        if (!inner.ts || Math.abs(Date.now() - Number(inner.ts)) > 5 * 60 * 1000) {
            state.unauthorized++;
            return answer(res, { ok: false, error: 'stale or missing timestamp' });
        }

        const data = inner.data || {};
        state.requests.push(inner.action);

        switch (inner.action) {
            case 'ping':
                return answer(res, { ok: true, pong: true });
            case 'sheet': {
                const leadId = String(data.leadId || '');
                if (maybeFail('sheet', leadId, res)) return;
                // duplicate check by Lead ID, exactly as the script does (column B)
                const existing = state.rows.findIndex(r => r['Lead ID'] === leadId);
                if (existing !== -1) return answer(res, { ok: true, duplicate: true, row: existing + 2 });

                const sent = data.row || {};
                for (const key of Object.keys(sent)) {
                    if (!HEADERS.includes(key) && !state.unknownColumns.includes(key)) state.unknownColumns.push(key);
                }
                // map onto the header row; the staff columns are always appended blank
                const row = {};
                const values = HEADERS.map((h, i) => {
                    const v = i >= WEBSITE_COLUMNS ? '' : sanitizeCell(sent[h] !== undefined ? sent[h] : '');
                    row[h] = v;
                    return v;
                });
                state.rows.push(row);
                state.rowValues.push(values);
                return answer(res, { ok: true, row: state.rows.length + 1 });
            }
            case 'sheet-update': {
                // Mirrors actionSheetUpdate in crm/apps-script/lead-hub.gs: write only the named
                // columns, apply the conditional rules, never touch a staff column, and append the
                // whole row when the lead has none.
                const leadId = String(data.leadId || '');
                if (maybeFail('sheet', leadId, res)) return;
                const sent = data.row || {};
                const idx = state.rows.findIndex(r => r['Lead ID'] === leadId);
                if (idx === -1) {
                    const row = {};
                    const values = HEADERS.map((h, i) => {
                        const v = i >= WEBSITE_COLUMNS ? '' : sanitizeCell(sent[h] !== undefined ? sent[h] : '');
                        row[h] = v;
                        return v;
                    });
                    state.rows.push(row);
                    state.rowValues.push(values);
                    return answer(res, { ok: true, appended: true, row: state.rows.length + 1 });
                }

                const row = state.rows[idx];
                const values = state.rowValues[idx];
                const written = [];
                for (const name of (data.columns || [])) {
                    const i = HEADERS.indexOf(String(name));
                    if (i < 0 || i >= WEBSITE_COLUMNS || sent[name] === undefined) continue;
                    const next = sanitizeCell(sent[name]);
                    if (String(values[i]) === next) continue;
                    values[i] = next;
                    row[HEADERS[i]] = next;
                    written.push(name);
                }
                for (const rule of (data.rules || [])) {
                    const i = HEADERS.indexOf(String(rule && rule.column));
                    if (i < 0 || i >= WEBSITE_COLUMNS) continue;
                    if (String(values[i]) !== String(rule.expect)) continue;
                    const next = sanitizeCell(rule.value);
                    if (String(values[i]) === next) continue;
                    values[i] = next;
                    row[HEADERS[i]] = next;
                    written.push(rule.column);
                }
                state.updates.push({ leadId, written });
                return answer(res, { ok: true, row: idx + 2, written });
            }
            case 'email': {
                const leadId = String(data.leadId || '');
                if (maybeFail('email', leadId, res)) return;
                if (state.emailLog.includes(leadId)) {
                    return answer(res, { ok: true, duplicate: true, remainingQuota: state.config.emailQuota });
                }
                state.emailLog.push(leadId);
                state.config.emailQuota = Math.max(state.config.emailQuota - 1, 0);
                return answer(res, { ok: true, recipients: 1, remainingQuota: state.config.emailQuota, emailData: data });
            }
            case 'fallback': {
                if (maybeFail('fallback', String((data.record || {}).idempotency_key || ''), res)) return;
                const key = String((data.record || {}).idempotency_key || '');
                if (!key) return answer(res, { ok: false, error: 'idempotency_key missing' });
                if (state.fallback.some(f => f.key === key)) return answer(res, { ok: true, duplicate: true });
                state.fallback.push({
                    key, record: data.record,
                    sheetDelivered: !!data.sheetDelivered, emailDelivered: !!data.emailDelivered,
                    imported: false
                });
                return answer(res, { ok: true });
            }
            case 'fallback-list': {
                const records = state.fallback
                    .map((f, i) => ({ ...f, row: i + 2 }))
                    .filter(f => !f.imported)
                    .map(f => ({ row: f.row, record: f.record, sheetDelivered: f.sheetDelivered, emailDelivered: f.emailDelivered }));
                return answer(res, { ok: true, records });
            }
            case 'fallback-ack': {
                for (const r of (data.rows || [])) {
                    const f = state.fallback[Number(r) - 2];
                    if (f) f.imported = true;
                }
                return answer(res, { ok: true, acked: (data.rows || []).length });
            }
            case 'alert':
                state.alerts.push(String(data.message || ''));
                return answer(res, { ok: true, remainingQuota: state.config.emailQuota });
            default:
                return answer(res, { ok: false, error: 'unknown action' });
        }
    }

    return new Promise(resolve => {
        server.listen(port, () => {
            resolve({
                server,
                state,
                secret,
                url: `http://localhost:${server.address().port}/`,
                close: () => new Promise(r => server.close(r))
            });
        });
    });
}

module.exports = { start, HEADERS, WEBSITE_COLUMNS };
