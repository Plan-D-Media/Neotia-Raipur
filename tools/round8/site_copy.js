/*
 * Round 8, follow-up: two copy changes outside the four speciality pages.
 *
 *     node tools/round8/site_copy.js        (server stopped)
 *
 * 1. siteInfo.address becomes the address in the client's document, exactly:
 *       "Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001"
 *    That is the one string the footer, /contact and the Hospital JSON-LD all read, so all three
 *    change together and none of their markup is touched. siteInfo.addressNote ("Pin code to be
 *    confirmed by the client (Round 5)") is cleared: the document supplies the pin code.
 *
 * 2. departments[].tagline — the line the homepage speciality tabs and /specialities show —
 *    becomes each page's hero line from the document, word for word. The Round 5 taglines are
 *    already kept in departments[].contentArchive.round5.tagline.
 *
 * Both data files are written, so the Vercel review link matches the development site.
 * Safe to run twice.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DB = path.join(ROOT, 'data', 'database.json');
const SEED = path.join(ROOT, 'data', 'database.seed.json');

const ADDRESS = 'Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001';
const SLUGS = ['maternity-and-obstetrics', 'gynaecology', 'paediatrics-and-neonatology', 'ivf-and-reproductive-medicine'];

// Pages whose tab shows only the first sentence of the hero line. Maternity's hero line is two
// sentences and 173 characters — it fitted the card, but it filled it where the others leave
// white space, so the tab shows the opening sentence only. Still the document's words, unchanged.
const FIRST_SENTENCE_ONLY = new Set(['maternity-and-obstetrics']);

/** The first sentence of a line, cut at the first ". " and keeping the full stop. */
function firstSentence(line) {
    const at = String(line).indexOf('. ');
    return at === -1 ? String(line) : String(line).slice(0, at + 1);
}

function applyTo(data, label) {
    console.log(`  [${label}]`);

    const site = data.siteInfo || {};
    console.log(`    address: ${JSON.stringify(site.address)}`);
    console.log(`          -> ${JSON.stringify(ADDRESS)}`);
    site.address = ADDRESS;
    if (site.addressNote) {
        console.log(`    addressNote cleared: ${JSON.stringify(site.addressNote)} (the document gives the pin code)`);
        site.addressNote = '';
    }

    for (const slug of SLUGS) {
        const dept = (data.departments || []).find(d => d.slug === slug);
        if (!dept) { console.warn(`    [warn] no department ${slug}`); continue; }
        const heroLine = dept.content && dept.content.version === 4 ? dept.content.heroLine : '';
        if (!heroLine) { console.warn(`    [warn] ${slug} has no version-4 hero line — tagline left alone`); continue; }
        const line = FIRST_SENTENCE_ONLY.has(slug) ? firstSentence(heroLine) : heroLine;
        if (dept.tagline === line) { console.log(`    ${slug} tagline already correct`); continue; }
        console.log(`    ${slug} tagline:`);
        console.log(`        from ${JSON.stringify(dept.tagline)}`);
        console.log(`          to ${JSON.stringify(line)}`);
        dept.tagline = line;
    }
}

function main() {
    for (const [file, label] of [[DB, 'data/database.json'], [SEED, 'data/database.seed.json']]) {
        if (!fs.existsSync(file)) { console.error(`Missing ${file}`); process.exitCode = 1; return; }
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        applyTo(data, label);
        fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    }
    console.log('Done. Restart the server.');
}

main();
