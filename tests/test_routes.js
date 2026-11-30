// Server under test: npm start serves on 3000; set PORT to test another instance
const BASE = 'http://localhost:' + (process.env.PORT || 3000);

const urls = [
  BASE + '/',
  BASE + '/find-a-doctor',
  BASE + '/doctor/dr-aritra-mukherji',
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
    const resSug = await fetch(BASE + '/form-sub/search_suggestions.php?keyword=aritra');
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
    console.log('[API get_doctors]', htmlDoc.includes('Dr. Aritra Mukherji') ? 'PASS' : 'FAIL', htmlDoc.substring(0, 100));
  } catch (err) {
    console.error('[API get_doctors error]', err.message);
  }

  // 3. Callback submit
  try {
    const resEnq = await fetch(BASE + '/form-sub/enquiry_submit.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'name=Test+Parent&phone=9876543210&department=General+Paediatrics&message=Checking+facilities'
    });
    const dataEnq = await resEnq.json();
    console.log('[API enquiry_submit]', dataEnq.rettype === 'success' ? 'PASS' : 'FAIL', dataEnq);
  } catch (err) {
    console.error('[API enquiry_submit error]', err.message);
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
  // hidden doctors never reach the public site
  const hiddenDoc = await fetch(`${BASE}/doctor/dr-sayandeep-jana`);
  if (hiddenDoc.status !== 404) { failures++; console.log(`[FAIL ${hiddenDoc.status}] /doctor/dr-sayandeep-jana (hidden) should be 404`); }
  console.log(failures ? `SPECIALITY TESTS: ${failures} failure(s)` : 'SPECIALITY TESTS PASSED');
  if (failures) process.exitCode = 1;
}

run();
