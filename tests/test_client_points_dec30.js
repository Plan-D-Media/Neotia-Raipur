/*
 * The client audit of 30 December 2026, points 1-11.
 *
 * What this proves, point by point:
 *    1. /book answers 301 to /book-an-appointment, query string intact, and no page links to it.
 *    2. The Call button sits beside WhatsApp, dials the hospital and names itself to a screen
 *       reader; it never renders when the number is missing.
 *    3. The consent checkbox: unticked, required before "Next" as well as before submit, enforced
 *       by the server with 400 on every route that CREATES a lead, kept through a step-2 update,
 *       stored with the exact label the visitor read — and, with the setting off, nothing at all.
 *    4. No "15 minutes" callback promise anywhere, and the replacement is bold, italic and
 *       highlighted in one element.
 *    5-7. The exact titles and H1s the client supplied, including the deliberate US spellings.
 *    8. Every sitemap URL carries a <lastmod>, the three doctor-list pages are in it, and the
 *       dates do not move between two requests.
 *   10. The Hospital JSON-LD parses, is the only one, opens 24/7, lists only published doctors and
 *       still carries @BNWCCC.
 *   11. One <main id="main-content"> per page, one H1, no skipped heading level, no meta keywords.
 *
 * It never touches the dev database or anything outside this machine: TEST_DATABASE_URL,
 * NBR_TEST_MODE=true and no Apps Script URL, so every delivery is written 'held' and nothing is
 * ever sent.
 */
const fs = require('fs');
const path = require('path');
const {
    backupJsonDb, restoreJsonDb, migrateAndWipeTestDb, startServer, makeChecker, adminSession
} = require('./helpers/test-harness');
const { createClient } = require('./helpers/form-client');

const PORT = 3113;
const { check, summary } = makeChecker();
const ROOT = path.join(__dirname, '..');

/* Every page the live sitemap lists, plus the three doctor-list pages points 7 and 8 add, plus
   the pages that are deliberately not in it but are still pages a person can land on. */
const SITEMAP_PAGES = [
    '/', '/specialities', '/find-a-doctor', '/book-an-appointment', '/about', '/contact',
    '/experience', '/blog', '/faq', '/privacy-and-policies', '/disclaimer',
    '/paediatrics-and-neonatology', '/gynaecology', '/maternity-and-obstetrics',
    '/ivf-and-reproductive-medicine',
    '/blog-details/maternity-hospital-in-raipur-pregnancy-delivery-care',
    '/blog-details/child-hospital-in-raipur-paediatric-newborn-care',
    '/blog-details/ivf-treatment-hospital-in-raipur-fertility-care',
    '/find-a-doctor/paediatrics-and-neonatology', '/find-a-doctor/gynaecology',
    '/find-a-doctor/maternity-and-obstetrics'
];
const OTHER_PAGES = ['/search?q=doctor', '/thank-you-for-appointment', '/thank-you-for-enquiry'];

/** Every heading on the page, in document order, as [level, text]. */
function headings(html) {
    return [...html.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)]
        .map(m => [Number(m[1]), m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()]);
}

/** The pairs where the level jumps by more than one, e.g. an H2 followed by an H4. */
function skippedLevels(html) {
    const out = [];
    let prev = 0;
    for (const [level, text] of headings(html)) {
        if (prev && level > prev + 1) out.push(`H${prev} -> H${level} (${text.slice(0, 40)})`);
        prev = level;
    }
    return out;
}

function titleOf(html) {
    const m = html.match(/<title>([\s\S]*?)<\/title>/);
    return m ? m[1].replace(/&amp;/g, '&').trim() : '';
}

function h1Of(html) {
    const ones = headings(html).filter(([l]) => l === 1);
    return ones.length ? ones[0][1].replace(/&amp;/g, '&') : '';
}

function metaOf(html, name) {
    const m = html.match(new RegExp(`<meta name="${name}" content="([^"]*)"`));
    return m ? m[1].replace(/&amp;/g, '&') : '';
}

/** The Hospital JSON-LD blocks on a page, as raw strings. */
function hospitalBlocks(html) {
    return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map(m => m[1]).filter(b => /"Hospital"/.test(b));
}

(async () => {
    backupJsonDb();
    let db;
    let server;
    let offServer;
    try {
        db = await migrateAndWipeTestDb();
        server = startServer({ port: PORT });
        await server.ready;
        const base = server.base;
        const get = async p => {
            const res = await fetch(base + p, { redirect: 'manual' });
            return { status: res.status, location: res.headers.get('location') || '', html: await res.text() };
        };

        // ---------------------------------------------------------------- 1. /book
        console.log('\n--- 1. /book no longer 404s ---');
        const book = await get('/book');
        check('GET /book answers 301', book.status === 301, 'status ' + book.status);
        check('it goes to /book-an-appointment', /\/book-an-appointment$/.test(book.location), book.location);

        const bookQuery = await get('/book?doctor=dr-veronica-yuel&department=Gynaecology');
        check('the query string travels with the redirect, so pre-selection still works',
            bookQuery.status === 301 && bookQuery.location.endsWith('/book-an-appointment?doctor=dr-veronica-yuel&department=Gynaecology'),
            bookQuery.location);
        check('the trailing-slash form redirects too', (await get('/book/')).status === 301);

        const about = await get('/about');
        check('the About page no longer links to /book', !/href="\/book"/.test(about.html));
        check('its booking buttons point at /book-an-appointment',
            (about.html.match(/href="\/book-an-appointment"/g) || []).length >= 2);

        const noBookLinks = [];
        for (const p of SITEMAP_PAGES) {
            const { html } = await get(p);
            if (/href="\/book(?:\/)?"/.test(html)) noBookLinks.push(p);
        }
        check('no page in the sitemap links to /book', noBookLinks.length === 0, noBookLinks.join(', '));

        // ---------------------------------------------------------------- 2. Call button
        console.log('\n--- 2. the fixed Call button ---');
        const home = await get('/');
        const callLink = (home.html.match(/<a[^>]*class="whatsapp-float call-float"[\s\S]{0,260}?<\/a>/) || [''])[0];
        check('the Call button renders', !!callLink, callLink.slice(0, 200));
        check('it dials the hospital on tel:+917716515000',
            /href="tel:\+917716515000"/.test(callLink), callLink.slice(0, 120));
        check('a screen reader hears what it does and which number',
            /aria-label="Call Neotia Bhagirathi Raipur on 0771 651 5000"/.test(callLink), callLink.slice(0, 200));
        check('it carries a phone icon, hidden from the accessibility tree',
            /fa-phone/.test(callLink) && /aria-hidden="true"/.test(callLink));
        check('it reuses the WhatsApp class, so size, shape, shadow and breakpoints cannot drift',
            /class="whatsapp-float call-float"/.test(callLink));
        check('WhatsApp is still there, unchanged',
            /<a href="https:\/\/wa\.me\/[^"]*" class="whatsapp-float" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">/.test(home.html));

        const onEveryPage = [];
        for (const p of SITEMAP_PAGES.concat(OTHER_PAGES)) {
            const { html } = await get(p);
            if ((html.match(/class="whatsapp-float call-float"/g) || []).length !== 1) onEveryPage.push(p);
        }
        check('exactly one Call button on every page', onEveryPage.length === 0, onEveryPage.join(', '));

        const barJs = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'js', 'action-bar.js'), 'utf8');
        check('both floating buttons step aside over a form submit button, each on its own rectangle',
            /querySelectorAll\('\.whatsapp-float'\)/.test(barJs) && /floats\.forEach/.test(barJs));

        const headerCss = fs.readFileSync(path.join(ROOT, 'frontend', 'views', 'partials', 'header.ejs'), 'utf8');
        check('its offset respects the iOS safe-area inset, as WhatsApp does',
            /\.call-float \{[\s\S]*?env\(safe-area-inset-bottom/.test(headerCss));
        check('it sits below modals (z-index comes from .whatsapp-float, 1020)',
            !/\.call-float[^}]*z-index/.test(headerCss));

        // ---------------------------------------------------------------- 3. consent, ON
        console.log('\n--- 3. the consent checkbox, switched on ---');
        const booking = await get('/book-an-appointment');
        const box = (booking.html.match(/<div class="lead-consent"[\s\S]*?<\/div>\s*<\/div>/) || [''])[0];
        check('the checkbox renders inside the form', /data-consent-box/.test(box));
        check('it is NOT ticked by default', !/data-consent-box[^>]*checked/.test(box) && !/checked[^>]*data-consent-box/.test(box));
        check('it is required', /data-consent-box[^>]*required|required[^>]*data-consent-box/.test(box));
        check('the label is the wording the client supplied',
            /I agree that Neotia Bhagirathi Woman and Child Care Centre may use my details/.test(box));
        check('"Privacy Policy" links to the privacy page in a new tab',
            /<a href="\/privacy-and-policies" target="_blank" rel="noopener">Privacy Policy<\/a>/.test(box), box.slice(0, 400));
        check('there is somewhere for the inline message to go',
            /data-consent-error/.test(box) && /role="alert"/.test(box));

        const hiBooking = await get('/book-an-appointment?lang=hi');
        check('a Hindi visitor reads the Hindi label',
            /मैं सहमत हूँ कि नियोटिया भागीरथी वुमन एंड चाइल्ड केयर सेंटर/.test(hiBooking.html));

        const leadJs = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'js', 'lead-client.js'), 'utf8');
        check('the browser shows the message in the page, never an alert() dialog',
            /CONSENT_MESSAGE = 'Please tick the box to agree before continuing\.'/.test(leadJs) &&
            // the word also appears in the file's own comments, so test the code: a call, not prose
            !/(^|[^.\w])alert\s*\(/m.test(leadJs.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
        check('nothing is posted at all until the box is ticked, step 1 included',
            /if \(!consentOk\(formEl\)\) \{/.test(leadJs));

        const formsWithBox = [];
        for (const p of ['/book-an-appointment', '/contact', '/find-a-doctor', '/gynaecology', '/specialities']) {
            const { html } = await get(p);
            if (!/data-consent-box/.test(html)) formsWithBox.push(p);
        }
        check('every page with a lead form shows the box', formsWithBox.length === 0, formsWithBox.join(', '));

        // the server is the enforcement, not the browser
        const client = createClient(base);
        await client.visit('/book-an-appointment');
        const step1NoConsent = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'No Consent', mobile: '9000001001', form_label: 'booking_page', hlink: '/book-an-appointment'
        }, { noConsent: true });
        check('step 1 without consent is refused with 400', step1NoConsent.status === 400, 'status ' + step1NoConsent.status);
        check('and told exactly what the checkbox says',
            step1NoConsent.json.retmessage === 'Please tick the box to agree before continuing.',
            JSON.stringify(step1NoConsent.json));
        check('nothing was saved', (await db.query(
            `SELECT count(*)::int AS n FROM leads.leads WHERE name = 'No Consent'`)).rows[0].n === 0);

        const callbackNoConsent = await client.post('/form-sub/enquiry_submit.php', {
            name: 'No Consent', phone: '9000001002', source: 'Callback Modal'
        }, { noConsent: true });
        check('a callback without consent is refused with 400 and the same message',
            callbackNoConsent.status === 400 &&
            callbackNoConsent.json.retmessage === 'Please tick the box to agree before continuing.',
            'status ' + callbackNoConsent.status);

        const contactNoConsent = await client.post('/form-sub/contact_submit.php', {
            name: 'No Consent', phone: '9000001003', email: 'x@example.com', source: 'Contact Us Page'
        }, { noConsent: true });
        check('a contact enquiry without consent is refused with 400',
            contactNoConsent.status === 400, 'status ' + contactNoConsent.status);

        // with consent: saved, and the label travels with the lead
        const key = 'consent-' + Date.now();
        const step1 = await client.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Consent Given', mobile: '9000001011', nbr_consent: '1',
            form_label: 'booking_page', hlink: '/book-an-appointment', nbr_key: key
        });
        check('step 1 WITH consent is accepted', step1.json.rettype === 'success', JSON.stringify(step1.json));

        const partial = (await db.query(
            `SELECT id, stage, consent_given, consent_version, consent_text FROM leads.leads WHERE idempotency_key = $1`,
            [key])).rows[0];
        check('the lead records that the box was ticked', partial && partial.consent_given === true);
        check('it records the exact label the visitor read, not a version string',
            partial && /^I agree that Neotia Bhagirathi Woman and Child Care Centre may use my details/.test(partial.consent_text),
            partial && partial.consent_text);
        check('and marks it as a checkbox consent', partial && partial.consent_version === 'checkbox-1',
            partial && partial.consent_version);

        const step2 = await client.post('/form-sub/appointment_submit.php', {
            step: '2', nbr_lead_token: step1.json.leadToken, department: 'Gynaecology',
            consultant: 'Dr. Veronica Yuel', email: 'consent@example.com', query: 'point 3 check',
            nbr_key: key, fname: 'Consent Given', mobile: '9000001011'
        });
        check('step 2 carries no consent field and is still accepted',
            step2.json.rettype === 'success', JSON.stringify(step2.json).slice(0, 160));
        const completed = (await db.query(
            `SELECT stage, consent_given, consent_text FROM leads.leads WHERE idempotency_key = $1`, [key])).rows[0];
        check('completing the form KEEPS the consent recorded at step 1',
            completed.stage === 'complete' && completed.consent_given === true,
            JSON.stringify({ stage: completed.stage, given: completed.consent_given }));
        check('and keeps the label with it',
            /^I agree that Neotia Bhagirathi/.test(completed.consent_text));

        const admin = await adminSession(base);
        const leadRow = (await db.query(
            `SELECT id FROM leads.leads WHERE idempotency_key = $1`, [key])).rows[0];
        const detail = await (await admin('/admin/leads/' + leadRow.id)).text();
        check('the admin lead page says the box was ticked', /Checkbox ticked/.test(detail));
        check('and shows the wording that was on screen',
            /I agree that Neotia Bhagirathi Woman and Child Care Centre may use my details/.test(detail));

        const csv = await (await admin('/admin/leads/export.csv?type=appointment')).text();
        const csvHeader = csv.split('\n')[0];
        check('the CSV exports the consent columns',
            csvHeader.includes('consent_given') && csvHeader.includes('consent_at') && csvHeader.includes('consent_text'),
            csvHeader);
        check('and says Yes for a lead that gave it', /"Yes"/.test(csv.split('\n').find(l => l.includes(step1.json.leadId)) || ''));

        // the Sheet, the Apps Script payload and the email are deliberately untouched
        const sheetChannel = fs.readFileSync(path.join(ROOT, 'crm', 'channels', 'sheet.js'), 'utf8');
        check('consent is NOT added to the Google Sheet payload', !/consent/i.test(sheetChannel));
        const emailChannel = fs.readFileSync(path.join(ROOT, 'crm', 'channels', 'email.js'), 'utf8');
        check('consent is NOT added to the notification email', !/consent/i.test(emailChannel));

        // ---------------------------------------------------------------- 4. the callback line
        console.log('\n--- 4. the callback promise ---');
        const promised = [];
        const missingLine = [];
        for (const p of SITEMAP_PAGES) {
            const { html } = await get(p);
            if (/within 15 minutes|15 to 30 minutes|15-minute|15 मिनट/.test(html)) promised.push(p);
            if (!/Leave your details and our team will call you back during OPD hours/.test(html)) missingLine.push(p);
        }
        check('no page promises a callback in 15 minutes any more', promised.length === 0, promised.join(', '));
        check('every page carries the OPD-hours line instead', missingLine.length === 0, missingLine.join(', '));

        check('it is bold, italic and highlighted in one element',
            /<mark class="callback-hours-note"><strong><em>Leave your details and our team will call you back during OPD hours<\/em><\/strong><\/mark>/.test(home.html));
        const styleCss = fs.readFileSync(path.join(ROOT, 'frontend', 'public', 'css', 'style.css'), 'utf8');
        const markRule = (styleCss.match(/mark\.callback-hours-note \{[\s\S]*?\}/) || [''])[0];
        check('the highlight uses a brand token, never a hex value',
            /var\(--brand-orange-tint-3-rgb\)/.test(markRule) && !/#[0-9a-fA-F]{3,6}/.test(markRule), markRule);
        check('it carries the padding, radius and box-decoration-break the client asked for',
            /padding: 0 0\.25em/.test(markRule) && /border-radius: 3px/.test(markRule) &&
            /box-decoration-break: clone/.test(markRule));
        check('it changes no font-size, family, line-height or letter-spacing',
            !/font-size|font-family|line-height|letter-spacing/.test(markRule), markRule);

        const hiHome = await get('/?lang=hi');
        check('a Hindi visitor reads the Hindi version',
            /अपना विवरण दें, हमारी टीम ओपीडी समय के दौरान आपको कॉल करेगी/.test(hiHome.html));

        // ---------------------------------------------------------------- 5, 6, 7. titles and H1s
        console.log('\n--- 5, 6 and 7. the titles and H1s the client supplied ---');
        const WORDING = [
            // point 5 — the three service pages. The US spellings are deliberate.
            ['/gynaecology', 'Gynecologist in Raipur | PCOS & Fibroids | Neotia Bhagirathi', 'Gynaecologists in Raipur'],
            ['/maternity-and-obstetrics', 'Maternity Hospital in Raipur | Neotia Bhagirathi', 'Maternity and delivery care in Raipur'],
            ['/paediatrics-and-neonatology', 'Pediatrician & NICU in Raipur | Neotia Bhagirathi', 'Paediatricians and newborn care in Raipur'],
            // point 6 — the blog that competed with the maternity page
            ['/blog-details/maternity-hospital-in-raipur-pregnancy-delivery-care',
                'Choosing a Maternity Hospital: Questions to Ask | Neotia', 'How to choose a maternity hospital'],
            // point 7 — the three doctor-list pages that were three copies of one page
            ['/find-a-doctor/paediatrics-and-neonatology', 'Paediatrics Doctors in Raipur | Neotia Bhagirathi', 'Our paediatrics doctors in Raipur'],
            ['/find-a-doctor/gynaecology', 'Gynaecology Doctors in Raipur | Neotia Bhagirathi', 'Our gynaecology doctors in Raipur'],
            ['/find-a-doctor/maternity-and-obstetrics', 'Maternity Doctors in Raipur | Neotia Bhagirathi', 'Our maternity doctors in Raipur']
        ];
        for (const [url, title, h1] of WORDING) {
            const { html } = await get(url);
            check(`${url}: the <title> is exactly the client's, with no suffix`, titleOf(html) === title, titleOf(html));
            check(`${url}: the H1 is exactly the client's`, h1Of(html) === h1, h1Of(html));
        }

        const DESCRIPTIONS = {
            '/find-a-doctor/paediatrics-and-neonatology': 'Meet the paediatricians and neonatologists at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment online.',
            '/find-a-doctor/gynaecology': 'Meet the gynaecologists at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment online.',
            '/find-a-doctor/maternity-and-obstetrics': 'Meet the obstetricians who care for mothers through pregnancy and delivery at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment online.'
        };
        for (const [url, desc] of Object.entries(DESCRIPTIONS)) {
            const { html } = await get(url);
            check(`${url}: its own meta description`, metaOf(html, 'description') === desc, metaOf(html, 'description'));
            check(`${url}: no "top", "expert" or "best" in its title or description`,
                !/\b(top|expert|best)\b/i.test(titleOf(html) + ' ' + metaOf(html, 'description')));
            check(`${url}: indexable — no noindex`, !/noindex/.test(html));
            check(`${url}: only published doctors are listed`, !/Not yet published/.test(html));
        }

        // the department name itself is untouched: it is the nav, the footer and the booking form
        const specialities = await get('/specialities');
        check('renaming the H1s did not rename the departments',
            /Gynaecology/.test(specialities.html) && /Maternity &amp; Obstetrics/.test(specialities.html));

        // point 6 also wanted one in-body link to the service page
        const blog = await get('/blog-details/maternity-hospital-in-raipur-pregnancy-delivery-care');
        check('the blog links once to the maternity service page, anchored "maternity care in Raipur"',
            (blog.html.match(/<a href="\/maternity-and-obstetrics">maternity care in Raipur<\/a>/g) || []).length === 1);
        check('and the sentence reads as the client approved it',
            blog.html.includes('Read more about our <a href="/maternity-and-obstetrics">maternity care in Raipur</a>, '
                + 'including our doctors and facilities.'));
        check('its URL did not change', blog.status === 200);

        /*
         * ---------------------------------------------------------------- 9. the maternity claims
         *
         * Three phrases the client asked to tone down, replaced inside their own sentences:
         * "comprehensive, world-class care" -> "comprehensive care", "renowned specialists" ->
         * "qualified specialists", and "to ensure the best possible outcomes for both mother and
         * baby" -> "with careful monitoring for both mother and baby". Content migration
         * 006-maternity-claim-wording.js makes the change.
         */
        console.log('\n--- 9. the maternity page no longer claims ---');
        const mat = await get('/maternity-and-obstetrics');
        const matText = mat.html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        for (const word of ['world-class', 'renowned', 'best possible']) {
            check(`"${word}" is gone from the page`, !new RegExp(word, 'i').test(matText),
                new RegExp(word, 'i').test(matText) ? '...' + matText.split(new RegExp(word, 'i'))[0].slice(-70) : '');
        }
        check('the opening reads "offers comprehensive care for women at every stage of life"',
            matText.includes('offers comprehensive care for women at every stage of life'));
        check('and closes on "a healthy lifestyle with careful monitoring for both mother and baby"',
            matText.includes('a healthy lifestyle with careful monitoring for both mother and baby'));
        /*
         * "expert" as a claim. Not "Expertise", which is the field label on every doctor card
         * ("Expertise  Gynaecology") on every page of the site: it names a field, it does not
         * claim anything, and it is not this page's copy.
         */
        check('"expert" is gone from the page copy too', !/\bexperts?\b/i.test(matText),
            /\bexperts?\b/i.test(matText) ? '...' + matText.split(/\bexperts?\b/i)[0].slice(-70) : '');
        check('the rest of the client\u2019s sentence is untouched',
            matText.includes('Led by qualified specialists, the department provides care for pregnancy, '
                + 'childbirth and related complications'));

        // ---------------------------------------------------------------- 8. the sitemap
        console.log('\n--- 8. <lastmod> on every sitemap URL ---');
        const sitemap = (await get('/sitemap.xml')).html;
        const entries = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]*)<\/lastmod><\/url>/g)]
            .map(m => ({ loc: m[1], lastmod: m[2] }));
        const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
        check('every URL carries a <lastmod>', entries.length === locs.length, `${entries.length} of ${locs.length}`);
        check('every date is a plain YYYY-MM-DD', entries.every(e => /^\d{4}-\d{2}-\d{2}$/.test(e.lastmod)),
            entries.filter(e => !/^\d{4}-\d{2}-\d{2}$/.test(e.lastmod)).map(e => e.loc).join(', '));
        check('no URL is listed twice', new Set(locs).size === locs.length);
        check('the three doctor-list pages are in the sitemap',
            ['paediatrics-and-neonatology', 'gynaecology', 'maternity-and-obstetrics']
                .every(s => locs.some(l => l.endsWith('/find-a-doctor/' + s))));
        check('the sitemap is well-formed XML',
            sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>') && sitemap.trim().endsWith('</urlset>'));
        check('it lists no doctor profile URL, because those 301', !/\/doctor\//.test(sitemap));

        // the dates must be stable, or a crawler learns to ignore them
        await new Promise(r => setTimeout(r, 1100));
        const sitemapAgain = (await get('/sitemap.xml')).html;
        check('the dates do not move between two requests', sitemap === sitemapAgain);

        const robots = (await get('/robots.txt')).html;
        check('robots.txt is unchanged and still points at the sitemap',
            /Sitemap: .*\/sitemap\.xml/.test(robots) && /Disallow: \/admin/.test(robots));

        // ---------------------------------------------------------------- 10. the JSON-LD
        console.log('\n--- 10. the Hospital JSON-LD ---');
        const blocks = hospitalBlocks(home.html);
        check('there is exactly one Hospital block', blocks.length === 1, 'found ' + blocks.length);
        let ld = null;
        try { ld = JSON.parse(blocks[0]); } catch (e) { /* reported by the next check */ }
        check('it parses as JSON', !!ld);
        /*
         * Duplicate keys. JSON.parse silently keeps the last of a repeated key, so comparing the
         * parsed object against itself proves nothing — the raw text has to be counted. Every
         * `"key":` at the same brace depth belongs to the same object, so a repeat within one
         * depth, between the braces that open and close it, is a genuine duplicate.
         */
        check('no object in it has a duplicate key', (() => {
            const text = blocks[0];
            const stack = [new Set()];
            let dup = null;
            for (let i = 0; i < text.length && !dup; i++) {
                const c = text[i];
                if (c === '{') stack.push(new Set());
                else if (c === '}') stack.pop();
                else if (c === '"') {
                    const end = text.indexOf('"', i + 1);
                    if (end === -1) break;
                    const word = text.slice(i + 1, end);
                    i = end;
                    // only a key is followed by a colon
                    if (text.slice(end + 1).trimStart().startsWith(':')) {
                        const here = stack[stack.length - 1];
                        if (here.has(word)) dup = word;
                        here.add(word);
                    }
                }
            }
            return dup === null;
        })());

        check('it is open every day, all day', (() => {
            const o = (ld.openingHoursSpecification || [])[0] || {};
            return o['@type'] === 'OpeningHoursSpecification' && o.opens === '00:00' && o.closes === '23:59' &&
                ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
                    .every(d => (o.dayOfWeek || []).includes(d));
        })(), JSON.stringify(ld && ld.openingHoursSpecification));

        check('it lists doctors as employees', Array.isArray(ld.employee) && ld.employee.length > 0,
            'employees: ' + (ld.employee || []).length);
        check('every employee has a name, a job title and a Person type',
            (ld.employee || []).every(e => e['@type'] === 'Person' && e.name && e.jobTitle));
        check('each one links to their speciality\'s doctor-list page, never a profile URL that 301s',
            (ld.employee || []).every(e => !e.url || /\/find-a-doctor\//.test(e.url)),
            (ld.employee || []).map(e => e.url).join(', '));
        check('photos are absolute URLs',
            (ld.employee || []).every(e => !e.image || /^https?:\/\//.test(e.image)));
        check('no draft doctor appears', (() => {
            const draftNames = ['Dr. Nitin Vyas', 'Dr. Bikramjit Das', 'Dr. Sayan Banerjee', 'Dr. Sanjiban Ghosh'];
            return !(ld.employee || []).some(e => draftNames.includes(e.name));
        })(), (ld.employee || []).map(e => e.name).join(', '));

        check('the contact details are the hospital\'s own',
            ld.telephone === '+91-771-651-5000' &&
            ld.email === 'connect.nbwcccrpr@neotiahealthcare.com' &&
            ld.address.postalCode === '492001' && ld.address.addressLocality === 'Raipur',
            JSON.stringify({ tel: ld.telephone, email: ld.email }));
        check('the X/Twitter handle is exactly as it was',
            (ld.sameAs || []).includes('https://x.com/BNWCCC'));
        check('hasMap is the Google Maps link the Contact page already publishes',
            ld.hasMap === 'https://www.google.com/maps/place/?q=place_id:ChIJaTz8Z7fdKDoRD9j_0XwqSB8', ld.hasMap);
        check('geo is left OUT, because no coordinates exist anywhere on the site',
            ld.geo === undefined);

        // ---------------------------------------------------------------- 11. structure
        console.log('\n--- 11. one main, one H1, no skipped levels, no keywords ---');
        const problems = { main: [], h1: [], skips: [], keywords: [] };
        for (const p of SITEMAP_PAGES.concat(OTHER_PAGES)) {
            const { html } = await get(p);
            if ((html.match(/<main[\s>]/g) || []).length !== 1) problems.main.push(p);
            if (!/<main id="main-content"/.test(html)) problems.main.push(p + ' (id)');
            if (headings(html).filter(([l]) => l === 1).length !== 1) problems.h1.push(p);
            const s = skippedLevels(html);
            if (s.length) problems.skips.push(`${p}: ${s.join('; ')}`);
            if (/name="keywords"/.test(html)) problems.keywords.push(p);
        }
        check('exactly one <main id="main-content"> on every page', problems.main.length === 0, problems.main.join(', '));
        check('exactly one H1 on every page', problems.h1.length === 0, problems.h1.join(', '));
        check('no page skips a heading level', problems.skips.length === 0, problems.skips.join(' | '));
        check('no page renders a meta keywords tag', problems.keywords.length === 0, problems.keywords.join(', '));

        const notFound = await get('/no-such-page-at-all');
        check('even the 404 page is structured properly',
            notFound.status === 404 && skippedLevels(notFound.html).length === 0 &&
            (notFound.html.match(/<main[\s>]/g) || []).length === 1);

        check('the header still carries every other SEO element',
            /<title>/.test(home.html) && /name="description"/.test(home.html) &&
            /property="og:title"/.test(home.html) && /name="twitter:card"/.test(home.html),
            'title/description/og/twitter');

        // the <main> wrapper must not have broken the page it wraps
        check('<main> holds the page content and not the header, footer or pop-ups', (() => {
            const m = home.html.match(/<main id="main-content">([\s\S]*?)<\/main>/);
            if (!m) return false;
            const inside = m[1];
            return !/id="mainHeader"/.test(inside) && !/<footer/.test(inside) &&
                !/class="whatsapp-float/.test(inside) && !/id="requestcallback"/.test(inside);
        })());

        await server.stop();
        server = null;

        // ---------------------------------------------------------------- 3b. consent, OFF
        console.log('\n--- 3b. with the consent setting off, nothing changes ---');
        await db.query(
            `UPDATE content.documents
                SET doc = jsonb_set(doc, '{siteInfo,leadCapture,consentNoticeEnabled}', 'false'::jsonb)
              WHERE key = 'site'`);
        offServer = startServer({ port: PORT + 1 });
        await offServer.ready;
        const offBase = offServer.base;
        const offBooking = await (await fetch(offBase + '/book-an-appointment')).text();
        check('no checkbox renders at all', !/data-consent-box/.test(offBooking));
        check('and no consent wrapper either', !/class="lead-consent"/.test(offBooking));

        const offClient = createClient(offBase);
        await offClient.visit('/book-an-appointment');
        const offStep1 = await offClient.post('/form-sub/book_appointment_submit_step.php', {
            step: '1', fname: 'Switch Off', mobile: '9000001021', form_label: 'booking_page',
            hlink: '/book-an-appointment', nbr_key: 'switch-off-' + Date.now()
        }, { noConsent: true });
        check('a form with no consent field is accepted, exactly as before this change',
            offStep1.status === 200 && offStep1.json.rettype === 'success',
            'status ' + offStep1.status + ' ' + JSON.stringify(offStep1.json).slice(0, 120));
        const offLead = (await db.query(
            `SELECT consent_given, consent_version FROM leads.leads WHERE name = 'Switch Off'`)).rows[0];
        check('the lead records that no box was shown',
            offLead && offLead.consent_given === false && offLead.consent_version !== 'checkbox-1',
            JSON.stringify(offLead));

    } catch (e) {
        check('suite ran without throwing', false, e.message);
        console.error(e);
        if (server) console.error('--- server output ---\n' + server.logs().slice(-2500));
        if (offServer) console.error('--- off-server output ---\n' + offServer.logs().slice(-2000));
    } finally {
        if (server) await server.stop();
        if (offServer) await offServer.stop();
        restoreJsonDb();
        try { await db.close(); } catch (e) { /* pool may already be closed */ }
    }

    summary('Client audit points 1-11 (30 Dec 2026)');
    process.exit(process.exitCode || 0);
})();
