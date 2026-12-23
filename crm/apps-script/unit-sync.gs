// Unit sheet sync (the unit sheet's own Apps Script project, file Code.gs).
//
// Dec 2026, partial lead capture: this is the live Code.gs with one change. A lead that was
// copied while its booking form was still unfinished is now also refreshed when the main sheet
// row is completed later. Everything the live script did before, it still does the same way.
// What changed and why: reports/partial-lead-unit-sheet.md. Tests: tests/test_unit_sheet_sync.js.
//
// BEFORE PASTING: copy line 1 (SOURCE_SHEET_URL) from the live script and put it back after
// pasting. The real URL is deliberately not in this repository. With the placeholder left in,
// the script stops with an error and writes nothing.
const SOURCE_SHEET_URL = 'KEEP-THE-SOURCE_SHEET_URL-FROM-THE-LIVE-SCRIPT';
const SOURCE_TAB = 'Sheet1';
const TARGET_TAB = 'Sheet1';
const HEADER_ROWS = 2;
const COPY_COLUMNS = 16;
const LEAD_ID_COLUMN = 2;
const LOG_TAB = 'SyncLog';

// Dec 2026: partial leads.
const STATUS_COLUMN = 15;                           // column O
const PARTIAL_STATUS = 'New – form not completed';  // = PARTIAL_STATUS in crm/channels/sheet.js
const REFRESH_DAYS = 31;                            // the completion link lives 30 days

function syncNewLeads() {
  if (SOURCE_SHEET_URL.indexOf('KEEP-THE-') === 0) {
    throw new Error('Put the live SOURCE_SHEET_URL back on line 1 before running this script.');
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const ss = SpreadsheetApp.getActive();
    const target = ss.getSheetByName(TARGET_TAB);
    const log = getLogSheet_(ss);
    const source = SpreadsheetApp.openByUrl(SOURCE_SHEET_URL).getSheetByName(SOURCE_TAB);

    const sourceLast = source.getLastRow();
    if (sourceLast <= HEADER_ROWS) return;
    const rows = source
      .getRange(HEADER_ROWS + 1, 1, sourceLast - HEADER_ROWS, COPY_COLUMNS)
      .getDisplayValues();

    const logLast = log.getLastRow();
    // Column A: the Lead IDs already copied (as before). Column B (new): for a lead copied while
    // it was partial, the main sheet's A-P as they were last copied; blank for every other lead.
    const logRows = logLast ? log.getRange(1, 1, logLast, 2).getValues() : [];
    const seen = new Set(logRows.map(function (r) { return String(r[0]); }));

    // Dec 2026: before copying new leads, bring already-copied partial leads up to date.
    refreshCopiedPartials_(target, log, rows, logRows);

    const newRows = [];
    const newIds = [];
    rows.forEach(function (row) {
      const id = String(row[LEAD_ID_COLUMN - 1] || '').trim();
      if (id && !seen.has(id)) {
        newRows.push(row);
        newIds.push([id, isPartial_(row) ? JSON.stringify(row) : '']);
        seen.add(id);
      }
    });
    if (!newRows.length) return;

    const startRow = Math.max(target.getLastRow(), HEADER_ROWS) + 1;
    target.getRange(startRow, 1, newRows.length, COPY_COLUMNS).setValues(newRows);
    log.getRange(log.getLastRow() + 1, 1, newIds.length, 2).setValues(newIds);
  } finally {
    lock.releaseLock();
  }
}

function getLogSheet_(ss) {
  let sheet = ss.getSheetByName(LOG_TAB);
  if (!sheet) {
    sheet = ss.insertSheet(LOG_TAB);
    sheet.hideSheet();
  }
  return sheet;
}

// ---------------------------------------------------------------------------------------------
// Dec 2026: refresh leads that were copied while their form was unfinished.
//
// A lead is watched only if it was copied while the main sheet's column O said PARTIAL_STATUS
// (or, for a row copied by the old script, while this sheet's own column O still says it) and its
// Lead ID date is within REFRESH_DAYS. Every other row is left exactly as the old script left it.
//
// For a watched lead, a cell is written only when the main sheet's value has changed since it was
// last copied and is not blank. So:
//   - the destination row is found by Lead ID in column B, never by position (the unit team
//     sorts and filters this sheet);
//   - only columns 1-16 (A-P) are ever written, one cell at a time; Q onwards are never read
//     or written;
//   - a blank in the main sheet never erases a value here;
//   - a cell the unit team corrected by hand is not overwritten unless the main sheet changes it;
//   - a row the unit team deleted is not added back.
// ---------------------------------------------------------------------------------------------
function refreshCopiedPartials_(target, log, sourceRows, logRows) {
  const cutoff = Date.now() - REFRESH_DAYS * 24 * 60 * 60 * 1000;
  const watched = {};
  logRows.forEach(function (r, i) {
    const id = String(r[0] || '').trim();
    if (!id || !idWithinWindow_(id, cutoff)) return;
    watched[id] = { logRow: i + 1, last: parseSnapshot_(r[1]) };
  });
  if (!Object.keys(watched).length) return 0;

  const targetLast = target.getLastRow();
  if (targetLast <= HEADER_ROWS) return 0;
  const here = target
    .getRange(HEADER_ROWS + 1, 1, targetLast - HEADER_ROWS, COPY_COLUMNS)
    .getDisplayValues();
  const rowOf = {};
  here.forEach(function (row, i) {
    const id = String(row[LEAD_ID_COLUMN - 1] || '').trim();
    if (id && !(id in rowOf)) rowOf[id] = i;
  });

  let updated = 0;
  sourceRows.forEach(function (src) {
    const id = String(src[LEAD_ID_COLUMN - 1] || '').trim();
    const w = watched[id];
    if (!w || !(id in rowOf)) return;
    const i = rowOf[id];
    let last = w.last;
    if (!last) {
      // copied by the old script, which kept no record: compare with this sheet's row, but only
      // while it still says the form was not completed
      if (String(here[i][STATUS_COLUMN - 1]).trim() !== PARTIAL_STATUS) return;
      last = here[i];
    }
    const changed = [];
    for (let c = 0; c < COPY_COLUMNS; c++) {
      const v = cellText_(src[c]);
      if (v !== '' && v !== cellText_(last[c])) changed.push(c);
    }
    changed.forEach(function (c) {
      target.getRange(HEADER_ROWS + 1 + i, c + 1).setValue(src[c]);
    });
    if (changed.length) updated++;
    if (changed.length || !w.last) log.getRange(w.logRow, 2).setValue(JSON.stringify(src));
  });
  if (updated) Logger.log('syncNewLeads: ' + updated + ' copied partial lead(s) refreshed (A-P only)');
  return updated;
}

function isPartial_(row) {
  return String(row[STATUS_COLUMN - 1] || '').trim() === PARTIAL_STATUS;
}

// NBR-YYYYMMDD-0001: the date the lead was first saved
function idWithinWindow_(id, cutoff) {
  const m = /^NBR-(\d{4})(\d{2})(\d{2})-\d+$/.exec(id);
  if (!m) return false;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() >= cutoff;
}

function parseSnapshot_(value) {
  const s = String(value || '');
  if (!s) return null;
  try {
    const a = JSON.parse(s);
    return Array.isArray(a) ? a : null;
  } catch (e) {
    return null;
  }
}

function cellText_(v) {
  return v === undefined || v === null ? '' : String(v);
}
