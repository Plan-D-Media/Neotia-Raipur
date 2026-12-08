/**
 * Round 17 content sync (client brochures, December deck).
 *
 * Applies, idempotently, to data/database.seed.json AND data/database.json:
 *   1. The new department-page copy for Maternity & Obstetrics, Gynaecology and
 *      Paediatrics & Neonatology — word for word from
 *      brand-assets/Raipur_Department_Pages_Brochure_Content.md. IVF is not touched.
 *      The replaced Round 8 copy is archived in departments[].contentArchive.round8 and
 *      the removed FAQs in departments[].faqsArchiveRound17, so nothing is lost.
 *   2. siteInfo.address -> the one-fold brochure address (client confirmed), and the
 *      shared contact block's address line to match.
 *   3. siteInfo.contactCards -> the four contact-number cards (one number for all four,
 *      client confirmed). siteInfo.mapEmbedUrl -> same hospital-name + new-address query.
 *
 * Run:  node tools/round17/sync-content.js
 * data/database.json is backed up to data/database.backup-round17-<date>.json first.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');

const MARK = 'Raipur brochures, December deck (Round 17)';
const ADDRESS = 'Mandi Gate, Devendra Nagar, Raipur, Chhattisgarh - 492001';
const OLD_ADDRESS = 'Ward No. 25, Devendra Nagar, Sector 4, Raipur, Chhattisgarh 492001';
const MAP_URL = 'https://www.google.com/maps?q=Neotia+Bhagirathi+Woman+and+Child+Care+Centre%2C+Mandi+Gate%2C+Devendra+Nagar%2C+Raipur%2C+Chhattisgarh+492001&output=embed';

const p = t => ({ type: 'para', text: t });
const li = t => ({ type: 'list', text: t });
const sub = t => ({ type: 'sub', text: t });

const OBS_GYNAE_INTRO = 'The Dept. of Obstetrics & Gynaecology offers the most innovative world-class care available for women with minor as well as complicated medical problems.';
const DEALS_HEADING = 'The Obs & Gynae Department deals with the following:';
const DEALS_LIST = [
    'Maternity',
    'High Risk Maternity including gestational diabetes, hypertension, late age pregnancy and any other related complications',
    'Diagnostic, Operative and Advanced Laparoscopy',
    'Hysterectomy, if need arises',
    'Myomectomy',
    'Hysteroscopy & Laparoscopy',
    'Abdominal Surgery',
    'Day care Surgery',
    'General Surgery'
];

const CONTENT = {
    'maternity-and-obstetrics': {
        intro: { heading: 'Obstetrics & Gynaecology', paras: [OBS_GYNAE_INTRO] },
        lookAfter: {
            heading: 'Here is what we do well – For Women',
            anchor: 'do-well',
            items: ['Maternity & Birthing', 'High-Risk Pregnancy Care', 'Foetal Medicine & Pregnancy Scans']
        },
        cards: [
            {
                id: 'department-of-obstetrics', level: 2, heading: 'Department of Obstetrics',
                blocks: [
                    p('This department is run by renowned specialists who deal with all forms of pregnancy and their related complications, especially with late age, hypertension and stress becoming an inseparable part of our lives.'),
                    p('Our doctors will guide and help you sail through this lifetime experience, smoothly and healthily.'),
                    p('At NBWCCC, Raipur we believe that pregnancy is an exciting time of major change. From the very start, your baby-to-be alters your body and the way you live your daily life. The best way to approach pregnancy, labour, delivery and the postpartum period is to be informed. If you are planning to become pregnant, see your doctor for a preconception care visit. As soon as you suspect you are pregnant, call your doctor, get regular prenatal care, make sure you are well-informed when making decisions and follow a healthy lifestyle. You will be helping your baby have a healthy start in life and also helping yourself feel your best.'),
                    sub('The department also treats pregnancy cases such as:'),
                    li('Late maternal age'),
                    li('Overweight or underweight'),
                    li('Past history of miscarriages and still birth'),
                    li('Pre-existing health conditions, such as high blood pressure, diabetes, etc.'),
                    p('In order to avoid any unforeseen complications, we, at NBWCCC, Raipur, advise you to follow Prenatal Care with your chosen doctor. We conduct Parent Craft Class for expectant mothers where we advise them on diet & nutrition, exercise and lifestyle during the course of pregnancy. Prenatal visits allow the doctor to closely watch your health and your baby’s progress. During these visits, you will undergo examination and the growth of the baby will be monitored. The check-up includes a detailed health history, a physical exam (as may be required), investigations and calculation of expected date of delivery. These prenatal visits will provide a good chance to discuss any questions of concern/apprehensions and learn more about your pregnancy.'),
                    sub(DEALS_HEADING),
                    ...DEALS_LIST.map(li)
                ]
            },
            {
                id: 'painless-delivery', level: 2, heading: 'Painless Delivery',
                blocks: [
                    p('The facility also offers painless delivery options, ensuring a comfortable and stress-free birthing experience for mothers. Equipped with advanced medical technology and a team of highly experienced healthcare professionals, the centre prioritises both the mother and baby’s safety. Personalised care, along with the latest pain management techniques such as epidural and other anaesthesia options, ensures minimal discomfort. The facility is dedicated to providing compassionate and comprehensive maternal and child care in a soothing environment. Painless delivery, often achieved through epidural anaesthesia, offers significant advantages for expecting mothers. It provides effective pain relief during labour, allowing women to remain alert and active participants in the birth process. This method helps reduce stress and anxiety, contributing to a more positive childbirth experience. It also facilitates smoother deliveries by relaxing the pelvic muscles, potentially shortening labour duration. Additionally, painless delivery can be beneficial in managing high blood pressure and reducing the risk of complications for both mother and baby. By minimising pain, women can conserve energy, making it easier to cope with labour and recover postpartum. Overall, painless delivery enhances maternal comfort and supports a safer, more controlled birthing process.')
                ]
            }
        ],
        facility: {
            heading: 'What we have built for better care',
            items: ['Obstetric Ultrasound & Foetal Echo', '24×7 Obstetric & Anaesthesia Support', 'Epidural Pain Relief for Eligible Mothers']
        },
        jumpLinks: [
            { href: '#department-of-obstetrics', label: 'Department of Obstetrics' },
            { href: '#painless-delivery', label: 'Painless Delivery' },
            { href: '#facility', label: 'What we have built for better care' }
        ]
    },

    'gynaecology': {
        intro: { heading: 'Obstetrics & Gynaecology', paras: [OBS_GYNAE_INTRO] },
        lookAfter: {
            heading: 'Here is what we do well – For Women',
            anchor: 'do-well',
            items: ['Gynaecology & PCOS Care', 'Laparoscopy & Hysteroscopy', 'Adolescent & Menopause Care']
        },
        cards: [
            { id: 'deals-with', level: 3, heading: DEALS_HEADING, blocks: DEALS_LIST.map(li) },
            {
                id: 'laparoscopy', level: 2,
                heading: 'The Department of Laparoscopic Surgery treats all forms of gynaecological disorders a woman may face at any stage of her life.',
                blocks: [
                    p('Laparoscopy is a procedure to look inside the abdomen by using a Laparoscope. A Laparoscope is like a thin telescope with a light source. It is used to light up and magnify the structures inside the abdomen. A Laparoscope is passed into the abdomen through a small incision (cut) in the skin.'),
                    p('Frequent problems that cannot be discovered by external physical examination can be discovered by Laparoscopy & Hysteroscopy, which provide a direct look into the pelvic organs. These procedures are recommended for both diagnostic (looking into) and operative (looking and treating) purposes.'),
                    p('Diagnostic Laparoscopy is suggested to look at the outside of the uterus, ovaries, fallopian tubes and internal pelvic area.'),
                    p('Diagnostic Hysteroscopy is used to look inside the uterine cavity. If an abnormal condition is detected during the diagnostic procedure, operative laparoscopy or hysteroscopy can be performed to correct it and avoid a second surgery.'),
                    p('Diagnostic Hysteroscopy is a useful procedure to evaluate women with infertility, recurrent miscarriage and abnormal uterine bleeding. Diagnostic Hysteroscopy is used to examine the uterine cavity and is helpful in diagnosing abnormal uterine conditions such as fibroids, scarring, polyps and congenital malformations.'),
                    p('Diagnostic Laparoscopy helps surgeons diagnose many gynaecological problems including Endometriosis, Uterine Fibroids & other structural abnormalities, Ovarian Cysts, Adhesions and Ectopic Pregnancy.'),
                    p('Operative Laparoscopy helps in the removal of adhesions from around the fallopian tubes and ovaries, opening blocked tubes, removing ovarian cysts and treating ectopic pregnancy. Endometriosis can also be removed or ablated from the outside of the ovaries, uterus and the peritoneum. Operative laparoscopy can also be used to remove diseased ovaries and can assist in the performance of Hysterectomy.')
                ]
            },
            {
                id: 'conditions', level: 3, heading: 'Some common conditions which can be viewed by laparoscopy include:',
                blocks: ['Endometriosis', 'Pelvic inflammatory diseases', 'Ectopic pregnancy', 'Ovarian cysts', 'Uterine fibroids / Polyps'].map(li)
            },
            {
                id: 'advantages', level: 3, heading: 'Advantages of Laparoscopic Surgery:',
                blocks: ['Less pain following the procedure', 'Less risk of complications', 'A shorter hospital stay', 'A quicker recovery', 'A much smaller scar'].map(li)
            }
        ],
        facility: { heading: 'What we have built for better care', items: ['Laparoscopy & Hysteroscopy Facilities'] },
        jumpLinks: [
            { href: '#deals-with', label: DEALS_HEADING.replace(/:$/, '') },
            { href: '#conditions', label: 'Some common conditions' },
            { href: '#advantages', label: 'Advantages of Laparoscopic Surgery' }
        ]
    },

    'paediatrics-and-neonatology': {
        intro: {
            heading: 'Paediatrics & Neonatology',
            paras: [
                'The Department of Paediatrics & Neonatology at Neotia Bhagirathi Woman and Child Care Centre, Raipur, has carved out a niche for itself since its inception.',
                'The department is providing excellent care at par with international standards in a wide range of complicated cases, some of which have been referred from far-flung areas.',
                'The department has round-the-clock coverage of experienced resident medical officers, senior paediatricians and paramedical staff to tackle any high-risk case.',
                'The department is equipped with critical care resuscitation trolley, suction apparatus, centralised oxygen supply, intubation sets, emergency drugs, nebulizers, cardiac monitor, pulse oximeter and infusion pump.',
                'The Paediatric ward is brightly coloured with a view to make the children feel happy. There is also a library within the ward from where children can take books or their parents can read out to them. There is also a canvas for admitted children so that they can paint and put up their paintings for display. Such activities entertain children while they undergo treatment and they do not feel the discomfort of staying away from home.'
            ]
        },
        lookAfter: {
            heading: 'Here is what we do well – For Children',
            anchor: 'do-well',
            items: ['Neonatology & Level III NICU', 'Paediatric Consultations', 'Paediatric Surgery', 'Vaccination & Growth Monitoring', 'Breastfeeding & Newborn Support', '24×7 Paediatric & Neonatal Urgent Care']
        },
        cards: [
            {
                id: 'nicu-scbu', level: 2,
                heading: 'Department of NICU (Neonatal Intensive Care Unit) and SCBU (Special Care Baby Unit)',
                blocks: [
                    p('New parents eagerly look forward to bringing their baby home, so it can be frightening if the newborn needs to be admitted to the Neonatal Intensive Care Unit.'),
                    p('Babies from birth to 30 days are admitted to the NICU if they are born prematurely or they show signs of a problem in the first few days of life or there is any difficulty during the delivery.'),
                    p('The department provides and coordinates medical care including High Frequency Ventilation and a full range of neonatal subspeciality services for high-risk newborns.'),
                    sub('The NICU at NBWCCC is a Level III (tertiary) provider of newborn services, offering various levels of care covering:'),
                    li('Intensive'), li('Intermediate'), li('Isolation'), li('Continuing Care'),
                    sub('In addition to conventional aspects of newborn Intensive care, other capabilities include:'),
                    li('Bedside pulmonary function testing'),
                    li('High frequency oscillatory ventilation'),
                    li('Parent liaison services in a compassionate and developmental environment'),
                    li('24-hour in-house coverage by experienced and certified neonatologists'),
                    sub('Babies are admitted to NICU post-delivery in the following instances:'),
                    li('Prematurely born'), li('Low birth weight'), li('Bleeding in the brain'), li('Gut and digestive disorders'),
                    li('Eye problems'), li('Jaundice'), li('Anaemia'), li('Infections'), li('Any congenital anomaly'),
                    p('The NICU at NBWCCC is equipped with warmer and air conditioners to maintain a thermoneutral environment and all the beds at NICU are supported with individual servo-controlled radiant warmers. The NICU has neonatal trolleys, ventilators, vital signs monitor, blood saturation monitors, phototherapy units, centralised oxygen supply, pulse oximeter, apnea monitor, cardiac monitor, CPAP, syringe pumps and infusion pumps.'),
                    p('The phototherapy effectively treats babies born with jaundice. At NBWCCC we use high-efficiency phototherapy units to treat jaundice in newborns. In addition to this, there is a facility for exchange transfusion for even more serious jaundice in babies.'),
                    p('We have ventilators in 1:1 ratio, Dräger Babylog 8000 plus at NICU, which are most suitable for premature babies who require ventilator care, surfactant therapy as required in critical cases supplemented with availability of round-the-clock portable X-ray facility. All of these have helped improve the survival rate of pre-term babies with respiratory problems.'),
                    p('Our excellent team of highly trained nursing staff and post graduate qualified doctors provide evidence-based care to our babies including critical procedures such as abdominal paracentesis, chest tube drainage, central line insertion, umbilical arterial and venous catheterisation as and when required.'),
                    p('At NBWCCC, we have specially skilled and trained nursing staff in the ratio of 1:1 who provide round-the-clock-care to these critical newborns.'),
                    p('The department is supported round-the-clock by Postgraduate Medical Officers who extend assistance to the consultants. The nursing staff is specifically trained to handle babies in this department and each one of them is selected after passing through a stringent selection process.'),
                    p('NBWCCC runs the Neonatal Programme by which a transport team comprising of a neonatologist and a NICU registered nurse retrieves a baby born outside and brings it to the NICU for intensive care.')
                ]
            },
            {
                id: 'key-features', level: 2, heading: 'Key features',
                blocks: [
                    li('Continuous monitoring with sophisticated multi-parameter monitors'),
                    li('Neonatal incubators (both open and closed care systems)'),
                    li('Sophisticated high-frequency neonatal ventilators'),
                    li('CPAP: Dedicated Nasal CPAP drivers'),
                    li('Neonatal Emergency Transport System'),
                    li('Blood gas analyser to assist in ventilator management'),
                    li('Digital syringe and Infusion pumps'),
                    li('Piped medical gases and Suction Transport Incubator'),
                    p('The NICU is complemented by a Special Care Baby Unit (SCBU) where relatively well babies are admitted. The SCBU has precision infant warmers, photo therapy equipment, accurate fluid and oxygen delivery systems.')
                ]
            },
            {
                id: 'specialities', level: 2, heading: 'Paediatric Specialities at NBWCCC Raipur include the following:',
                blocks: ['Clinical Psychology', 'Endocrinology', 'Surgery', 'Haematology', 'Neonatology Chest Care Cardiology',
                         'Neurology', 'Plastic and Reconstructive Surgery', 'Parenting Class', 'Counselling'].map(li)
            }
        ],
        facility: {
            heading: 'What we have built for better care',
            items: ['Advanced Incubators & Newborn Warmers', 'Neonatal Ventilation, including HFOV', 'LED Phototherapy']
        },
        jumpLinks: [
            { href: '#nicu-scbu', label: 'NICU and SCBU' },
            { href: '#key-features', label: 'Key features' },
            { href: '#specialities', label: 'Paediatric Specialities' }
        ]
    }
};

const CONTACT_CARDS = [
    { key: 'emergency', label: 'Emergency No.', tone: 'orange', icon: 'siren', numbers: [{ display: '0771 6515000', tel: '+917716515000' }] },
    { key: 'appointment', label: 'Appointment No.', tone: 'blue', icon: 'calendar-tick', numbers: [{ display: '0771 6515000', tel: '+917716515000' }] },
    { key: 'opd', label: 'OPD No.', tone: 'orange', icon: 'clipboard', numbers: [{ display: '0771 6515000', tel: '+917716515000' }] },
    { key: 'diagnostic', label: 'Diagnostic No.', tone: 'blue', icon: 'monitor', numbers: [{ display: '0771 6515000', tel: '+917716515000' }] }
];

function apply(file) {
    const full = path.join(ROOT, file);
    const raw = fs.readFileSync(full, 'utf8');
    const db = JSON.parse(raw);

    for (const [slug, parts] of Object.entries(CONTENT)) {
        const d = db.departments.find(x => x.slug === slug);
        if (!d) { console.log(`  ${file}: ${slug} MISSING`); continue; }
        const old = d.content || {};
        if (old.source !== MARK) {
            d.contentArchive = { ...(d.contentArchive || {}), round8: old };
        }
        d.content = {
            version: 4,
            source: MARK,
            importedOn: new Date().toISOString().slice(0, 10),
            h1: old.h1 || d.name,
            heroLine: '',
            buttons: (d.contentArchive.round8 && d.contentArchive.round8.buttons) || old.buttons || ['Book a consultation', 'Find a doctor'],
            cardsHeading: '',
            // Round 17 follow-up: the client asked for the key-facts band back on these
            // pages (Level 3 NICU / 100 beds / 24x7 Emergency cover / Since 2002), in its
            // pre-Round-17 component and position — so hideFacts is gone.
            sharedDept: true,
            intro: parts.intro,
            lookAfter: parts.lookAfter,
            cards: parts.cards,
            facility: parts.facility,
            alert: null,
            jumpLinks: parts.jumpLinks,
            book: (d.contentArchive.round8 && d.contentArchive.round8.book) || old.book
        };
        if ((d.faqs || []).length) {
            d.faqsArchiveRound17 = d.faqs;
            d.faqs = [];
        }
        console.log(`  ${file}: ${slug} content set (${parts.cards.length} cards), faqs ${d.faqsArchiveRound17 ? d.faqsArchiveRound17.length + ' archived' : 'none'}`);
    }

    db.siteInfo.address = ADDRESS;
    db.siteInfo.mapEmbedUrl = MAP_URL;
    db.siteInfo.contactCards = CONTACT_CARDS;
    // Round 17 follow-up: one confirmed number for every hospital line (client), so the
    // emergency / OPD / diagnostics slots carry it too and nothing renders "To be confirmed".
    db.siteInfo.emergencyNumbers = ['0771 6515000'];
    db.siteInfo.opdEnquiriesNumber = '0771 6515000';
    db.siteInfo.diagnosticsNumber = '0771 6515000';
    // hideFacts removed again on re-runs of older data
    for (const slug of Object.keys(CONTENT)) {
        const d = db.departments.find(x => x.slug === slug);
        if (d && d.content && d.content.hideFacts) delete d.content.hideFacts;
    }
    if (db.sharedBlocks && db.sharedBlocks.contact) {
        db.sharedBlocks.contact.items = db.sharedBlocks.contact.items.map(it => it === OLD_ADDRESS ? ADDRESS : it);
    }

    fs.writeFileSync(full, JSON.stringify(db, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
    console.log(`  ${file}: siteInfo address/map/contactCards updated`);
}

const localDb = path.join(ROOT, 'data', 'database.json');
if (fs.existsSync(localDb)) {
    const backup = path.join(ROOT, 'data', `database.backup-round17-${new Date().toISOString().slice(0, 10)}.json`);
    if (!fs.existsSync(backup)) fs.copyFileSync(localDb, backup);
    console.log('backup:', path.basename(backup));
}

apply('data/database.seed.json');
if (fs.existsSync(localDb)) apply('data/database.json');
console.log('done');
