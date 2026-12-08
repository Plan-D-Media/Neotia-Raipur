/**
 * Round 20: put the Guwahati About Us page's body content (client-approved,
 * Pratik) onto the Raipur About page, with "Guwahati" replaced by "Raipur".
 *
 * The copy lives in the `pages` entry for /about (slug "about"): `heading` is
 * the hero H1, `subheading` the hero line, `content` the body HTML, so the
 * admin page editor (/admin/pages/edit/38 — "HTML & Text Supported") can edit
 * every block. frontend/views/about.ejs renders these fields and keeps its old
 * hardcoded copy only as the fallback when the CMS fields are empty.
 *
 * Swaps made to the copied text (and nothing else):
 *   - "Guwahati" -> "Raipur" (H1, first body paragraph, legacy paragraph)
 *   - the legacy H2 drops "in Guwahati" entirely until Pratik confirms the
 *     "in Raipur" version (reports/round-20.md, "Left out")
 * Never copied: the Guwahati contact band (+91-361-7115000, Tripura Road,
 * Jayanagar), the "Book Appointment" button target, any image.
 * siteInfo is never touched; the script proves it byte-for-byte.
 *
 * Idempotent. Backs up the local DB before writing. Run with the server
 * stopped or restart it afterwards (in-memory DB).
 *
 * Usage: node tools/round20/sync-content.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const MARK = 'guwahati.neotiahospital.com/about-us (client-approved, Round 20)';
const SLUG = 'about';

const HEADING = 'Trusted Women’s and Child Healthcare Specialists in Raipur';
const SUBHEADING = 'Dedicated IVF and Reproductive Medicine, maternity, neonatal, and paediatric care focused on protecting every precious stage of life.';

const CONTENT = `<section class="section-padding about-block" id="about-care">
    <div class="container">
        <h2 class="section-heading text-center mb-4">Care That Understands Every Stage of Life</h2>
        <p>At Neotia Bhagirathi Woman and Child Care Centre, Raipur, care is built on understanding- of people, of life stages and of what truly matters during them.</p>
        <p>From planning for parenthood to caring for a growing child, these moments deserve more than routine treatment. They need focused attention, specialised knowledge and a reassuring presence. That is the approach we bring to every patient we serve.</p>
    </div>
</section>

<section class="section-padding about-block about-block--grey" id="about-legacy">
    <div class="container">
        <h2 class="section-heading text-center mb-4">A Trusted Legacy of Women and Child Healthcare Services</h2>
        <p>Our journey began in Kolkata in 2002 with a simple yet powerful vision- to create a centre dedicated entirely to women and children. Over the years, Neotia Bhagirathi has grown into a name families trust, known for compassionate women and child healthcare services, clinical expertise, and a patient-first approach. This legacy now extends to Raipur, where our experienced gynaecologists and paediatric healthcare specialists continue to provide advanced maternity, neonatal, and child healthcare services with the same values that have guided us for over two decades.</p>
    </div>
</section>

<section class="section-padding about-block" id="about-expertise">
    <div class="container">
        <h2 class="section-heading text-center mb-4">Expertise You Can Rely On</h2>
        <p>They ensure every patient feels heard, supported, and confidently guided at every step.</p>
        <ul>
            <li>Experienced doctors dedicated to women’s and children’s health</li>
            <li>A thoughtful approach that balances expertise with compassion</li>
            <li>Advanced diagnostics supporting accurate and timely decisions</li>
            <li>Well-structured clinical practices focused on safety and consistency</li>
            <li>Personalised consultations that offer clarity and reassurance</li>
        </ul>
    </div>
</section>

<section class="section-padding about-block about-block--grey" id="about-facilities">
    <div class="container">
        <h2 class="section-heading text-center mb-4">Facilities That Support Better Care</h2>
        <p>Our infrastructure is designed to support both clinical excellence and patient comfort.</p>
        <ul>
            <li>Modern labour and delivery suites</li>
            <li>Dedicated neonatal intensive care units (NICU)</li>
            <li>Specialised fertility and IVF services</li>
            <li>Integrated departments for seamless care</li>
            <li>A calm, supportive environment for patients and families</li>
        </ul>
    </div>
</section>

<section class="section-padding about-block" id="about-why">
    <div class="container">
        <h2 class="section-heading text-center mb-4">Why Families Choose Neotia Bhagirathi</h2>
        <div class="row g-4">
            <div class="col-lg-3 col-sm-6">
                <div class="about-us-card about-us-card--family">
                    <h3>Focused Specialisation</h3>
                    <p>Care designed specifically for women and children at every stage</p>
                </div>
            </div>
            <div class="col-lg-3 col-sm-6">
                <div class="about-us-card about-us-card--family">
                    <h3>Trusted Experience</h3>
                    <p>Over two decades of legacy carried forward from Kolkata</p>
                </div>
            </div>
            <div class="col-lg-3 col-sm-6">
                <div class="about-us-card about-us-card--family">
                    <h3>Confidence Through Expertise</h3>
                    <p>Skilled specialists who guide you with clarity and care</p>
                </div>
            </div>
            <div class="col-lg-3 col-sm-6">
                <div class="about-us-card about-us-card--family">
                    <h3>Support Beyond Treatment</h3>
                    <p>A reassuring environment built on trust, empathy and understanding</p>
                </div>
            </div>
        </div>
    </div>
</section>

<section class="section-padding about-block pb-0" id="about-cta">
    <div class="container text-center">
        <h2 class="section-heading mb-3">Take the First Step with Confidence</h2>
        <p>Whether you are planning for parenthood, seeking specialised care or looking for guidance for your child’s health, the right support can make all the difference.</p>
        <p class="about-promise">Connect with us and begin your journey with care you can trust.</p>
    </div>
</section>`;

function syncFile(file) {
    const raw = fs.readFileSync(file, 'utf8');
    const db = JSON.parse(raw);
    const page = (db.pages || []).find(p => p.slug === SLUG);
    if (!page) { console.log(`${path.basename(file)}: no "${SLUG}" page — skipped`); return; }

    const already = page.contentSource === MARK
        && page.heading === HEADING && page.subheading === SUBHEADING && page.content === CONTENT;
    if (already) { console.log(`${path.basename(file)}: already synced — unchanged`); return; }

    // local DB backup before the first write to it
    if (path.basename(file) === 'database.json') {
        const stamp = new Date().toISOString().slice(0, 10);
        const backup = path.join(ROOT, 'data', `database.backup-round20-${stamp}.json`);
        if (!fs.existsSync(backup)) { fs.copyFileSync(file, backup); console.log('backed up local DB ->', path.basename(backup)); }
    }

    const siteInfoBefore = JSON.stringify(db.siteInfo);

    // archive the pre-Round-20 values once, so the old page can be restored
    if (page.contentSource !== MARK && !page.round20prev) {
        page.round20prev = { heading: page.heading || '', subheading: page.subheading || '', content: page.content || '' };
    }
    page.heading = HEADING;
    page.subheading = SUBHEADING;
    page.content = CONTENT;
    page.contentSource = MARK;

    if (JSON.stringify(db.siteInfo) !== siteInfoBefore) throw new Error('siteInfo changed — refusing to write');
    fs.writeFileSync(file, JSON.stringify(db, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
    console.log(`${path.basename(file)}: about page synced (source: ${MARK})`);
}

for (const f of ['database.seed.json', 'database.json']) {
    const file = path.join(ROOT, 'data', f);
    if (fs.existsSync(file)) syncFile(file);
    else console.log(`${f}: not present — skipped`);
}
console.log('done');
