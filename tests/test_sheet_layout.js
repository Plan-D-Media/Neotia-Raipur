/*
 * Round 8: the Google Sheet layout — 22 columns (Dec 2026: "Preferred Booking Date" added at P),
 * and the plain-English Referrer label.
 *
 *     npm run test:sheet
 *
 * Three things have to agree, or rows land in the wrong columns:
 *   crm/channels/sheet.js (what the website sends)
 *   crm/apps-script/lead-hub.gs (what the sheet expects)
 *   tests/helpers/mock-apps-script.js (what the tests check against)
 *
 * Each holds its own literal copy of the header row on purpose, so changing one and not the
 * others fails here instead of in production. This suite also pins the column positions the
 * dropdowns and colours are applied to — Status O, Preferred Booking Date P, Called? Q,
 * Outcome R, Reminders T-V, Priority C — and checks that setupSheet() clears the old rules before
 * applying the new ones.
 *
 * No database and no server: this runs in a second.
 */
const fs = require('fs');
const path = require('path');
const sheet = require('../crm/channels/sheet');
const referrerLabel = require('../crm/channels/referrer-label');
const mock = require('./helpers/mock-apps-script');

const GS_FILE = path.join(__dirname, '..', 'crm', 'apps-script', 'lead-hub.gs');

const EXPECTED = [
    'Timestamp (IST)', 'Lead ID', 'Priority', 'Name', 'Phone', 'Concern', 'Duration',
    'Preferred Doctor', 'Form Location', 'GCLID', 'FBCLID', 'Landing Page', 'Referrer',
    'Device', 'Status', 'Preferred Booking Date',
    'Called?', 'Outcome', 'Notes', 'Reminder 1', 'Reminder 2', 'Reminder 3'
];
const REMOVED = ['Source', 'Medium', 'Campaign', 'Term / Ad', 'Content'];
const WEBSITE_COLUMNS = 16;

let pass = 0;
const failures = [];
const check = (name, ok, detail = '') => {
    if (ok) pass++; else failures.push(`${name}${detail ? ' — ' + detail : ''}`);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  (' + detail + ')'}`);
};
const letter = i => String.fromCharCode(65 + i); // 0 -> A

/** The HEADERS / WEBSITE_COLUMNS literals out of the .gs file. */
function gsConstants() {
    const src = fs.readFileSync(GS_FILE, 'utf8');
    const block = src.match(/var HEADERS = \[([\s\S]*?)\];/);
    const headers = block
        ? block[1].split(',').map(s => s.trim()).filter(Boolean)
            .map(s => s.replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1'))
        : null;
    const wc = src.match(/var WEBSITE_COLUMNS = (\d+);/);
    return { headers, websiteColumns: wc ? Number(wc[1]) : null, src };
}

// ---- 1. the three copies of the header row agree -------------------------------------------
const gs = gsConstants();
check('the sheet has exactly 22 columns', EXPECTED.length === 22, String(EXPECTED.length));
check('crm/channels/sheet.js SHEET_HEADERS matches the agreed layout',
    JSON.stringify(sheet.SHEET_HEADERS) === JSON.stringify(EXPECTED), JSON.stringify(sheet.SHEET_HEADERS));
check('crm/apps-script/lead-hub.gs HEADERS matches the agreed layout',
    JSON.stringify(gs.headers) === JSON.stringify(EXPECTED), JSON.stringify(gs.headers));
check('tests/helpers/mock-apps-script.js HEADERS matches the agreed layout',
    JSON.stringify(mock.HEADERS) === JSON.stringify(EXPECTED), JSON.stringify(mock.HEADERS));
check('the website writes the first 16 columns, everywhere',
    sheet.WEBSITE_COLUMNS === WEBSITE_COLUMNS && gs.websiteColumns === WEBSITE_COLUMNS && mock.WEBSITE_COLUMNS === WEBSITE_COLUMNS,
    `sheet.js=${sheet.WEBSITE_COLUMNS} gs=${gs.websiteColumns} mock=${mock.WEBSITE_COLUMNS}`);

// ---- 2. the five removed columns are gone ---------------------------------------------------
for (const col of REMOVED) {
    check(`"${col}" is no longer a sheet column`, !EXPECTED.includes(col) && !gs.headers.includes(col));
}

// ---- 3. the column positions the script formats --------------------------------------------
for (const [name, want] of [['Priority', 'C'], ['Status', 'O'], ['Preferred Booking Date', 'P'],
    ['Called?', 'Q'], ['Outcome', 'R'], ['Notes', 'S'],
    ['Reminder 1', 'T'], ['Reminder 2', 'U'], ['Reminder 3', 'V']]) {
    const got = letter(EXPECTED.indexOf(name));
    check(`${name} is column ${want}`, got === want, got);
}

// ---- 4. setupSheet clears the old rules before applying the new ones -------------------------
const setup = gs.src.slice(gs.src.indexOf('function setupSheet'));
const clearedVal = setup.indexOf('clearDataValidations');
const clearedFmt = setup.indexOf('setConditionalFormatRules([])');
const firstDropdown = setup.indexOf('setDropdown(');
const firstDateRule = setup.indexOf('requireDate');
check('setupSheet clears all data validation on the leads tab', clearedVal !== -1);
check('setupSheet clears all conditional formatting on the leads tab', clearedFmt !== -1);
check('it clears BEFORE applying the dropdowns',
    clearedVal !== -1 && firstDropdown !== -1 && clearedVal < firstDropdown);
check('it clears BEFORE applying the date validation',
    clearedVal !== -1 && firstDateRule !== -1 && clearedVal < firstDateRule);
check('it clears BEFORE applying the priority colours',
    clearedFmt !== -1 && clearedFmt < setup.indexOf('newConditionalFormatRule'));

// ---- 5. LEAD_EMAIL_TO is split and trimmed ---------------------------------------------------
check('the script has a recipientList() helper', /function recipientList\(/.test(gs.src));
check('LEAD_EMAIL_TO goes through it', /recipientList\('LEAD_EMAIL_TO'\)/.test(gs.src));
check('ALERT_EMAIL_TO goes through it too', /recipientList\('ALERT_EMAIL_TO'\)/.test(gs.src));
check('recipientList trims each address', /\.map\(function \(s\) \{ return s\.trim\(\); \}\)/.test(gs.src));

// ---- 6. buildRow sends exactly the website's columns ----------------------------------------
const lead = {
    created_at: new Date('2026-12-04T09:15:00Z'), lead_id: 'NBR-20261204-0042', priority: 'High',
    name: 'TEST Sheet Patient', phone_e164: '+919000000013', concern: 'Pregnancy care', duration: '2 weeks',
    preferred_doctor: 'Any Doctor', form_location: 'Booking band – /maternity-and-obstetrics',
    source: 'google', medium: 'organic', campaign: 'brand', utm_term: 'maternity raipur',
    utm_content: 'ad-1', gclid: '', fbclid: '', landing_page: '/maternity-and-obstetrics',
    referrer: 'https://www.google.com/', device: 'mobile'
};
const row = sheet.buildRow(lead);
const keys = Object.keys(row);
check('buildRow sends the 16 website columns, in order',
    JSON.stringify(keys) === JSON.stringify(EXPECTED.slice(0, WEBSITE_COLUMNS)), JSON.stringify(keys));
check('buildRow sends none of the removed columns', REMOVED.every(c => !(c in row)));
check('buildRow sends no staff column', EXPECTED.slice(WEBSITE_COLUMNS).every(c => !(c in row)));
check('Preferred Doctor is a human label', row['Preferred Doctor'] === 'No preference', row['Preferred Doctor']);
check('Status is New', row['Status'] === 'New');
check('Device is capitalised', row['Device'] === 'Mobile', row['Device']);
check('Phone is formatted', row['Phone'] === '+91 90000 00013', row['Phone']);
check('Referrer is a label, not the raw URL', row['Referrer'] === 'Google – organic', row['Referrer']);
check('Preferred Booking Date is blank when the lead has no date',
    row['Preferred Booking Date'] === '', JSON.stringify(row['Preferred Booking Date']));
check('buildRow formats the preferred date ("22 Dec 2026")',
    sheet.buildRow({ ...lead, appointment_date: '2026-12-22' })['Preferred Booking Date'] === '22 Dec 2026');

// ---- 6b. bookingDate: the form's string, the pg Date (local midnight) and blanks -----------------
for (const [label, input, want] of [
    ["'2026-12-22' (the form's string)", '2026-12-22', '22 Dec 2026'],
    ['new Date(2026, 11, 22) (pg date, local midnight)', new Date(2026, 11, 22), '22 Dec 2026'],
    ["'2026-12-05' keeps a two-digit day", '2026-12-05', '05 Dec 2026'],
    ['new Date(2026, 0, 5)', new Date(2026, 0, 5), '05 Jan 2026'],
    ['null', null, ''],
    ["''", '', ''],
    ['undefined', undefined, ''],
    ['an invalid Date', new Date('nope'), ''],
    ['a string that is not a date', 'tomorrow', '']
]) {
    const got = sheet.bookingDate(input);
    check(`bookingDate(${label}) gives ${JSON.stringify(want)}`, got === want, JSON.stringify(got));
}

// ---- 7. the Referrer labels ------------------------------------------------------------------
const cases = [
    ['Google – organic', { source: 'google', medium: 'organic', referrer: 'https://www.google.com/' }],
    ['Google Ads', { source: 'google', medium: 'cpc', gclid: 'Cj0KCQ' }],
    ['Google Ads', { source: 'google', medium: 'cpc' }],
    ['Google Ads', { source: 'google', medium: 'ppc' }],
    ['Bing – organic', { source: 'bing', medium: 'organic', referrer: 'https://www.bing.com/' }],
    ['Facebook / Instagram Ads', { source: 'facebook', medium: 'paid_social', fbclid: 'IwAR' }],
    ['Facebook / Instagram Ads', { source: 'instagram', medium: 'paid_social' }],
    ['Facebook / Instagram', { source: 'facebook', medium: 'referral', referrer: 'https://m.facebook.com/' }],
    ['Facebook / Instagram', { source: 'instagram', medium: 'social' }],
    ['ChatGPT', { source: 'chatgpt', medium: 'ai_referral', referrer: 'https://chatgpt.com/' }],
    ['Perplexity', { source: 'perplexity', medium: 'ai_referral', referrer: 'https://www.perplexity.ai/' }],
    ['Gemini', { source: 'gemini', medium: 'ai_referral', referrer: 'https://gemini.google.com/' }],
    ['Direct', { source: 'direct', medium: 'none' }],
    // anything else: the referring site's domain, without www.
    ['practo.com', { source: 'practo.com', medium: 'referral', referrer: 'https://www.practo.com/clinic/x' }],
    ['duckduckgo.com', { source: 'duckduckgo', medium: 'organic', referrer: 'https://duckduckgo.com/' }],
    ['', {}]
];
for (const [want, input] of cases) {
    const got = referrerLabel.labelFor(input);
    check(`Referrer: ${JSON.stringify(input).slice(0, 72)} -> "${want}"`, got === want, `got "${got}"`);
}
check('a paid click id wins over the organic rule',
    referrerLabel.labelFor({ source: 'google', medium: 'organic', gclid: 'abc' }) === 'Google Ads');
check('the rules come from a config file', fs.existsSync(referrerLabel.CONFIG_FILE));

console.log(`\nSHEET LAYOUT: ${pass}/${pass + failures.length} passed`);
if (failures.length) {
    failures.forEach(f => console.log('  FAILED: ' + f));
    process.exitCode = 1;
}
