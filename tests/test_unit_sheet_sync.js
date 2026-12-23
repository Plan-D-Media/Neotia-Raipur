/*
 * Partial lead capture (Dec 2026), Checkpoint C: the unit sheet sync, crm/apps-script/unit-sync.gs.
 *
 * Runs the REAL script file (not a copy of its logic) inside a Node vm, against in-memory mocks of
 * SpreadsheetApp, LockService and Logger. It never touches Google, a network or a database.
 *
 * What this proves:
 *   1. New Lead IDs are still copied once, as 16 values, exactly as the live script did.
 *   2. A lead copied while partial is refreshed when the main sheet row is completed later,
 *      found by Lead ID even after the unit team has sorted their sheet.
 *   3. Only columns A-P are ever written. The unit team's columns (Q onwards) are never touched.
 *   4. A blank never erases, a hand correction is not undone, a deleted row is not added back.
 *   5. Leads that arrived complete, and leads older than the 30-day link, are never rewritten.
 *   6. With the URL placeholder left in, it stops and writes nothing.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sheetChannel = require('../crm/channels/sheet');
const leadStore = require('../crm/pipeline/lead-store');

const SCRIPT = path.join(__dirname, '..', 'crm', 'apps-script', 'unit-sync.gs');
const MAIN_URL = 'https://docs.google.com/spreadsheets/d/TEST-MAIN-SHEET/edit';

let passed = 0, failures = 0;
function check(name, ok, detail) {
    if (ok) { passed++; console.log('  ok   ' + name); }
    else { failures++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); }
}

// ---- an in-memory sheet: rows of string cells, every write recorded -------------------------
function makeSheet(name, rows) {
    const s = {
        name, hidden: false, cells: rows.map(r => r.slice()), writes: [],
        getName: () => name,
        getLastRow: () => {
            for (let r = s.cells.length; r > 0; r--) {
                if ((s.cells[r - 1] || []).some(v => v !== '' && v !== undefined && v !== null)) return r;
            }
            return 0;
        },
        hideSheet: () => { s.hidden = true; },
        getRange: (row, col, nRows = 1, nCols = 1) => {
            const read = () => {
                const out = [];
                for (let r = 0; r < nRows; r++) {
                    const line = [];
                    for (let c = 0; c < nCols; c++) {
                        const v = (s.cells[row - 1 + r] || [])[col - 1 + c];
                        line.push(v === undefined || v === null ? '' : v);
                    }
                    out.push(line);
                }
                return out;
            };
            const write = values => {
                if (values.length !== nRows || values.some(v => v.length !== nCols)) {
                    throw new Error(`range ${row},${col} ${nRows}x${nCols} given the wrong shape`);
                }
                values.forEach((line, r) => line.forEach((v, c) => {
                    const R = row - 1 + r, C = col - 1 + c;
                    while (s.cells.length <= R) s.cells.push([]);
                    s.cells[R][C] = v;
                    s.writes.push({ row: R + 1, col: C + 1, value: v });
                }));
            };
            return {
                getValues: read,
                getDisplayValues: () => read().map(l => l.map(v => String(v))),
                setValues: write,
                setValue: v => write([[v]])
            };
        }
    };
    return s;
}
function makeSpreadsheet(sheets) {
    const ss = {
        sheets,
        getSheetByName: n => sheets.find(s => s.name === n) || null,
        insertSheet: n => { const s = makeSheet(n, []); sheets.push(s); return s; }
    };
    return ss;
}

// ---- load the real script into a sandbox ----------------------------------------------------
function loadScript({ main, unit, lockFree = true, keepPlaceholder = false }) {
    let src = fs.readFileSync(SCRIPT, 'utf8');
    if (!keepPlaceholder) {
        src = src.replace(/^const SOURCE_SHEET_URL = .*$/m, `const SOURCE_SHEET_URL = '${MAIN_URL}';`);
    }
    const opened = [];
    const logs = [];
    const sandbox = {
        SpreadsheetApp: {
            getActive: () => unit,
            openByUrl: url => { opened.push(url); return main; }
        },
        LockService: { getScriptLock: () => ({ tryLock: () => lockFree, releaseLock: () => {} }) },
        Logger: { log: m => logs.push(String(m)) },
        Date, JSON, Set, Math, String, Number, Object, Array, Error
    };
    vm.createContext(sandbox);
    const api = vm.runInContext(src + `
;({ syncNewLeads, PARTIAL_STATUS, COPY_COLUMNS, STATUS_COLUMN, REFRESH_DAYS, HEADER_ROWS, LEAD_ID_COLUMN })`,
        sandbox, { filename: 'unit-sync.gs' });
    return { api, opened, logs };
}

// ---- fixtures ---------------------------------------------------------------------------------
const PARTIAL = sheetChannel.PARTIAL_STATUS;
function idFor(daysAgo, n) {
    const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    return `NBR-${ymd}-${String(n).padStart(4, '0')}`;
}
/** A main-sheet row, A-V (22 cells): website A-P, staff Q-V. */
function mainRow(id, over = {}) {
    const row = {
        A: '23 Dec 2026, 09:14 PM', B: id, C: 'Normal', D: 'Asha Verma', E: '+91 98765 43210', F: '',
        G: '', H: '', I: 'Booking form – /gynaecology', J: '', K: '', L: '/gynaecology', M: 'Google search',
        N: 'Mobile', O: PARTIAL, P: '',
        Q: 'main staff Q', R: 'main staff R', S: '', T: '', U: '', V: '', ...over
    };
    return 'ABCDEFGHIJKLMNOPQRSTUV'.split('').map(k => row[k]);
}
const HEADER1 = ['Neotia leads'];
const HEADER2 = 'ABCDEFGHIJKLMNOPQRSTUV'.split('').map(k => 'Col ' + k);
const UNIT_STAFF = ['Called by Ravi', 'Call Category X', 'Final: Open', 'note 1'];  // Q, R, S, T

function freshWorld(mainRows) {
    const main = makeSpreadsheet([makeSheet('Sheet1', [HEADER1, HEADER2, ...mainRows])]);
    const unit = makeSpreadsheet([makeSheet('Sheet1', [['Unit sheet'], HEADER2.slice(0, 20)])]);
    return { main, unit, mainTab: main.sheets[0], unitTab: unit.sheets[0] };
}
const findRow = (tab, id) => tab.cells.findIndex((r, i) => i >= 2 && r && r[1] === id) + 1;
const cell = (tab, id, col) => tab.cells[findRow(tab, id) - 1][col - 1];
const colOf = letter => letter.charCodeAt(0) - 64;

(async () => {
    console.log('Unit sheet sync (crm/apps-script/unit-sync.gs), mock-based\n');

    // ---- 0. constants agree with the website -------------------------------------------------
    {
        const w = freshWorld([]);
        const { api } = loadScript(w);
        check('the partial marker is exactly the one the website writes into column O',
            api.PARTIAL_STATUS === sheetChannel.PARTIAL_STATUS, api.PARTIAL_STATUS);
        check('it copies 16 columns, the same A-P block the website owns',
            api.COPY_COLUMNS === 16 && sheetChannel.WEBSITE_COLUMNS === 16);
        check('column O is the Status column of the website block',
            sheetChannel.SHEET_HEADERS[api.STATUS_COLUMN - 1] === 'Status');
        check('a copied partial is watched for longer than its completion link lives',
            api.REFRESH_DAYS > leadStore.TOKEN_DAYS, `${api.REFRESH_DAYS} vs ${leadStore.TOKEN_DAYS}`);
        check('the live layout is unchanged: 2 header rows, Lead ID in column B',
            api.HEADER_ROWS === 2 && api.LEAD_ID_COLUMN === 2);
        const text = fs.readFileSync(SCRIPT, 'utf8');
        check('the repository copy holds no real sheet URL',
            !/docs\.google\.com\/spreadsheets\/d\//.test(text));
    }

    // ---- 1. the placeholder stops it ---------------------------------------------------------
    {
        const w = freshWorld([mainRow(idFor(0, 1))]);
        const { api, opened } = loadScript({ ...w, keepPlaceholder: true });
        let threw = '';
        try { api.syncNewLeads(); } catch (e) { threw = e.message; }
        check('with the URL placeholder left in, it stops with a clear error',
            /SOURCE_SHEET_URL/.test(threw), threw);
        check('... and opens nothing and writes nothing',
            opened.length === 0 && w.unitTab.writes.length === 0);
    }

    // ---- 2. new leads: copied once, as before ------------------------------------------------
    const P = idFor(0, 7);        // will be partial, completed later
    const C = idFor(0, 8);        // arrived complete
    const OLD = idFor(40, 3);     // partial, but older than the link
    const w = freshWorld([
        mainRow(OLD),
        mainRow(P),
        mainRow(C, { F: 'Gynaecology', H: 'Dr. Geeta Agrawal', O: 'New', P: '28 Dec 2026' })
    ]);
    let run = loadScript(w);
    run.api.syncNewLeads();
    const unit = w.unitTab;
    const log = w.unit.getSheetByName('SyncLog');
    check('first run copies each new Lead ID once', [OLD, P, C].every(id => findRow(unit, id) > 0)
        && unit.getLastRow() === 5, `last row ${unit.getLastRow()}`);
    check('new rows are written below the two header rows, 16 values each',
        unit.cells.slice(2, 5).every(r => r.length === 16));
    check('the main sheet staff columns are not copied', unit.cells.slice(2).every(r => r[16] === undefined));
    check('the SyncLog tab is created hidden, as before', !!log && log.hidden);
    check('the log lists the copied Lead IDs in column A, as before',
        [OLD, P, C].every(id => log.cells.some(r => r[0] === id)));
    const logP = log.cells.find(r => r[0] === P);
    const logC = log.cells.find(r => r[0] === C);
    check('a lead copied while partial keeps a record of what was copied (log column B)',
        !!logP && JSON.parse(logP[1])[1] === P);
    check('a lead that arrived complete keeps no record, so it is never revisited',
        !!logC && logC[1] === '');
    check('nothing is written past column 16 in the unit sheet', unit.writes.every(x => x.col <= 16));
    check('nothing is written past column B in the log', log.writes.every(x => x.col <= 2));

    // the unit team works: their own columns, and they sort the sheet
    for (const id of [OLD, P, C]) {
        const r = findRow(unit, id) - 1;
        unit.cells[r][16] = UNIT_STAFF[0] + ' ' + id; unit.cells[r][17] = UNIT_STAFF[1];
        unit.cells[r][18] = UNIT_STAFF[2]; unit.cells[r][19] = UNIT_STAFF[3];
    }
    unit.cells = [unit.cells[0], unit.cells[1], unit.cells[4], unit.cells[2], unit.cells[3]];   // shuffled
    const staffBefore = JSON.stringify(unit.cells.map(r => (r || []).slice(16)));

    // ---- 3. nothing changed: nothing written --------------------------------------------------
    unit.writes = []; log.writes = [];
    run = loadScript(w); run.api.syncNewLeads();
    check('a run with nothing new and nothing changed writes nothing at all',
        unit.writes.length === 0 && log.writes.length === 0,
        JSON.stringify(unit.writes.concat(log.writes)).slice(0, 200));

    // ---- 4. the partial lead is completed in the main sheet ----------------------------------
    const mainP = w.mainTab.cells.findIndex(r => r[1] === P);
    Object.assign(w.mainTab.cells[mainP], {
        2: 'High',                 // C Priority
        5: 'Gynaecology',          // F Concern
        7: 'Dr. Veronica Yuel',    // H Preferred Doctor
        14: 'New',                 // O Status
        15: '24 Dec 2026'          // P Preferred Booking Date
    });
    w.mainTab.cells[mainP][16] = 'main staff Q changed';   // a main-sheet staff column: never copied
    // and the same day a complete lead's main row is edited by the main sheet's staff
    const mainC = w.mainTab.cells.findIndex(r => r[1] === C);
    w.mainTab.cells[mainC][14] = 'Contacted';
    // and the old partial is "completed" too (it cannot be, after 30 days, but prove the window)
    const mainOld = w.mainTab.cells.findIndex(r => r[1] === OLD);
    w.mainTab.cells[mainOld][5] = 'Late value';

    const rowBefore = findRow(unit, P);
    unit.writes = []; log.writes = [];
    run = loadScript(w); run.api.syncNewLeads();

    check('the completed lead is updated in its existing row (found by Lead ID after sorting)',
        findRow(unit, P) === rowBefore && cell(unit, P, colOf('F')) === 'Gynaecology'
        && cell(unit, P, colOf('H')) === 'Dr. Veronica Yuel' && cell(unit, P, colOf('P')) === '24 Dec 2026'
        && cell(unit, P, colOf('O')) === 'New' && cell(unit, P, colOf('C')) === 'High');
    check('no second row is added for it', unit.cells.filter(r => r && r[1] === P).length === 1
        && unit.getLastRow() === 5);
    const written = unit.writes.map(x => x.col).sort((a, b) => a - b);
    check('exactly the five changed cells are written, nothing else in the row',
        JSON.stringify(written) === JSON.stringify([3, 6, 8, 15, 16]) && unit.writes.every(x => x.row === rowBefore),
        JSON.stringify(unit.writes));
    check("the unit team's columns (Q onwards) are byte-identical on every row",
        JSON.stringify(unit.cells.map(r => (r || []).slice(16))) === staffBefore);
    check('the main sheet staff columns never reach the unit sheet',
        !unit.cells.some(r => r && r.includes('main staff Q changed')));
    check('a lead that arrived complete is not rewritten when its main row changes later',
        cell(unit, C, colOf('O')) === 'New');
    check('a partial older than the 30-day link is left alone',
        cell(unit, OLD, colOf('F')) === '');
    check('the record of what was copied is updated with the completed row',
        JSON.parse(log.cells.find(r => r[0] === P)[1])[14] === 'New');
    check('one line goes to the execution log', run.logs.some(l => /1 copied partial lead\(s\) refreshed/.test(l)),
        run.logs.join(' | '));

    // ---- 5. next run: settled, nothing written ------------------------------------------------
    unit.writes = []; log.writes = [];
    run = loadScript(w); run.api.syncNewLeads();
    check('after the refresh, the next run writes nothing', unit.writes.length === 0 && log.writes.length === 0);

    // ---- 6. a blank never erases; a hand correction is not undone ------------------------------
    w.mainTab.cells[mainP][7] = '';                          // H blanked in the main sheet
    unit.cells[findRow(unit, P) - 1][3] = 'Asha Verma (corrected)';   // the unit team fixed D by hand
    w.mainTab.cells[mainP][15] = '26 Dec 2026';              // and P really changes
    unit.writes = [];
    run = loadScript(w); run.api.syncNewLeads();
    check('a blank in the main sheet never erases the value in the unit sheet',
        cell(unit, P, colOf('H')) === 'Dr. Veronica Yuel');
    check('a value the unit team corrected by hand is not overwritten when the main sheet did not change it',
        cell(unit, P, colOf('D')) === 'Asha Verma (corrected)');
    check('a real change still comes through', cell(unit, P, colOf('P')) === '26 Dec 2026'
        && unit.writes.length === 1 && unit.writes[0].col === 16, JSON.stringify(unit.writes));

    // ---- 7. a row the unit team deleted is not added back --------------------------------------
    unit.cells.splice(findRow(unit, P) - 1, 1);
    w.mainTab.cells[mainP][6] = '2 weeks';
    unit.writes = []; log.writes = [];
    run = loadScript(w); run.api.syncNewLeads();
    check('a lead whose row the unit team deleted is not added back or written anywhere',
        findRow(unit, P) === 0 && unit.writes.length === 0);

    // ---- 8. a partial copied by the OLD script (no record kept) --------------------------------
    {
        const L = idFor(1, 11), LC = idFor(1, 12);
        const w2 = freshWorld([mainRow(L), mainRow(LC, { O: 'New', F: 'Paediatrics' })]);
        // the old script copied both and logged only the ids
        const unitTab = w2.unitTab;
        unitTab.cells.push(mainRow(L).slice(0, 16), mainRow(LC, { O: 'New', F: 'Paediatrics' }).slice(0, 16));
        unitTab.cells[2][16] = 'unit staff'; unitTab.cells[3][16] = 'unit staff';
        w2.unit.sheets.push(makeSheet('SyncLog', [[L], [LC]]));
        // both are then changed in the main sheet
        w2.mainTab.cells[2][5] = 'IVF'; w2.mainTab.cells[2][14] = 'New';
        w2.mainTab.cells[3][7] = 'Dr. Anuj Gautam';
        const r2 = loadScript(w2); r2.api.syncNewLeads();
        check('a partial copied before this change is refreshed when it is completed',
            unitTab.cells[2][5] === 'IVF' && unitTab.cells[2][14] === 'New');
        check('a complete lead copied before this change is left as the old script left it',
            unitTab.cells[3][7] === '');
        check('their unit-team cells are untouched', unitTab.cells[2][16] === 'unit staff' && unitTab.cells[3][16] === 'unit staff');
        check('no row is appended for either', unitTab.getLastRow() === 4);
        const lg = w2.unit.getSheetByName('SyncLog');
        check('the refreshed one now has a record, the other still has none',
            !!lg.cells[0][1] && !lg.cells[1][1]);
    }

    // ---- 9. a busy lock: the run is skipped ----------------------------------------------------
    {
        const w3 = freshWorld([mainRow(idFor(0, 21))]);
        const r3 = loadScript({ ...w3, lockFree: false }); r3.api.syncNewLeads();
        check('while a previous run holds the lock, nothing is read or written',
            r3.opened.length === 0 && w3.unitTab.writes.length === 0);
    }

    console.log(`\nUNIT SHEET SYNC: ${passed} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
