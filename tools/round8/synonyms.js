/*
 * Round 8: add the search terms the client's new department-page content introduces.
 *
 *     node tools/round8/synonyms.js
 *
 * Only adds; nothing is removed, so every term that already brought visitors to these pages
 * still does. Terms already present (any case) are skipped. data/search-synonyms.json reloads
 * itself when the file changes, so the server does not have to restart.
 *
 * "ivf" stays on ivf-and-reproductive-medicine: that page's list is only extended.
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', '..', 'data', 'search-synonyms.json');

// Lay terms and clinical words from the Round 8 document, per page.
const ADD = {
    specialities: {
        'maternity-and-obstetrics': [
            'parent craft', 'parent craft class', 'parentcraft', 'antenatal class', 'antenatal classes',
            'birth preparation', 'breathing for labour', 'gestational diabetes', 'diabetes in pregnancy',
            'high blood pressure in pregnancy', 'pre eclampsia', 'preeclampsia', 'miscarriage', 'stillbirth',
            'pre pregnancy check up', 'planning a pregnancy', 'pregnancy planning', 'first pregnancy visit',
            'expected date of delivery', 'edd', 'baby movements', 'reduced foetal movements',
            'epidural anaesthesia', 'painless birth', 'labour pain relief', 'postnatal check up',
            'newborn warmer', 'scbu', 'special care baby unit'
        ],
        gynaecology: [
            'pelvic infection', 'pelvic inflammatory disease', 'pid', 'ectopic pregnancy', 'polyps',
            'uterine polyps', 'myomectomy', 'hysterectomy', 'day care procedure', 'day care surgery',
            'keyhole surgery', 'diagnostic laparoscopy', 'operative laparoscopy', 'blocked tubes',
            'adhesions', 'heavy bleeding', 'painful periods', 'bleeding after menopause',
            'bleeding between periods', 'pelvic pain', 'ovarian cysts', 'first period'
        ],
        'paediatrics-and-neonatology': [
            'scbu', 'special care baby unit', 'cpap', 'nasal cpap', 'hfov', 'neonatal ventilator',
            'blood gas analyser', 'infusion pump', 'led phototherapy', 'growth monitoring',
            'paediatric endocrinology', 'paediatric cardiology', 'paediatric haematology',
            'clinical psychology', 'child counselling', 'parenting class', 'breathing difficulty',
            'fast breathing', 'wet nappies', 'not feeding', 'drowsy baby', 'rash that does not fade',
            'fever in a newborn', 'specialist clinic for children'
        ],
        'ivf-and-reproductive-medicine': [
            'fertility care', 'fertility consultation', 'trying for a baby', 'blocked tubes',
            'tests for both partners', 'male fertility', 'hysteroscopy for infertility',
            'laparoscopy for infertility', 'fertility tests'
        ]
    },
    aliases: {
        gynaecology: ['Laparoscopy', 'Hysteroscopy', 'PCOS', 'Fibroids', 'Endometriosis'],
        // "SCBU" deliberately stays out of this list: the Maternity facility bullet mentions the unit,
        // but the NICU / SCBU section belongs to Paediatrics & Neonatology, whose alias list has it.
        'maternity-and-obstetrics': ['Epidural', 'Painless delivery', 'Antenatal care'],
        'paediatrics-and-neonatology': ['Growth monitoring'],
        'ivf-and-reproductive-medicine': ['Fertility care']
    }
};

function main() {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    let added = 0;
    for (const section of ['specialities', 'aliases']) {
        for (const [slug, terms] of Object.entries(ADD[section] || {})) {
            const list = data[section][slug];
            if (!Array.isArray(list)) { console.warn(`  [warn] no ${section}.${slug} — skipped`); continue; }
            const have = new Set(list.map(t => t.toLowerCase()));
            const fresh = terms.filter(t => !have.has(t.toLowerCase()));
            list.push(...fresh);
            added += fresh.length;
            console.log(`  ${section}.${slug}: +${fresh.length} (${list.length} total)`);
        }
    }
    data._round8 = 'Round 8: terms from the client\'s final department-page document (laparoscopy, hysteroscopy, PCOS, fibroids, endometriosis, NICU/SCBU, vaccination, fertility, epidural, painless delivery and the lay phrasings around them). Nothing was removed.';
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf8');
    console.log(`Added ${added} search term(s) to ${path.relative(process.cwd(), FILE)}`);
}

main();
