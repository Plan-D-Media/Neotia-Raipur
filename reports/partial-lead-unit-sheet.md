# Partial lead capture: the unit sheet sync change

**Checkpoint C, 23 December 2026.** The unit sheet's own Apps Script (`Code.gs` in the unit
sheet's project) copies new leads from the main lead sheet. This note says exactly what changes
in it and why. The new script is `crm/apps-script/unit-sync.gs`, the tests are
`tests/test_unit_sheet_sync.js` (`npm run test:unit-sheet`), and the deploy steps are in
`reports/partial-lead-deploy-runbook.md` §4.

The live script was read from a copy of the unit sheet's project (`Code.gs` and
`FinalStatusQueries.gs`, kept outside git). `FinalStatusQueries.gs` is **not changed**.

## What the live script does today

Every few minutes `syncNewLeads()`:

1. reads columns A–P (16 columns, display values) of the main sheet's `Sheet1`, below its 2
   header rows;
2. reads the hidden `SyncLog` tab, column A, which lists every Lead ID it has ever copied;
3. appends each Lead ID it has not seen to the bottom of the unit sheet (A–P only), and adds the
   ID to `SyncLog`.

A lead is copied **once**. Nothing that changes in the main sheet afterwards ever reaches the unit
sheet.

## Why that is now a problem

Since partial lead capture, a booking form's step 1 ("Next") creates the lead immediately: name,
mobile, the page, and column O = `New – form not completed`. The unit sheet copies that row within
minutes. When the visitor finishes step 2 (minutes or days later), the website updates **the same
row** in the main sheet: Priority (C), Concern (F), Duration (G), Preferred Doctor (H), Status (O,
only while it still holds the marker) and Preferred Booking Date (P). With today's script the unit
team would never see those details, so they would keep calling about a booking that has already
been made.

## The change, in plain words

1. **When a lead is copied while partial, the script remembers what it copied.** `SyncLog` column
   B (new) holds the 16 main-sheet values as they were copied. It stays blank for every lead that
   arrived complete, which is every lead today.
2. **On each run, before copying new leads, it looks again at those partial leads only.** If a
   main-sheet cell has changed since it was last copied and the new value is not blank, it writes
   that one cell into the lead's row in the unit sheet, then updates the record in `SyncLog`.
3. **It finds the row by Lead ID (column B), never by position.** The unit team sorts and filters
   their sheet. If they deleted a lead's row, it is not added back.
4. **It stops watching a lead 31 days after the Lead ID date.** The step-2 link expires after 30
   days (`TOKEN_DAYS` in `crm/pipeline/lead-store.js`); after that a late step 2 becomes a new lead
   with its own row, which the script copies as normal.
5. **A partial lead copied by the old script before this change** has no record in `SyncLog`. It is
   still refreshed, as long as its own column O in the unit sheet still reads
   `New – form not completed`. At that moment the script compares with the unit sheet's row itself.
   This matters only if partial leads are switched on before this script goes in, and the runbook's
   order avoids that.
6. **The URL line is not in the repository.** `SOURCE_SHEET_URL` holds a placeholder. Keep line 1 of
   the live script when pasting. If the placeholder is left in, the script stops with a clear error
   and writes nothing.

What it guarantees, each proven by a test:

| Guarantee | How |
|---|---|
| The unit team's columns (Q onwards) are never read or written | every read and write is at most 16 columns wide; the refresh writes single cells in columns 1–16 |
| Only the cells that changed are written | per-cell `setValue`, only where the main sheet's value differs from what was last copied |
| A blank never erases | a blank main-sheet value is skipped |
| A hand correction in A–P is not undone | a cell is compared against what was last *copied*, not against the unit sheet, so a correction is overwritten only if the main sheet changes that same cell |
| Leads that arrived complete are never revisited | they have no record in `SyncLog` column B and their column O is not the marker |
| A quiet run writes nothing | no change means no `setValue` at all, so the 5-minute trigger stays cheap and the edit history clean |
| New leads are copied exactly as before | the append path is unchanged apart from the second `SyncLog` column |

Things that stay the same: the function name (`syncNewLeads`, so the existing time trigger keeps
working), the tab names, `HEADER_ROWS = 2`, `COPY_COLUMNS = 16`, the lock, the hidden `SyncLog` tab,
and copying display values. Script writes never fire `onEdit`, and `FinalStatusQueries.gs` only acts
on the Call Category column anyway, so the Final Query Status automation is unaffected.

**Rolling back** means pasting the old `Code.gs` back. The old script reads only `SyncLog` column A,
so the extra column B does it no harm.

## The diff against the live script

Line 1's URL is shown as `<the live URL, unchanged>` on both sides, because it must not change and
must not be committed. Five lines of the live script change. Everything else is added.

```diff
--- Code.gs (live, unit sheet)
+++ crm/apps-script/unit-sync.gs
@@ -1,3 +1,13 @@
+// Unit sheet sync (the unit sheet's own Apps Script project, file Code.gs).
+//
+// Dec 2026, partial lead capture: this is the live Code.gs with one change. A lead that was
+// copied while its booking form was still unfinished is now also refreshed when the main sheet
+// row is completed later. Everything the live script did before, it still does the same way.
+// What changed and why: reports/partial-lead-unit-sheet.md. Tests: tests/test_unit_sheet_sync.js.
+//
+// BEFORE PASTING: copy line 1 (SOURCE_SHEET_URL) from the live script and put it back after
+// pasting. The real URL is deliberately not in this repository. With the placeholder left in,
+// the script stops with an error and writes nothing.
 const SOURCE_SHEET_URL = '<the live URL, unchanged>';
 const SOURCE_TAB = 'Sheet1';
 const TARGET_TAB = 'Sheet1';
@@ -6,7 +16,15 @@
 const LEAD_ID_COLUMN = 2;
 const LOG_TAB = 'SyncLog';
 
+// Dec 2026: partial leads.
+const STATUS_COLUMN = 15;                           // column O
+const PARTIAL_STATUS = 'New – form not completed';  // = PARTIAL_STATUS in crm/channels/sheet.js
+const REFRESH_DAYS = 31;                            // the completion link lives 30 days
+
 function syncNewLeads() {
+  if (SOURCE_SHEET_URL.indexOf('KEEP-THE-') === 0) {
+    throw new Error('Put the live SOURCE_SHEET_URL back on line 1 before running this script.');
+  }
   const lock = LockService.getScriptLock();
   if (!lock.tryLock(20000)) return;
   try {
@@ -22,9 +40,13 @@
       .getDisplayValues();
 
     const logLast = log.getLastRow();
-    const seen = new Set(
-      logLast ? log.getRange(1, 1, logLast, 1).getValues().flat().map(String) : []
-    );
+    // Column A: the Lead IDs already copied (as before). Column B (new): for a lead copied while
+    // it was partial, the main sheet's A-P as they were last copied; blank for every other lead.
+    const logRows = logLast ? log.getRange(1, 1, logLast, 2).getValues() : [];
+    const seen = new Set(logRows.map(function (r) { return String(r[0]); }));
+
+    // Dec 2026: before copying new leads, bring already-copied partial leads up to date.
+    refreshCopiedPartials_(target, log, rows, logRows);
 
     const newRows = [];
     const newIds = [];
@@ -32,7 +54,7 @@
       const id = String(row[LEAD_ID_COLUMN - 1] || '').trim();
       if (id && !seen.has(id)) {
         newRows.push(row);
-        newIds.push([id]);
+        newIds.push([id, isPartial_(row) ? JSON.stringify(row) : '']);
         seen.add(id);
       }
     });
@@ -40,7 +62,7 @@
 
     const startRow = Math.max(target.getLastRow(), HEADER_ROWS) + 1;
     target.getRange(startRow, 1, newRows.length, COPY_COLUMNS).setValues(newRows);
-    log.getRange(log.getLastRow() + 1, 1, newIds.length, 1).setValues(newIds);
+    log.getRange(log.getLastRow() + 1, 1, newIds.length, 2).setValues(newIds);
   } finally {
     lock.releaseLock();
   }
@@ -53,4 +75,96 @@
     sheet.hideSheet();
   }
   return sheet;
-}
\ No newline at end of file
+}
+
+// ---------------------------------------------------------------------------------------------
+// Dec 2026: refresh leads that were copied while their form was unfinished.
+//
+// A lead is watched only if it was copied while the main sheet's column O said PARTIAL_STATUS
+// (or, for a row copied by the old script, while this sheet's own column O still says it) and its
+// Lead ID date is within REFRESH_DAYS. Every other row is left exactly as the old script left it.
+//
+// For a watched lead, a cell is written only when the main sheet's value has changed since it was
+// last copied and is not blank. So:
+//   - the destination row is found by Lead ID in column B, never by position (the unit team
+//     sorts and filters this sheet);
+//   - only columns 1-16 (A-P) are ever written, one cell at a time; Q onwards are never read
+//     or written;
+//   - a blank in the main sheet never erases a value here;
+//   - a cell the unit team corrected by hand is not overwritten unless the main sheet changes it;
+//   - a row the unit team deleted is not added back.
+// ---------------------------------------------------------------------------------------------
+function refreshCopiedPartials_(target, log, sourceRows, logRows) {
+  const cutoff = Date.now() - REFRESH_DAYS * 24 * 60 * 60 * 1000;
+  const watched = {};
+  logRows.forEach(function (r, i) {
+    const id = String(r[0] || '').trim();
+    if (!id || !idWithinWindow_(id, cutoff)) return;
+    watched[id] = { logRow: i + 1, last: parseSnapshot_(r[1]) };
+  });
+  if (!Object.keys(watched).length) return 0;
+
+  const targetLast = target.getLastRow();
+  if (targetLast <= HEADER_ROWS) return 0;
+  const here = target
+    .getRange(HEADER_ROWS + 1, 1, targetLast - HEADER_ROWS, COPY_COLUMNS)
+    .getDisplayValues();
+  const rowOf = {};
+  here.forEach(function (row, i) {
+    const id = String(row[LEAD_ID_COLUMN - 1] || '').trim();
+    if (id && !(id in rowOf)) rowOf[id] = i;
+  });
+
+  let updated = 0;
+  sourceRows.forEach(function (src) {
+    const id = String(src[LEAD_ID_COLUMN - 1] || '').trim();
+    const w = watched[id];
+    if (!w || !(id in rowOf)) return;
+    const i = rowOf[id];
+    let last = w.last;
+    if (!last) {
+      // copied by the old script, which kept no record: compare with this sheet's row, but only
+      // while it still says the form was not completed
+      if (String(here[i][STATUS_COLUMN - 1]).trim() !== PARTIAL_STATUS) return;
+      last = here[i];
+    }
+    const changed = [];
+    for (let c = 0; c < COPY_COLUMNS; c++) {
+      const v = cellText_(src[c]);
+      if (v !== '' && v !== cellText_(last[c])) changed.push(c);
+    }
+    changed.forEach(function (c) {
+      target.getRange(HEADER_ROWS + 1 + i, c + 1).setValue(src[c]);
+    });
+    if (changed.length) updated++;
+    if (changed.length || !w.last) log.getRange(w.logRow, 2).setValue(JSON.stringify(src));
+  });
+  if (updated) Logger.log('syncNewLeads: ' + updated + ' copied partial lead(s) refreshed (A-P only)');
+  return updated;
+}
+
+function isPartial_(row) {
+  return String(row[STATUS_COLUMN - 1] || '').trim() === PARTIAL_STATUS;
+}
+
+// NBR-YYYYMMDD-0001: the date the lead was first saved
+function idWithinWindow_(id, cutoff) {
+  const m = /^NBR-(\d{4})(\d{2})(\d{2})-\d+$/.exec(id);
+  if (!m) return false;
+  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() >= cutoff;
+}
+
+function parseSnapshot_(value) {
+  const s = String(value || '');
+  if (!s) return null;
+  try {
+    const a = JSON.parse(s);
+    return Array.isArray(a) ? a : null;
+  } catch (e) {
+    return null;
+  }
+}
+
+function cellText_(v) {
+  return v === undefined || v === null ? '' : String(v);
+}
```
