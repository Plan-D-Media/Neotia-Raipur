/*
 * Round 3 (3d): prove the doctor page lost no text. Renders the pre-Round-2 template
 * (git HEAD:views/doctor-detail.ejs) with today's data and the current partials, takes every visible text segment
 * of its doctor content (banner, Doctor Overview sections, Quick Appointment, other specialists) and checks each one
 * is on the live page. Appends the result to reports/content-restore-check.md.
 *
 *   node tools/round3/check_doctor_restore.js [base_url]   (server running; default http://localhost:3000)
 *
 * Allowed differences (round 1 / brief): the OPD schedule table and time slots, the emergency button, and the
 * booking buttons replaced by the booking form ("Book Consultation Now", "Request Call Back") are listed, not counted.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ejs = require('ejs');

const ROOT = path.join(__dirname, '..', '..');
const BASE = process.argv[2] || 'http://localhost:3000';
const SLUGS = ['dr-bikramjit-das', 'dr-nitin-vyas', 'dr-chandrani-pal'];
const db = require(path.join(ROOT, 'backend', 'database'));

const headView = execSync('git show HEAD:views/doctor-detail.ejs', { cwd: ROOT }).toString('utf8');

function contactInfo(site = {}) {
    const clean = v => (v == null ? '' : String(v)).trim();
    const appointment = clean(site.appointmentNumber);
    return { emergency: (site.emergencyNumbers || []).map(clean).filter(Boolean), appointment, appointmentDisplay: clean(site.appointmentNumberDisplay) || appointment, opd: clean(site.opdEnquiriesNumber), diagnostics: clean(site.diagnosticsNumber), whatsapp: clean(site.whatsappNumber).replace(/[^0-9]/g, ''), email: clean(site.email), social: [] };
}
const norm = t => String(t).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
function segments(html) {
    // visible text segments of the doctor content: headings, paragraphs, list items, spans in the banner
    const body = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const start = body.indexOf('id="doctor-banner"');
    const end = body.indexOf('<footer');
    const region = body.slice(start === -1 ? 0 : start, end === -1 ? body.length : end);
    return [...region.matchAll(/<(h[1-6]|p|li|span|td|th|strong|small)[^>]*>([\s\S]*?)<\/\1>/gi)]
        .map(m => norm(m[2].replace(/<[^>]+>/g, ' ')))
        .filter(t => t.length > 2);
}
// OPD schedule table cells (round 1 removed the table), the emergency / booking buttons, and the OPD phone phrase that
// round 1 made conditional on a number being set (none is set yet)
const ALLOWED = [/^opd consultation schedule/, /^opd type$/, /^days$/, /^timings$/, /^action$/, /^regular opd$/, /^evening clinic$/, /^monday/, /^emergency contact$/, /^book appointment$/, /^book consultation now$/, /^request call back$/, /^view profile$/, /^opd direct line$/, /timings are subject to/, /appointment required/, /mon - sat/, /\d\s*(am|pm)/, /or call our opd desk directly\.$/];

(async () => {
    const lines = ['', '## Doctor pages (Round 3, 3d)', '', 'Pre-Round-2 template (`git HEAD:views/doctor-detail.ejs`) rendered with today\'s data, every text segment of the doctor content compared with the live page. Allowed differences: the OPD schedule table and time slots (round 1), the emergency / booking buttons replaced by the booking form and the sticky action bar.', ''];
    let total = 0;
    for (const slug of SLUGS) {
        const doctor = db.getDoctorBySlug(slug);
        const related = db.getDoctors({ speciality: doctor.speciality }).filter(d => d.slug !== slug).slice(0, 4);
        const site = db.getSiteInfo();
        const locals = { doctor, relatedDoctors: related, siteInfo: site, contact: contactInfo(site), tel: n => String(n || '').replace(/[^0-9+]/g, ''), departments: db.getDepartments().filter(d => d.status !== 'draft'), doctors: db.getDoctors(), currentLang: 'en', supportedLangs: [], currentPath: '/doctor/' + slug, previewMode: false, siteUrl: '', recaptchaSiteKey: '', robots: '', origin: '', ld: o => JSON.stringify(o), webpFor: () => '' };
        let oldHtml;
        try { oldHtml = ejs.render(headView, locals, { filename: path.join(ROOT, 'frontend', 'views', 'doctor-detail.ejs') }); }
        catch (e) { console.error('old template render failed', slug, e.message); process.exitCode = 1; continue; }
        const newHtml = await (await fetch(BASE + '/doctor/' + slug)).text();
        const newText = norm(newHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' '));
        const segs = [...new Set(segments(oldHtml))];
        // A segment shown as chips (comma-separated skills) counts as found when every phrase appears, in order
        const asChips = seg => { const parts = seg.split(/,(?![^(]*\))/).map(x => x.trim()).filter(Boolean); if (parts.length < 3) return false; let pos = 0; for (const part of parts) { const i = newText.indexOf(part, pos); if (i === -1) return false; pos = i + part.length; } return true; };
        const chipped = segs.filter(s => !newText.includes(s) && asChips(s));
        const missing = segs.filter(s => !newText.includes(s) && !asChips(s));
        const allowed = missing.filter(m => ALLOWED.some(re => re.test(m)));
        const real = missing.filter(m => !ALLOWED.some(re => re.test(m)));
        total += real.length;
        lines.push(`### /doctor/${slug}`, '', `- Original segments: ${segs.length}`, `- Found on the new page: ${segs.length - missing.length}${chipped.length ? ' (' + chipped.length + ' shown as chips, every phrase present in order)' : ''}`, `- Allowed differences (listed, not counted): ${allowed.length}${allowed.length ? ' – ' + allowed.map(a => '"' + a + '"').join(', ') : ''}`, `- Missing: ${real.length}`);
        real.forEach(m => lines.push('  - MISSING: ' + m));
        lines.push('');
        console.log(`${slug}: segments=${segs.length} allowed=${allowed.length} missing=${real.length}`);
    }
    lines.push(`Result: ${total ? total + ' doctor-page segment(s) missing' : 'no doctor-page text is missing on the three template pages'}`);
    fs.appendFileSync(path.join(ROOT, 'reports', 'content-restore-check.md'), lines.join('\n') + '\n', 'utf8');
    console.log('TOTAL MISSING:', total);
    process.exitCode = total ? 1 : 0;
})();
