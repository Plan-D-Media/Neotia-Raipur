// Server under test: npm start serves on 3000; set PORT to test another instance
const BASE = 'http://localhost:' + (process.env.PORT || 3000);

const urls = [
  BASE + '/',
  BASE + '/find-a-doctor',
  BASE + '/doctor/dr-veronica-yuel',
  BASE + '/specialities',
  BASE + '/gynaecology',
  BASE + '/paediatrics-and-neonatology',
  BASE + '/maternity-and-obstetrics',
  BASE + '/ivf-and-reproductive-medicine',
  BASE + '/book-an-appointment',
  BASE + '/blog',
  BASE + '/blog-details/vaccination-hospital-for-kids',
  BASE + '/experience',
  BASE + '/contact',
  BASE + '/faq',
  BASE + '/privacy-and-policies',
  BASE + '/disclaimer',
  BASE + '/admin/login'
];

async function run() {
  console.log('--- TESTING PUBLIC PAGES ---');
  let passed = 0;
  for (const u of urls) {
    try {
      const res = await fetch(u);
      const text = await res.text();
      console.log(`[${res.status}] ${u} (${text.length} bytes)`);
      if (res.status === 200) passed++;
    } catch (err) {
      console.error(`[FAIL] ${u}: ${err.message}`);
    }
  }

  console.log('\n--- TESTING API ENDPOINTS ---');
  // 1. Suggestions
  try {
    const resSug = await fetch(BASE + '/form-sub/search_suggestions.php?keyword=veronica');
    const dataSug = await resSug.json();
    console.log('[API search_suggestions]', dataSug.Doctors.length > 0 ? 'PASS' : 'FAIL', dataSug);
  } catch (err) {
    console.error('[API search_suggestions error]', err.message);
  }

  // 2. Get doctors
  try {
    const resDoc = await fetch(BASE + '/form-sub/get_doctors.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'department_id=24##Paediatrics & Neonatology'
    });
    const htmlDoc = await resDoc.text();
    console.log('[API get_doctors]', htmlDoc.includes('Dr. Anuj Gautam') ? 'PASS' : 'FAIL', htmlDoc.substring(0, 100));
  } catch (err) {
    console.error('[API get_doctors error]', err.message);
  }

  // 3. Enquiry submit. Round 8: this runs against a server this suite starts itself (test database,
  // no Apps Script, NBR_TEST_MODE=true), never against the shared server on :3000. Posting a lead to
  // the developer's own server used to reach the client's live Google Sheet whenever the database was
  // down, because that server is started from .env. See tests/test_delivery_isolation.js.
  {
    const { startServer, migrateAndWipeTestDb, backupJsonDb, restoreJsonDb } = require('./helpers/test-harness');
    const { createClient } = require('./helpers/form-client');
    let server = null;
    try {
      await migrateAndWipeTestDb();
      backupJsonDb();
      server = startServer({ port: 3131 });
      await server.ready;
      const client = createClient(server.base);
      await client.visit('/contact');
      const enq = await client.post('/form-sub/enquiry_submit.php', {
        name: 'TEST Route Parent', phone: '9000000012', department: 'General Paediatrics',
        message: 'Checking facilities', nbr_key: client.key('routes'), nbr_tts: '5000'
      });
      const ok = enq.json && enq.json.rettype === 'success';
      console.log('[API enquiry_submit]', ok ? 'PASS' : 'FAIL', enq.json);
      if (!ok) process.exitCode = 1;
    } catch (err) {
      console.error('[API enquiry_submit error]', err.message);
      process.exitCode = 1;
    } finally {
      if (server) await server.stop();
      restoreJsonDb();
    }
  }

  console.log(`\nTests Completed: ${passed}/${urls.length} pages returned 200 OK.`);

  // 4. Round 4: four speciality pages, 301s from every old slug (also /find-a-doctor/ and /book-an-appointment/), hidden sub-speciality without a target 404
  console.log('\n--- TESTING SPECIALITIES ---');
  let failures = passed === urls.length ? 0 : 1;
  const visible = ['paediatrics-and-neonatology', 'gynaecology', 'maternity-and-obstetrics', 'ivf-and-reproductive-medicine'];
  for (const slug of visible) {
    const res = await fetch(`${BASE}/${slug}`);
    if (res.status !== 200) { failures++; console.log(`[FAIL ${res.status}] /${slug}`); }
  }
  console.log(`Visible specialities: ${visible.length} checked`);
  const renamed = {
    'obstetrics-gynaecology': '/gynaecology', 'womens-health': '/gynaecology', 'obstetrics-and-gynaecology': '/gynaecology',
    'maternity-birthing': '/maternity-and-obstetrics', 'foetal-medicine': '/maternity-and-obstetrics', 'lactation-support': '/maternity-and-obstetrics', 'foetal-medicine-and-maternal-care': '/maternity-and-obstetrics',
    'fertility-ivf': '/ivf-and-reproductive-medicine', 'fertility-and-reproductive-medicine': '/ivf-and-reproductive-medicine',
    'paediatrics': '/paediatrics-and-neonatology', 'neonatal-intensive-care': '/paediatrics-and-neonatology', 'paediatric-intensive-care': '/paediatrics-and-neonatology', 'paediatric-surgery': '/paediatrics-and-neonatology', 'vaccination': '/paediatrics-and-neonatology',
    'paediatric-medicine': '/paediatrics-and-neonatology', 'vaccination-and-preventive-care': '/paediatrics-and-neonatology', 'paediatric-cardiac-science': '/paediatrics-and-neonatology', 'paediatric-gastroenterology': '/paediatrics-and-neonatology',
    'paediatric-neurology': '/paediatrics-and-neonatology', 'paediatric-orthopaedics': '/paediatrics-and-neonatology', 'paediatric-nephrology': '/paediatrics-and-neonatology', 'paediatric-urology': '/paediatrics-and-neonatology',
    'paediatric-endocrinology': '/paediatrics-and-neonatology', 'paediatric-ent': '/paediatrics-and-neonatology', 'paediatric-dentistry': '/paediatrics-and-neonatology',
    'diagnostics': '/specialities', 'emergency': '/specialities', 'ct-mri-scan': '/specialities', 'specialised-services': '/specialities',
    // Round 5: the two Round-4 slugs renamed (no chains: every old slug lands on the current URL in one hop)
    'paediatric': '/paediatrics-and-neonatology', 'maternity-and-obstetric': '/maternity-and-obstetrics'
  };
  for (const [from, to] of Object.entries(renamed)) {
    const variants = [[`/${from}`, to], [`/find-a-doctor/${from}`, to === '/specialities' ? '/find-a-doctor' : '/find-a-doctor' + to], [`/book-an-appointment/${from}`, to === '/specialities' ? '/book-an-appointment' : '/book-an-appointment' + to]];
    for (const [path, want] of variants) {
      const res = await fetch(BASE + path, { redirect: 'manual' });
      const ok = res.status === 301 && res.headers.get('location') === want && !renamed[(want.match(/\/([a-z0-9-]+)$/) || [])[1]];
      if (!ok) { failures++; console.log(`[FAIL] ${path} -> ${res.status} ${res.headers.get('location')} (wanted 301 ${want})`); }
    }
  }
  console.log(`Redirects: ${Object.keys(renamed).length} old slugs x 3 URL shapes checked`);
  for (const url of [`${BASE}/cardiac-cath-lab`, `${BASE}/find-a-doctor/cardiac-cath-lab`]) {
    const res = await fetch(url);
    if (res.status !== 404) { failures++; console.log(`[FAIL ${res.status}] ${url} should be 404`); }
  }
  // an unknown doctor slug 404s; every archived (pre-Raipur) doctor URL 301s straight to /find-a-doctor (Round 7)
  const unknownDoc = await fetch(`${BASE}/doctor/dr-does-not-exist`);
  if (unknownDoc.status !== 404) { failures++; console.log(`[FAIL ${unknownDoc.status}] /doctor/dr-does-not-exist should be 404`); }
  const path = require('path');
  const fs = require('fs');
  let archived = [];
  try { archived = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doctors-archive.json'), 'utf8')); } catch (e) { /* no archive yet */ }
  let archiveFails = 0;
  for (const d of archived) {
    const res = await fetch(`${BASE}/doctor/${d.slug}`, { redirect: 'manual' });
    if (!(res.status === 301 && res.headers.get('location') === '/find-a-doctor')) {
      archiveFails++; console.log(`[FAIL] /doctor/${d.slug} -> ${res.status} ${res.headers.get('location')} (wanted 301 /find-a-doctor)`);
    }
  }
  failures += archiveFails;
  console.log(`Archived doctor redirects: ${archived.length} old /doctor/ URLs checked, ${archiveFails} failure(s)`);
  console.log(failures ? `SPECIALITY TESTS: ${failures} failure(s)` : 'SPECIALITY TESTS PASSED');
  if (failures) process.exitCode = 1;
}

run();
