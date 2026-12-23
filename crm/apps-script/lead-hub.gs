/**
 * Neotia Bhagirathi Raipur — website lead hub (Round 6).
 * One web app bound to the Google Sheet "Neotia Raipur Website - Lead Sheet".
 * Replaces tools/lead-webhook.gs. Deployment steps: docs/apps-script-setup.md.
 *
 * Only the website's server calls this app, never the browser. Every request carries a
 * timestamp and an HMAC-SHA256 signature of the exact payload string, computed with
 * APPS_SCRIPT_SECRET. A bad signature or a clock difference over 5 minutes is rejected.
 *
 * Actions: sheet | sheet-update | email | fallback | fallback-list | fallback-ack | alert | ping
 *
 * Script Properties (File > Project settings > Script properties):
 *   APPS_SCRIPT_SECRET  same value as APPS_SCRIPT_SECRET in the website's .env
 *   LEADS_TAB           name of the leads tab (blank = the first tab)
 *   LEAD_EMAIL_TO       comma-separated notification recipients
 *   ALERT_EMAIL_TO      recipient(s) of short system alerts
 *   ADMIN_BASE_URL      e.g. https://www.example.com — for the "View lead in admin" button
 */

var MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

// The exact header row, in exactly this order. Columns 1-16 are written by the website;
// Called?, Outcome, Notes and the Reminders belong to the staff and are never touched.
// Rows are written BY POSITION (appendRow of HEADERS in this order), never by matching the
// sheet's own header text.
//
// Round 8: 21 columns, down from 26. Source, Medium, Campaign, Term / Ad and Content were removed
// from the sheet — "Referrer" now carries a plain-English label ("Google Ads", "Google – organic",
// "Facebook / Instagram", "ChatGPT", "Direct", or the referring site's domain) that the website
// builds. Every one of those fields is still stored in the database and shown in the admin.
//
// Dec 2026: 22 columns. "Preferred Booking Date" (the booking forms' preferred date, "05 Dec 2026",
// blank when the form has none) is column P, the last website column; the staff columns moved
// one to the right.
//
//   A  Timestamp (IST)   H  Preferred Doctor   O  Status
//   B  Lead ID           I  Form Location      P  Preferred Booking Date
//   C  Priority          J  GCLID              Q  Called?       <- dropdown
//   D  Name              K  FBCLID             R  Outcome       <- dropdown
//   E  Phone             L  Landing Page       S  Notes
//   F  Concern           M  Referrer           T  Reminder 1    <- date
//   G  Duration          N  Device             U  Reminder 2    <- date
//                                              V  Reminder 3    <- date
//
// The LIVE main lead sheet differs from this list in its labels only: a title banner in row 1,
// headers in row 2, column O labelled "Notes" (it receives the Status value "New"), and its own
// ten staff columns from Q onwards. Writing is by position, so the labels do not matter — but
// NEVER run setupSheet() on the live sheet (see reports/apps-script-setup.md).
var HEADERS = [
  'Timestamp (IST)', 'Lead ID', 'Priority', 'Name', 'Phone', 'Concern', 'Duration',
  'Preferred Doctor', 'Form Location', 'GCLID', 'FBCLID', 'Landing Page', 'Referrer',
  'Device', 'Status', 'Preferred Booking Date',
  'Called?', 'Outcome', 'Notes', 'Reminder 1', 'Reminder 2', 'Reminder 3'
];
var WEBSITE_COLUMNS = 16; // Timestamp (IST) … Preferred Booking Date

// Dec 2026: 'New - form not completed' (en dash in the real value) marks a lead whose 2-step form
// was never finished -- a name and a mobile waiting for a call. The website writes it into column O
// at step 1 and puts it back to 'New' when the booking is finished. It is listed here so a sheet
// built by setupSheet() accepts the value; the LIVE main sheet has no dropdown on that column.
var STATUS_OPTIONS = ['New', 'New \u2013 form not completed', 'Contacted', 'Appointment Booked', 'Not Reachable', 'Not Interested', 'Duplicate', 'Spam'];
var CALLED_OPTIONS = ['Yes', 'No'];
var OUTCOME_OPTIONS = ['Appointment booked', 'Visit planned', 'Query answered', 'Call back later', 'Wrong number', 'Not interested', 'Referred elsewhere', 'Duplicate', 'Spam'];

var FALLBACK_TAB = 'Fallback';
var EMAIL_LOG_TAB = 'Email log';

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

function doGet() {
  return jsonOut({ ok: true, service: 'Neotia Raipur lead hub', note: 'POST only' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var payloadString = body.payload;
    var given = body.sig;
    if (typeof payloadString !== 'string' || typeof given !== 'string') {
      return jsonOut({ ok: false, error: 'bad request' });
    }

    var secret = prop('APPS_SCRIPT_SECRET');
    if (!secret) return jsonOut({ ok: false, error: 'APPS_SCRIPT_SECRET not set in Script Properties' });

    // HMAC of the exact payload string, compared in constant time
    var raw = Utilities.computeHmacSha256Signature(payloadString, secret);
    var expected = raw.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
    if (!constantTimeEqual(expected, String(given).toLowerCase())) {
      return jsonOut({ ok: false, error: 'bad signature' });
    }

    var payload = JSON.parse(payloadString);
    var ts = Number(payload.ts || 0);
    if (!ts || Math.abs(Date.now() - ts) > MAX_CLOCK_SKEW_MS) {
      return jsonOut({ ok: false, error: 'stale or missing timestamp' });
    }

    var data = payload.data || {};
    switch (payload.action) {
      case 'ping': return jsonOut({ ok: true, pong: true, at: new Date().toISOString() });
      case 'sheet': return jsonOut(actionSheet(data));
      case 'sheet-update': return jsonOut(actionSheetUpdate(data));
      case 'email': return jsonOut(actionEmail(data));
      case 'fallback': return jsonOut(actionFallback(data));
      case 'fallback-list': return jsonOut(actionFallbackList());
      case 'fallback-ack': return jsonOut(actionFallbackAck(data));
      case 'alert': return jsonOut(actionAlert(data));
      default: return jsonOut({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

// ---------------------------------------------------------------------------
// action=sheet — append one lead row (skip + duplicate:true when the Lead ID exists)
// ---------------------------------------------------------------------------

function actionSheet(data) {
  var leadId = String(data.leadId || (data.row && data.row['Lead ID']) || '');
  var row = data.row || {};
  if (!leadId) return { ok: false, error: 'leadId missing' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = leadsSheet();
    ensureHeaders(sheet);

    var existingRow = findLeadRow(sheet, leadId);
    if (existingRow) return { ok: true, duplicate: true, row: existingRow };

    var values = HEADERS.map(function (h, i) {
      if (i >= WEBSITE_COLUMNS) return ''; // staff columns stay untouched
      return sanitizeCell(row[h] !== undefined ? row[h] : '');
    });
    sheet.appendRow(values);
    return { ok: true, row: sheet.getLastRow() };
  } finally {
    lock.releaseLock();
  }
}

/** Prefix a ' to values starting with = + - @ so a lead can never inject a formula. */
function sanitizeCell(value) {
  var s = String(value === null || value === undefined ? '' : value);
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

function findLeadRow(sheet, leadId) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var ids = sheet.getRange(2, 2, last - 1, 1).getValues(); // column B = Lead ID
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === leadId) return i + 2;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// action=sheet-update — update the row of a lead whose 2-step booking is now finished
// ---------------------------------------------------------------------------
//
// Dec 2026. The website saves the patient's name and mobile the moment "Next" is pressed, so the
// row already exists by the time the booking is completed; this fills in what step 2 added.
//
//   data.leadId   the lead to find (column B)
//   data.row      the full row, keyed by header, exactly as action=sheet sends it
//   data.columns  ONLY these headers are written. Everything else in the row is left as it is --
//                 the timestamp of first contact, the name and phone, the attribution columns,
//                 and every staff column from Q onwards.
//   data.rules    [{ column, expect, value }] -- written only while the cell still holds `expect`.
//                 Used for Status: back to "New" only if nobody has set it themselves.
//
// If the lead has no row (its append died, or ran in an environment that never delivered), the
// full row is appended instead and { appended: true } says so, so one lead is still one row.
function actionSheetUpdate(data) {
  var leadId = String(data.leadId || (data.row && data.row['Lead ID']) || '');
  var row = data.row || {};
  if (!leadId) return { ok: false, error: 'leadId missing' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = leadsSheet();
    ensureHeaders(sheet);

    var rowNumber = findLeadRow(sheet, leadId);
    if (!rowNumber) {
      var fresh = HEADERS.map(function (h, i) {
        if (i >= WEBSITE_COLUMNS) return '';
        return sanitizeCell(row[h] !== undefined ? row[h] : '');
      });
      sheet.appendRow(fresh);
      return { ok: true, appended: true, row: sheet.getLastRow() };
    }

    // Read the website's part of the row once, change the named cells, write it back once.
    var range = sheet.getRange(rowNumber, 1, 1, WEBSITE_COLUMNS);
    var values = range.getValues()[0];
    var written = [];

    var columns = data.columns || [];
    for (var c = 0; c < columns.length; c++) {
      var i = HEADERS.indexOf(String(columns[c]));
      if (i < 0 || i >= WEBSITE_COLUMNS) continue;          // unknown or a staff column: ignore
      if (row[columns[c]] === undefined) continue;
      var next = sanitizeCell(row[columns[c]]);
      if (String(values[i]) === next) continue;             // nothing to change
      values[i] = next;
      written.push(columns[c]);
    }

    var rules = data.rules || [];
    for (var r = 0; r < rules.length; r++) {
      var rule = rules[r] || {};
      var ri = HEADERS.indexOf(String(rule.column));
      if (ri < 0 || ri >= WEBSITE_COLUMNS) continue;
      // only while the cell still holds exactly what we put there
      if (String(values[ri]) !== String(rule.expect)) continue;
      var rv = sanitizeCell(rule.value);
      if (String(values[ri]) === rv) continue;
      values[ri] = rv;
      written.push(rule.column);
    }

    if (written.length) range.setValues([values]);
    return { ok: true, row: rowNumber, written: written };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// action=email — branded notification; the hidden "Email log" tab stops any double send
// ---------------------------------------------------------------------------

function actionEmail(d) {
  var leadId = String(d.leadId || '');
  if (!leadId) return { ok: false, error: 'leadId missing' };
  var recipients = recipientList('LEAD_EMAIL_TO');
  if (!recipients.length) return { ok: false, error: 'LEAD_EMAIL_TO not set in Script Properties' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var log = hiddenTab(EMAIL_LOG_TAB, ['Lead ID', 'Sent at', 'Recipients']);
    var last = log.getLastRow();
    if (last > 1) {
      var sent = log.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < sent.length; i++) {
        if (String(sent[i][0]) === leadId) {
          return { ok: true, duplicate: true, remainingQuota: MailApp.getRemainingDailyQuota() };
        }
      }
    }

    var subject = '[' + (d.priority || 'Normal') + '] New lead – ' + (d.name || '') +
      (d.concern ? ' – ' + truncate(d.concern, 60) : '') + ' – ' + leadId;

    MailApp.sendEmail({
      to: recipients.join(','),
      subject: subject,
      name: 'Neotia Raipur Website Leads',
      htmlBody: emailHtml(d),
      body: emailText(d)
    });

    log.appendRow([leadId, new Date(), recipients.length]);
    return { ok: true, recipients: recipients.length, remainingQuota: MailApp.getRemainingDailyQuota() };
  } finally {
    lock.releaseLock();
  }
}

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

var BADGE_COLOURS = {
  'HIGH PRIORITY': '#B3261E',
  'NORMAL': '#2E7D32',
  'LOW': '#616161',
  'CHECK – POSSIBLE SPAM': '#B26A00'
};

function emailRows(d) {
  // label/value pairs in the specified order; rows without a value are left out
  return [
    ['Name', d.name],
    ['Phone', d.phone, d.phoneTel ? 'tel:' + d.phoneTel : ''],
    ['Concern', d.concern],
    ['How long', d.duration],
    ['Preferred doctor', d.preferredDoctor],
    ['Preferred date', d.preferredDate],
    ['Submitted', d.submitted],
    ['Form', d.form],
    ['Source / Medium', d.sourceMedium],
    ['Campaign', d.campaign],
    ['Landing page', d.landingPage],
    ['Lead ID', d.leadId]
  ].filter(function (r) { return String(r[1] || '').trim() !== ''; });
}

function emailHtml(d) {
  var badge = d.priorityBadge || 'NORMAL';
  var badgeColour = BADGE_COLOURS[badge] || '#2E7D32';
  var rows = emailRows(d).map(function (r) {
    var value = r[2]
      ? '<a href="' + esc(r[2]) + '" style="color:#093153;font-weight:bold;text-decoration:none;">' + esc(r[1]) + '</a>'
      : '<strong>' + esc(r[1]) + '</strong>';
    return '<tr>' +
      '<td style="padding:9px 14px;border-bottom:1px solid #e8e8e8;color:#666666;font-size:14px;width:40%;vertical-align:top;">' + esc(r[0]) + '</td>' +
      '<td style="padding:9px 14px;border-bottom:1px solid #e8e8e8;color:#1a1a1a;font-size:14px;">' + value + '</td>' +
      '</tr>';
  }).join('');

  var adminBase = prop('ADMIN_BASE_URL');
  var button = adminBase
    ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px auto 6px;"><tr><td style="background:#093153;border-radius:24px;">' +
      '<a href="' + esc(adminBase.replace(/\/+$/, '') + '/admin/leads/' + encodeURIComponent(d.leadId || '')) + '" ' +
      'style="display:inline-block;padding:12px 30px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">View lead in admin</a>' +
      '</td></tr></table>'
    : '';

  return '' +
    '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f2f4f6;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f6;padding:18px 8px;"><tr><td align="center">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">' +
    // header band — brand dark blue
    '<tr><td style="background:#093153;padding:22px 24px;text-align:center;">' +
    '<div style="color:#ffffff;font-size:21px;font-weight:bold;">New Enquiry</div>' +
    '<div style="display:inline-block;margin-top:10px;padding:5px 14px;border-radius:14px;background:' + badgeColour + ';color:#ffffff;font-size:12px;font-weight:bold;letter-spacing:0.5px;">' + esc(badge) + '</div>' +
    '</td></tr>' +
    // detail table
    '<tr><td style="padding:14px 10px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + rows + '</table>' + button + '</td></tr>' +
    // footer
    '<tr><td style="padding:16px 24px 20px;text-align:center;color:#8a8a8a;font-size:11px;line-height:1.5;">' +
    'Automated notification from the Neotia Bhagirathi Raipur website. This email contains patient enquiry details – please do not forward it outside the hospital.' +
    '</td></tr>' +
    '</table></td></tr></table></body></html>';
}

function emailText(d) {
  var lines = ['New enquiry (' + (d.priorityBadge || 'NORMAL') + ')', ''];
  emailRows(d).forEach(function (r) { lines.push(r[0] + ': ' + r[1]); });
  lines.push('');
  lines.push('Automated notification from the Neotia Bhagirathi Raipur website.');
  lines.push('This email contains patient enquiry details – please do not forward it outside the hospital.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Fallback tab — durable parking while the website's database is down
// ---------------------------------------------------------------------------

function actionFallback(d) {
  var record = d.record || {};
  var key = String(record.idempotency_key || '');
  if (!key) return { ok: false, error: 'idempotency_key missing' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var tab = hiddenTab(FALLBACK_TAB, ['Key', 'Record JSON', 'Sheet delivered', 'Email delivered', 'Received at', 'Imported']);
    var last = tab.getLastRow();
    if (last > 1) {
      var keys = tab.getRange(2, 1, last - 1, 1).getValues();
      for (var i = 0; i < keys.length; i++) {
        if (String(keys[i][0]) === key) return { ok: true, duplicate: true };
      }
    }
    tab.appendRow([
      sanitizeCell(key),
      sanitizeCell(JSON.stringify(record)),
      d.sheetDelivered ? 'yes' : 'no',
      d.emailDelivered ? 'yes' : 'no',
      new Date(),
      'no'
    ]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function actionFallbackList() {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var tab = hiddenTab(FALLBACK_TAB, ['Key', 'Record JSON', 'Sheet delivered', 'Email delivered', 'Received at', 'Imported']);
    var last = tab.getLastRow();
    var records = [];
    if (last > 1) {
      var rows = tab.getRange(2, 1, last - 1, 6).getValues();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i][5]) === 'no') {
          var parsed;
          try { parsed = JSON.parse(String(rows[i][1]).replace(/^'/, '')); } catch (e) { parsed = null; }
          if (parsed) {
            records.push({
              row: i + 2,
              record: parsed,
              sheetDelivered: String(rows[i][2]) === 'yes',
              emailDelivered: String(rows[i][3]) === 'yes'
            });
          }
        }
      }
    }
    return { ok: true, records: records };
  } finally {
    lock.releaseLock();
  }
}

function actionFallbackAck(d) {
  var rows = (d && d.rows) || [];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var tab = hiddenTab(FALLBACK_TAB, ['Key', 'Record JSON', 'Sheet delivered', 'Email delivered', 'Received at', 'Imported']);
    rows.forEach(function (r) {
      var n = Number(r);
      if (n >= 2 && n <= tab.getLastRow()) tab.getRange(n, 6).setValue('yes');
    });
    return { ok: true, acked: rows.length };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// action=alert — short plain alert to the operations address
// ---------------------------------------------------------------------------

function actionAlert(d) {
  var recipients = recipientList('ALERT_EMAIL_TO');
  if (!recipients.length) return { ok: false, error: 'ALERT_EMAIL_TO not set in Script Properties' };
  MailApp.sendEmail({
    to: recipients.join(','),
    subject: '[Neotia Raipur website] Lead system alert',
    name: 'Neotia Raipur Website Leads',
    body: String(d.message || 'Alert (no message)').slice(0, 1000)
  });
  return { ok: true, remainingQuota: MailApp.getRemainingDailyQuota() };
}

// ---------------------------------------------------------------------------
// setupSheet() — run by hand on the sheet. Never overwrites lead data: if the header row
// differs from the expected 22 columns it stops and reports, changing nothing.
// It is for a fresh copy of the standard layout only: NEVER run it on the live main lead sheet
// (banner in row 1, its own staff columns), see reports/apps-script-setup.md.
//
// Round 8: the columns moved (Status was T, it is now O; the reminders were X-Z, they are now
// S-U). Dropdowns, date validation and conditional formatting all remember the cells they were
// put on, so the OLD rules would still be sitting on the old positions — a Status dropdown
// stranded on "Notes", priority colours on an empty column. This now wipes every data validation
// and conditional-formatting rule on the leads tab first, then applies them to the new positions.
// ---------------------------------------------------------------------------

function setupSheet() {
  var sheet = leadsSheet();
  var lastCol = sheet.getLastColumn();

  if (lastCol === 0 || sheet.getLastRow() === 0) {
    // empty tab: write the header row
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  } else {
    var current = sheet.getRange(1, 1, 1, Math.max(lastCol, HEADERS.length)).getValues()[0]
      .map(function (v) { return String(v).trim(); });
    var diffs = [];
    for (var i = 0; i < HEADERS.length; i++) {
      if ((current[i] || '') !== HEADERS[i]) {
        diffs.push('column ' + (i + 1) + ': expected "' + HEADERS[i] + '", found "' + (current[i] || '(empty)') + '"');
      }
    }
    for (var j = HEADERS.length; j < current.length; j++) {
      if (current[j]) diffs.push('column ' + (j + 1) + ': unexpected extra column "' + current[j] + '"');
    }
    if (diffs.length) {
      throw new Error('setupSheet stopped — the header row does not match the expected ' + HEADERS.length +
        ' columns. Nothing was changed. Differences: ' + diffs.join('; '));
    }
  }

  // freeze and protect the header row (owner can still edit)
  sheet.setFrozenRows(1);
  var protection = sheet.getRange(1, 1, 1, HEADERS.length).protect().setDescription('Lead sheet header (Round 6)');
  protection.setWarningOnly(true);

  var maxRows = sheet.getMaxRows();
  var dataRows = Math.max(maxRows - 1, 1);

  // --- clear the OLD rules first ------------------------------------------------------------
  // They were attached to the pre-Round-8 column positions. Clearing is safe: data validation and
  // conditional formatting hold no data, and the cell VALUES are not touched.
  sheet.getRange(1, 1, maxRows, sheet.getMaxColumns()).clearDataValidations();
  sheet.setConditionalFormatRules([]);
  Logger.log('setupSheet: cleared all data validation and conditional formatting on "' + sheet.getName() + '"');

  // --- dropdowns, at the Round 8 positions ----------------------------------------------------
  setDropdown(sheet, dataRows, colOf('Status'), STATUS_OPTIONS);    // O
  setDropdown(sheet, dataRows, colOf('Called?'), CALLED_OPTIONS);   // P
  setDropdown(sheet, dataRows, colOf('Outcome'), OUTCOME_OPTIONS);  // Q

  // date validation on the reminder columns (S-U)
  ['Reminder 1', 'Reminder 2', 'Reminder 3'].forEach(function (h) {
    var rule = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false)
      .setHelpText('Enter a date').build();
    sheet.getRange(2, colOf(h), dataRows, 1).setDataValidation(rule);
  });

  // conditional formatting on Priority (C). Every rule was cleared above, so nothing stacks.
  var priorityRange = sheet.getRange(2, colOf('Priority'), dataRows, 1);
  var fmtRules = [];
  fmtRules.push(
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('High').setBackground('#F8D7DA').setFontColor('#842029').setRanges([priorityRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Low').setBackground('#ECECEC').setRanges([priorityRange]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextContains('spam').setBackground('#FFF3CD').setFontColor('#664D03').setRanges([priorityRange]).build()
  );
  sheet.setConditionalFormatRules(fmtRules);

  // hidden operational tabs
  hiddenTab(FALLBACK_TAB, ['Key', 'Record JSON', 'Sheet delivered', 'Email delivered', 'Received at', 'Imported']);
  hiddenTab(EMAIL_LOG_TAB, ['Lead ID', 'Sent at', 'Recipients']);

  Logger.log('setupSheet complete: ' + HEADERS.length + '-column header verified/protected; old validation and ' +
    'formatting cleared; Status (O), Called? (P), Outcome (Q), Reminders (S-U) and Priority colours (C) ' +
    'applied at the Round 8 positions; hidden tabs ready.');
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function prop(name) {
  return (PropertiesService.getScriptProperties().getProperty(name) || '').trim();
}

/**
 * A Script Property holding e-mail addresses -> a clean array.
 * Split on commas (and semicolons, which people type by habit), trim the spaces around each
 * address, drop the empties a trailing comma leaves behind, and remove duplicates.
 * "a@x.com , b@y.com,," -> ['a@x.com', 'b@y.com']
 */
function recipientList(name) {
  var seen = {};
  return prop(name).split(/[,;]/)
    .map(function (s) { return s.trim(); })
    .filter(function (s) {
      if (!s || seen[s.toLowerCase()]) return false;
      seen[s.toLowerCase()] = true;
      return true;
    });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function constantTimeEqual(a, b) {
  var sa = String(a), sb = String(b);
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function leadsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var name = prop('LEADS_TAB');
  if (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) throw new Error('LEADS_TAB "' + name + '" not found');
    return sheet;
  }
  return ss.getSheets()[0];
}

function ensureHeaders(sheet) {
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  }
}

function colOf(header) {
  var i = HEADERS.indexOf(header);
  if (i === -1) throw new Error('Unknown header ' + header);
  return i + 1;
}

function setDropdown(sheet, dataRows, col, options) {
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(options, true).setAllowInvalid(false).build();
  sheet.getRange(2, col, dataRows, 1).setDataValidation(rule);
}

function hiddenTab(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tab = ss.getSheetByName(name);
  if (!tab) {
    tab = ss.insertSheet(name);
    tab.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    tab.hideSheet();
  }
  return tab;
}
