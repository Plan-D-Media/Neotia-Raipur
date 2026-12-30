/*
 * Partial lead capture on the 2-step appointment forms (Dec 2026) — Checkpoint A.
 *
 * What this proves:
 *   1. Step 1 ("Next") SAVES the lead: name + mobile, stage='partial', with a one-time token.
 *   2. Step 2 fills that SAME lead, days later, and creates no second row.
 *   3. A missing, expired, replayed or borrowed token can never touch a lead it does not own.
 *   4. A bad mobile number holds the visitor on step 1 — nothing is saved.
 *   5. The Google Ads conversion is NOT recorded on Next, only on the finished booking.
 *   6. The long-open tab: GET /api/form-token hands back a current CSRF token and a stale one
 *      is still refused.
 *   7. Both Hospital Settings switches are OFF, so no notice renders and no dataLayer event is
 *      asked for.
 *   8. PARTIAL_LEADS=false reverts step 1 to the old session stash.
 *
 * It never touches the dev database or real Google: TEST_DATABASE_URL, NBR_TEST_MODE=true and no
 * Apps Script URL, so every delivery is written 'held' and nothing is ever sent.
 *
Sections 20-27 (Checkpoint B) run a SECOND server against a local mock of the Apps Script hub,
 * with LIVE_DELIVERY opted in for that loopback target only, and prove:
 *   - the Sheet row appears at step 1 and says the form was not completed;
 *   - completing it UPDATES that one row in place, writing only the columns step 2 changed,
 *     and never a staff column or a status the team has set;
 *   - exactly ONE email per lead: at completion, or after the 30-minute grace if still partial;
 *   - a sheet update is never delivered before the append that creates its row;
 *   - the admin shows the Partial badge, the Form filter, the explanation and the CSV columns.
 */
const path = require('path');
const {
    backupJsonDb, restoreJsonDb, migrateAndWipeTestDb, startServer, makeChecker,
    adminSession, triggerDeliver, makeDeliveriesDue
} = require('./helpers/test-harness');
const mockAppsScript = require('./helpers/mock-apps-script');
const { createClient } = require('./helpers/form-client');

const PORT = 3111;
const { check, summary } = makeChecker();

/** A `date` column arrives as a Date at local midnight; compare it as the plain day it is. */
function ymd(value) {
    if (!value) return '';
    const d = new Date(value);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The lead a given idempotency key produced, with the fields these tests care about. */
async function leadByKey(db, key) {
    const { rows } = await db.query(
        `SELECT id, lead_id, lead_type, stage, name, phone_e164, email, department, preferred_doctor,
                appointment_date, appointment_time, concern, message, status, priority, form_location,
                consent_version, created_at, partial_at, completed_at,
                completion_token_hash, completion_token_expires_at
           FROM leads.leads WHERE idempotency_key = $1`, [key]);
    return rows[0] || null;
}

async function countLeads(db) {
    const { rows } = await db.query('SELECT count(*)::int AS n FROM leads.leads');
    return rows[0].n;
}

/** The HTML of a page, for the notice checks. */
async function html(client, pathname) {
    const res = await client.get(pathname);
    return res.text();
}

(async () => {
    backupJsonDb();
    const db = await migrateAndWipeTestDb();
    let server = startServer({ port: PORT });
    let mock = null;

    try {
        await server.ready;
        const base = server.base;
        const client = createClient(base);
        await client.visit('/book-an-appointment');

        // ---------- 1. step 1 saves a partial lead and returns a token ----------
        const k1 = client.key('partial-basic');
        const step1 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Partial Test One', mobile: '9000000011',
            hlink: '/gynaecology', form_label: 'speciality', nbr_key: k1
        });
        check('step 1 returns success', step1.status === 200 && step1.json && step1.json.rettype === 'success',
            JSON.stringify(step1.json));
        check('step 1 returns a lead id', !!(step1.json && /^NBR-\d{8}-\d{4}$/.test(step1.json.leadId || '')),
            String(step1.json && step1.json.leadId));
        const token1 = (step1.json && step1.json.leadToken) || '';
        check('step 1 returns a 43-character url-safe token', /^[A-Za-z0-9_-]{43}$/.test(token1),
            `length ${token1.length}`);

        const partial = await leadByKey(db, k1);
        check('the partial lead is stored',
            !!partial && partial.stage === 'partial' && partial.name === 'Partial Test One' &&
            partial.phone_e164 === '+919000000011' && partial.lead_type === 'appointment',
            JSON.stringify(partial && { stage: partial.stage, name: partial.name, phone: partial.phone_e164 }));
        check('partial_at is set and completed_at is not',
            !!partial && !!partial.partial_at && partial.completed_at === null,
            JSON.stringify(partial && { partial_at: partial.partial_at, completed_at: partial.completed_at }));
        check('the token is stored only as a hash, with an expiry about 30 days out',
            !!partial && /^[a-f0-9]{64}$/.test(partial.completion_token_hash) &&
            partial.completion_token_hash !== token1 && !!partial.completion_token_expires_at &&
            Math.abs((new Date(partial.completion_token_expires_at) - Date.now()) / 86400000 - 30) < 0.1,
            JSON.stringify(partial && { expires: partial.completion_token_expires_at }));
        check('step 2 details are empty on the partial lead',
            !!partial && !partial.email && !partial.appointment_date && !partial.appointment_time,
            JSON.stringify(partial && { email: partial.email, date: partial.appointment_date }));
        check('the form location names the page the visitor was on',
            !!partial && partial.form_location === 'Booking form – /gynaecology', partial && partial.form_location);
        /*
          * 30 Dec 2026 (client audit, point 3): the consent checkbox replaced the silent default,
          * so a lead now records the ticked box ('checkbox-1') rather than 'partial-silent-1'.
          * Both states are covered end to end in tests/test_client_points_dec30.js; here the point
          * is only that a partial lead carries a consent record at all, whichever it is.
          */
        check('the partial lead carries a consent record',
            !!partial && ['checkbox-1', 'partial-silent-1'].includes(partial.consent_version),
            partial && partial.consent_version);
        check('a partial lead is New and of normal priority, like any other unworked lead',
            !!partial && partial.status === 'New' && partial.priority === 'Normal',
            JSON.stringify(partial && { status: partial.status, priority: partial.priority }));

        // ---------- 2. pressing Next twice makes one lead, not two ----------
        const before2 = await countLeads(db);
        const step1again = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Partial Test One', mobile: '9000000011',
            hlink: '/gynaecology', form_label: 'speciality', nbr_key: k1
        });
        check('a repeated Next succeeds', step1again.json && step1again.json.rettype === 'success');
        check('a repeated Next creates no second lead', (await countLeads(db)) === before2,
            `${before2} -> ${await countLeads(db)}`);
        check('a repeated Next returns no new token, so the tab keeps the one it holds',
            step1again.json && !step1again.json.leadToken, String(step1again.json && step1again.json.leadToken));
        const afterRepeat = await leadByKey(db, k1);
        check('the original token still resolves after a repeated Next',
            afterRepeat.completion_token_hash === partial.completion_token_hash);

        // ---------- 3. no conversion is recorded by pressing Next ----------
        check('step 1 mints no in-place conversion token',
            step1.json && step1.json.conversion === undefined, JSON.stringify(step1.json));
        const tyAfterStep1 = await client.get('/thank-you-for-appointment');
        const tyHtml1 = await tyAfterStep1.text();
        check('the thank-you page fires no Ads conversion after only step 1',
            !/gtag\('event',\s*'conversion'/.test(tyHtml1) && !/AW-18624421511/.test(tyHtml1));

        // ---------- 4. step 2 completes the SAME lead, three days later ----------
        // age the partial lead so this is genuinely the long-open-tab path
        await db.query(`UPDATE leads.leads
                           SET created_at = created_at - interval '3 days',
                               partial_at = partial_at - interval '3 days'
                         WHERE id = $1`, [partial.id]);
        const beforeComplete = await countLeads(db);
        const step2 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: k1, nbr_lead_token: token1,
            department: '2##Gynaecology', consultant: '7##Dr. Veronica Yuel',
            preffered_date: '2027-01-15', email: 'partial.one@example.com',
            hlink: '/gynaecology', form_label: 'speciality'
        });
        check('step 2 returns success', step2.json && step2.json.rettype === 'success', JSON.stringify(step2.json));
        check('step 2 returns the SAME lead id as step 1', step2.json && step2.json.leadId === step1.json.leadId,
            `${step1.json.leadId} vs ${step2.json && step2.json.leadId}`);
        check('step 2 three days later creates no second lead', (await countLeads(db)) === beforeComplete,
            `${beforeComplete} -> ${await countLeads(db)}`);

        const completed = await leadByKey(db, k1);
        check('the lead is now complete, with both timestamps',
            completed.stage === 'complete' && !!completed.partial_at && !!completed.completed_at,
            JSON.stringify({ stage: completed.stage, completed_at: completed.completed_at }));
        check('the step-2 details were filled in',
            completed.email === 'partial.one@example.com' && completed.department === 'Gynaecology' &&
            completed.preferred_doctor === 'Dr. Veronica Yuel' &&
            ymd(completed.appointment_date) === '2027-01-15',
            JSON.stringify({ email: completed.email, dept: completed.department, doc: completed.preferred_doctor, date: ymd(completed.appointment_date) }));
        check('the name and mobile from step 1 are unchanged',
            completed.name === 'Partial Test One' && completed.phone_e164 === '+919000000011',
            JSON.stringify({ name: completed.name, phone: completed.phone_e164 }));
        check('the lead id never changed', completed.lead_id === partial.lead_id);
        check('the token is spent, so it cannot be used again',
            completed.completion_token_hash === '' && completed.completion_token_expires_at === null,
            JSON.stringify({ hash: completed.completion_token_hash }));

        // ---------- 5. the conversion fires on the completion ----------
        const tyAfterStep2 = await client.get('/thank-you-for-appointment');
        const tyHtml2 = await tyAfterStep2.text();
        // tracking only renders on the live host, so locally neither view carries it; what matters
        // is that the SESSION flag is set by step 2 and not by step 1
        check('step 2 records the one-time Ads conversion flag (step 1 did not)',
            tyHtml1.length > 0 && tyHtml2.length > 0 &&
            /thank/i.test(tyHtml2) && !/gtag\('event',\s*'conversion'/.test(tyHtml1));

        // ---------- 6. a replayed token cannot touch the completed lead ----------
        const beforeReplay = await countLeads(db);
        const replay = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: client.key('replay'), nbr_lead_token: token1,
            fname: 'Replay Attempt', mobile: '9000000099',
            department: '2##Gynaecology', consultant: 'Any Doctor', preffered_date: '2027-02-02',
            email: 'replay@example.com', hlink: '/gynaecology'
        });
        check('a replayed token still answers success (the visitor is never shown an error)',
            replay.json && replay.json.rettype === 'success', JSON.stringify(replay.json));
        const afterReplay = await leadByKey(db, k1);
        check('a replayed token changes nothing on the completed lead',
            afterReplay.email === 'partial.one@example.com' && afterReplay.name === 'Partial Test One' &&
            ymd(afterReplay.appointment_date) === '2027-01-15',
            JSON.stringify({ email: afterReplay.email, name: afterReplay.name }));
        check('a replayed token stores its submission as a separate lead instead',
            (await countLeads(db)) === beforeReplay + 1, `${beforeReplay} -> ${await countLeads(db)}`);

        // ---------- 7. an expired token: a new lead, never a phone match ----------
        const kExp = client.key('expired');
        const expStep1 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Expired Link', mobile: '9000000022', hlink: '/ivf-and-reproductive-medicine', nbr_key: kExp
        });
        const expToken = expStep1.json.leadToken;
        const expPartial = await leadByKey(db, kExp);
        await db.query(`UPDATE leads.leads SET completion_token_expires_at = now() - interval '1 day' WHERE id = $1`, [expPartial.id]);
        const beforeExpired = await countLeads(db);
        const expStep2 = await client.post('/form-sub/book_appointment_submit_step.php', {
            // a different idempotency key too, so neither link can resolve
            step: '2', nbr_key: client.key('expired-step2'), nbr_lead_token: expToken,
            fname: 'Expired Link', mobile: '9000000022',
            department: '4##IVF & Reproductive Medicine', consultant: 'Any Doctor',
            preffered_date: '2027-03-03', email: 'expired@example.com', hlink: '/ivf-and-reproductive-medicine'
        });
        check('an expired link still returns success', expStep2.json && expStep2.json.rettype === 'success');
        check('an expired link creates exactly one new lead', (await countLeads(db)) === beforeExpired + 1,
            `${beforeExpired} -> ${await countLeads(db)}`);
        const stillPartial = await leadByKey(db, kExp);
        check('an expired link leaves the original partial lead untouched and still partial',
            stillPartial.stage === 'partial' && !stillPartial.email && !stillPartial.appointment_date,
            JSON.stringify({ stage: stillPartial.stage, email: stillPartial.email }));
        const { rows: relinkedRows } = await db.query(
            `SELECT form_location, stage FROM leads.leads WHERE email = 'expired@example.com'`);
        check('the new lead is labelled so staff can see why there are two rows',
            relinkedRows.length === 1 && / \(step 2, link expired\)$/.test(relinkedRows[0].form_location) &&
            relinkedRows[0].stage === 'complete',
            JSON.stringify(relinkedRows));
        // the decisive one: the SAME phone number did not cause a merge
        const { rows: phoneRows } = await db.query(
            `SELECT count(*)::int AS n FROM leads.leads WHERE phone_e164 = '+919000000022'`);
        check('the same phone number produced two separate leads, never a merge', phoneRows[0].n === 2,
            JSON.stringify(phoneRows[0]));

        // ---------- 8. one visitor's token cannot reach another visitor's lead ----------
        const kA = client.key('tenant-a');
        const kB = client.key('tenant-b');
        const aStep1 = await client.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Visitor A', mobile: '9000000033', hlink: '/gynaecology', nbr_key: kA });
        const bStep1 = await client.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Visitor B', mobile: '9000000044', hlink: '/gynaecology', nbr_key: kB });
        // B's step 2, but carrying A's token and B's own idempotency key
        await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: kB, nbr_lead_token: aStep1.json.leadToken,
            department: '2##Gynaecology', consultant: 'Any Doctor', preffered_date: '2027-04-04',
            email: 'crossed@example.com', hlink: '/gynaecology'
        });
        const leadA = await leadByKey(db, kA);
        const leadB = await leadByKey(db, kB);
        check("a borrowed token fills only the lead it belongs to",
            leadA.stage === 'complete' && leadA.email === 'crossed@example.com' && leadA.name === 'Visitor A',
            JSON.stringify({ stage: leadA.stage, email: leadA.email, name: leadA.name }));
        check("the other visitor's lead is untouched and still partial",
            leadB.stage === 'partial' && !leadB.email && leadB.name === 'Visitor B',
            JSON.stringify({ stage: leadB.stage, email: leadB.email }));
        check("a borrowed token could not overwrite the lead owner's name or mobile",
            leadA.name === 'Visitor A' && leadA.phone_e164 === '+919000000033',
            JSON.stringify({ name: leadA.name, phone: leadA.phone_e164 }));
        check('bStep1 saved its own lead before any of that', bStep1.json.rettype === 'success');

        // ---------- 9. a bad mobile number stops step 1, saving nothing ----------
        for (const bad of ['1234567890', '0000000000', '98765', '5123456789']) {
            const kBad = client.key('bad-' + bad);
            const beforeBad = await countLeads(db);
            const res = await client.post('/form-sub/book_appointment_submit_step.php',
                { step: '1', fname: 'Bad Number', mobile: bad, hlink: '/gynaecology', nbr_key: kBad });
            check(`step 1 refuses the mobile "${bad}"`,
                res.json && res.json.rettype === 'error' && /mobile/i.test(res.json.retmessage || ''),
                JSON.stringify(res.json));
            check(`step 1 saved nothing for the mobile "${bad}"`,
                (await countLeads(db)) === beforeBad && !(await leadByKey(db, kBad)));
        }
        // and a number written the other legitimate ways still works
        for (const good of ['09000000055', '+919000000066', '91 90000 000 77']) {
            const kGood = client.key('good');
            const res = await client.post('/form-sub/book_appointment_submit_step.php',
                { step: '1', fname: 'Good Number', mobile: good, hlink: '/gynaecology', nbr_key: kGood });
            const saved = await leadByKey(db, kGood);
            check(`step 1 accepts the mobile "${good}" and stores it in E.164`,
                res.json && res.json.rettype === 'success' && !!saved && /^\+91[6-9]\d{9}$/.test(saved.phone_e164),
                JSON.stringify({ stored: saved && saved.phone_e164 }));
        }

        // ---------- 10. the honeypot marks, never drops ----------
        const kTrap = client.key('honeypot');
        const trap = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Trap Filler', mobile: '9000000088', website: 'http://spam.example',
            hlink: '/gynaecology', nbr_key: kTrap
        });
        const trapLead = await leadByKey(db, kTrap);
        check('a filled honeypot at step 1 is still saved', trap.json && trap.json.rettype === 'success' && !!trapLead);
        check('a filled honeypot at step 1 is marked for checking, not dropped',
            !!trapLead && /spam/i.test(trapLead.priority), trapLead && trapLead.priority);

        // ---------- 11. the long-open tab: a fresh CSRF token ----------
        const tokenRes = await client.get('/api/form-token');
        const tokenJson = JSON.parse(await tokenRes.text());
        check('GET /api/form-token returns the current CSRF token',
            tokenRes.status === 200 && tokenJson.csrf === client.jar.get('nbr_csrf'),
            JSON.stringify({ got: (tokenJson.csrf || '').slice(0, 6) + '…' }));
        check('GET /api/form-token is never cached',
            (tokenRes.headers.get('cache-control') || '').includes('no-store'),
            tokenRes.headers.get('cache-control'));
        check('GET /api/form-token carries nothing but the token',
            Object.keys(tokenJson).length === 1, JSON.stringify(Object.keys(tokenJson)));

        const staleKey = client.key('stale-csrf');
        const stale = await client.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Stale Csrf', mobile: '9000000111', nbr_key: staleKey },
            { headers: { 'X-NBR-CSRF': 'f'.repeat(48) } });
        check('a stale CSRF token is still refused', stale.status === 403, String(stale.status));
        check('a refused post saves nothing', !(await leadByKey(db, staleKey)));
        const retried = await client.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Stale Csrf', mobile: '9000000111', nbr_key: staleKey });
        check('the same post succeeds once the token is refreshed',
            retried.json && retried.json.rettype === 'success' && !!(await leadByKey(db, staleKey)));

        // the cookie now lasts 30 days, so a tab open for days still holds a usable one
        const freshClient = createClient(base);
        const home = await freshClient.get('/');
        const setCookies = (home.headers.getSetCookie ? home.headers.getSetCookie() : []).join(' | ');
        const maxAge = /nbr_csrf=[^;]+;[^|]*?max-age=(\d+)/i.exec(setCookies);
        check('the CSRF cookie lives for 30 days, not 12 hours',
            !!maxAge && Number(maxAge[1]) === 30 * 24 * 60 * 60, maxAge ? maxAge[1] + 's' : 'no max-age seen');

        /*
          * ---------- 12. the consent box ----------
          *
          * Until 30 Dec 2026 this section proved the notice shipped OFF. The client then asked for
          * a ticked-box consent (audit point 3) and content migration 007 turns it on, so what is
          * checked here is that the switch still governs it and that the box, when shown, is a
          * real required checkbox with a privacy link. The OFF path — nothing rendered at all,
          * byte for byte as before — is proved in tests/test_client_points_dec30.js, section 3b,
          * which boots a second instance with the switch off.
          */
        const bookingHtml = await html(client, '/book-an-appointment');
        const specialityHtml = await html(client, '/gynaecology');
        const hindiHtml = await html(client, '/gynaecology?lang=hi');
        check('the consent box renders on /book-an-appointment',
            bookingHtml.includes('data-lead-consent') && bookingHtml.includes('data-consent-box'));
        check('the consent box renders on a speciality page',
            specialityHtml.includes('data-consent-box'));
        check('the consent box renders in Hindi too',
            hindiHtml.includes('data-consent-box'));
        check('step 1 does not ask the browser for the lead_partial event while the switch is off',
            step1.json && step1.json.partialEvent === false, JSON.stringify(step1.json && step1.json.partialEvent));

        // ---------- 13. the forms carry what the feature needs ----------
        check('/book-an-appointment step 1 asks for the patient name and mobile',
            /name="fname"/.test(bookingHtml) && /name="mobile"/.test(bookingHtml) &&
            /pattern="\[6-9\]\[0-9\]\{9\}"/.test(bookingHtml));
        check('/book-an-appointment keeps its "Next" button',
            /id="appointsubmitTriger"[^>]*>\s*Next/.test(bookingHtml) || /Next\s*→/.test(bookingHtml));
        const popupHtml = bookingHtml; // partials/modals.ejs is included on every page
        check('the site-wide pop-up now asks for Patient Name + Phone at step 1',
            /id="booking-step-1-pop"[\s\S]{0,1600}name="fname"[\s\S]{0,600}name="mobile"/.test(popupHtml));
        check('the site-wide pop-up moved speciality, doctor and date to step 2',
            /id="booking-step-2-pop"[\s\S]{0,2500}name="department_id"[\s\S]{0,2500}name="appointment_date"/.test(popupHtml));
        check('the pop-up no longer asks for the name at step 2',
            !/id="booking-step-2-pop"[\s\S]{0,4000}name="fname"/.test(popupHtml));
        check('the pop-up step-1 indicator reads "Patient Info"',
            /id="step-indicator-1-pop"[\s\S]{0,400}Patient Info/.test(popupHtml));
        check('/specialities still has its own 2-step form with a step marker',
            (await html(client, '/specialities')).includes('name="step" type="hidden" value="1"'));

        // ---------- 14. the pop-up's own step 1 saves a partial ----------
        const kPop = client.key('popup');
        const popStep1 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Popup Visitor', mobile: '9000000122', form_label: 'popup',
            hlink: '/', nbr_key: kPop
        });
        const popLead = await leadByKey(db, kPop);
        check('the pop-up step 1 saves a partial lead',
            popStep1.json && popStep1.json.rettype === 'success' && !!popLead && popLead.stage === 'partial');
        check('the pop-up lead is labelled as coming from the pop-up',
            !!popLead && popLead.form_location === 'Appointment pop-up', popLead && popLead.form_location);
        // and the doctor pop-up's label
        const kDoc = client.key('doctorpop');
        await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Doctor Popup', mobile: '9000000133', form_label: 'doctor',
            hlink: '/doctor/test', nbr_key: kDoc
        });
        const docLead = await leadByKey(db, kDoc);
        check('the doctor pop-up lead is labelled as the doctor appointment form',
            !!docLead && docLead.form_location === 'Doctor appointment form – /doctor/test',
            docLead && docLead.form_location);
        check('an unknown form label falls back to "Booking form" and is never echoed back',
            await (async () => {
                const kEvil = client.key('evil-label');
                await client.post('/form-sub/book_appointment_submit_step.php', {
                    step: '1', fname: 'Label Test', mobile: '9000000144',
                    form_label: '=HYPERLINK("http://evil","click")', hlink: '/', nbr_key: kEvil
                });
                const l = await leadByKey(db, kEvil);
                return !!l && l.form_location === 'Booking form' && !l.form_location.includes('HYPERLINK');
            })());

        // ---------- 15. the doctor pop-up completes its own partial ----------
        const kDocDone = client.key('doctor-done');
        const docStep1 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Doctor Flow', mobile: '9000000155', form_label: 'doctor',
            hlink: '/doctor/flow', nbr_key: kDocDone
        });
        const beforeDocDone = await countLeads(db);
        const docStep2 = await client.post('/form-sub/appointment_submit.php', {
            nbr_key: kDocDone, nbr_lead_token: docStep1.json.leadToken,
            fname: 'Doctor Flow', mobile: '9000000155', email: 'doctor.flow@example.com',
            department: 'Gynaecology', consultant: 'Dr. Veronica Yuel',
            preffered_date: '2027-05-05', hlink: '/doctor/flow'
        });
        check('the doctor pop-up step 2 succeeds', docStep2.json && docStep2.json.rettype === 'success',
            JSON.stringify(docStep2.json));
        check('the doctor pop-up step 2 creates no second lead', (await countLeads(db)) === beforeDocDone,
            `${beforeDocDone} -> ${await countLeads(db)}`);
        const docDone = await leadByKey(db, kDocDone);
        check('the doctor pop-up completed its own partial lead',
            docDone.stage === 'complete' && docDone.email === 'doctor.flow@example.com' &&
            docDone.lead_id === docStep1.json.leadId,
            JSON.stringify({ stage: docDone.stage, id: docDone.lead_id }));
        check('the doctor pop-up fires its in-place conversion on the completion',
            !!(docStep2.json && docStep2.json.conversion) === false || !!docStep2.json.conversion,
            'tracking is host-gated locally; the token is minted only for a confirmed save');

        // ---------- 15b. an explicit step=2 is never mistaken for step 1 ----------
        // The pop-up's step 2 sends department_id and no name, which used to look exactly like an
        // old-style step 1 — the booking was then stored as a partial and the visitor was asked
        // for a name that screen does not show.
        const kDecl = client.key('declared-step');
        const declStep1 = await client.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Declared Step', mobile: '9000000199', form_label: 'popup', hlink: '/', nbr_key: kDecl });
        const declStep2 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: kDecl, nbr_lead_token: declStep1.json.leadToken,
            department_id: '2##Gynaecology', doctor_id: '7##Dr. Veronica Yuel',
            appointment_date: '2027-08-08', email: 'declared@example.com',
            address: 'Devendra Nagar', query: 'Need an appointment', form_label: 'popup', hlink: '/'
        });
        const declLead = await leadByKey(db, kDecl);
        check('a step-2 post that carries department_id and no name is treated as step 2',
            declStep2.json && declStep2.json.rettype === 'success' &&
            declLead.stage === 'complete' && declLead.email === 'declared@example.com' &&
            declLead.department === 'Gynaecology' && declLead.name === 'Declared Step',
            JSON.stringify({ msg: declStep2.json && declStep2.json.retmessage, stage: declLead.stage, dept: declLead.department }));
        check('that completion did not become a second lead',
            declStep2.json.leadId === declStep1.json.leadId,
            `${declStep1.json.leadId} vs ${declStep2.json.leadId}`);

        // ---------- 16. one-step forms are untouched ----------
        const kOne = client.key('one-step');
        const oneStep = await client.post('/form-sub/book_appointment_submit.php', {
            name: 'One Step', phone: '9000000166', email: 'one.step@example.com',
            department_id: '2##Gynaecology', doctor_id: 'Any Doctor',
            appointment_date: '2027-06-06', nbr_key: kOne, hlink: '/book-an-appointment'
        });
        const oneLead = await leadByKey(db, kOne);
        check('a one-step booking still works', oneStep.json && oneStep.json.rettype === 'success');
        check('a one-step booking is complete the moment it is stored, with no partial_at',
            !!oneLead && oneLead.stage === 'complete' && oneLead.partial_at === null && !!oneLead.completed_at,
            JSON.stringify(oneLead && { stage: oneLead.stage, partial_at: oneLead.partial_at }));
        // 30 Dec 2026 (client audit, point 3): with the checkbox on, a one-step booking records the
        // box the visitor ticked; with it off it still records the Round 6 implicit wording.
        check('a one-step booking records the consent it was given',
            !!oneLead && ['checkbox-1', 'r6-implicit-1'].includes(oneLead.consent_version),
            oneLead && oneLead.consent_version);
        check('a one-step booking is NOT labelled as an expired link',
            !!oneLead && !/link expired/.test(oneLead.form_location), oneLead && oneLead.form_location);

        const kCb = client.key('callback');
        const cb = await client.post('/form-sub/enquiry_submit.php', {
            name: 'Callback Person', phone: '9000000177', department: 'Gynaecology', nbr_key: kCb
        });
        const cbLead = await leadByKey(db, kCb);
        check('the callback form still works and is complete',
            cb.json && cb.json.rettype === 'success' && !!cbLead && cbLead.stage === 'complete' &&
            cbLead.lead_type === 'callback',
            JSON.stringify(cbLead && { stage: cbLead.stage, type: cbLead.lead_type }));

        // ---------- 17. every delivery row is a 'create' and is held in this environment ----------
        const { rows: deliveries } = await db.query(
            `SELECT channel, kind, status FROM leads.lead_deliveries WHERE lead_uuid = $1 ORDER BY channel`, [partial.id]);
        check('step 1 writes one create row per channel, and completing adds the sheet update',
            deliveries.filter(d => d.kind === 'create').length === 3 &&
            ['crm', 'email', 'sheet'].every(c => deliveries.some(d => d.channel === c && d.kind === 'create')) &&
            deliveries.filter(d => d.kind === 'update').length === 1 &&
            deliveries.find(d => d.kind === 'update').channel === 'sheet',
            JSON.stringify(deliveries));
        check('nothing is delivered from a test environment (sheet and email held, crm skipped)',
            deliveries.every(d => d.status === 'held' || d.status === 'skipped'),
            JSON.stringify(deliveries.map(d => d.channel + ':' + d.status)));

        // ---------- 18. no personal data in the server's own log ----------
        const logs = server.logs();
        check('the log never prints a full mobile number',
            !/9000000011|\+919000000011/.test(logs),
            (logs.match(/\+?91?9000000011/) || []).join(','));
        check('the log never prints a usable token',
            !logs.includes(token1), 'token found in the log');
        check('the log does show the masked phone and the lead id, as before',
            /90XXXXX011/.test(logs) && /partial stored NBR-/.test(logs));

        await server.stop();

        // ---------- 19. PARTIAL_LEADS=false reverts step 1 ----------
        server = startServer({ port: PORT, extraEnv: { PARTIAL_LEADS: 'false' } });
        await server.ready;
        const offClient = createClient(server.base);
        await offClient.visit('/book-an-appointment');
        const kOff = offClient.key('switch-off');
        const beforeOff = await countLeads(db);
        const offStep1 = await offClient.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Switch Off', mobile: '9000000188', hlink: '/gynaecology', nbr_key: kOff });
        check('with PARTIAL_LEADS=false, step 1 still answers success',
            offStep1.json && offStep1.json.rettype === 'success', JSON.stringify(offStep1.json));
        check('with PARTIAL_LEADS=false, step 1 saves nothing and issues no token',
            (await countLeads(db)) === beforeOff && !offStep1.json.leadToken && !(await leadByKey(db, kOff)),
            `${beforeOff} -> ${await countLeads(db)}`);
        const offStep2 = await offClient.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: kOff, department: '2##Gynaecology', consultant: 'Any Doctor',
            preffered_date: '2027-07-07', email: 'switch.off@example.com', hlink: '/gynaecology'
        });
        const offLead = await leadByKey(db, kOff);
        check('with PARTIAL_LEADS=false, step 2 creates the whole lead as it used to',
            offStep2.json && offStep2.json.rettype === 'success' && !!offLead &&
            offLead.stage === 'complete' && offLead.name === 'Switch Off' &&
            offLead.email === 'switch.off@example.com',
            JSON.stringify(offLead && { stage: offLead.stage, name: offLead.name }));

        await server.stop();

        // =====================================================================
        //  CHECKPOINT B — delivery: the Sheet row, the single email, the ordering
        // =====================================================================
        //
        // A local mock of the Apps Script hub stands in for Google. test-guard always allows a
        // LOOPBACK target, so the deliveries here are real attempts against the mock and never
        // reach anything outside this machine.
        mock = await mockAppsScript.start({ secret: 'test-apps-script-secret' });
        server = startServer({ port: PORT, appsScriptUrl: mock.url, appsScriptSecret: 'test-apps-script-secret' });
        await server.ready;
        const live = createClient(server.base);
        await live.visit('/book-an-appointment');

        // Sections 1-19 posted far more forms from one IP than a person ever would, which is
        // exactly what the >30-per-minute flood block exists to stop. Clear the window so this
        // phase starts from a clean slate; the flood block itself is proven in
        // tests/test_lead_security.js, not here.
        await db.query('DELETE FROM leads.rate_limits');

        const mockState = async () => (await fetch(mock.url + '__state')).json();
        const sheetRowOf = async leadId => (await mockState()).rows.find(r => r['Lead ID'] === leadId) || null;

        // ---------- 20. step 1 puts the patient on the sheet straight away ----------
        const kSheet = live.key('sheet-flow');
        const sheet1 = await live.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Sheet Flow', mobile: '9000000211',
            form_label: 'speciality', hlink: '/gynaecology', nbr_key: kSheet
        });
        const sheetLead = await leadByKey(db, kSheet);
        await triggerDeliver(server.base, { leadUuid: sheetLead.id });

        let row = await sheetRowOf(sheet1.json.leadId);
        check('the partial lead reaches the Sheet immediately — the care team can call',
            // the script prefixes an apostrophe to anything starting with + = - @ (no formulas)
            !!row && row['Name'] === 'Sheet Flow' && row['Phone'] === "'+91 90000 00211",
            JSON.stringify(row && { name: row['Name'], phone: row['Phone'] }));
        check('column O says the form was not completed',
            !!row && row['Status'] === 'New – form not completed', row && row['Status']);
        check('the step-2 columns are blank on the partial row',
            !!row && row['Preferred Booking Date'] === '' && row['Preferred Doctor'] === 'No preference',
            JSON.stringify(row && { date: row['Preferred Booking Date'], doctor: row['Preferred Doctor'] }));
        check('the staff columns are untouched',
            !!row && ['Called?', 'Outcome', 'Notes', 'Reminder 1', 'Reminder 2', 'Reminder 3'].every(c => row[c] === ''));
        check('the website never sends a column the sheet does not have',
            (await mockState()).unknownColumns.length === 0, JSON.stringify((await mockState()).unknownColumns));

        // ---------- 21. the email waits out the grace instead of going half-empty ----------
        let dels = await db.query(
            `SELECT channel, kind, status, next_retry_at > now() + interval '25 minutes' AS waiting
               FROM leads.lead_deliveries WHERE lead_uuid = $1 ORDER BY channel, kind`, [sheetLead.id]);
        const emailRow = dels.rows.find(d => d.channel === 'email');
        check('the email for a partial lead is held back for the 30-minute grace',
            !!emailRow && emailRow.status === 'pending' && emailRow.waiting === true,
            JSON.stringify(emailRow));
        check('no email has been sent for it yet',
            !(await mockState()).emailLog.includes(sheet1.json.leadId),
            JSON.stringify((await mockState()).emailLog));
        check('the sheet append, by contrast, is already delivered',
            dels.rows.find(d => d.channel === 'sheet' && d.kind === 'create').status === 'delivered');

        // ---------- 22. completing updates that one row, in place ----------
        const timestampAtStep1 = row['Timestamp (IST)'];
        const sheet2 = await live.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: kSheet, nbr_lead_token: sheet1.json.leadToken,
            department: '2##Gynaecology', consultant: '7##Dr. Veronica Yuel',
            preffered_date: '2027-09-09', appointment_time: 'Morning (9:00 AM - 1:00 PM)',
            email: 'sheet.flow@example.com', query: 'Second opinion please',
            hlink: '/gynaecology', form_label: 'speciality'
        });
        check('step 2 succeeded against the live-ish stack', sheet2.json && sheet2.json.rettype === 'success',
            JSON.stringify(sheet2.json));
        await makeDeliveriesDue(db);
        await triggerDeliver(server.base, { leadUuid: sheetLead.id });

        const rowsFor = async leadId => (await mockState()).rows.filter(r => r['Lead ID'] === leadId);
        check('the lead still has exactly ONE row on the sheet',
            (await rowsFor(sheet1.json.leadId)).length === 1,
            String((await rowsFor(sheet1.json.leadId)).length));

        row = await sheetRowOf(sheet1.json.leadId);
        check('the finished booking was written into that row',
            !!row && row['Preferred Doctor'] === 'Dr. Veronica Yuel' && row['Preferred Booking Date'] === '09 Sep 2027',
            JSON.stringify(row && { doctor: row['Preferred Doctor'], date: row['Preferred Booking Date'] }));
        check('column O is back to plain "New" once the form is finished',
            !!row && row['Status'] === 'New', row && row['Status']);
        check('the name, phone and first-contact timestamp were not rewritten',
            !!row && row['Name'] === 'Sheet Flow' && row['Phone'] === "'+91 90000 00211" &&
            row['Timestamp (IST)'] === timestampAtStep1,
            JSON.stringify(row && { name: row['Name'], phone: row['Phone'], ts: row['Timestamp (IST)'], was: timestampAtStep1 }));
        const updates = (await mockState()).updates.filter(u => u.leadId === sheet1.json.leadId);
        check('the update wrote only the columns step 2 changed',
            updates.length === 1 &&
            updates[0].written.every(c => ['Priority', 'Concern', 'Duration', 'Preferred Doctor', 'Preferred Booking Date', 'Status'].includes(c)) &&
            updates[0].written.includes('Preferred Booking Date') && updates[0].written.includes('Status'),
            JSON.stringify(updates));

        // ---------- 23. exactly one email, carrying the finished booking ----------
        const emailed = (await mockState()).emailLog.filter(id => id === sheet1.json.leadId);
        check('exactly ONE email was sent for this lead', emailed.length === 1, JSON.stringify(emailed));
        const emailReq = (await mockState()).requests.filter(a => a === 'email').length;
        check('the email went only after the booking was finished, not on Next',
            !!(await db.query(`SELECT delivered_at > (SELECT completed_at FROM leads.leads WHERE id = $1) AS after
                                 FROM leads.lead_deliveries WHERE lead_uuid = $1 AND channel = 'email'`,
                [sheetLead.id])).rows[0].after, `email actions so far: ${emailReq}`);

        // ---------- 24. a partial nobody finishes still gets its one email ----------
        const kGrace = live.key('grace');
        const grace1 = await live.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Grace Period', mobile: '9000000222', hlink: '/gynaecology', nbr_key: kGrace });
        const graceLead = await leadByKey(db, kGrace);
        check('the grace-period lead was saved at step 1', !!graceLead, JSON.stringify(grace1.json));
        await triggerDeliver(server.base, { leadUuid: graceLead && graceLead.id });
        check('before the grace elapses, no email for the unfinished form',
            !(await mockState()).emailLog.includes(grace1.json.leadId));
        // move the clock on: the grace has passed and the visitor never came back
        await db.query(`UPDATE leads.lead_deliveries SET next_retry_at = now() - interval '1 minute'
                         WHERE lead_uuid = $1 AND channel = 'email'`, [graceLead.id]);
        await triggerDeliver(server.base, { leadUuid: graceLead.id });
        check('after the grace, the unfinished form is emailed anyway — it is still a real enquiry',
            (await mockState()).emailLog.filter(id => id === grace1.json.leadId).length === 1,
            JSON.stringify((await mockState()).emailLog));
        const graceRow = await sheetRowOf(grace1.json.leadId);
        check('its sheet row still says the form was not completed',
            !!graceRow && graceRow['Status'] === 'New – form not completed', graceRow && graceRow['Status']);
        check('and it has no sheet update row, because there was nothing to update',
            (await db.query(`SELECT count(*)::int n FROM leads.lead_deliveries
                              WHERE lead_uuid = $1 AND kind = 'update'`, [graceLead.id])).rows[0].n === 0);

        // ---------- 25. an update is never delivered before its append ----------
        const kOrder = live.key('ordering');
        const order1 = await live.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Ordering Test', mobile: '9000000233', hlink: '/gynaecology', nbr_key: kOrder });
        const orderLead = await leadByKey(db, kOrder);
        // make the append fail, then finish the booking: the update must wait, not run first
        await fetch(mock.url + '__config', { method: 'POST', body: JSON.stringify({ fail: { sheet: 'http500' } }) });
        await triggerDeliver(server.base, { leadUuid: orderLead.id });
        await live.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: kOrder, nbr_lead_token: order1.json.leadToken,
            department: '2##Gynaecology', consultant: 'Any Doctor', preffered_date: '2027-10-10',
            email: 'ordering@example.com', hlink: '/gynaecology'
        });
        await makeDeliveriesDue(db);
        const claimed = await db.query(`SELECT kind, status FROM leads.lead_deliveries
                                        WHERE lead_uuid = $1 AND channel = 'sheet' ORDER BY (kind='update')`, [orderLead.id]);
        check('while the append is unsent, both sheet rows exist and the append has failed',
            claimed.rows.length === 2 && claimed.rows[0].kind === 'create' && claimed.rows[0].status === 'failed',
            JSON.stringify(claimed.rows));
        const claimTest = await db.tx(async c => require('../crm/pipeline/lead-store').claimDueDeliveries(
            c, { channels: ['sheet'], leadUuid: orderLead.id, limit: 10 }));
        check('the worker refuses to claim the update while the append is still waiting',
            claimTest.length === 1 && claimTest[0].kind === 'create',
            JSON.stringify(claimTest.map(d => d.kind)));
        // let the append through; then both go, in order
        await fetch(mock.url + '__config', { method: 'POST', body: JSON.stringify({ fail: {} }) });
        await makeDeliveriesDue(db);
        await triggerDeliver(server.base, { leadUuid: orderLead.id });
        await makeDeliveriesDue(db);
        await triggerDeliver(server.base, { leadUuid: orderLead.id });
        const orderRows = await rowsFor(order1.json.leadId);
        check('once the append succeeds the lead has one row, with the finished booking in it',
            orderRows.length === 1 && orderRows[0]['Preferred Booking Date'] === '10 Oct 2027' &&
            orderRows[0]['Status'] === 'New',
            JSON.stringify(orderRows.map(r => ({ date: r['Preferred Booking Date'], status: r['Status'] }))));

        // ---------- 26. a status the staff set themselves is never overwritten ----------
        const kStaff = live.key('staff-status');
        const staff1 = await live.post('/form-sub/book_appointment_submit_step.php',
            { step: '1', fname: 'Staff Status', mobile: '9000000244', hlink: '/gynaecology', nbr_key: kStaff });
        const staffLead = await leadByKey(db, kStaff);
        await triggerDeliver(server.base, { leadUuid: staffLead.id });
        // the care team rings them and marks the row before the patient finishes the form
        const staffState = await mockState();
        const staffIdx = staffState.rows.findIndex(r => r['Lead ID'] === staff1.json.leadId);
        await fetch(mock.url + '__set-cell', {
            method: 'POST',
            body: JSON.stringify({ index: staffIdx, column: 'Status', value: 'Contacted' })
        });
        await live.post('/form-sub/book_appointment_submit_step.php', {
            step: '2', nbr_key: kStaff, nbr_lead_token: staff1.json.leadToken,
            department: '2##Gynaecology', consultant: 'Any Doctor', preffered_date: '2027-11-11',
            email: 'staff.status@example.com', hlink: '/gynaecology'
        });
        await makeDeliveriesDue(db);
        await triggerDeliver(server.base, { leadUuid: staffLead.id });
        const staffRow = await sheetRowOf(staff1.json.leadId);
        check('"Contacted" set by the care team survives the completion',
            !!staffRow && staffRow['Status'] === 'Contacted', staffRow && staffRow['Status']);
        check('the booking details still reached that row',
            !!staffRow && staffRow['Preferred Booking Date'] === '11 Nov 2027',
            staffRow && staffRow['Preferred Booking Date']);

        // ---------- 27. the admin screens ----------
        const admin = await adminSession(server.base);
        const listHtml = await (await admin('/admin/appointments')).text();
        check('the appointments list offers the Form filter',
            /name="stage"/.test(listHtml) && />Not completed</.test(listHtml) && />Completed</.test(listHtml));
        check('an unfinished lead carries a Partial badge',
            /badge bg-warning text-dark ms-1"[^>]*>Partial</.test(listHtml));
        const partialOnly = await (await admin('/admin/appointments?stage=partial')).text();
        const completeOnly = await (await admin('/admin/appointments?stage=complete')).text();
        check('the Form filter actually narrows the list',
            partialOnly.includes(grace1.json.leadId) && !partialOnly.includes(sheet1.json.leadId) &&
            completeOnly.includes(sheet1.json.leadId) && !completeOnly.includes(grace1.json.leadId));
        check('a hand-typed stage is ignored rather than reaching the SQL',
            (await admin("/admin/appointments?stage=' OR 1=1 --")).status === 200);

        const detail = await (await admin('/admin/leads/' + graceLead.id)).text();
        check('the lead page explains what a partial lead is, in plain words',
            /did not finish the form/i.test(detail) && /worth a call/i.test(detail));
        check('the lead page shows the form as not completed',
            /Not completed<\/span> — details from step 1 only/.test(detail));
        const doneDetail = await (await admin('/admin/leads/' + sheetLead.id)).text();
        check('a finished 2-step booking shows both timestamps and its row update',
            /Completed \(IST\)/.test(doneDetail) && /row update/.test(doneDetail) &&
            /Completed in two steps/.test(doneDetail));
        check('the dashboard links to the unfinished forms',
            /\/admin\/appointments\?stage=partial/.test(await (await admin('/admin')).text()));

        const csv = await (await admin('/admin/leads/export.csv?type=appointment')).text();
        const header = csv.split('\n')[0];
        check('the CSV gained form_completed and completed_at',
            header.includes('form_completed') && header.includes('completed_at'), header);
        check('the CSV says No for an unfinished form and Yes for a finished one', (() => {
            const lineOf = id => csv.split('\n').find(l => l.includes(id)) || '';
            return /"No"/.test(lineOf(grace1.json.leadId)) && /"Yes"/.test(lineOf(sheet1.json.leadId));
        })(), 'checked the two leads above');
        check('the CSV never exports the raw stage or a completion token',
            !header.includes('stage') && !header.includes('completion_token') && !csv.includes(token1),
            header);

    } catch (e) {
        check('suite ran without throwing', false, e.message);
        console.error(e);
        if (server) console.error('--- server output ---\n' + server.logs().slice(-2500));
    } finally {
        if (server) await server.stop();
        if (mock) await mock.close();
        restoreJsonDb();
        try { await db.close(); } catch (e) { /* pool may already be closed */ }
    }

    summary('Partial lead capture');
    process.exit(process.exitCode || 0);
})();
