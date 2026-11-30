/**
 * Google Apps Script: website lead -> Google Sheet row (Part J1 c).
 *
 * Setup (also in README.md, "Lead delivery"):
 * 1. Create a Google Sheet. Rename the first tab "Leads".
 * 2. Extensions -> Apps Script. Replace the code with this file. Set SECRET to a long random string.
 * 3. Deploy -> New deployment -> type "Web app". Execute as: Me. Who has access: Anyone.
 * 4. Copy the web app URL into .env as LEAD_SHEET_WEBHOOK_URL, and the same SECRET as LEAD_SHEET_SECRET.
 * 5. Submit a test form on the site; a row appears within a few seconds.
 *
 * The first row of the sheet is the header. New fields are appended as new columns automatically.
 */
var SECRET = 'change-me-to-a-long-random-string';
var SHEET_NAME = 'Leads';

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    if (SECRET && body.secret !== SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'forbidden' })).setMimeType(ContentService.MimeType.JSON);
    }
    var lead = body.lead || {};
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);

    var lastCol = sheet.getLastColumn();
    var headers = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    if (!headers.length) {
      headers = ['receivedAt', 'type', 'id', 'name', 'phone', 'email', 'department_name', 'department', 'doctor_name', 'appointment_date', 'message', 'query', 'source', 'page', 'stored'];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    }
    // Append columns for any new field
    Object.keys(lead).forEach(function (k) {
      if (headers.indexOf(k) === -1) {
        headers.push(k);
        sheet.getRange(1, headers.length).setValue(k).setFontWeight('bold');
      }
    });
    var row = headers.map(function (h) { return lead[h] !== undefined ? lead[h] : ''; });
    sheet.appendRow(row);
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}

// Open the web app URL in a browser to check the deployment is alive
function doGet() {
  return ContentService.createTextOutput('Neotia Bhagirathi lead webhook is running.');
}
