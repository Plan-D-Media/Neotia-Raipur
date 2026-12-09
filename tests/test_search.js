// Intent-based search (Part H): lib/search.js directly plus the live endpoints.
// Run with the server on localhost:3000 (PORT=3001 for another instance): npm run test:search
const path = require('path');
const { search } = require(path.join(__dirname, '..', 'backend', 'lib', 'search'));
const db = require(path.join(__dirname, '..', 'backend', 'database'));
const BASE = 'http://localhost:' + (process.env.PORT || 3000);

const departments = db.getDepartments().filter(d => d.status !== 'draft');
const doctors = db.getDoctors();
const { mapDoctorDepartments } = require(path.join(__dirname, '..', 'backend', 'lib', 'search'));
const dd = mapDoctorDepartments(departments, doctors, name => db.getDoctors({ speciality: name }));
let failures = 0, passed = 0;

function check(label, ok, detail) {
    if (ok) passed++; else failures++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${ok ? '' : ' -> ' + detail}`);
}
function top(q) { return search(q, departments, doctors); }
function firstSpec(q) { const r = top(q); return r.specialities[0] ? r.specialities[0].slug : null; }
function hasSpec(q, slug, n = 3) { return top(q).specialities.slice(0, n).some(s => s.slug === slug); }
function firstDoctor(q) { const r = top(q); return r.doctors[0] ? r.doctors[0].slug : null; }

// 1. Typos (fuzzy) -> the right page, with "Did you mean"
const typos = [
    ['gynacology', 'gynaecology'], ['gynecology', 'gynaecology'], ['pediatrition', 'paediatrics-and-neonatology'],
    ['pediatrics', 'paediatrics-and-neonatology'], ['vacination', 'paediatrics-and-neonatology'], ['vaccinaton', 'paediatrics-and-neonatology'], ['fertlity', 'ivf-and-reproductive-medicine'],
    ['neonatolgy', 'paediatrics-and-neonatology'],  ['lactaton', 'maternity-and-obstetrics']
];
typos.forEach(([q, slug]) => check(`typo "${q}" -> ${slug}`, firstSpec(q) === slug, 'got ' + firstSpec(q)));
// Strong fuzzy hits are listed directly; weaker ones come back as "Did you mean" (first clickable row). Either way the page is reachable.
const reach = (q, slug) => { const r = top(q); return (r.didYouMeanUrl === '/' + slug) || (r.specialities[0] && r.specialities[0].slug === slug); };
check('typo "gynacology" reaches the page (result or Did you mean)', reach('gynacology', 'gynaecology'), JSON.stringify(top('gynacology').mode));
check('typo "pediatrition" reaches the page (result or Did you mean)', reach('pediatrition', 'paediatrics-and-neonatology'), JSON.stringify(top('pediatrition').mode));
check('half-typed "obeste" suggests Maternity and Obstetrics', reach('obeste', 'maternity-and-obstetrics'), JSON.stringify(top('obeste').all.slice(0, 2)));
check('"aubstetrics": Maternity and Obstetrics first (typed query already strong, no reading needed)', firstSpec('aubstetrics') === 'maternity-and-obstetrics' && top('aubstetrics').mode === 'results', JSON.stringify(top('aubstetrics').all.slice(0, 2)));
check('"gaynekoloji": Gynaecology first, with the gynaecolog… reading applied or offered', firstSpec('gaynekoloji') === 'gynaecology' && ((top('gaynekoloji').corrected && /gynaecolog/.test(top('gaynekoloji').corrected.to)) || top('gaynekoloji').spellings.some(s => /gynaecolog/.test(s.text)) || top('gaynekoloji').mode === 'results'), JSON.stringify([top('gaynekoloji').corrected, top('gaynekoloji').spellings]));
check('"gayneko" (ambiguous): not replaced, "gynaecology" offered as a reading', !top('gayneko').corrected && top('gayneko').spellings.some(s => /gynaecolog/.test(s.text)), JSON.stringify(top('gayneko').spellings));
const gk = search('gayneko', { departments, doctors, campaigns: [], doctorDepartments: dd, version: 'ts' }, { recall: true, expand: true });
check('"gayneko" (recall): Gynaecology listed', gk.specialities.some(s => s.slug === 'gynaecology'), JSON.stringify(gk.specialities.map(s => s.slug)));
check('"gayneko" (recall): the O&G doctors listed under the speciality', gk.doctors.filter(d => (d.via === 'department' || d.via === 'speciality') && d.viaTitle === 'Gynaecology').length >= 3, gk.doctors.filter(d => d.via !== 'name' && d.via !== 'alias').length);
check('"veronika" finds Dr. Veronica Yuel (spelling variant)', firstDoctor('veronika') === 'dr-veronica-yuel', firstDoctor('veronika'));
check('"agarwal" finds the Agrawal and Agarwal doctors (variant group)', ['dr-geeta-agrawal', 'dr-aanchal-agrawal', 'dr-nikita-agarwal'].every(s => top('agarwal').doctors.some(d => d.slug === s)), JSON.stringify(top('agarwal').doctors.map(d => d.slug)));
// Round 22: Dr. Ritu S Haripriya and Dr. Parul Koumarya are not on the client's final list and
// are hidden (status "draft"). The searches that used to find them now assert the opposite: a
// hidden doctor must not be reachable by name, surname or designation. The same name tests still
// run, against a doctor who is on the list.
check('surname "yuel" finds Dr. Veronica Yuel', firstDoctor('yuel') === 'dr-veronica-yuel', firstDoctor('yuel'));
check('a hidden doctor is not reachable by surname ("haripriya")', firstDoctor('haripriya') !== 'dr-ritu-s-haripriya', firstDoctor('haripriya'));
check('"gautam anuj" finds Dr. Anuj Gautam', firstDoctor('gautam anuj') === 'dr-anuj-gautam', firstDoctor('gautam anuj'));
check('"lactashun" reaches Lactation Support', reach('lactashun', 'maternity-and-obstetrics'), JSON.stringify(top('lactashun').corrected));
check('nonsense "pizza" returns nothing', top('pizza').mode === 'none' && !top('pizza').all.length, JSON.stringify(top('pizza').all.slice(0, 2)));
check('main page "contact" is found', (top('contact').pages[0] || {}).url === '/contact', JSON.stringify(top('contact').pages[0]));

// 2. British / American spellings
check('"fetal medicine" -> foetal-medicine', firstSpec('fetal medicine') === 'maternity-and-obstetrics', firstSpec('fetal medicine'));
check('"immunization" -> vaccination', firstSpec('immunization') === 'paediatrics-and-neonatology', firstSpec('immunization'));
check('"gynecologist" -> obstetrics-gynaecology', hasSpec('gynecologist', 'gynaecology', 2), firstSpec('gynecologist'));

// 3. Synonyms (English)
const syn = [
    ['child doctor', 'paediatrics-and-neonatology'], ['kids doctor', 'paediatrics-and-neonatology'], ['baby doctor', 'paediatrics-and-neonatology'], ['newborn ICU', 'paediatrics-and-neonatology'],
    ['NICU', 'paediatrics-and-neonatology'], ['PICU', 'paediatrics-and-neonatology'], ['pregnancy', 'maternity-and-obstetrics'],
    ['normal delivery', 'maternity-and-obstetrics'], ['C-section', 'maternity-and-obstetrics'], ['caesarean', 'maternity-and-obstetrics'],
    ['infertility', 'ivf-and-reproductive-medicine'], ['IVF', 'ivf-and-reproductive-medicine'], ['test tube baby', 'ivf-and-reproductive-medicine'], ['ultrasound', 'maternity-and-obstetrics'],
    ['USG', 'gynaecology'], ['sonography', 'maternity-and-obstetrics'],
    ['vaccine', 'paediatrics-and-neonatology'], ['tika', 'paediatrics-and-neonatology'], ['breastfeeding', 'maternity-and-obstetrics'], ['lactation', 'maternity-and-obstetrics'],
    ['PCOS', 'gynaecology'], ['pap smear', 'gynaecology'], ['cancer screening', 'gynaecology']
];
syn.forEach(([q, slug]) => check(`synonym "${q}" -> ${slug}`, hasSpec(q, slug), 'top: ' + top(q).specialities.slice(0, 3).map(s => s.slug).join(', ')));

// 4. Hindi
const hindi = [['बच्चों का डॉक्टर', 'paediatrics-and-neonatology'], ['गर्भावस्था', 'maternity-and-obstetrics'], ['टीकाकरण', 'paediatrics-and-neonatology'], ['नवजात', 'paediatrics-and-neonatology'], ['स्तनपान', 'maternity-and-obstetrics']];
hindi.forEach(([q, slug]) => check(`hindi "${q}" -> ${slug}`, hasSpec(q, slug), 'top: ' + top(q).specialities.slice(0, 3).map(s => s.slug).join(', ')));

// 5. Word order and case / accents
check('word order "gynaecology obstetrics"', ['gynaecology', 'maternity-and-obstetrics'].includes(firstSpec('gynaecology obstetrics')), firstSpec('gynaecology obstetrics'));
check('word order "agarwal nikita" -> doctor', firstDoctor('agarwal nikita') === 'dr-nikita-agarwal', firstDoctor('agarwal nikita'));
check('a hidden doctor is not reachable in either word order ("koumarya parul")', firstDoctor('koumarya parul') !== 'dr-parul-koumarya', firstDoctor('koumarya parul'));
check('case "NEONATAL intensive CARE"', firstSpec('NEONATAL intensive CARE') === 'paediatrics-and-neonatology', firstSpec('NEONATAL intensive CARE'));
check('diagnostics / emergency terms lead to the Contact page', (top('blood test').pages[0] || {}).url === '/contact' && (top('ambulance').pages[0] || {}).url === '/contact', JSON.stringify([top('blood test').pages[0], top('ambulance').pages[0]]));
check('accents "Gynäcology"', firstSpec('Gynäcology') === 'gynaecology', firstSpec('Gynäcology'));

// 6. Doctors: name, partial name, speciality words
check('doctor by surname "Gautam"', firstDoctor('Gautam') === 'dr-anuj-gautam', firstDoctor('Gautam'));
check('a hidden doctor is not reachable by surname ("Koumarya")', firstDoctor('Koumarya') !== 'dr-parul-koumarya', firstDoctor('Koumarya'));
check('doctor by first name "veronica"', firstDoctor('veronica') === 'dr-veronica-yuel', firstDoctor('veronica'));
check('doctor by first name "geeta"', firstDoctor('geeta') === 'dr-geeta-agrawal', firstDoctor('geeta'));
check('doctor by first name "anuj"', firstDoctor('anuj') === 'dr-anuj-gautam', firstDoctor('anuj'));
check('doctor by first name "nikita"', firstDoctor('nikita') === 'dr-nikita-agarwal', firstDoctor('nikita'));
check('doctor by first name "aanchal"', firstDoctor('aanchal') === 'dr-aanchal-agrawal', firstDoctor('aanchal'));
check('a hidden doctor is not reachable by first name ("parul")', firstDoctor('parul') !== 'dr-parul-koumarya', firstDoctor('parul'));
check('doctor by typo "veroncia"', firstDoctor('veroncia') === 'dr-veronica-yuel', firstDoctor('veroncia'));
check('a hidden doctor is not reachable by designation ("radiologist", the only one)', firstDoctor('radiologist') !== 'dr-parul-koumarya', firstDoctor('radiologist'));
check('doctor by speciality "neonatology"', top('neonatology').doctors.length > 0, '0 doctors');
check('"neonatologist" reaches the Paediatrics page', firstSpec('neonatologist') === 'paediatrics-and-neonatology', firstSpec('neonatologist'));
// Round 7: the archived roster is gone from search
check('archived doctor "chandrani" finds no doctor', top('chandrani').doctors.length === 0, JSON.stringify(top('chandrani').doctors.map(d => d.slug)));
check('archived doctor "bikramjit das" finds no doctor', top('bikramjit das').doctors.length === 0, JSON.stringify(top('bikramjit das').doctors.map(d => d.slug)));

// 7. Child-related fallback and ranking rules
check('"kids heart" falls back to Paediatrics', top('kids heart').fallback && top('kids heart').fallback.slug === 'paediatrics-and-neonatology', JSON.stringify(top('kids heart').fallback));
check('"paediatric dental" (hidden) falls back to Paediatrics', firstSpec('paediatric dental') === 'paediatrics-and-neonatology', firstSpec('paediatric dental'));
check('exact name ranks before synonyms', top('Gynaecology').specialities[0].via === 'name' && top('Gynaecology').specialities[0].slug === 'gynaecology', top('Gynaecology').specialities[0].via);
check('nonsense returns nothing', top('xqzvtrp').specialities.length === 0 && top('xqzvtrp').doctors.length === 0, 'got results');
check('empty query returns nothing', top('').specialities.length === 0, 'got results');

// 8. Hidden specialities never appear
const hiddenSlugs = db.getDepartments().filter(d => d.status === 'draft').map(d => d.slug);
const allHits = ['cardiac', 'neurology', 'dentistry', 'ENT', 'orthopaedics', 'nephrology', 'urology', 'endocrinology', 'gastro'].flatMap(q => top(q).specialities.map(s => s.slug));
check('hidden specialities never appear', !allHits.some(s => hiddenSlugs.includes(s)), allHits.filter(s => hiddenSlugs.includes(s)).join(', '));

// 9. Live endpoints
(async () => {
    try {
        const res = await fetch(BASE + '/form-sub/search_suggestions.php?keyword=gynacology');
        const data = await res.json();
        check('endpoint suggestions for "gynacology"', res.status === 200 && data.Departments.some(d => d.hrefurl === '/gynaecology') && Array.isArray(data.groups) && data.groups[0].type === 'speciality', JSON.stringify(data).slice(0, 200));
        const ob = await (await fetch(BASE + '/form-sub/search_suggestions.php?keyword=obeste')).json();
        check('endpoint "obeste": Maternity and Obstetrics as result or Did you mean, never empty', (ob.didYouMeanUrl === '/maternity-and-obstetrics') || ob.groups.some(g => g.items.some(i => i.url === '/maternity-and-obstetrics')), JSON.stringify(ob).slice(0, 200));
        const page = await fetch(BASE + '/search?q=gynacology');
        const html = await page.text();
        check('/search?q=gynacology renders Gynaecology', page.status === 200 && html.includes('/gynaecology'), 'status ' + page.status);
        const corr = await (await fetch(BASE + '/search?q=aubstetrics')).text();
        check('/search?q=aubstetrics lists Maternity and Obstetrics', corr.includes('/maternity-and-obstetrics') && corr.includes('“aubstetrics”'), 'missing');
        const gkPage = await (await fetch(BASE + '/search?q=gayneko')).text();
        check('/search?q=gayneko: heading with the typed query, Gynaecology, its doctors, "Doctors in"', gkPage.includes('“gayneko”') && gkPage.includes('/gynaecology') && gkPage.includes('dr-veronica-yuel') && gkPage.includes('Doctors in'), 'missing parts');
        const none = await fetch(BASE + '/search?q=xqzvtrp');
        const noneHtml = await none.text();
        check('/search no-results help', none.status === 200 && noneHtml.includes('No results found'), 'status ' + none.status);
        const hi = await fetch(BASE + '/search?q=' + encodeURIComponent('टीकाकरण'));
        const hiHtml = await hi.text();
        check('/search Hindi query', hi.status === 200 && hiHtml.includes('/paediatrics-and-neonatology'), 'status ' + hi.status);
    } catch (e) {
        check('live endpoints reachable', false, e.message);
    }
    console.log(`\nSEARCH TESTS: ${passed} passed, ${failures} failed`);
    if (failures) process.exitCode = 1;
})();
