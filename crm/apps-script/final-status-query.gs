/**
 * Final Query Status: filled automatically from Call Category.
 * Finds both columns by their header text (top 5 rows), so it does not depend
 * on the tab name or column positions. Runs only when Call Category is edited,
 * so a status changed by hand (e.g. Open -> Closed) is left alone.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var norm = function (s) { return String(s).trim().toLowerCase().replace(/\s+/g, ' '); };
  var CLOSED = ['appointment booked', 'diagnostic enquiry', 'admin enquiry', 'invalid query'];
  var OPEN = ['interested not yet booked', 'looking for other doctors', 'looking for other services'];

  var sh = e.range.getSheet();
  var lastCol = sh.getLastColumn();
  if (lastCol < 1) return;

  var top = sh.getRange(1, 1, Math.min(5, sh.getMaxRows()), lastCol).getDisplayValues();
  var hdr = -1, catCol = -1, fqCol = -1;
  for (var r = 0; r < top.length; r++) {
    var row = top[r].map(norm);
    var a = row.indexOf('call category'), b = row.indexOf('final query status');
    if (a > -1 && b > -1) { hdr = r + 1; catCol = a + 1; fqCol = b + 1; break; }
  }
  if (hdr < 0) return;

  var r0 = e.range.getRow(), c0 = e.range.getColumn();
  if (catCol < c0 || catCol > c0 + e.range.getNumColumns() - 1) return;
  var start = Math.max(r0, hdr + 1), end = r0 + e.range.getNumRows() - 1;
  if (end < start) return;

  var n = end - start + 1;
  var cats = sh.getRange(start, catCol, n, 1).getDisplayValues();
  var out = sh.getRange(start, fqCol, n, 1);
  var cur = out.getValues();
  out.setValues(cats.map(function (v, i) {
    var k = norm(v[0]);
    if (!k) return [''];
    if (CLOSED.indexOf(k) > -1) return ['Closed'];
    if (OPEN.indexOf(k) > -1) return ['Open'];
    return [cur[i][0]];
  }));
}
