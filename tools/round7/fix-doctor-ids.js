// Round 7: normalise doctors[].id back to integers.
// The admin edit handler spreads req.params.id (a string) into the record, so any
// doctor saved through /admin/doctors/:id/edit gets a string id. Run with the
// server stopped: node tools/round7/fix-doctor-ids.js
const fs = require('fs');
const path = require('path');

for (const file of ['database.json', 'database.seed.json']) {
    const p = path.join(__dirname, '..', '..', 'data', file);
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    let changed = 0;
    for (const d of data.doctors || []) {
        if (typeof d.id === 'string' && /^\d+$/.test(d.id)) { d.id = Number(d.id); changed++; }
    }
    if (changed) fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
    console.log(`${file}: ${changed} id(s) normalised`);
}
