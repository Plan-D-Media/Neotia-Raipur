/*
 * Round 7: replace the doctor roster with the client's 7 verified Raipur doctors.
 * Source: Attachments_sent_by_client/Raipur_Doctor_Pages_Content.html (doctor information
 * form responses, 25 Nov – 2 Dec 2026). Every value below is copied from it word for word;
 * "(… to confirm)" notes become [TBC: …] gaps for the existing TBC system.
 *
 * Run with the server STOPPED. It:
 *   1. backs up data/database.json -> data/database.backup-round7-doctors.json (git-ignored)
 *   2. moves the old roster (72 doctors) to data/doctors-archive.json (not rendered; the
 *      server 301s their /doctor/<slug> URLs to /find-a-doctor)
 *   3. writes the 7 new doctors into data/database.json AND data/database.seed.json
 *   4. rewrites data/name-variants.json groups for the new roster (generic rules kept)
 * Idempotent: a second run refuses to archive the new roster over the old one.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DB_FILE = path.join(ROOT, 'data', 'database.json');
const SEED_FILE = path.join(ROOT, 'data', 'database.seed.json');
const BACKUP_FILE = path.join(ROOT, 'data', 'database.backup-round7-doctors.json');
const ARCHIVE_FILE = path.join(ROOT, 'data', 'doctors-archive.json');
const VARIANTS_FILE = path.join(ROOT, 'data', 'name-variants.json');

const PLACEHOLDER = '/img/doctor-placeholder.svg';
const OPD_DAYS_TBC = '[TBC: OPD days to confirm]';

// A profile's overview holds the About paragraph and the "Area of expertise" chip section;
// the page template splits it at its own <h4> headings (backend/lib/doctor-profile.js).
const esc = s => s.replace(/&/g, '&amp;');
function overview(about, expertise) {
    return `<p>${esc(about)}</p>\n<h4>Area of expertise</h4>\n<p>${esc(expertise)}</p>`;
}

const DOCTORS = [
    {
        id: 1, slug: 'dr-veronica-yuel', name: 'Dr. Veronica Yuel',
        speciality: 'Obstetrics & Gynaecology', designation: 'Clinical Head',
        experience: '25 years', qualifications: 'MBBS, MD, DNB', regNo: '344/2011',
        image: PLACEHOLDER, bannerImage: '',
        departments: ['maternity-and-obstetrics', 'gynaecology'],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '10 AM to 5 PM', type: '' }],
        overview: overview("Dr. Veronica Yuel is Clinical Head of Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. She has 25 years of experience in obstetrics and gynaecology, with a focus on gynaecology. She holds MBBS, MD and DNB degrees and leads the centre's women's health team.", 'Gynaecology'),
        seoTitle: 'Dr. Veronica Yuel | Clinical Head, Obstetrics & Gynaecology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Veronica Yuel, Clinical Head in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, MD, DNB. Book a consultation.',
        awards: []
    },
    {
        id: 2, slug: 'dr-ritu-s-haripriya', name: 'Dr. Ritu S Haripriya',
        speciality: 'Obstetrics & Gynaecology', designation: 'Senior Consultant',
        experience: '20 years', qualifications: 'MBBS, DNB', regNo: 'MP [TBC: registration number to confirm]',
        image: PLACEHOLDER, bannerImage: '',
        departments: ['maternity-and-obstetrics', 'gynaecology'],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '10 AM to 6 PM', type: '' }],
        overview: overview('Dr. Ritu S Haripriya is a Senior Consultant in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. She has 20 years of experience, with a focus on obstetrics and pregnancy care. She holds MBBS and DNB degrees.', 'Obstetrics'),
        seoTitle: 'Dr. Ritu S Haripriya | Senior Consultant, Obstetrics & Gynaecology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Ritu S Haripriya, Senior Consultant in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, DNB. Book a consultation.',
        awards: []
    },
    {
        id: 3, slug: 'dr-geeta-agrawal', name: 'Dr. Geeta Agrawal',
        speciality: 'Obstetrics & Gynaecology', designation: 'Consultant',
        experience: '17 years', qualifications: 'MBBS, MD', regNo: '302/2005',
        image: PLACEHOLDER, bannerImage: '',
        departments: ['maternity-and-obstetrics', 'gynaecology'],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '10 AM to 5 PM', type: '' }],
        overview: overview('Dr. Geeta Agrawal is a Consultant in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. She has 17 years of experience and is a laparoscopic surgeon. She holds MBBS and MD degrees.', 'Laparoscopic surgery'),
        seoTitle: 'Dr. Geeta Agrawal | Consultant, Obstetrics & Gynaecology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Geeta Agrawal, Consultant in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, MD. Book a consultation.',
        awards: []
    },
    {
        id: 4, slug: 'dr-aanchal-agrawal', name: 'Dr. Aanchal Agrawal',
        speciality: 'Obstetrics & Gynaecology', designation: 'Consultant',
        experience: '7 years', qualifications: 'MBBS, DGO', regNo: '137/2021',
        image: PLACEHOLDER, bannerImage: '',
        departments: ['maternity-and-obstetrics', 'gynaecology'],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '10 AM to 5 PM', type: '' }],
        overview: overview('Dr. Aanchal Agrawal is a Consultant in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. She has 7 years of experience in obstetrics and gynaecology. She holds MBBS and DGO qualifications.', 'Obstetrics & Gynaecology'),
        seoTitle: 'Dr. Aanchal Agrawal | Consultant, Obstetrics & Gynaecology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Aanchal Agrawal, Consultant in Obstetrics & Gynaecology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, DGO. Book a consultation.',
        awards: []
    },
    {
        id: 5, slug: 'dr-anuj-gautam', name: 'Dr. Anuj Gautam',
        speciality: 'Paediatrics & Neonatology', designation: 'Consultant',
        experience: '8 years', qualifications: 'MBBS, MD', regNo: 'CGMC 11298/2021',
        image: PLACEHOLDER, bannerImage: '',
        departments: ['paediatrics-and-neonatology'],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '4 PM to 6 PM', type: '' }],
        overview: overview('Dr. Anuj Gautam is a Consultant in Paediatrics at Neotia Bhagirathi Woman and Child Care Centre, Raipur. He has 8 years of experience, with a focus on neonatal and paediatric intensive care (NICU and PICU). He holds MBBS and MD degrees.', 'Neonatal and paediatric intensive care (NICU & PICU)'),
        seoTitle: 'Dr. Anuj Gautam | Consultant, Paediatrics & Neonatology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Anuj Gautam, Consultant in Paediatrics & Neonatology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, MD. Book a consultation.',
        awards: []
    },
    {
        id: 6, slug: 'dr-nikita-agarwal', name: 'Dr. Nikita Agarwal',
        speciality: 'Paediatrics & Neonatology', designation: 'Consultant',
        experience: '6 years [TBC: the form also says 10 years; to confirm]', qualifications: 'MBBS, DNB, DAA', regNo: 'CGMC 7047/2016',
        image: PLACEHOLDER, bannerImage: '',
        departments: ['paediatrics-and-neonatology'],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '10 AM to 6 PM', type: '' }],
        overview: overview('Dr. Nikita Agarwal is a Consultant in Paediatrics at Neotia Bhagirathi Woman and Child Care Centre, Raipur. She cares for newborns, children and adolescents. She holds MBBS, DNB and DAA qualifications.', 'Paediatrics'),
        seoTitle: 'Dr. Nikita Agarwal | Consultant, Paediatrics & Neonatology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Nikita Agarwal, Consultant in Paediatrics & Neonatology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, DNB, DAA. Book a consultation.',
        awards: []
    },
    {
        id: 7, slug: 'dr-parul-koumarya', name: 'Dr. Parul Koumarya',
        speciality: 'Radiology', designation: 'Radiologist',
        experience: '6 years', qualifications: 'MBBS, DMRD, DNB (Radiodiagnosis)', regNo: '6644/2016',
        image: PLACEHOLDER, bannerImage: '',
        departments: [],
        opdSchedule: [{ days: OPD_DAYS_TBC, time: '10 AM to 6 PM', type: '' }],
        overview: overview('Dr. Parul Koumarya is a Radiologist at Neotia Bhagirathi Woman and Child Care Centre, Raipur. She has 6 years of experience in radiology and diagnostic imaging. She holds MBBS, DMRD and DNB (Radiodiagnosis) qualifications.', 'Radiology'),
        seoTitle: 'Dr. Parul Koumarya | Radiologist, Radiology | Neotia Bhagirathi Raipur',
        seoDescription: 'Dr. Parul Koumarya, Radiologist in Radiology at Neotia Bhagirathi Woman and Child Care Centre, Raipur. MBBS, DMRD, DNB (Radiodiagnosis). Book a consultation.',
        awards: []
    }
];

// Spelling variants for the new roster (search equivalences; the old roster's groups go with it).
const VARIANTS = {
    _comment: 'Common spelling variants of the Raipur roster’s names (Round 7), applied as equivalences by the site search (lib/search/index.js). `groups`: every member matches every other member. `rules`: generic rewrites applied to every name token (b/v at the start of a name; the -jee / -ji / -gee endings). Edit freely; the search index reloads when this file changes.',
    groups: [
        ['veronica', 'veronika'],
        ['yuel', 'yule', 'yuell'],
        ['ritu', 'reetu', 'rithu'],
        ['haripriya', 'haripria'],
        ['geeta', 'gita', 'geetha'],
        ['agarwal', 'agrawal', 'aggarwal', 'agarwala'],
        ['aanchal', 'anchal'],
        ['anuj', 'anooj'],
        ['gautam', 'gautham', 'goutam', 'gautum'],
        ['nikita', 'nikitha', 'nikeeta'],
        ['parul', 'paarul'],
        ['koumarya', 'kumarya', 'koumariya', 'kaumarya']
    ],
    rules: { initialBV: true, jeeJiGee: ['jee', 'ji', 'gee'] }
};

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const write = (f, data) => fs.writeFileSync(f, JSON.stringify(data, null, 2) + '\n', 'utf8');

const db = read(DB_FILE);
const seed = read(SEED_FILE);

if ((db.doctors || []).some(d => d.slug === 'dr-veronica-yuel')) {
    console.error('Refusing to run twice: the new roster is already in data/database.json.');
    process.exit(1);
}

// 1. backup
fs.copyFileSync(DB_FILE, BACKUP_FILE);
console.log(`Backed up database.json -> ${path.basename(BACKUP_FILE)}`);

// 2. archive the old roster
write(ARCHIVE_FILE, db.doctors);
console.log(`Archived ${db.doctors.length} old doctors -> data/doctors-archive.json`);

// 3. the new roster, live + seed
db.doctors = DOCTORS;
seed.doctors = DOCTORS;
write(DB_FILE, db);
write(SEED_FILE, seed);
console.log(`Wrote ${DOCTORS.length} doctors to data/database.json and data/database.seed.json`);

// 4. name variants for the new roster
write(VARIANTS_FILE, VARIANTS);
console.log('Rewrote data/name-variants.json for the Raipur roster');
