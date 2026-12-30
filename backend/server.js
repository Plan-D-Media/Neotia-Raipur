// Settings and secrets come from .env (see .env.example); load them before anything reads process.env
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cookieSession = require('cookie-session');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const compression = require('compression');
const search = require('./lib/search');
const searchLog = require('./lib/search/log');
const doctorProfile = require('./lib/doctor-profile');
const awardImages = require('./lib/award-images');
const restoredContent = require('./lib/restored-content');
// Phase 3: the one place that decides which stored field each "SEO & Meta Tags" / "Hero Banner
// & Media" control writes to, per content type, and the public head-tag fallback chain.
const seoFields = require('./lib/seo-fields');
// Round 6: lead backend — PostgreSQL first, then Sheet + email via the Apps Script hub
const leadDb = require('../crm/db/client');
const leadPipeline = require('../crm/pipeline/lead-pipeline');
const pgLeadStore = require('../crm/pipeline/lead-store');
const deliveryWorker = require('../crm/pipeline/delivery-worker');
const security = require('./lib/security');
const adminAuth = require('./lib/admin-auth');
const { istTimestamp, bookingDate } = require('../crm/channels/sheet');

// Production must be configured explicitly; development falls back with a warning.
// Vercel sets NODE_ENV=production on every deployment, including the read-only review
// link, which by design runs without secrets — preview mode must never be blocked here.
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const IS_PREVIEW_HOST = !!process.env.VERCEL || process.env.PREVIEW_MODE === 'true';
const missingSettings = ['SESSION_SECRET', 'PASSWORD_SALT', 'ADMIN_PASSWORD'].filter(name => !process.env[name]);
if (missingSettings.length) {
    if (IS_PRODUCTION && !IS_PREVIEW_HOST) {
        console.error(`Refusing to start: ${missingSettings.join(', ')} not set. Copy .env.example to .env and fill it in.`);
        process.exit(1);
    }
    console.warn(`[Config] Not set: ${missingSettings.join(', ')}. Copy .env.example to .env (fine for a quick local look, not for production).`);
}
// Without SESSION_SECRET (development only) sessions use a throwaway key and end on restart
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const db = require('./database');
const contentMigrations = require('./lib/content-migrations');
const contentStore = require('./lib/content-store');
const contentDiff = require('./lib/content-diff');
const contentSnapshot = require('./lib/content-snapshot');
const instanceGuard = require('./lib/instance-guard');

// Read-only review mode: on Vercel (VERCEL is set by the platform) or with PREVIEW_MODE=true
const PREVIEW_MODE = db.isPreview();
const PREVIEW_MESSAGE = "Preview mode: changes aren't saved";

// Round 6: startup checks — production refuses to run with missing/placeholder lead-backend
// secrets; preview mode refuses live targets (loud warnings).
{
    const problems = security.startupChecks({ isProduction: IS_PRODUCTION, isPreview: PREVIEW_MODE });
    if (problems.length) {
        console.error('Refusing to start (lead backend): ' + problems.join('; '));
        process.exit(1);
    }
}

const app = express();
const PORT = process.env.PORT || 3000;

// Health check for the host (Render: Health Check Path /healthz). Registered before every other
// middleware, so it sets no cookie, opens no session and reads or writes no database.
app.get('/healthz', (req, res) => {
    res.set('Cache-Control', 'no-store').type('text/plain').send('ok');
});

// Round 6: security headers (helmet) — CSP limited to the domains the site actually uses,
// frame-ancestors 'none', nosniff, Referrer-Policy, Permissions-Policy, HSTS in production.
security.applySecurity(app, { isProduction: IS_PRODUCTION });

// Specialities shown on the public site, in Raipur sitemap order (Woman Care -> Child Care -> Support).
// Departments set to "draft" stay in the data (e.g. the paediatric sub-specialities) but are hidden and 404.
function visibleDepartments() {
    return db.getDepartments()
        .filter(d => d.status !== 'draft')
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

function visibleDepartmentBySlug(slug) {
    const dept = db.getDepartmentBySlug(slug);
    return dept && dept.status !== 'draft' ? dept : null;
}

function isHiddenDepartment(slug) {
    const dept = db.getDepartmentBySlug(slug);
    return !!dept && dept.status === 'draft';
}

// Round 14: per-doctor "Published on live site" switch (admin doctor editor, Super Admin only).
// publishedLive === false keeps a finished profile off the live site — absent from every listing,
// dropdown, search, the sitemap and structured data, with the profile URL 302ing to /find-a-doctor —
// while preview mode still shows the doctor normally (plus a "Not yet published" label) for review.
// Turning the toggle on publishes everywhere with no code change.
function doctorIsPublic(d) {
    return !!d && d.status !== 'draft' && (PREVIEW_MODE || d.publishedLive !== false);
}
function publicDoctors(filter) {
    return db.getDoctors(filter).filter(doctorIsPublic);
}

// Doctors matched to a speciality name. Round 4: a department's doctors are the ones whose doctors[].departments
// lists its slug (a doctor can belong to several pages); the old speciality-string matching is the fallback.
// getDoctors() falls back to every doctor when nothing matches, which would list unrelated doctors; this returns [] instead.
function matchedDoctors(specialityName) {
    const list = db.getDoctors({ speciality: specialityName });
    if (list.length === db.getDoctors().length) return [];
    return list.filter(doctorIsPublic);
}

// Doctors for a speciality page; pages whose copy is still pending show none.
function doctorsForDepartment(dept) {
    if (dept.copyPending) return [];
    return matchedDoctors(dept.name);
}

// --- Round 2 helpers ---------------------------------------------------------------------------
function todayISO() { return new Date().toISOString().split('T')[0]; }

// Department a doctor belongs to, for pre-selecting the booking form: the first visible department
// whose matched list contains the doctor (same matching as the speciality pages)
function departmentForDoctor(doctor) {
    if (!doctor) return null;
    const own = (doctor.departments || []).map(s => visibleDepartmentBySlug(s)).find(Boolean);
    return own || visibleDepartments().find(d => matchedDoctors(d.name).some(x => x.id === doctor.id)) || null;
}
// Larger photo for the doctor page hero: bannerImage, else the "-ban" twin of the list image when it exists
function doctorHeroPhoto(doctor) {
    if (doctor.bannerImage) return doctor.bannerImage;
    const img = doctor.image || '';
    const ban = img.replace(/-list(\.[a-z]+)$/i, '-ban$1');
    if (ban !== img && fs.existsSync(path.join(__dirname, '..', 'frontend', 'public', ban.replace(/^\//, '')))) return ban;
    return img;
}

// ?doctor= accepts a slug, a name or an id; an unpublished doctor is never pre-selected
function findDoctor(ref) {
    if (!ref) return null;
    const v = String(ref).trim();
    const doctor = db.getDoctorBySlug(v) || db.getDoctors().find(d => d.name.toLowerCase() === v.toLowerCase()) || db.getDoctorById(v) || null;
    return doctorIsPublic(doctor) ? doctor : null;
}

// Campaigns (homepage hero slides + /events): state from the active flag and the dates
function campaignState(c, today = todayISO()) {
    if (!c.active) return 'inactive';
    if (c.startDate && c.startDate > today) return 'upcoming';
    if (c.endDate && c.endDate < today) return 'past';
    return 'active';
}
function campaignsWithState() {
    return db.getCampaigns().map(c => ({ ...c, state: campaignState(c) }));
}
// Preview mode (review link): two clearly marked placeholder slides while there are no real campaigns
function placeholderCampaigns() {
    return [
        { id: 'placeholder-1', title: 'PCOS awareness class – details to be confirmed', subtitle: 'Campaign', ctaText: 'Request a Callback', ctaLink: '#callback', placeholder: true, state: 'active' },
        { id: 'placeholder-2', title: 'Children’s Day vaccination drive – details to be confirmed', subtitle: 'Campaign', ctaText: 'Book An Appointment', ctaLink: '/book-an-appointment/vaccination', placeholder: true, state: 'active' }
    ];
}
function heroCampaigns() {
    const live = campaignsWithState().filter(c => c.state === 'active');
    return live.length || !PREVIEW_MODE ? live : placeholderCampaigns();
}
// Awards section (homepage): the active awards from awards[] in their saved order (/admin/awards).
// No placeholders in any mode: with no active award the section is not rendered at all.
function awardsForDisplay() {
    return db.getAwards().filter(a => a && a.active && a.name);
}
// Rainbow Bridge slider (Round 3, 4a): up to two active / upcoming events as slides. Preview mode shows two labelled
// placeholders while there are none; production shows only real events (none -> Rainbow Bridge alone).
function eventSlides() {
    const fmt = d => { if (!d) return ''; const dt = new Date(d + 'T00:00:00'); return isNaN(dt) ? d : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
    const live = campaignsWithState()
        .filter(c => c.state === 'active' || c.state === 'upcoming')
        .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''))
        .slice(0, 2)
        .map(c => ({
            id: c.id,
            title: c.title,
            dateText: c.startDate && c.endDate && c.startDate !== c.endDate ? fmt(c.startDate) + ' – ' + fmt(c.endDate) : (fmt(c.startDate || c.endDate) || ''),
            description: c.description || c.subtitle || '',
            image: c.image || '',
            ctaText: c.ctaText && c.ctaLink && c.ctaLink !== '#callback' ? c.ctaText : 'Events & Outreach',
            ctaLink: c.ctaText && c.ctaLink && c.ctaLink !== '#callback' ? c.ctaLink : '/events',
            state: c.state
        }));
    if (live.length || !PREVIEW_MODE) return live;
    return [1, 2].map(i => ({ id: 'placeholder-' + i, title: 'Upcoming event – details to be provided', dateText: '', description: '', image: '', ctaText: 'Events & Outreach', ctaLink: '/events', placeholder: true }));
}
// Visible specialities grouped as in the menu (Woman Care -> Child Care -> Support)
function departmentGroups() {
    const labels = { woman: 'Woman Care', child: 'Child Care', support: 'Support' };
    return ['woman', 'child', 'support']
        .map(g => ({ key: g, label: labels[g], items: visibleDepartments().filter(d => d.group === g) }))
        .filter(g => g.items.length);
}
function siteOrigin(req) {
    return (process.env.SITE_URL || db.getSiteInfo().siteUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}
// /path/image.png -> /path/image.webp when that file exists in public/ (cached per path)
const webpCache = new Map();
function webpFor(src) {
    if (!src || /^https?:/i.test(src) || !/\.(png|jpe?g)$/i.test(src)) return '';
    if (webpCache.has(src)) return webpCache.get(src);
    const candidate = src.replace(/\.(png|jpe?g)$/i, '.webp');
    const ok = fs.existsSync(path.join(__dirname, '..', 'frontend', 'public', candidate.replace(/^\//, '')));
    webpCache.set(src, ok ? candidate : '');
    return webpCache.get(src);
}
// Same idea for an AVIF twin (tools/round21/make-campaign-images.js produces them)
const avifCache = new Map();
function avifFor(src) {
    if (!src || /^https?:/i.test(src) || !/\.(png|jpe?g)$/i.test(src)) return '';
    if (avifCache.has(src)) return avifCache.get(src);
    const candidate = src.replace(/\.(png|jpe?g)$/i, '.avif');
    const ok = fs.existsSync(path.join(__dirname, '..', 'frontend', 'public', candidate.replace(/^\//, '')));
    avifCache.set(src, ok ? candidate : '');
    return avifCache.get(src);
}
// Round 21 fix (mobile hero order): a width-described srcset for a speciality hero in
// one format ('avif' | 'webp'): the 360w variant (tools/round21/make-speciality-hero-images.js)
// when it exists, then the full-size twin at its native width. Only existing files are listed;
// '' when the format has no full-size twin.
const heroSrcsetCache = new Map();
function heroSrcset(src, width, fmt) {
    const key = src + '|' + width + '|' + fmt;
    if (heroSrcsetCache.has(key)) return heroSrcsetCache.get(key);
    const full = fmt === 'avif' ? avifFor(src) : fmt === 'webp' ? webpFor(src) : '';
    let out = '';
    if (full && width) {
        const small = full.replace(/\.(avif|webp)$/i, '-360.$1');
        const hasSmall = Number(width) > 360 && fs.existsSync(path.join(__dirname, '..', 'frontend', 'public', small.replace(/^\//, '')));
        out = (hasSmall ? small + ' 360w, ' : '') + full + ' ' + Number(width) + 'w';
    }
    heroSrcsetCache.set(key, out);
    return out;
}
// Round 22: srcset for the redesign images, which are written as <base>-<width>.<fmt> pairs by
// tools/round22/make-images.js plus a full-size <base>.<fmt>. Only files that exist are listed,
// so a width that was skipped (never upscaled) can never appear in a srcset.
const heroVariantsCache = new Map();
function heroVariants(base, widths, fmt, fullWidth) {
    const key = base + '|' + widths.join(',') + '|' + fmt + '|' + (fullWidth || 0);
    if (heroVariantsCache.has(key)) return heroVariantsCache.get(key);
    const pub = path.join(__dirname, '..', 'frontend', 'public');
    const exists = (rel) => fs.existsSync(path.join(pub, rel.replace(/^\//, '')));
    const parts = [];
    for (const w of widths) {
        const rel = base + '-' + w + '.' + fmt;
        if (exists(rel)) parts.push(rel + ' ' + w + 'w');
    }
    // The full-size file closes the srcset. Its width comes from the content data, which is
    // what tools/round22/make-images.js reported, so nothing has to be measured at render time.
    const full = base + '.' + fmt;
    if (Number(fullWidth) > 0 && exists(full)) parts.push(full + ' ' + Number(fullWidth) + 'w');
    const out = parts.join(', ');
    heroVariantsCache.set(key, out);
    return out;
}
// Locals shared by the speciality template and its alternative layout
function specialityLocals(dept, extra = {}) {
    const specialityDoctors = matchedDoctors(dept.name);
    return {
        department: dept,
        specialityDoctors,
        bookingDepartment: dept,
        bookingDoctors: specialityDoctors,
        bookingDoctor: null,
        journey: Array.isArray(dept.journey) && dept.journey.length ? dept.journey : db.getCareJourney(),
        ...extra
    };
}

// Old speciality URLs -> the four speciality pages (301), always straight to the current slug (Round 5 renamed two). Also applied to /find-a-doctor/<slug> and
// /book-an-appointment/<slug>; a target of "specialities" goes to the listing page (or the plain booking page).
const RENAMED_SPECIALITIES = {
    // round 1 / 2 slugs
    'obstetrics-and-gynaecology': 'gynaecology',
    'foetal-medicine-and-maternal-care': 'maternity-and-obstetrics',
    'fertility-and-reproductive-medicine': 'ivf-and-reproductive-medicine',
    'paediatric-medicine': 'paediatrics-and-neonatology',
    'vaccination-and-preventive-care': 'paediatrics-and-neonatology',
    'ct-mri-scan': 'specialities',
    'specialised-services': 'specialities',
    // the 13 pages of rounds 1-3 (now draft) -> the four pages (client meeting 25 Nov 2026)
    'obstetrics-gynaecology': 'gynaecology',
    'womens-health': 'gynaecology',
    'maternity-birthing': 'maternity-and-obstetrics',
    'foetal-medicine': 'maternity-and-obstetrics',
    'lactation-support': 'maternity-and-obstetrics',
    'fertility-ivf': 'ivf-and-reproductive-medicine',
    'paediatrics': 'paediatrics-and-neonatology',
    'neonatal-intensive-care': 'paediatrics-and-neonatology',
    'paediatric-intensive-care': 'paediatrics-and-neonatology',
    'paediatric-surgery': 'paediatrics-and-neonatology',
    'vaccination': 'paediatrics-and-neonatology',
    'paediatric-cardiac-science': 'paediatrics-and-neonatology',
    'paediatric-gastroenterology': 'paediatrics-and-neonatology',
    'paediatric-neurology': 'paediatrics-and-neonatology',
    'paediatric-orthopaedics': 'paediatrics-and-neonatology',
    'paediatric-nephrology': 'paediatrics-and-neonatology',
    'paediatric-urology': 'paediatrics-and-neonatology',
    'paediatric-endocrinology': 'paediatrics-and-neonatology',
    'paediatric-ent': 'paediatrics-and-neonatology',
    'paediatric-dentistry': 'paediatrics-and-neonatology',
    'diagnostics': 'specialities',
    'emergency': 'specialities',
    // the two Round-4 slugs renamed in Round 5 (client's Raipur pages)
    'paediatric': 'paediatrics-and-neonatology',
    'maternity-and-obstetric': 'maternity-and-obstetrics'
};

// Round 5: the client's draft pages keep "[TBC: …]" gaps. Preview shows chips; production must not go live with any.
const tbcLib = require('./lib/tbc');
function warnAboutTbc() {
    if (PREVIEW_MODE) return;
    const gaps = tbcLib.findTbc(db.getDepartments(), db.getDoctors());
    if (gaps.length) {
        console.warn(`[Content] ${gaps.length} "[TBC]" gap(s) remain in published speciality / doctor pages (see reports/tbc-register.md). Production must not go live until the client confirms them. First: ${gaps[0].where} ${gaps[0].tbc}`);
    }
}

// Round 7: the pre-Raipur roster (72 Guwahati-era doctors) was moved to data/doctors-archive.json.
// Every old /doctor/<slug> URL 301s straight to /find-a-doctor — one hop, no chains.
let ARCHIVED_DOCTOR_SLUGS = new Set();
try {
    ARCHIVED_DOCTOR_SLUGS = new Set(
        JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doctors-archive.json'), 'utf8'))
            .map(d => d.slug).filter(Boolean)
    );
} catch (e) { /* no archive file: nothing to redirect */ }

// Contact details from siteInfo, blanks removed. Every phone, email, WhatsApp and social element
// renders only when its value is set, so nothing shows until the Raipur values are entered in /admin/settings.
// A phone number as a dialable tel: value. Keeps an existing +.., turns a leading 0 (Indian
// trunk prefix) into +91, and drops spaces and punctuation.
function telValue(number) {
    const d = String(number || '').replace(/[^0-9+]/g, '');
    if (!d) return '';
    if (d.startsWith('+')) return d;
    return d.startsWith('0') ? '+91' + d.slice(1) : d;
}
function contactInfo(site = {}) {
    const clean = v => (v == null ? '' : String(v)).trim();
    const appointment = clean(site.appointmentNumber);
    const social = site.socialLinks || {};
    return {
        emergency: (site.emergencyNumbers || []).map(clean).filter(Boolean),
        appointment,
        appointmentDisplay: clean(site.appointmentNumberDisplay) || appointment,
        // The same number as a tel: value, in full international form so it dials from anywhere:
        // the Indian landline 0771 651 5000 becomes +917716515000, which is how siteInfo.contactCards
        // already store it. Used by the Round 22 speciality pages.
        appointmentTel: telValue(clean(site.appointmentNumberDisplay) || appointment),
        opd: clean(site.opdEnquiriesNumber),
        diagnostics: clean(site.diagnosticsNumber),
        whatsapp: clean(site.whatsappNumber).replace(/[^0-9]/g, ''),
        // the number as it is written in siteInfo ("+91 91472 46111"), for text on screen; the link uses `whatsapp`
        whatsappDisplay: clean(site.whatsappNumber),
        email: clean(site.email),
        social: ['instagram', 'facebook', 'linkedin', 'youtube', 'twitter'].filter(k => clean(social[k])).map(k => ({ key: k, url: clean(social[k]), icon: k === 'twitter' ? 'fa-x-twitter' : 'fa-' + k }))
    };
}
// The tel() helper every template uses. Dec 2026: full international form (0771 651 5000 ->
// +917716515000), so every tel: link on the site is the same tel:+917716515000.
const telHref = number => telValue(number);

// FAQs / testimonials posted by the service form. Blank rows are dropped; qs can hand back an object once indexes get large.
function postedRows(value) {
    if (!value) return [];
    return Array.isArray(value) ? value : Object.values(value);
}
function faqsFromForm(body) {
    return postedRows(body.faqs)
        .map(f => ({ question: String(f.question || '').trim(), answer: String(f.answer || '').trim() }))
        .filter(f => f.question && f.answer);
}
function testimonialsFromForm(body) {
    return postedRows(body.testimonials)
        .map(t => ({ name: String(t.name || '').trim(), text: String(t.text || '').trim(), approved: t.approved === '1' }))
        .filter(t => t.text);
}

/*
 * M9 (fixed 21 Dec 2026): a save that does not carry the FAQ section must leave the stored FAQs
 * alone.
 *
 * faqsFromForm / testimonialsFromForm always return an array, and the route assigned it
 * unconditionally — so any post that did not include those rows silently replaced the stored
 * list with []. There is no confirmation step and departments keep no revisions, so a
 * department's whole FAQ set could vanish with nothing to recover it from. A partial post is
 * not hypothetical: it is what every future narrow route, script or integration sends, and it
 * is exactly how finding C2 destroyed page SEO.
 *
 * The editor renders a hidden marker inside each row group, so a post from the real form always
 * carries it. Deliberately removing every row in the browser still works: the marker is there,
 * the rows are not, and the empty list is saved.
 *
 * `undefined` means "the form did not mention this", and saveDepartment ignores undefined keys.
 */
function rowsFromForm(body, group, build) {
    const submitted = body[group + 'Submitted'] === '1' || body[group + 'Submitted'] === 'true';
    if (!submitted && !(group in body)) return undefined;
    return build(body);
}

// Setup upload parser
const upload = multer();

// Multer disk storage for page media uploads
const pageUploadDir = path.join(__dirname, '..', 'frontend', 'public', 'upload', 'pages');
// Vercel's filesystem is read-only, and uploads are disabled in preview mode anyway
if (!PREVIEW_MODE && !fs.existsSync(pageUploadDir)) {
    fs.mkdirSync(pageUploadDir, { recursive: true });
}
const pageStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, pageUploadDir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const cleanName = path.basename(file.originalname, ext).replace(/[^a-z0-9_-]/gi, '-');
        cb(null, `${cleanName}-${Date.now()}${ext}`);
    }
});
const pageUpload = multer({ storage: pageStorage });

// Award photos (/admin/awards): images only, up to 15 MB, stored under upload/awards/ and
// then built into the card's AVIF / WebP / JPEG versions (backend/lib/award-images.js)
const awardUploadDir = path.join(__dirname, '..', 'frontend', 'public', 'upload', 'awards');
if (!PREVIEW_MODE && !fs.existsSync(awardUploadDir)) fs.mkdirSync(awardUploadDir, { recursive: true });
const awardUpload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, awardUploadDir),
        filename: (req, file, cb) => {
            const ext = path.extname(file.originalname).toLowerCase();
            cb(null, `${path.basename(file.originalname, ext).replace(/[^a-z0-9_-]/gi, '-').slice(0, 60)}-${Date.now()}${ext}`);
        }
    }),
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype) && /\.(jpe?g|png|webp)$/i.test(file.originalname))
});

// View Engine
app.set('view engine', 'ejs');
// Two view roots: the public site + general admin (frontend/views) and the CRM's
// lead-management admin screens (crm/views). Express searches them in order.
app.set('views', [path.join(__dirname, '..', 'frontend', 'views'), path.join(__dirname, '..', 'crm', 'views')]);

// Middleware
// Preview mode: keep the review site out of search engines, and tell the templates
app.use((req, res, next) => {
    res.locals.previewMode = PREVIEW_MODE;
    if (PREVIEW_MODE) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
});
// gzip/brotli for HTML, CSS, JS and JSON (Part I5). Vercel's edge compresses too; this covers every other host.
app.use(compression());
// Local static files, cached for a week (asset URLs carry ?v= versions). On Vercel, public/ is served by the CDN at the same URLs and this is skipped.
// Round 16: content-hashed asset URLs. asset('/css/style.css') -> '/css/style.css?v=<md5-8>'
// Production: hash computed once per process from the file bytes, and any versioned static
// request is served immutable for a year; unversioned statics keep the 7-day default. HTML is
// no-cache. Development (Round 21 follow-up): the hash is recomputed whenever the file's mtime
// changes and versioned statics are served no-cache, so a CSS/JS edit shows after a normal
// refresh without restarting the server.
const ASSET_ROOT = path.join(__dirname, '..', 'frontend', 'public');
const assetHashes = new Map();
function hashAsset(p) {
    const bytes = fs.readFileSync(path.join(ASSET_ROOT, p.replace(/^\//, '').replace(/\?.*$/, '')));
    return p + '?v=' + crypto.createHash('md5').update(bytes).digest('hex').slice(0, 8);
}
function assetUrl(p) {
    if (IS_PRODUCTION) {
        if (!assetHashes.has(p)) {
            try { assetHashes.set(p, hashAsset(p)); } catch (e) { assetHashes.set(p, p); }
        }
        return assetHashes.get(p);
    }
    try {
        const mtime = fs.statSync(path.join(ASSET_ROOT, p.replace(/^\//, '').replace(/\?.*$/, ''))).mtimeMs;
        const hit = assetHashes.get(p);
        if (hit && hit.mtime === mtime) return hit.url;
        const url = hashAsset(p);
        assetHashes.set(p, { mtime, url });
        return url;
    } catch (e) { return p; }
}
app.use(express.static(path.join(__dirname, '..', 'frontend', 'public'), {
    maxAge: '7d',
    etag: true,
    setHeaders(res) {
        const req = res.req;
        if (req && req.query && req.query.v) {
            res.setHeader('Cache-Control', IS_PRODUCTION ? 'public, max-age=31536000, immutable' : 'no-cache');
        }
    }
}));
/*
 * 30 Dec 2026 (client audit, point 1): /book used to 404.
 *
 * Two buttons on the About page pointed at it, and an external link or a bookmark may still.
 * There is no /book route of any kind — not a page and not a form endpoint (the booking POST is
 * /book-an-appointment) — so a permanent redirect is safe. GET and HEAD only, and the query
 * string travels with it so ?doctor= and ?department= pre-selection still work.
 *
 * It sits above the renamed-speciality middleware below, which would otherwise swallow /book.
 */
app.get(['/book', '/book/'], (req, res) => {
    const q = req.originalUrl.indexOf('?');
    res.redirect(301, '/book-an-appointment' + (q === -1 ? '' : req.originalUrl.slice(q)));
});

app.use((req, res, next) => {
    const m = req.path.match(/^\/(find-a-doctor\/|book-an-appointment\/)?([a-z0-9-]+)\/?$/);
    if ((req.method === 'GET' || req.method === 'HEAD') && m && RENAMED_SPECIALITIES[m[2]]) {
        const query = req.originalUrl.slice(req.originalUrl.indexOf('?') === -1 ? req.originalUrl.length : req.originalUrl.indexOf('?'));
        const target = RENAMED_SPECIALITIES[m[2]];
        if (target === 'specialities') {
            // no page of its own any more: the listing, the doctor list or the plain booking page
            const base = m[1] === 'find-a-doctor/' ? '/find-a-doctor' : m[1] === 'book-an-appointment/' ? '/book-an-appointment' : '/specialities';
            return res.redirect(301, base + query);
        }
        return res.redirect(301, '/' + (m[1] || '') + target + query);
    }
    next();
});
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
// Sessions live in a signed cookie (no server-side store), so admin login works on stateless hosts like Vercel
// Vercel and Render (RENDER=true) end HTTPS at their proxy and forward plain HTTP. Trusting that one
// proxy lets Express see the request as secure; without it the Secure session cookie is never sent,
// so the step-1 booking data is lost before step 2 and admin login cannot keep a session.
if (process.env.VERCEL || process.env.RENDER) app.set('trust proxy', 1);
// Round 6 hardening: 12-hour expiry, SameSite=Strict, Secure in production
app.use(cookieSession({
    name: 'neotia_session',
    keys: [SESSION_SECRET],
    maxAge: 12 * 60 * 60 * 1000, // 12 hours
    httpOnly: true,
    sameSite: 'strict',
    secure: !!process.env.VERCEL || IS_PRODUCTION
}));
// Round 6: CSRF double-submit cookie for the lead forms (checked by security.formGate)
app.use(security.csrfSeed());

// Preview mode: admin can log in and look around, but every admin write is refused (before any upload is parsed)
if (PREVIEW_MODE) {
    app.use('/admin', (req, res, next) => {
        res.locals.previewBlocked = req.query.preview_blocked === '1';
        if (req.method === 'GET' || req.method === 'HEAD' || req.path === '/login') return next();
        console.log(`[Preview mode] Blocked admin write: ${req.method} ${req.originalUrl}`);
        const wantsJson = req.xhr || req.originalUrl.includes('/api/') || (req.get('accept') || '').includes('application/json');
        if (wantsJson) {
            return res.status(403).json({ success: false, message: PREVIEW_MESSAGE });
        }
        // Back to the page the form came from, with the preview banner highlighted
        let back = '/admin';
        try {
            const ref = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
            if (ref.host === req.get('host') && ref.pathname.startsWith('/admin')) back = ref.pathname + ref.search;
        } catch (e) { /* no usable referer */ }
        const url = new URL(back, 'http://local');
        url.searchParams.set('preview_blocked', '1');
        res.redirect(303, url.pathname + url.search);
    });
}

// Global template locals (makes departments, siteInfo, doctors, i18n available everywhere)
app.use((req, res, next) => {
    // Multilingual Language Detection & Persistence (Supports en, hi)
    const supportedLangs = [
        { code: 'en', name: 'English', native: 'English', badge: 'EN' },
        { code: 'hi', name: 'Hindi', native: 'हिन्दी', badge: 'HI' }
    ];
    const isSupportedLang = code => supportedLangs.some(l => l.code === code);
    const googtransLang = (req.cookies.googtrans || '').split('/')[2];
    // Languages we used to offer (bn, or) or junk values send the visitor back to English
    const hasStaleLang = [req.query.lang, req.cookies.neotia_lang, googtransLang].some(l => l && !isSupportedLang(l));
    let currentLang = req.query.lang || req.cookies.neotia_lang || 'en';
    if (!isSupportedLang(currentLang)) {
        currentLang = 'en';
    }
    if ((req.query.lang && isSupportedLang(req.query.lang)) || hasStaleLang) {
        res.cookie('neotia_lang', currentLang, { maxAge: 365 * 24 * 60 * 60 * 1000, httpOnly: false, sameSite: 'lax' });
        res.cookie('googtrans', `/en/${currentLang}`, { maxAge: 365 * 24 * 60 * 60 * 1000, httpOnly: false, sameSite: 'lax' });
    }
    res.locals.currentLang = currentLang;
    res.locals.supportedLangs = supportedLangs;

    res.locals.departments = visibleDepartments();
    res.locals.doctors = publicDoctors();
    // Round 16: rendered HTML revalidates on every visit (assets carry the long cache)
    res.set('Cache-Control', 'no-cache');
    res.locals.asset = assetUrl;
    res.locals.siteInfo = db.getSiteInfo();
    res.locals.contact = contactInfo(res.locals.siteInfo);
    // Round 14: one WhatsApp deep link for every template (footer float, contact page, speciality heroes)
    res.locals.waLink = res.locals.contact.whatsapp
        ? 'https://wa.me/' + res.locals.contact.whatsapp + '?text=' + encodeURIComponent('Hello, I would like to book an appointment at Neotia Bhagirathi Raipur.')
        : '';
    /*
     * 30 Dec 2026 (client audit, point 4): what the callback form promises.
     *
     * It used to say the coordinator would call back "within 15 minutes", a promise the hospital
     * cannot keep; it now names OPD hours. The client's wording has no full stop, so neither does
     * this. UI copy, not CMS content, so it lives here beside the other shared locals rather than
     * in the content document — one string, used by partials/callback-modal.ejs and the inline
     * callback form on /find-a-doctor.
     */
    res.locals.callbackHoursLine = res.locals.currentLang === 'hi'
        ? 'अपना विवरण दें, हमारी टीम ओपीडी समय के दौरान आपको कॉल करेगी'
        : 'Leave your details and our team will call you back during OPD hours';

    // Round 8: the contact / heritage blocks and the key-facts band shared by the speciality pages
    res.locals.sharedBlocks = db.getSharedBlocks();
    res.locals.tel = telHref;
    // Public domain for canonical / og:url. Empty = relative links only (Raipur domain not final yet)
    res.locals.siteUrl = (process.env.SITE_URL || res.locals.siteInfo.siteUrl || '').replace(/\/+$/, '');
    // Google tag, Analytics, Search Console, Meta Pixel (partials/tracking.ejs): live site only (see trackingEnabledFor)
    res.locals.trackingEnabled = trackingEnabledFor(req);
    // Public reCAPTCHA v3 site key for the forms (public by design, but tied to a domain)
    res.locals.recaptchaSiteKey = process.env.RECAPTCHA_SITE_KEY || '';
    res.locals.currentPath = req.path;
    res.locals.adminUser = req.session.adminUser || null;
    // JSON-LD serialiser for the views (escapes "<" so a value can never close the script tag)
    res.locals.ld = obj => JSON.stringify(obj).replace(/</g, '\\u003c');
    // Round 5: "[TBC: …]" gaps in the client's draft render as a "To be confirmed" chip (lib/tbc.js)
    res.locals.tbc = (text, lang) => tbcLib.renderTbc(text, lang || res.locals.currentLang);
    res.locals.robots = '';
    // Absolute origin for JSON-LD urls (SITE_URL, siteInfo.siteUrl, else this request's host)
    res.locals.origin = siteOrigin(req);
    // Phase 3 (finding H9): the Open Graph / Twitter fallback chain, for partials/header.ejs.
    // Defaults only — a view that has a record of its own passes ogTitle / ogDescription /
    // ogImage / pageImage into the header include and those win. With nothing passed, every tag
    // falls back to the title and description the page already rendered, so adding the block
    // changed no existing value.
    res.locals.resolveHead = seoFields.resolveHead;
    // Phase 3 (finding M5): BlogPosting structured data for health articles, from the same fields.
    res.locals.blogPosting = seoFields.blogPosting;
    // A robots tag is emitted only when it restricts something — see robotsMeta().
    res.locals.robotsMeta = seoFields.robotsMeta;
    res.locals.ogImageDefault = '/img/og-default.jpg';
    res.locals.ogTitle = '';
    res.locals.ogDescription = '';
    res.locals.ogImage = '';
    res.locals.ogImageAlt = '';
    res.locals.ogType = 'website';
    res.locals.pageImage = '';
    res.locals.pageImageAlt = '';
    // WebP twin of a large image, if tools/round2/make-webp.py produced one (Part I5)
    res.locals.webpFor = webpFor;
    res.locals.avifFor = avifFor;
    res.locals.heroSrcset = heroSrcset;
    res.locals.heroVariants = heroVariants;
    res.locals.awardImageSet = img => awardImages.sources(img, path.join(__dirname, '..', 'frontend', 'public'));
    // Layout plan for restored speciality content (Round 3), shared by the content and sections partials
    res.locals.rcLayout = restoredContent.layout;

    // Check if URL matches a managed page in the CMS
    const managedPage = db.getPageByUrl(req.path) || (req.path === '/' ? (db.getPageBySlug('homepage') || db.getPageById(1)) : null);
    if (managedPage) {
        res.locals.currentPage = managedPage;
        res.locals.page = managedPage;
        if (managedPage.seoTitle) res.locals.title = managedPage.seoTitle;
        if (managedPage.metaDescription) res.locals.description = managedPage.metaDescription;
        if (managedPage.indexing && /noindex/i.test(managedPage.indexing)) res.locals.robots = managedPage.indexing;

        /*
         * Phase 3: the sharing fields and the hero picture of a Website Page.
         *
         * Everything here falls back: with none of these filled in, resolveHead() gives the page
         * the <title> and meta description it already rendered and the default sharing image, so
         * the head of every existing page is what it was plus the new tags.
         */
        if (managedPage.ogTitle) res.locals.ogTitle = managedPage.ogTitle;
        if (managedPage.ogDescription) res.locals.ogDescription = managedPage.ogDescription;
        if (managedPage.ogImage) res.locals.ogImage = managedPage.ogImage;
        if (managedPage.heroImage) res.locals.pageImage = managedPage.heroImage;
        if (managedPage.altText) res.locals.pageImageAlt = managedPage.altText;

        // If page is draft or trashed and requested publicly, enforce 404 unless admin preview
        if (!req.path.startsWith('/admin') && !req.path.startsWith('/form-sub')) {
            const isAdmin = req.session && req.session.adminUser;
            const isPreview = req.query.preview === 'admin' || req.query.preview === '1';
            if (managedPage.status === 'trashed') {
                return res.status(404).render('404');
            }
            if (managedPage.status === 'draft' && (!isAdmin || !isPreview)) {
                return res.status(404).render('404');
            }
        }
    }
    next();
});

// Helper for rendering admin views wrapped in layout
function renderAdmin(res, view, data = {}) {
    const defaultData = {
        activeTab: data.activeTab || 'dashboard',
        pageHeading: data.pageHeading || 'Admin Dashboard',
        adminUser: res.locals.adminUser
    };
    res.render(path.join('admin', view), { ...defaultData, ...data }, (err, html) => {
        if (err) {
            console.error('Error rendering admin view:', err);
            return res.status(500).send('Admin rendering error: ' + err.message);
        }
        res.render('admin/layout', { ...defaultData, ...data, body: html });
    });
}

// Authentication Guard. Round 6: roles — Super Admin sees everything; a Moderator may only
// view and update leads (appointments / callbacks / enquiries) and the dashboard.
function requireAdmin(req, res, next) {
    if (!(req.session && req.session.adminUser)) {
        return res.redirect('/admin/login');
    }
    const user = req.session.adminUser;
    if (!adminAuth.isSuperAdmin(user)) {
        const sub = req.path.replace(/^\/admin/, '') || '/';
        if (!adminAuth.moderatorAllowed(sub)) {
            return res.status(403).send('This account can only view and update leads. Ask a Super Admin for anything else.');
        }
    }
    next();
}

/*
 * Express 5 removed res.redirect('back'). Same behaviour, but same-host only: `referer` is
 * attacker-influenceable and this is an authenticated surface, so an off-site Referer must not
 * turn an admin action into an open redirect. (Audit finding H5.)
 */
function backTo(req, fallback) {
    const ref = req.get('referer');
    if (!ref) return fallback;
    try {
        const url = new URL(ref, `${req.protocol}://${req.get('host')}`);
        return url.host === req.get('host') ? (url.pathname + url.search) : fallback;
    } catch (e) {
        return fallback;
    }
}

/*
 * H1: what the Canonical URL field is allowed to contain.
 *
 * Returns the cleaned value to store, or false when it is not acceptable. Three outcomes that
 * must stay distinct, because savePage() treats them differently:
 *   undefined -> the form did not carry the field at all; leave whatever is stored alone.
 *   ''        -> the field was submitted empty; clear the stored value.
 *   a string  -> store it.
 * Collapsing the first two is how C2 gets reintroduced one field at a time: a partial post
 * (the Publish/Unpublish toggle) would quietly blank the canonical of the page it toggles.
 *
 * Written out rather than using zod's .url(): both zod and `new URL()` happily accept
 * "javascript:alert(1)" as a well-formed URL, and this value is rendered into
 * <link rel="canonical" href="…"> on a public page. The protocol allow-list is the point.
 *
 * Phase 3 moved the implementation to backend/lib/seo-fields.js so the canonical field on all
 * four forms is checked by the same code. This alias keeps the page-editor call site reading
 * the way it did.
 */
const canonicalUrlOrNull = seoFields.canonicalValue;

/*
 * Phase 1 (21 Dec 2026): make a confirmed admin save actually durable.
 *
 * db.save() is synchronous and queues the PostgreSQL write, so without this the browser could
 * be redirected to "Saved" before the write committed — and a restart in that window would lose
 * the edit, which is the very failure Phase 1 exists to remove.
 *
 * Every admin write route ends in res.redirect(), so rather than touch ~25 routes this wraps
 * res.redirect for admin POSTs: flush first, redirect second. It also records who is saving and
 * why, for the content version history, and turns a lost write race into a clear message instead
 * of a silent overwrite (decision D2, 21 Dec 2026).
 */
function adminWriteGate(req, res, next) {
    if (req.method !== 'POST') return next();
    const user = req.session && req.session.adminUser;
    db.setActor({
        name: user ? user.name : 'Hospital Administrator',
        note: adminWriteNote(req)
    });

    const redirect = res.redirect.bind(res);
    res.redirect = (...args) => {
        db.flush().then(
            () => redirect(...args),
            err => {
                if (err && err.name === 'ContentConflict') {
                    console.warn('[Admin] save rejected, document changed underneath:', err.message);
                    return db.reload().catch(() => {}).then(() => res.status(409).send(
                        '<h1 style="font:600 1.2rem system-ui;margin:2rem">This page was changed by someone else. Reload and try again.</h1>'
                        + '<p style="font:1rem system-ui;margin:0 2rem">Your change was not saved, and theirs was not overwritten. '
                        + 'Open the page again, make your change and save.</p>'
                        + `<p style="font:1rem system-ui;margin:2rem"><a href="${backTo(req, '/admin')}">Back</a></p>`
                    ));
                }
                console.error('[Admin] content save failed:', err && err.message);
                return res.status(500).send(
                    '<h1 style="font:600 1.2rem system-ui;margin:2rem">Your change could not be saved.</h1>'
                    + '<p style="font:1rem system-ui;margin:0 2rem">Nothing was changed. Please try again; if it keeps failing, tell the development team.</p>'
                    + `<p style="font:1rem system-ui;margin:2rem"><a href="${backTo(req, '/admin')}">Back</a></p>`
                );
            }
        );
        return res;
    };
    next();
}

/**
 * A short human description of an admin write, shown in the content history.
 *
 * Uses originalUrl, not req.path: inside app.use('/admin', …) Express strips the mount path, so
 * req.path is '/pages/save' rather than '/admin/pages/save'.
 */
function adminWriteNote(req) {
    const p = (req.originalUrl || '').split('?')[0].replace(/^\/admin\/?/, '') || 'admin';
    const map = {
        'pages/save': 'Website page saved',
        'settings': 'Hospital settings updated',
        'doctors/save': 'Doctor saved',
        'services/save': 'Clinical service saved',
        'blogs/save': 'Health article saved',
        'campaigns/save': 'Campaign saved',
        'awards/save': 'Award saved'
    };
    if (map[p]) return map[p];
    if (/^pages\/status\//.test(p)) return `Page ${req.body && req.body.status === 'draft' ? 'unpublished' : 'published'}`;
    if (/^pages\/trash\//.test(p)) return 'Page moved to trash';
    if (/^pages\/restore\//.test(p)) return 'Page restored from trash';
    if (/^pages\/delete\//.test(p)) return 'Page deleted permanently';
    return p.replace(/\/\d+$/, '').replace(/[/-]/g, ' ');
}

// Super Admin only (CSV export and other sensitive actions)
function requireSuperAdmin(req, res, next) {
    requireAdmin(req, res, () => {
        if (!adminAuth.isSuperAdmin(req.session.adminUser)) {
            return res.status(403).send('Super Admin only.');
        }
        next();
    });
}

// Audit without personal data (fire-and-forget; auditing must never break a page)
function auditAdmin(req, action, leadUuid = null, detail = {}) {
    if (!leadDb.isConfigured()) return;
    const user = req.session && req.session.adminUser;
    pgLeadStore.audit(user ? user.username : 'unknown', user ? user.role : '', action, leadUuid, detail)
        .catch(e => console.error('[Audit] write failed:', e.message));
}

// ==========================================
// PUBLIC FRONTEND ROUTES
// ==========================================

// 1. Homepage
app.get('/', (req, res) => {
    const page = db.getPageByUrl('/') || db.getPageById(1);
    const blogs = db.getBlogs();
    res.render('index', {
        page,
        currentPage: page,
        blogs,
        campaigns: heroCampaigns(),
        awards: awardsForDisplay(),
        homeSlides: db.getHomeSlides(),
        eventSlides: eventSlides()
    });
});

// Round 7: the "Popular Specialties" filter tags — only specialities that list at least one doctor,
// plus Radiology (a filter without a speciality page) while a radiology doctor is published.
function doctorFilters() {
    const filters = visibleDepartments()
        .filter(d => matchedDoctors(d.name).length)
        .map(d => ({ slug: d.slug, name: d.name }));
    if (db.getDoctors().some(d => /radiolog/i.test(d.speciality || '') && !(Array.isArray(d.departments) && d.departments.length))) {
        filters.push({ slug: 'radiology', name: 'Radiology' });
    }
    return filters;
}

// 2. Find a Doctor
app.all('/find-a-doctor', (req, res) => {
    const search = req.query.search || req.body?.search || req.body?.search_keyword || req.query.search_keyword || '';
    const speciality = req.query.speciality || req.body?.speciality || '';
    const departments = visibleDepartments();
    const doctors = publicDoctors({ search, speciality });
    res.render('find-a-doctor', {
        doctors,
        departments,
        doctorFilters: doctorFilters(),
        query: { search, speciality, search_keyword: search, ...req.query, ...req.body }
    });
});

/*
 * 30 Dec 2026 (client audit, point 7): the three /find-a-doctor/<speciality> pages used to render
 * with one shared <title>, one shared meta description and one shared H1 ("Your Health, Your
 * Choice"), so to a search engine they were three copies of the same page.
 *
 * Each now has its own, written by the client. The wording avoids "top", "expert" and "best" by
 * design — the pages list the hospital's doctors, they do not rank them. The H1 and the lead-in
 * line are separate from the <title>, so the page reads as a list of people, not a search phrase.
 *
 * Only these three pages are given their own wording; any other department slug still falls back
 * to the shared page text, as before, and is not put in the sitemap.
 */
const DOCTOR_LIST_PAGES = {
    'paediatrics-and-neonatology': {
        title: 'Paediatrics Doctors in Raipur | Neotia Bhagirathi',
        description: 'Meet the paediatricians and neonatologists at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment online.',
        h1: 'Our paediatrics doctors in Raipur'
    },
    gynaecology: {
        title: 'Gynaecology Doctors in Raipur | Neotia Bhagirathi',
        description: 'Meet the gynaecologists at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment online.',
        h1: 'Our gynaecology doctors in Raipur'
    },
    'maternity-and-obstetrics': {
        title: 'Maternity Doctors in Raipur | Neotia Bhagirathi',
        description: 'Meet the obstetricians who care for mothers through pregnancy and delivery at Neotia Bhagirathi Woman and Child Care Centre, Raipur, and book an appointment online.',
        h1: 'Our maternity doctors in Raipur'
    }
};

// 2b. Find a Doctor by Department slug
app.get('/find-a-doctor/:deptSlug', (req, res) => {
    if (isHiddenDepartment(req.params.deptSlug)) {
        return res.status(404).render('404');
    }
    const dept = visibleDepartmentBySlug(req.params.deptSlug);
    const departments = visibleDepartments();
    let doctors = [];
    if (dept) {
        doctors = publicDoctors({ speciality: dept.name });
    } else {
        const cleanName = req.params.deptSlug.replace(/-/g, ' ');
        doctors = publicDoctors({ speciality: cleanName });
    }
    res.render('find-a-doctor', {
        doctors,
        departments,
        doctorFilters: doctorFilters(),
        // its own title, description and H1 where the client has written them (point 7)
        listPage: DOCTOR_LIST_PAGES[req.params.deptSlug] || null,
        query: { speciality: dept ? dept.name : req.params.deptSlug }
    });
});

// 2c. Doctor Appointment Popup
app.get('/book-an-appointment-popup/:slug', (req, res) => {
    const doctor = db.getDoctorBySlug(req.params.slug);
    // Round 7: an archived doctor's popup goes where their profile goes
    if (!doctor && ARCHIVED_DOCTOR_SLUGS.has(req.params.slug)) return res.redirect(301, '/find-a-doctor');
    const departments = visibleDepartments();
    res.render('partials/appointment-popup', {
        doctor: doctor || { name: req.params.slug.replace(/-/g, ' '), speciality: 'General' },
        departments
    });
});

// 3. Individual Doctor Page
/* ROUND-22 HIDDEN: doctor profile pages (restore by uncommenting the body below and deleting the
   redirect above it). The client's final list gives no bio, so there is no profile to show; every
   /doctor/<slug> URL 301s to Find a Doctor, where the doctor's card is, with the slug as the
   fragment so the browser lands on that card. One hop, no chains: the archived-roster slugs and
   the five current ones all go to the same place, and an unknown slug still 404s. The view
   frontend/views/doctor-detail.ejs and everything it needs are left in place, untouched. */
app.get('/doctor/:slug', (req, res) => {
    const doctor = db.getDoctorBySlug(req.params.slug);
    if (doctor || ARCHIVED_DOCTOR_SLUGS.has(req.params.slug)) {
        // the fragment only for a doctor who has a card there; a hidden one has none
        return res.redirect(301, '/find-a-doctor' + (doctorIsPublic(doctor) ? '#' + doctor.slug : ''));
    }
    return res.status(404).render('404');
});
/* ROUND-22 HIDDEN: doctor profile pages — the page this route used to render:
app.get('/doctor/:slug', (req, res) => {
    const doctor = db.getDoctorBySlug(req.params.slug);
    // Round 7: old roster profile URLs 301 straight to Find a Doctor (no chains)
    if (!doctor && ARCHIVED_DOCTOR_SLUGS.has(req.params.slug)) {
        return res.redirect(301, '/find-a-doctor');
    }
    if (!doctor || doctor.status === 'draft') {
        return res.status(404).render('404');
    }
    // Round 14: ready but not published — temporary redirect (not 301: the page may go live), noindex
    if (!doctorIsPublic(doctor)) {
        res.set('X-Robots-Tag', 'noindex');
        return res.redirect(302, '/find-a-doctor');
    }
    // Related specialists in the same field (matched, never the whole roster)
    const relatedDoctors = matchedDoctors(doctor.speciality).filter(d => d.slug !== doctor.slug).slice(0, 4);
    const department = departmentForDoctor(doctor);
    res.render('doctor-detail', {
        doctor,
        relatedDoctors,
        department,
        profile: doctorProfile.build(doctor),
        heroPhoto: doctorHeroPhoto(doctor),
        bookingDepartment: department,
        bookingDoctors: department ? matchedDoctors(department.name) : [doctor],
        bookingDoctor: doctor
    });
});
ROUND-22 HIDDEN: doctor profile pages — end */

// 4. Specialities Directory (the old /specialised-services URL 301s here via RENAMED_SPECIALITIES)
app.get('/specialities', (req, res) => {
    res.render('specialities');
});

// 4b. About Us
app.get('/about', (req, res) => {
    res.render('about');
});

// 4c. Events & Outreach: active and upcoming campaigns, past ones separately (Part G3)
app.get('/events', (req, res) => {
    /* ROUND-21 HIDDEN: Events & Outreach (restore by removing the next line) —
       the page stays reachable by URL but carries noindex while nothing links to it */
    res.locals.robots = 'noindex';
    /* ROUND-21 HIDDEN: Events & Outreach — end */
    const all = campaignsWithState();
    let upcoming = all.filter(c => c.state === 'active' || c.state === 'upcoming').sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
    const past = all.filter(c => c.state === 'past').sort((a, b) => (b.endDate || '').localeCompare(a.endDate || ''));
    // Round 21: no placeholder events in preview either: with none, the page shows its empty state
    res.render('events', { upcoming, past });
});

// Search (reports/search.md): one engine for the autocomplete and the results page. The index covers the visible
// specialities, every doctor, active / upcoming events and the main pages; it rebuilds when the data version changes.
let doctorDeptCache = { version: -1, map: null };
function searchData() {
    const departments = visibleDepartments(), doctors = publicDoctors();
    if (doctorDeptCache.version !== db.getVersion() || !doctorDeptCache.map) {
        doctorDeptCache = { version: db.getVersion(), map: search.mapDoctorDepartments(departments, doctors, name => matchedDoctors(name)) };
    }
    return { departments, doctors, campaigns: campaignsWithState().filter(c => c.state === 'active' || c.state === 'upcoming'), doctorDepartments: doctorDeptCache.map, version: db.getVersion() };
}
function logSearch(r, source) {
    if (!r.query) return;
    if (r.mode === 'none' || r.corrected) searchLog.logQuery({ q: r.query, mode: r.mode, corrected: r.corrected ? r.corrected.to : null, source }, { preview: PREVIEW_MODE });
}

// 4d. Search results page: corrected-query banner, "Did you mean", groups, no-results help (?exact=1 skips correction)
app.get('/search', (req, res) => {
    const q = String(req.query.q || req.query.search || '').trim().slice(0, 100);
    const results = search.search(q, searchData(), { keywords: true, recall: true, expand: true, exact: req.query.exact === '1' });
    logSearch(results, 'page');
    res.render('search', { q, results });
});

// 4e. Sitemap and robots (Part I4): public, published pages only
/*
 * <lastmod> dates (30 Dec 2026, client audit point 8).
 *
 * Every URL carries one, and it is a real date that only moves when the page's content does —
 * never the time of the request, which is what teaches a crawler to ignore the field altogether.
 *
 * Where it comes from, in order:
 *   a CMS-driven page   the content document's own updated_at (db.getContentUpdatedAt())
 *   a blog post         the post's own date, which is what the article is dated by
 *   a page built in code the fixed date below — the day its markup last changed
 *
 * STATIC_LASTMOD is edited by hand, as part of changing the page. 2026-12-30 is this audit:
 * the Call button, the consent checkbox, the callback wording, <main>, the heading levels and
 * the removed keywords tag touched the markup of every page through the shared partials.
 */
const SITEMAP_FALLBACK_DATE = '2026-12-30';
const STATIC_LASTMOD = {
    '/': '2026-12-30',
    '/specialities': '2026-12-30',
    '/find-a-doctor': '2026-12-30',
    '/find-a-doctor/paediatrics-and-neonatology': '2026-12-30',
    '/find-a-doctor/gynaecology': '2026-12-30',
    '/find-a-doctor/maternity-and-obstetrics': '2026-12-30',
    '/book-an-appointment': '2026-12-30',
    '/about': '2026-12-30',
    '/contact': '2026-12-30',
    '/experience': '2026-12-30',
    '/blog': '2026-12-30',
    '/faq': '2026-12-30',
    '/privacy-and-policies': '2026-12-30',
    '/disclaimer': '2026-12-30'
};

/** A Date, a date string or nothing -> YYYY-MM-DD, or '' when it cannot be read as a date. */
function ymdOf(value) {
    if (!value) return '';
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

app.get('/sitemap.xml', (req, res) => {
    const origin = siteOrigin(req);
    // The content document's last change, for every page whose words live in the CMS.
    const contentDate = ymdOf(db.getContentUpdatedAt()) || SITEMAP_FALLBACK_DATE;

    const urls = [];
    const add = (url, lastmod) => {
        if (urls.some(u => u.url === url)) return; // a sitemap must never list a URL twice
        urls.push({ url, lastmod: lastmod || contentDate });
    };

    ['/', '/specialities', '/find-a-doctor', '/book-an-appointment', '/about',
        /* ROUND-21 HIDDEN: Events & Outreach (restore by uncommenting) '/events', ROUND-21 HIDDEN — end */
        '/contact', '/experience',
        /* BLOGS HIDDEN: '/blog' is listed only while BLOGS_HIDDEN is false */
        ...(BLOGS_HIDDEN ? [] : ['/blog']),
        '/faq', '/privacy-and-policies', '/disclaimer'
    ].forEach(u => add(u, STATIC_LASTMOD[u]));

    visibleDepartments().forEach(d => add('/' + d.slug, contentDate));

    // The three doctor-list pages (point 7). They are real, indexable pages with their own title,
    // description and H1, so they belong here; they are listed only while their department is
    // visible, or the sitemap would point at a 404.
    Object.keys(DOCTOR_LIST_PAGES).forEach(slug => {
        if (visibleDepartmentBySlug(slug)) add('/find-a-doctor/' + slug, STATIC_LASTMOD['/find-a-doctor/' + slug]);
    });

    /* ROUND-22 HIDDEN: doctor profile pages (restore by uncommenting) — those URLs 301 now, and a
       sitemap must only list pages that return 200. There is no individual doctor page to list.
    publicDoctors().forEach(d => add('/doctor/' + d.slug, contentDate)); */

    // BLOGS HIDDEN: no post URLs while hidden. A post is dated by its own `date` field.
    if (!BLOGS_HIDDEN) db.getBlogs().forEach(b => add('/blog-details/' + b.slug, ymdOf(b.date)));

    db.getPages()
        .filter(p => p.status === 'published' && !p.isSystem && p.url)
        .forEach(p => add(p.url, contentDate));

    const esc = v => v.replace(/&/g, '&amp;');
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls.map(u => `  <url><loc>${esc(origin + u.url)}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n') +
        '\n</urlset>\n';
    res.type('application/xml').send(xml);
});

app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    if (PREVIEW_MODE) return res.send('User-agent: *\nDisallow: /\n');
    res.send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /form-sub/\nDisallow: /search\n\nSitemap: ${siteOrigin(req)}/sitemap.xml\n`);
});

// 5. Book an Appointment Flow. ?doctor=<slug|name> (Quick Booking) pre-selects the doctor and their
// department; ?department=<name|slug> or /book-an-appointment/<slug> pre-selects the department.
function renderBooking(req, res, { department = null } = {}) {
    const bookingDoctor = findDoctor(req.query.doctor);
    const wanted = String(req.query.department || '').trim();
    const bookingDepartment = department
        || (bookingDoctor ? departmentForDoctor(bookingDoctor) : null)
        || visibleDepartments().find(d => d.name === wanted || d.slug === wanted)
        || null;
    res.render('book-an-appointment', {
        query: req.query,
        bookingDepartment,
        bookingDoctor,
        bookingDoctors: bookingDepartment ? matchedDoctors(bookingDepartment.name) : [],
        groups: departmentGroups()
    });
}
app.get('/book-an-appointment', (req, res) => renderBooking(req, res));
app.get('/book-an-appointment/:deptSlug', (req, res) => renderBooking(req, res, { department: visibleDepartmentBySlug(req.params.deptSlug) }));

// 6. Experience Page
app.get('/experience', (req, res) => {
    res.render('experience');
});

// 7. Blog & Health Insights
// BLOGS HIDDEN (Dec 2026): the one switch for hiding the whole blog. While true, /blog and every
// /blog-details/<slug> answer 301 -> / and the sitemap lists no blog URL. It is false since the
// three Raipur posts went live (10 Dec 2026). The 62 older posts stay drafts, and a draft post's
// URL keeps answering 301 -> / (not a 404) so their old links still land somewhere useful.
const BLOGS_HIDDEN = false;
app.get(['/blog', '/blog-details/:slug'], (req, res, next) => {
    if (BLOGS_HIDDEN) return res.redirect(301, '/');
    const post = req.params.slug ? db.getBlogBySlug(req.params.slug) : null;
    if (post && post.status === 'draft') return res.redirect(301, '/');
    next();
});

// The client's post files link to /blog/<slug>; posts live at /blog-details/<slug>. A published post
// answers 301 straight to its page (no chain); a draft or unknown slug falls through to the 404.
app.get('/blog/:slug', (req, res, next) => {
    const post = BLOGS_HIDDEN ? null : db.getBlogBySlug(req.params.slug);
    if (post && post.status !== 'draft') return res.redirect(301, '/blog-details/' + encodeURIComponent(post.slug));
    next();
});

app.get('/blog', (req, res) => {
    const blogs = db.getBlogs();
    res.render('blog', { blogs });
});

app.get('/blog-details/:slug', (req, res) => {
    const blog = db.getBlogBySlug(req.params.slug);
    if (!blog || blog.status === 'draft') {
        return res.status(404).render('404');
    }
    const recentBlogs = db.getBlogs().filter(b => b.slug !== blog.slug).slice(0, 4);
    res.render('blog-detail', {
        blog,
        recentBlogs
    });
});

// 8. Contact Page
app.get('/contact', (req, res) => {
    res.render('contact');
});

// 9. FAQ Page
app.get('/faq', (req, res) => {
    const faqs = db.getFaqs();
    res.render('faq', { faqs });
});

// 10. Privacy and Disclaimer
app.get('/privacy-and-policies', (req, res) => {
    res.render('privacy');
});

app.get('/disclaimer', (req, res) => {
    res.render('disclaimer');
});

// 11. Confirmation Pages
// The Google Ads conversion renders only on the first view after a successful save: takeConversion
// reads and clears the one-time session flag, so a refresh or a direct visit sends nothing, and
// no-store stops the browser from replaying the page (and the tag) from its cache.
app.get('/thank-you-for-appointment', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.render('thank-you-appointment', { adsConversion: takeConversion(req, 'appointment') });
});

app.get('/thank-you-for-enquiry', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.render('thank-you-enquiry', { adsConversion: takeConversion(req, 'enquiry') });
});

// ==========================================
// AJAX & FORM SUBMISSION API ENDPOINTS
// Matching exact contracts of live site
// ==========================================

// Get Doctors for selected Department (AJAX)
app.post('/form-sub/get_doctors.php', upload.none(), (req, res) => {
    const deptVal = req.body.department_id || req.body.department || '';
    let deptName = deptVal;
    if (deptVal.includes('##')) {
        deptName = deptVal.split('##')[1];
    }

    // matched_only=1 (booking form on speciality pages): "Any Doctor" first, then only the doctors
    // matched to the department, so a department with none shows just "Any Doctor"
    if (req.body.matched_only === '1') {
        let options = `<option value="">Select Doctor</option><option value="Any Doctor">Any Doctor</option>`;
        matchedDoctors(deptName).forEach(doc => {
            options += `<option value='${doc.id}##${doc.name}'>${doc.name}</option>`;
        });
        return res.send(options);
    }

    // Round 7: the generic list offers the speciality-page doctors only (a doctor without a speciality page books from their own profile)
    const doctors = (deptName ? publicDoctors({ speciality: deptName }) : publicDoctors()).filter(d => Array.isArray(d.departments) && d.departments.length);
    let options = `<option value="">Doctor</option>`;
    doctors.forEach(doc => {
        options += `<option value='${doc.id}##${doc.name}'>${doc.name}</option>`;
    });

    res.send(options);
});

// Dec 2026: a current CSRF token for a tab that has been open a long time.
//
// Partial lead capture lets step 2 of a booking form be submitted hours or days after step 1,
// from a tab that was never reloaded, so the token rendered into that page may be older than the
// cookie it has to match. public/js/lead-client.js calls this immediately before every lead post
// and sends what it gets back in X-NBR-CSRF.
//
// Safe because it only hands a same-origin script the visitor's own cookie value: csrfSeed() has
// already set or kept the cookie, no CORS headers are sent so a cross-site page cannot read the
// reply, the response carries no personal data, and nothing on the server changes.
app.get('/api/form-token', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ csrf: res.locals.csrfToken });
});

// ---- Round 6 lead endpoint helpers -----------------------------------------------------------
// Every lead goes: validate -> PostgreSQL (one transaction, idempotent) -> respond -> deliver
// (sheet, email via the Apps Script hub; CRM off). lib/lead-pipeline.js is the single flow.

function splitHash(value) { // "12##Dr X" -> "Dr X"
    const v = String(value || '');
    return v.includes('##') ? v.split('##')[1] : v;
}
function leadMeta(req, spamReasons) {
    return {
        attribution: (req.body && req.body.nbr_attr) || (req.cookies && req.cookies.nbr_attr) || '',
        userAgent: req.get('user-agent') || '',
        ip: req.ip,
        ownHost: req.get('host') || '',
        preview: PREVIEW_MODE,
        spamReasons: spamReasons || req.spamReasons || []
    };
}
function pagePathOf(req, explicit) {
    const raw = explicit || req.get('referer') || '';
    if (!raw) return '';
    try {
        return new URL(raw, `${req.protocol}://${req.get('host')}`).pathname;
    } catch (e) {
        return String(raw).slice(0, 300);
    }
}
// Human label for the sheet/admin: "Callback form – /gynaecology", never internal codes
function formLocationLabel(label, pagePath) {
    return pagePath && pagePath !== '/' ? `${label} – ${pagePath}` : label;
}
// Idempotency key from the browser (generated when the form loaded); a server key is minted
// for no-JS/legacy posts — those simply lose double-submit protection, nothing else.
function idemKey(body) {
    const k = String((body && body.nbr_key) || '').trim();
    return /^[A-Za-z0-9._:-]{8,100}$/.test(k) ? k : 'srv-' + crypto.randomUUID();
}

// ---- Dec 2026: partial lead capture helpers ---------------------------------------------------
//
// Step 1 of a 2-step form saves the name and mobile as a partial lead. These helpers are the
// switches and the input handling around it; the flow itself is crm/pipeline/lead-pipeline.js.

// The kill switch. Unset (the normal case) means the feature is ON; PARTIAL_LEADS=false reverts
// step 1 to the pre-December session stash with no redeploy and no database change.
const PARTIAL_LEADS_ENABLED = (process.env.PARTIAL_LEADS || '').trim().toLowerCase() !== 'false';

// The step-2 token, as minted by step 1: 43 url-safe base64 characters and nothing else.
// Anything of another shape is treated as absent, so step 2 falls back to the idempotency key
// and then to a new lead — it never becomes part of a query.
function leadTokenOf(body) {
    const t = String((body && body.nbr_lead_token) || '').trim();
    return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : '';
}

// The form a step-1 post came from, as a label for the Sheet and the admin. Chosen from a fixed
// list, never taken from the request as free text: form_location is shown to staff and written
// into a spreadsheet cell.
const FORM_LABELS = {
    booking: 'Booking form',
    speciality: 'Booking form',
    doctor: 'Doctor appointment form',
    popup: 'Appointment pop-up'
};
function formLabelOf(value) {
    return FORM_LABELS[String(value || '').trim().toLowerCase()] || 'Booking form';
}

// The pre-December behaviour of step 1, kept for PARTIAL_LEADS=false.
function stashFromBody(body) {
    return {
        fname: body.fname || body.name || '',
        mobile: body.mobile || body.phone || '',
        department_id: body.department_id || body.department || '',
        doctor_id: body.doctor_id || body.consultant || '',
        appointment_date: body.appointment_date || body.preffered_date || '',
        appointment_time: body.appointment_time || ''
    };
}

// The two Hospital Settings switches, both shipped OFF (reports/partial-lead-plan.md, Decisions
// 4 and 7). Off means the site behaves exactly as newtown.neotiahospital.com does: the capture is
// silent, with no notice under the button and no extra analytics event.
function leadCaptureSettings() {
    const s = (db.getSiteInfo() || {}).leadCapture || {};
    return {
        consentNoticeEnabled: s.consentNoticeEnabled === true,
        consentNoticeEn: String(s.consentNoticeEn || '').trim(),
        consentNoticeHi: String(s.consentNoticeHi || '').trim(),
        privacyUrl: String(s.privacyUrl || '').trim(),
        partialDataLayerEvent: s.partialDataLayerEvent === true
    };
}
function consentNoticeOn() {
    const s = leadCaptureSettings();
    // a switch that is on but has had its wording emptied shows nothing, and is recorded as nothing
    return s.consentNoticeEnabled && !!s.consentNoticeEn;
}
/*
 * 30 Dec 2026 (client audit, point 3): the consent check, server side.
 *
 * The checkbox is enforced in the browser too, but that is courtesy — this is the enforcement. It
 * runs on every route that CREATES a lead, including step 1 of a 2-step form, because step 1 is
 * where the name and mobile are saved. A step-2 post is NOT checked: it updates a lead whose
 * consent was recorded at step 1, and re-asking there would lose what the visitor already agreed to.
 *
 * The wording stored with the lead is the label that was actually on screen, not a version string,
 * so the hospital can show exactly what each patient agreed to even after the wording is edited.
 */
const CONSENT_REQUIRED_MESSAGE = 'Please tick the box to agree before continuing.';
function consentFrom(body) {
    const s = leadCaptureSettings();
    if (!consentNoticeOn()) {
        // switch off: nothing was shown and nothing is required — behaviour as it was before
        return { ok: true, patch: {} };
    }
    const ticked = ['1', 'true', 'on', 'yes'].includes(String((body && body.nbr_consent) || '').trim().toLowerCase());
    if (!ticked) return { ok: false, message: CONSENT_REQUIRED_MESSAGE };
    // Hindi only when a Hindi label is set; otherwise the English one is what the visitor read
    const label = (body && body.lang === 'hi' && s.consentNoticeHi) ? s.consentNoticeHi : s.consentNoticeEn;
    return { ok: true, patch: { consentGiven: true, consentAt: new Date(), consentText: label } };
}
/** Refuses the post with 400 and the same message the checkbox shows. Returns false when it did. */
function requireConsent(req, res) {
    const check = consentFrom(req.body);
    if (check.ok) {
        req.leadConsent = check.patch;
        return true;
    }
    res.status(400).json({ rettype: 'error', status: 'error', retmessage: check.message, consent: false });
    return false;
}
function partialEventOn() {
    return leadCaptureSettings().partialDataLayerEvent;
}
// Tracking codes run only on the live site: the request's host must be the SITE_URL host, so
// localhost, the Vercel preview and the onrender.com address never reach the ad accounts, and
// never on admin pages or in preview mode.
//
// NODE_ENV is deliberately NOT part of this test. It used to be, and that is what switched every
// tag off after the Render deploy: the live instance runs without NODE_ENV=production (no HSTS
// header, and ?v= assets answer "no-cache" instead of "immutable"), so IS_PRODUCTION was false and
// the partial rendered nothing on every page. The host is what actually identifies the live site.
const TRACKING_HOST = (() => {
    try { return process.env.SITE_URL ? new URL(process.env.SITE_URL).hostname.toLowerCase() : ''; } catch (e) { return ''; }
})();
// req.hostname prefers the proxy's X-Forwarded-Host (only when "trust proxy" is on); the Host
// header is checked too, so a proxy that forwards one and not the other still matches.
function requestHosts(req) {
    return [req.hostname, String(req.get('host') || '').split(':')[0]]
        .map(h => String(h || '').toLowerCase().replace(/\.$/, ''));
}
function trackingEnabledFor(req) {
    return !PREVIEW_MODE && !process.env.VERCEL && !!TRACKING_HOST &&
        requestHosts(req).includes(TRACKING_HOST) && !req.path.startsWith('/admin');
}
// One-time Google Ads conversion flag: set in the session when a form that ends on a thank-you page
// has saved its lead, cleared by the first view of that thank-you page (10-minute limit). The session
// is a cookie, so each flag also carries a one-time id remembered here once used: a stale or replayed
// cookie (an update the browser did not store, a second tab) can never fire the conversion twice.
const CONVERSION_WINDOW_MS = 10 * 60 * 1000;
const usedConversions = new Map(); // id -> time used
function markConversion(req, page) {
    req.session.adsConversion = { page, at: Date.now(), id: crypto.randomBytes(9).toString('hex') };
}
function takeConversion(req, page) {
    const flag = req.session && req.session.adsConversion;
    if (!flag) return false;
    delete req.session.adsConversion;
    const now = Date.now();
    for (const [id, at] of usedConversions) if (now - at > CONVERSION_WINDOW_MS) usedConversions.delete(id);
    if (flag.page !== page || !flag.id || !(now - flag.at < CONVERSION_WINDOW_MS) || usedConversions.has(flag.id)) return false;
    usedConversions.set(flag.id, now);
    return true;
}

// Forms that confirm in place (no thank-you page): the success JSON carries a one-time token and
// the browser fires the same Google Ads conversion once for it (lead-client.js -> nbrConversion).
// Minted only for a real new save on the live site: a validation error, a duplicate (the offline
// queue retrying the same idempotency key) and every non-live host get nothing. The token is just
// an id — no lead data goes to Google or Meta.
function conversionField(res, result) {
    return (res.locals.trackingEnabled && result && result.ok && !result.duplicate)
        ? { conversion: crypto.randomBytes(9).toString('hex') } : {};
}

// The visitor-facing failure line (only when not even a fallback copy could be made)
function pleaseCallMessage() {
    const number = contactInfo(db.getSiteInfo()).appointmentDisplay || '0771 651 5000';
    return `We could not register your request right now. Please call ${number}.`;
}

// Multi-step Appointment Booking (AJAX).
//
// Dec 2026 — partial lead capture: step 1 SAVES the lead (name + mobile) as stage='partial' and
// hands back a one-time token; step 2 fills that same lead in and marks it complete. The button
// still says "Next" and the visitor still moves straight to step 2.
//
// What changed, and what deliberately did not:
//   - Step 1 used to be a session stash and nothing more. The lead row is now the stash, so step 2
//     no longer needs the session — which is what lets it succeed days later in a tab left open.
//     req.session.tempAppointment is still READ for one release, for tabs that were already open
//     across the deploy, and is no longer written.
//   - The Google Ads conversion and the Meta Pixel Lead event still fire on COMPLETION ONLY.
//     markConversion() is in the step-2 branch and nowhere else.
//   - PARTIAL_LEADS=false reverts step 1 to the old session stash with no redeploy.
app.post('/form-sub/book_appointment_submit_step.php', upload.none(), security.formGate(), async (req, res) => {
    const body = req.body;
    /*
     * Which step is this?
     *
     * An explicit `step` field decides it, and every form of ours sends one. The guesswork below
     * is only for a post that carries none — an older cached page, or a form we have not reached.
     * Trusting the guess first was a real bug: a step 2 that sends `department_id` and no name
     * (the pop-up, whose name field is at step 1 since Dec 2026) looked exactly like an old-style
     * step 1, so the booking was stored as a partial lead and the visitor was told to enter a name
     * the screen does not show.
     */
    const declaredStep = String(body.step || '').trim();
    const isStep1 = declaredStep === '1' ||
        (declaredStep !== '2' && ((body.fname && !body.consultant && !body.email) ||
            (body.department_id && !body.name && !body.phone)));
    const page = pagePathOf(req, body.hlink);

    if (isStep1) {
        // Kill switch: behave exactly as before this feature (stash, create nothing).
        if (!PARTIAL_LEADS_ENABLED) {
            req.session.tempAppointment = stashFromBody(body);
            return res.json({ rettype: 'success', retmessage: 'Step 1 saved successfully' });
        }

        // Step 1 saves the name and mobile, so the consent check belongs here, not at step 2.
        if (!requireConsent(req, res)) return;

        const spam = await security.spamSignals(req, { partial: true });
        if (spam.block) return res.status(429).json({ rettype: 'error', status: 'error', retmessage: 'Too many requests. Please call us instead.' });

        const result = await leadPipeline.submitPartialLead('appointment', {
            name: body.fname || body.name || '',
            phone: body.mobile || body.phone || '',
            email: '',
            department: splitHash(body.department || body.department_id || ''),
            preferred_doctor: splitHash(body.consultant || body.doctor_id || ''),
            appointment_date: '',
            appointment_time: '',
            message: '',
            form_location: formLocationLabel(formLabelOf(body.form_label), page),
            page_path: page,
            idempotency_key: idemKey(body)
        }, { ...leadMeta(req, spam.reasons), consentNoticeShown: consentNoticeOn(), consent: req.leadConsent });

        if (!result.ok) {
            // A bad mobile stops the visitor at step 1 instead of being discovered at step 2.
            return res.json({ rettype: 'error', status: 'error', retmessage: result.message || pleaseCallMessage() });
        }
        // No conversion is recorded here, and no conversion token is minted: pressing Next is
        // not a conversion.
        return res.json({
            rettype: 'success',
            retmessage: 'Step 1 saved successfully',
            leadId: result.leadId,
            leadToken: result.token || '',
            // the browser pushes dataLayer 'lead_partial' only when the hospital has turned it on
            partialEvent: partialEventOn()
        });
    }

    // Step 2: complete the partial lead this browser created, or store a new one.
    const spam = await security.spamSignals(req, { completion: true });
    if (spam.block) return res.status(429).json({ rettype: 'error', status: 'error', retmessage: 'Too many requests. Please call us instead.' });

    const temp = req.session.tempAppointment || {};
    const deptName = splitHash(body.department || body.department_id || temp.department_id || '');
    const docName = splitHash(body.consultant || body.doctor_id || temp.doctor_id || '');

    const fields = {
        name: body.fname || temp.fname || body.name || '',
        phone: body.mobile || temp.mobile || body.phone || '',
        email: body.email || '',
        department: deptName || 'General',
        preferred_doctor: docName || 'Any Doctor',
        appointment_date: body.preffered_date || body.appointment_date || temp.appointment_date || '',
        appointment_time: body.appointment_time || temp.appointment_time || '',
        message: body.query || '',
        form_location: formLocationLabel(formLabelOf(body.form_label), page),
        page_path: page,
        idempotency_key: idemKey(body)
    };
    // step 2 of this route always follows a step 1, so a lead to complete is genuinely expected
    const meta = { ...leadMeta(req, spam.reasons), leadToken: leadTokenOf(body), expectLink: true };

    const result = PARTIAL_LEADS_ENABLED
        ? await leadPipeline.completeLead('appointment', fields, meta)
        : await leadPipeline.submitLead('appointment', fields, meta);

    if (!result.ok) {
        return res.json({ rettype: 'error', status: 'error', retmessage: result.message || pleaseCallMessage() });
    }
    delete req.session.tempAppointment;
    markConversion(req, 'appointment'); // the 2-step forms go on to /thank-you-for-appointment
    res.json({
        rettype: 'success',
        retmessage: 'Appointment booked successfully',
        appointmentId: result.leadId,
        leadId: result.leadId
    });
});

// Single step appointment submit (AJAX)
app.post('/form-sub/book_appointment_submit.php', upload.none(), security.formProtection(), async (req, res) => {
    if (!requireConsent(req, res)) return;
    const body = req.body;
    const page = pagePathOf(req, body.hlink);
    const result = await leadPipeline.submitLead('appointment', {
        name: body.name || body.fname || '',
        phone: body.phone || body.mobile || '',
        email: body.email || '',
        department: splitHash(body.department_id || body.department || '') || 'General',
        preferred_doctor: splitHash(body.doctor_id || body.consultant || '') || 'Any Doctor',
        appointment_date: body.appointment_date || body.preffered_date || '',
        appointment_time: body.appointment_time || '',
        message: body.query || '',
        form_location: formLocationLabel('Booking form', page),
        page_path: page,
        idempotency_key: idemKey(body)
    }, { ...leadMeta(req), consent: req.leadConsent });

    if (!result.ok) {
        return res.json({ rettype: 'error', status: 'error', retmessage: result.message || pleaseCallMessage() });
    }
    markConversion(req, 'appointment'); // custom_form.js goes on to /thank-you-for-appointment
    res.json({
        rettype: 'success',
        status: 'success',
        success: true,
        retmessage: 'Appointment booked successfully',
        appointmentId: result.leadId,
        leadId: result.leadId
    });
});

// Round 8: the "Book a consultation" band at the foot of every speciality page (AJAX, one step).
// Same pipeline as every other lead — CSRF and spam gate, idempotency key, attribution, priority —
// with its own form_location so the hospital can tell it apart from the hero form.
app.post('/form-sub/booking_band_submit.php', upload.none(), security.formProtection(), async (req, res) => {
    if (!requireConsent(req, res)) return;
    const body = req.body || {};
    const page = pagePathOf(req, body.hlink);
    const result = await leadPipeline.submitLead('appointment', {
        name: body.name || '',
        phone: body.phone || '',
        email: '',
        department: splitHash(body.department || '') || 'General',
        preferred_doctor: splitHash(body.consultant || '') || 'Any Doctor',
        appointment_date: '',
        // The band asks for a preference (Morning / Evening), not a clock time
        appointment_time: body.appointment_time || '',
        message: '',
        form_location: formLocationLabel('Booking band', page),
        page_path: page,
        idempotency_key: idemKey(body)
    }, { ...leadMeta(req), consent: req.leadConsent });

    if (!result.ok) {
        return res.json({ rettype: 'error', status: 'error', retmessage: result.message || pleaseCallMessage() });
    }
    res.json(Object.assign({
        rettype: 'success',
        status: 'success',
        success: true,
        retmessage: 'Thank you. We will call you to confirm your appointment.',
        leadId: result.leadId
    }, conversionField(res, result))); // the band confirms in place: the conversion fires here
});

// Modal Doctor Appointment Submit (AJAX from appointment-popup on the doctor page).
//
// Dec 2026: that pop-up's "Next" now saves a partial lead, so this endpoint COMPLETES it when the
// browser sends the step-1 token. Without a token — a one-step post from a legacy page, or a test
// — completeLead() finds nothing to link and stores an ordinary new lead, exactly as before.
app.post('/form-sub/appointment_submit.php', upload.none(), security.formProtection(), async (req, res) => {
    const body = req.body || {};
    const page = pagePathOf(req, body.hlink);
    const leadToken = leadTokenOf(body);
    const completing = PARTIAL_LEADS_ENABLED && !!leadToken;
    // A completion updates a lead whose consent was recorded at step 1 — asking again there would
    // throw that record away. Only a post that creates a lead is checked.
    if (!completing && !requireConsent(req, res)) return;
    const submit = completing
        ? (t, f, m) => leadPipeline.completeLead(t, f, { ...m, leadToken })
        : leadPipeline.submitLead;
    const result = await submit('appointment', {
        name: body.fname || body.name || '',
        phone: body.mobile || body.phone || '',
        email: body.email || '',
        department: splitHash(body.department || body.department_id || '') || 'General',
        preferred_doctor: splitHash(body.consultant || body.doctor_id || '') || 'Any Doctor',
        appointment_date: body.preffered_date || body.appointment_date || '',
        appointment_time: body.appointment_time || '',
        message: body.query || '',
        form_location: formLocationLabel('Doctor appointment form', page),
        page_path: page,
        idempotency_key: idemKey(body)
    }, { ...leadMeta(req), consent: req.leadConsent });

    if (!result.ok) {
        return res.json({ rettype: 'error', status: 'error', retmessage: result.message || pleaseCallMessage() });
    }
    res.json(Object.assign({
        rettype: 'success',
        status: 'success',
        success: true,
        retmessage: 'Appointment booked successfully',
        appointmentId: result.leadId,
        leadId: result.leadId
    }, conversionField(res, result))); // the popup confirms in place: the conversion fires here
});

// Callback & Contact Form Submission (AJAX & Form POST).
// Lead type: a callback-modal submission is a 'callback'; the contact form is an 'enquiry'.
const handleEnquirySubmission = async (req, res) => {
    const body = req.body || {};
    if (!requireConsent(req, res)) return;
    const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('json')) || req.path.includes('form-sub');

    const sourceRaw = String(body.source || (body.email ? 'Contact Us Page' : 'Callback Modal'));
    const isCallback = /callback/i.test(sourceRaw) && !/contact/i.test(sourceRaw);
    const deptName = body.department || body.department_name || '';
    let msg = (body.message || body.query || '').trim();
    if (!msg) msg = deptName ? `Callback request regarding ${deptName}` : 'General callback request';

    const page = pagePathOf(req);
    const result = await leadPipeline.submitLead(isCallback ? 'callback' : 'enquiry', {
        name: body.name || body.fname || '',
        phone: body.phone || body.mobile || '',
        email: (body.email || '').trim(),
        department: deptName,
        message: msg,
        form_location: formLocationLabel(isCallback ? 'Callback form' : 'Contact form', page),
        page_path: page,
        idempotency_key: idemKey(body)
    }, { ...leadMeta(req), consent: req.leadConsent });

    if (!result.ok) {
        if (wantsJson) return res.json({ rettype: 'error', status: 'error', retmessage: result.message || pleaseCallMessage() });
        return res.redirect('/contact?error=phone');
    }
    // Only the forms that end on /thank-you-for-enquiry: the callback modal (it sends no "source";
    // the contact page and the Find a Doctor modal do, and confirm in place) and no-JS posts.
    const confirmsInPlace = wantsJson && !!body.source;
    if (!confirmsInPlace) markConversion(req, 'enquiry');
    if (wantsJson) {
        // Exactly one of the two paths records the conversion: the thank-you page or, for the
        // forms that confirm in place, the one-time token in this response.
        return res.json(Object.assign({
            rettype: 'success',
            status: 'success',
            success: true,
            retmessage: 'Callback request registered successfully',
            enquiryId: result.leadId,
            leadId: result.leadId
        }, confirmsInPlace ? conversionField(res, result) : {}));
    }
    res.redirect('/thank-you-for-enquiry');
};

app.post('/form-sub/enquiry_submit.php', upload.none(), security.formProtection(), handleEnquirySubmission);
app.post('/form-sub/contact_submit.php', upload.none(), security.formProtection(), handleEnquirySubmission);
app.post('/contact', upload.none(), security.formProtection(), handleEnquirySubmission);

// Fallback for direct POST /book-an-appointment (no-JS form post)
app.post('/book-an-appointment', upload.none(), security.formProtection(), async (req, res) => {
    const body = req.body || {};
    // This one answers with a redirect, not JSON, so it sends the visitor back to the form rather
    // than a 400 they would never see.
    const consent = consentFrom(body);
    if (!consent.ok) return res.redirect('/book-an-appointment?consent=required');
    if (body.phone) {
        const result = await leadPipeline.submitLead('callback', {
            name: body.name || '',
            phone: body.phone,
            email: '',
            department: body.department || '',
            message: body.message || (body.department ? `Appointment callback request for ${body.department}` : 'Appointment callback request'),
            form_location: 'Booking form – /book-an-appointment',
            page_path: '/book-an-appointment',
            idempotency_key: idemKey(body)
        }, { ...leadMeta(req), consent: consent.patch });
        if (result.ok) {
            markConversion(req, 'appointment');
            return res.redirect('/thank-you-for-appointment');
        }
    }
    res.redirect('/book-an-appointment');
});

// Round 6: delivery worker endpoint for hosts without a long-running process.
// Protected by Bearer DELIVERY_SECRET; drives pending/failed deliveries and the fallback import.
app.post('/api/internal/deliver', async (req, res) => {
    const secret = (process.env.DELIVERY_SECRET || '').trim();
    const auth = req.get('authorization') || '';
    const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const ok = secret && given && given.length === secret.length &&
        crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret));
    if (!ok) return res.status(401).json({ ok: false, error: 'unauthorised' });
    if (PREVIEW_MODE) return res.status(403).json({ ok: false, error: 'preview mode' });

    const leadUuid = req.body && req.body.leadUuid ? String(req.body.leadUuid) : null;
    const delivery = await deliveryWorker.runOnce({ leadUuid, limit: 25 });
    const fallback = req.body && req.body.importFallback ? await deliveryWorker.importFallback() : undefined;
    res.json({ ok: true, delivery, fallback });
});

// Live search suggestions (AJAX): header, hero, action-bar, mobile and /search page boxes (public/js/site_search.js)
app.get('/form-sub/search_suggestions.php', (req, res) => {
    const keyword = String(req.query.keyword || req.query.q || '').trim().slice(0, 100);
    res.set('Cache-Control', 'no-store');
    if (!keyword) {
        return res.json({ query: '', mode: 'none', corrected: null, didYouMean: null, didYouMeanUrl: null, alternatives: [], groups: [], total: 0, searchUrl: '', Doctors: [], Departments: [] });
    }
    const r = search.search(keyword, searchData(), { limit: 6 });
    logSearch(r, 'autocomplete');
    // up to 5 results, best first, grouped by type in order of first appearance; the best speciality and the best
    // doctor are always among them when both matched
    const top = r.all.slice(0, 5);
    for (const type of ['speciality', 'doctor']) {
        const bestOf = r.all.find(x => x.type === type);
        if (bestOf && !top.includes(bestOf)) { top.pop(); top.push(bestOf); }
    }
    top.sort((a, b) => b.score - a.score);
    const groups = [];
    for (const item of top) {
        let g = groups.find(x => x.type === item.type);
        if (!g) { g = { type: item.type, label: { speciality: 'Specialities', doctor: 'Doctors', event: 'Events', page: 'Pages' }[item.type] || item.type, items: [] }; groups.push(g); }
        g.items.push({ title: item.title, url: item.url, subtitle: item.subtitle || '', image: item.image || '', icon: item.icon || '', matched: item.matched || [] });
    }
    res.json({
        query: r.query,
        mode: r.mode,
        corrected: r.corrected,
        didYouMean: r.didYouMean,
        didYouMeanUrl: r.didYouMeanUrl,
        alternatives: r.alternatives,
        spellings: r.spellings,
        groups,
        total: r.all.length,
        searchUrl: '/search?q=' + encodeURIComponent(keyword),
        tookMs: Math.round(r.tookMs * 10) / 10,
        // older shape, still used by tests
        Departments: r.specialities.map(d => ({ phrase: d.title, hrefurl: d.url })),
        Doctors: r.doctors.slice(0, 6).map(d => ({ display_name: d.title, title: d.slug, hrefurl: d.url, image_url: d.image, rating: '', speciality: d.subtitle }))
    });
});

// ==========================================
// ADMIN CMS ROUTES
// ==========================================

// Phase 1: every admin POST commits its content write before the browser is redirected, and
// records who saved and why. Mounted ahead of the admin routes so it wraps all of them.
app.use('/admin', adminWriteGate);

// Login page
app.get('/admin/login', (req, res) => {
    if (req.session && req.session.adminUser) {
        return res.redirect('/admin');
    }
    res.render('admin/login', { error: null });
});

// Round 6: argon2id (legacy hashes migrate on first login), lockout after 5 failures for
// 15 minutes, a fresh session object on success, and an audit trail.
app.post('/admin/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        if (await security.loginLockedOut(username)) {
            auditAdmin(req, 'login_locked_out', null, { username: String(username || '').slice(0, 50) });
            return res.render('admin/login', { error: 'Too many failed attempts. Try again in 15 minutes.' });
        }
        const admin = await adminAuth.authenticate(db, username, password);
        if (admin) {
            // regenerate the session: a brand-new object means a brand-new cookie value
            req.session = null;
            req.session = {
                adminUser: {
                    id: admin.id, name: admin.name, username: admin.username, role: admin.role,
                    isSuperAdmin: adminAuth.isSuperAdmin(admin)
                }
            };
            auditAdmin(req, 'login', null, {});
            return res.redirect('/admin');
        }
        await security.recordLoginFailure(username);
        auditAdmin(req, 'login_failed', null, { username: String(username || '').slice(0, 50) });
        res.render('admin/login', { error: 'Invalid username or password' });
    } catch (e) {
        console.error('[AdminAuth] login error:', e.message);
        res.render('admin/login', { error: 'Login is unavailable right now. Please try again.' });
    }
});

app.get('/admin/logout', (req, res) => {
    req.session = null;
    res.redirect('/admin/login');
});

// Admin Dashboard. Round 6: lead counts and recents come from PostgreSQL when configured.
app.get('/admin', requireAdmin, async (req, res) => {
    let stats = {
        totalAppointments: 0, newAppointments: 0, totalEnquiries: 0, newEnquiries: 0,
        // Dec 2026: of those, how many are unfinished 2-step forms waiting for a call.
        // 0 on the file store, which has no stage.
        partialAppointments: 0,
        totalDoctors: db.getDoctors({ includeHidden: true }).length,
        totalDepartments: db.getDepartments().length
    };
    let recentAppointments = [], recentEnquiries = [], quota = null;
    if (leadDb.isConfigured()) {
        try {
            const counts = await pgLeadStore.countLeads();
            stats.totalAppointments = counts.appointment.total;
            stats.newAppointments = counts.appointment.new;
            stats.partialAppointments = counts.appointment.partial;
            stats.totalEnquiries = counts.callback.total + counts.enquiry.total;
            stats.newEnquiries = counts.callback.new + counts.enquiry.new;
            const shape = l => ({
                name: l.name, phone: leadPipeline.maskPhone(l.phone_e164), status: l.status,
                doctor_name: l.preferred_doctor, department_name: l.department,
                appointment_date: l.appointment_date || '', // formatted in dashboard.ejs with bookingDate()
                appointment_time: l.appointment_time, message: l.concern, createdAt: l.created_at
            });
            recentAppointments = (await pgLeadStore.listLeads({ type: 'appointment', limit: 6 })).rows.map(shape);
            const recent = await pgLeadStore.listLeads({ limit: 6 });
            recentEnquiries = recent.rows.filter(l => l.lead_type !== 'appointment').map(shape);
            quota = await pgLeadStore.getWorkerState('email_quota');
        } catch (e) {
            console.error('[Admin] dashboard lead stats unavailable:', e.message);
        }
    } else {
        const allAppointments = db.getAppointments();
        const allEnquiries = db.getEnquiries();
        stats.totalAppointments = allAppointments.length;
        stats.newAppointments = allAppointments.filter(a => a.status === 'New').length;
        stats.totalEnquiries = allEnquiries.length;
        stats.newEnquiries = allEnquiries.filter(e => e.status === 'New').length;
        recentAppointments = allAppointments.slice(0, 6);
        recentEnquiries = allEnquiries.slice(0, 6);
    }
    renderAdmin(res, 'dashboard', {
        activeTab: 'dashboard',
        pageHeading: 'Hospital Management Dashboard',
        stats,
        recentAppointments,
        recentEnquiries,
        quota,
        bookingDate
    });
});

// ---- Round 6: lead management (PostgreSQL) ---------------------------------------------------

async function renderLeadList(req, res, leadType, activeTab, pageHeading) {
    const base = {
        activeTab, pageHeading, leadType,
        maskPhone: leadPipeline.maskPhone, fmtIST: istTimestamp, bookingDate,
        filters: {
            from: req.query.from || '', to: req.query.to || '', priority: req.query.priority || '',
            source: req.query.source || '', status: req.query.status || '', search: req.query.search || '',
            stage: req.query.stage === 'partial' || req.query.stage === 'complete' ? req.query.stage : ''
        },
        sources: [], leads: [], total: 0, page: 1, limit: 20, quota: null,
        pgReady: leadDb.isConfigured()
    };
    if (!base.pgReady) return renderAdmin(res, 'leads', base);
    try {
        const { rows, total, page, limit } = await pgLeadStore.listLeads({
            type: leadType,
            priority: base.filters.priority || undefined,
            source: base.filters.source || undefined,
            status: base.filters.status || undefined,
            stage: base.filters.stage || undefined,
            dateFrom: base.filters.from || undefined,
            dateTo: base.filters.to || undefined,
            search: base.filters.search || undefined,
            page: req.query.page, limit: 20
        });
        const sources = await pgLeadStore.distinctSources();
        const quota = await pgLeadStore.getWorkerState('email_quota');
        auditAdmin(req, 'view_list', null, { type: leadType, page, results: rows.length });
        renderAdmin(res, 'leads', { ...base, leads: rows, total, page, limit, sources, quota });
    } catch (e) {
        console.error('[Admin] lead list failed:', e.message);
        renderAdmin(res, 'leads', { ...base, pgReady: false });
    }
}

app.get('/admin/appointments', requireAdmin, (req, res) => renderLeadList(req, res, 'appointment', 'appointments', 'OPD Appointments Management'));
app.get('/admin/callbacks', requireAdmin, (req, res) => renderLeadList(req, res, 'callback', 'callbacks', 'Callback Requests'));
app.get('/admin/enquiries', requireAdmin, (req, res) => renderLeadList(req, res, 'enquiry', 'enquiries', 'Patient Enquiries'));

// Dead-letter view: deliveries that failed 10 times (never dropped; retry re-arms them)
app.get('/admin/leads/dead', requireAdmin, async (req, res) => {
    if (!leadDb.isConfigured()) return res.redirect('/admin/appointments');
    const [dead, stats, quota] = await Promise.all([
        pgLeadStore.deadDeliveries(), pgLeadStore.deliveryStats(), pgLeadStore.getWorkerState('email_quota')
    ]);
    auditAdmin(req, 'view_dead_letter', null, { count: dead.length });
    renderAdmin(res, 'leads-dead', {
        activeTab: 'appointments', pageHeading: 'Delivery issues (dead letters)',
        dead, stats, quota, fmtIST: istTimestamp
    });
});

// CSV export — Super Admin only, audited. Values are prefixed when starting with =+-@
// so the file can never carry a working formula into Excel/Sheets.
app.get('/admin/leads/export.csv', requireSuperAdmin, async (req, res) => {
    if (!leadDb.isConfigured()) return res.status(503).send('Lead database not configured');
    const { rows } = await pgLeadStore.listLeads({
        type: req.query.type || undefined, priority: req.query.priority || undefined,
        status: req.query.status || undefined, stage: req.query.stage || undefined,
        dateFrom: req.query.from || undefined,
        dateTo: req.query.to || undefined, search: req.query.search || undefined,
        page: 1, limit: 100
    });
    auditAdmin(req, 'export_csv', null, { type: req.query.type || 'all', rows: rows.length });
    // Dec 2026: 'form_completed' and 'completed_at' say whether the 2-step form was finished.
    // The raw 'partial'/'complete' value is not exported — the hospital reads Yes/No.
    const cols = ['lead_id', 'lead_type', 'created_at', 'priority', 'status', 'form_completed', 'completed_at',
        'name', 'phone_e164', 'email',
        'concern', 'preferred_doctor', 'appointment_date', 'form_location', 'source', 'medium', 'campaign',
        'landing_page', 'device',
        // 30 Dec 2026 (client audit, point 3): whether the consent box was ticked, when, and the
        // exact label the patient read — the wording is editable, so the label travels with the row.
        'consent_given', 'consent_at', 'consent_text'];
    const cell = v => {
        let s = v === null || v === undefined ? '' : String(v);
        if (/^[=+\-@]/.test(s)) s = "'" + s;
        return `"${s.replace(/"/g, '""')}"`;
    };
    const csvValue = (r, c) => {
        if (c === 'form_completed') return r.stage === 'partial' ? 'No' : 'Yes';
        if (c === 'created_at') return new Date(r.created_at).toISOString();
        if (c === 'completed_at') return r.completed_at ? new Date(r.completed_at).toISOString() : '';
        if (c === 'appointment_date') return bookingDate(r[c]);
        if (c === 'consent_given') return r.consent_given ? 'Yes' : 'No';
        if (c === 'consent_at') return r.consent_at ? new Date(r.consent_at).toISOString() : '';
        return r[c];
    };
    const csv = [cols.join(',')]
        .concat(rows.map(r => cols.map(c => cell(csvValue(r, c))).join(',')))
        .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="neotia-leads.csv"');
    res.send(csv);
});

// One lead in full — the only place the phone is unmasked; every view is audited
app.get('/admin/leads/:uuid', requireAdmin, async (req, res) => {
    if (!leadDb.isConfigured()) return res.redirect('/admin/appointments');
    const ref = String(req.params.uuid);
    const lead = /^[0-9a-f-]{36}$/i.test(ref)
        ? await pgLeadStore.getLeadByUuid(ref)
        : await pgLeadStore.getLeadByLeadId(ref);
    if (!lead) return res.status(404).send('Lead not found');
    const deliveries = await pgLeadStore.getDeliveries(lead.id);
    auditAdmin(req, 'view_lead', lead.id, {});
    renderAdmin(res, 'lead-detail', {
        activeTab: 'appointments', pageHeading: `Lead ${lead.lead_id}`,
        lead, deliveries, fmtIST: istTimestamp, bookingDate
    });
});

app.post('/admin/leads/:uuid/status', requireAdmin, async (req, res) => {
    if (!leadDb.isConfigured()) return res.redirect('/admin/appointments');
    const lead = await pgLeadStore.updateLeadStatus(req.params.uuid, String(req.body.status || 'New').slice(0, 40), String(req.body.notes || '').slice(0, 2000));
    if (lead) auditAdmin(req, 'status_change', lead.id, { status: lead.status });
    res.redirect('/admin/leads/' + req.params.uuid);
});

// "Retry now": re-arm one delivery (works on failed AND dead rows) and run a pass at once
app.post('/admin/leads/:uuid/retry/:channel', requireAdmin, async (req, res) => {
    if (!leadDb.isConfigured()) return res.redirect('/admin/appointments');
    const channel = String(req.params.channel);
    if (!['sheet', 'email', 'crm'].includes(channel)) return res.status(400).send('bad channel');
    const requeued = await pgLeadStore.requeueDelivery(req.params.uuid, channel);
    auditAdmin(req, 'retry', req.params.uuid, { channel, requeued: !!requeued });
    if (requeued) await deliveryWorker.runOnce({ leadUuid: req.params.uuid, limit: 5 });
    res.redirect('/admin/leads/' + req.params.uuid);
});

// Doctors CRUD
app.get('/admin/doctors', requireAdmin, (req, res) => {
    const doctors = db.getDoctors({ includeHidden: true });
    renderAdmin(res, 'doctors', {
        activeTab: 'doctors',
        pageHeading: 'Specialist Doctors & Medical Faculty',
        doctors
    });
});

// Round 14: "Published on live site" is Super Admin only. The select posts 'true'/'false';
// anyone else's posts (and posts without the field) leave the stored flag untouched.
function doctorBodyWithPublish(req) {
    const body = { ...req.body };
    if (adminAuth.isSuperAdmin(req.session.adminUser) && (body.publishedLive === 'true' || body.publishedLive === 'false')) {
        body.publishedLive = body.publishedLive === 'true';
    } else {
        delete body.publishedLive;
    }
    return body;
}

/*
 * Phase 3: the doctor editor gets the same two panels as every other content type.
 *
 * Finding H2: the form collected 11 of the 20 fields a doctor record holds, so seoTitle,
 * seoDescription and imageAlt -- all three already read by the templates -- could only be
 * changed by a developer. The panels close that, and nothing here creates a public doctor URL:
 * there is no public /doctors/:slug route, and these fields are stored for the day there is one.
 */
const DOCTOR_LABELS = {
    image: 'Profile photo',
    imageMobile: 'Alternative profile photo',
    alt: 'Photo alt text'
};

function doctorPanels(doctor) {
    return seoFields.panels('doctor', doctor || {}, {
        labels: DOCTOR_LABELS,
        siteUrl: (process.env.SITE_URL || db.getSiteInfo().siteUrl || '').replace(/\/+$/, ''),
        urlPrefix: '/doctors/',
        published: false,          // there is no public doctor page to break a link to, yet
        heroNote: 'This is the photo used on the doctor cards across the site.',
        seoNote: 'Individual doctor pages are switched off at the moment, so nothing in this '
            + 'panel appears on the site today. Filling it in now means it is ready the day they '
            + 'are switched on.'
    });
}

function doctorFromForm(req, stored) {
    const { patch, errors } = seoFields.readPanels('doctor', req.body, stored || {}, DOCTOR_LABELS);
    const body = doctorBodyWithPublish(req);
    for (const key of Object.keys(body)) {
        if (/^(seo|hero)_/.test(key) || key === 'robotsIndex' || key === 'robotsFollow') delete body[key];
    }
    return { data: { ...body, ...patch }, errors };
}

function renderDoctorForm(res, req, { doctor, isEdit, heading, errors }) {
    renderAdmin(res, 'doctor-form', {
        activeTab: 'doctors',
        pageHeading: heading,
        isEdit,
        doctor,
        errors: errors || [],
        panels: doctorPanels(doctor),
        canPublishToggle: adminAuth.isSuperAdmin(req.session.adminUser)
    });
}

app.get('/admin/doctors/new', requireAdmin, (req, res) => {
    renderDoctorForm(res, req, { doctor: {}, isEdit: false, heading: 'Add New Doctor' });
});

app.post('/admin/doctors/new', requireAdmin, (req, res) => {
    const { data, errors } = doctorFromForm(req, {});
    if (errors.length) {
        return renderDoctorForm(res, req, {
            doctor: { ...data }, isEdit: false, heading: 'Add New Doctor', errors
        });
    }
    db.saveDoctor(data);
    res.redirect('/admin/doctors');
});

app.get('/admin/doctors/:id/edit', requireAdmin, (req, res) => {
    const doctor = db.getDoctorById(req.params.id);
    if (!doctor) return res.redirect('/admin/doctors');
    renderDoctorForm(res, req, { doctor, isEdit: true, heading: 'Edit Doctor: ' + doctor.name });
});

app.post('/admin/doctors/:id/edit', requireAdmin, (req, res) => {
    const stored = db.getDoctorById(req.params.id);
    if (!stored) return res.redirect('/admin/doctors');
    const { data, errors } = doctorFromForm(req, stored);
    if (errors.length) {
        // Keep what they typed on screen; change nothing in the document.
        return renderDoctorForm(res, req, {
            doctor: { ...stored, ...data }, isEdit: true,
            heading: 'Edit Doctor: ' + stored.name, errors
        });
    }
    db.saveDoctor({ ...data, id: req.params.id });
    res.redirect('/admin/doctors');
});

app.post('/admin/doctors/:id/delete', requireAdmin, (req, res) => {
    db.deleteDoctor(req.params.id);
    res.redirect('/admin/doctors');
});

// Clinical Services CRUD
app.get('/admin/services', requireAdmin, (req, res) => {
    const departments = db.getDepartments();
    renderAdmin(res, 'services', {
        activeTab: 'services',
        pageHeading: 'Clinical Services & Departments',
        departments
    });
});

/*
 * Phase 3 (findings H3 and H4): Clinical Services get the shared panels.
 *
 * H3: the content type the business is built on had no SEO field and no hero field at all.
 * H4: the three fields the form DID offer — metaDescription, overview, icon — are inert on all
 *     four live speciality pages, so an editor changed them, saved, saw nothing happen, and had
 *     no way to find out why. They are kept (they hold the client's words and the cards do use
 *     them) but they are now labelled for what they actually are, and the form says out loud
 *     which layout the page in front of you uses.
 *
 * The hero mapping is version-dependent and is the one thing here that could damage a live
 * page: version 5 keeps its picture in content.hero.*, version 4 in heroImage*. heroMapFor() in
 * backend/lib/seo-fields.js decides, and tests/test_seo_panels.js pins it down per page.
 */
const SERVICE_LABELS = {
    noun: 'speciality page',
    image: 'Hero image (desktop)',
    alt: 'Hero image alt text',
    heading: 'Page heading (H1)',
    headingHelp: 'The big heading at the top of the page, and the name search engines read as this '
        + 'page\'s subject. Keep it close to the department name.'
};

/** A plain-English account of which layout this department renders, and what that means. */
function serviceLayoutNote(dept) {
    const version = Number(dept && dept.content && dept.content.version) || 0;
    if (version === 5) {
        return {
            heroNote: 'This page uses the approved redesign. Its picture is kept with the page\'s '
                + 'redesign content, and the box below edits exactly that picture — the one you see '
                + 'on the live page.',
            seoNote: 'These are the title and description this page shows in Google right now.',
            live: ['the hero picture and its alt text', 'the page heading', 'the FAQs',
                'the testimonials', 'everything in SEO & Meta Tags'],
            inert: ['Card summary', 'Overview', 'Icon']
        };
    }
    if (version === 4) {
        return {
            heroNote: 'This page uses the version-4 layout. Its picture is kept on the department '
                + 'record, and the box below edits exactly that picture — the one you see on the live page.',
            seoNote: 'These are the title and description this page shows in Google right now.',
            live: ['the hero picture and its alt text', 'the page heading', 'the FAQs',
                'the testimonials', 'everything in SEO & Meta Tags'],
            inert: ['Card summary', 'Overview', 'Icon']
        };
    }
    return {
        heroNote: 'This department has no redesigned content, so it uses the older layout. The '
            + 'picture below appears at the top of that layout.',
        seoNote: 'These are the title and description this page shows in Google.',
        live: ['the Overview text', 'the hero picture and its alt text', 'the FAQs',
            'the testimonials', 'everything in SEO & Meta Tags'],
        inert: ['Card summary (used on listing cards only)']
    };
}

function servicePanels(dept) {
    const note = serviceLayoutNote(dept);
    return seoFields.panels('department', dept, {
        siteUrl: (process.env.SITE_URL || db.getSiteInfo().siteUrl || '').replace(/\/+$/, ''),
        urlPrefix: '/',
        publicPath: dept.slug ? '/' + dept.slug : '',
        published: !!(dept.id && dept.status !== 'draft'),
        labels: SERVICE_LABELS,
        seoNote: note.seoNote,
        heroNote: note.heroNote,
        hindiNote: 'The four redesigned speciality pages are written in English; filling these in '
            + 'gives the Hindi version of this page its own title and description in Google.'
    });
}

/*
 * Read a service form.
 *
 * faqs / testimonials keep their existing behaviour exactly (see finding M9, which is a known
 * open issue and not this phase's to change): they are replaced only when the form carried
 * those row groups at all, which it always does from the real editor.
 */
function serviceFromForm(req, stored) {
    const { patch, errors } = seoFields.readPanels('department', req.body, stored || {}, SERVICE_LABELS);
    const body = { ...req.body };
    for (const key of Object.keys(body)) {
        if (/^(seo|hero)_/.test(key) || key === 'robotsIndex' || key === 'robotsFollow'
            || /Submitted$/.test(key)) delete body[key];
    }

    const data = { ...body, ...patch };

    // M9: only touch these when the form actually sent that section. The key is left out
    // altogether rather than set to undefined, because saveDepartment() spreads the patch over
    // the stored record and an explicit undefined would win and blank the list anyway.
    const faqs = rowsFromForm(req.body, 'faqs', faqsFromForm);
    const testimonials = rowsFromForm(req.body, 'testimonials', testimonialsFromForm);
    if (faqs !== undefined) data.faqs = faqs;
    if (testimonials !== undefined) data.testimonials = testimonials;

    /*
     * Gap 5: a speciality is hidden until somebody publishes it.
     *
     * `status: "draft"` is the site's hide switch (visibleDepartments() in this file filters on
     * it) and it had no field, so a new speciality went live on the public site, the menus, the
     * booking form and the sitemap the moment it was created — half-written. A new one now
     * starts hidden; an edit keeps whatever the form says, and a post that does not mention
     * status leaves the stored value alone.
     */
    if ('status' in req.body) {
        data.status = req.body.status === 'draft' ? 'draft' : 'published';
    } else if (!stored || !stored.id) {
        data.status = 'draft';
    } else {
        delete data.status;
    }

    return { data, errors };
}

function renderServiceForm(res, { dept, isEdit, heading, errors = [] }) {
    const panels = servicePanels(dept);
    renderAdmin(res, 'service-form', {
        activeTab: 'services',
        pageHeading: heading,
        isEdit,
        department: dept,
        seo: panels.seo,
        hero: panels.hero,
        layout: serviceLayoutNote(dept),
        contentVersion: Number(dept && dept.content && dept.content.version) || 0,
        errors
    });
}

app.get('/admin/services/new', requireAdmin, (req, res) => {
    renderServiceForm(res, { dept: {}, isEdit: false, heading: 'Add Clinical Service' });
});

app.post('/admin/services/new', requireAdmin, (req, res) => {
    const { data, errors } = serviceFromForm(req, {});
    if (errors.length) {
        return renderServiceForm(res, { dept: data, isEdit: false, heading: 'Add Clinical Service', errors });
    }
    db.saveDepartment(data);
    res.redirect('/admin/services');
});

app.get('/admin/services/:id/edit', requireAdmin, (req, res) => {
    const dept = db.getDepartments().find(d => d.id == req.params.id);
    if (!dept) return res.redirect('/admin/services');
    renderServiceForm(res, { dept, isEdit: true, heading: 'Edit Service: ' + dept.name });
});

app.post('/admin/services/:id/edit', requireAdmin, (req, res) => {
    const stored = db.getDepartments().find(d => d.id == req.params.id);
    if (!stored) return res.redirect('/admin/services');
    const { data, errors } = serviceFromForm(req, stored);
    if (errors.length) {
        return renderServiceForm(res, {
            dept: { ...stored, ...data, id: stored.id },
            isEdit: true, heading: 'Edit Service: ' + stored.name, errors
        });
    }
    db.saveDepartment({ ...data, id: req.params.id });
    res.redirect('/admin/services');
});

app.post('/admin/services/:id/delete', requireAdmin, (req, res) => {
    db.deleteDepartment(req.params.id);
    res.redirect('/admin/services');
});

// Blogs CRUD
app.get('/admin/blogs', requireAdmin, (req, res) => {
    const blogs = db.getBlogs({ includeDrafts: true });
    renderAdmin(res, 'blogs', {
        activeTab: 'blogs',
        pageHeading: 'Health Articles & Blog Posts',
        blogs
    });
});

/*
 * Phase 3 (finding H7): Health Articles get the shared "Hero Banner & Media" and
 * "SEO & Meta Tags" panels.
 *
 * blog-detail.ejs has always read seoTitle, seoDescription and imageAlt — the form simply had
 * no field for any of them, so every article the client wrote shipped with no title tag of its
 * own and an alt that silently fell back to the headline. The three live posts only have those
 * values because a script wrote them.
 *
 * The panels are built from the stored record, so every existing value shows up in them.
 */
const BLOG_LABELS = {
    noun: 'article',
    image: 'Featured image',
    alt: 'Featured image alt text',
    imageHelp: 'The picture at the top of the article and on its card in the article list. '
        + 'Use a wide, landscape photo — it is shown in a 420px-tall band and tall photos get cut off.'
};

function blogPanels(blog) {
    return seoFields.panels('blog', blog, {
        siteUrl: (process.env.SITE_URL || db.getSiteInfo().siteUrl || '').replace(/\/+$/, ''),
        urlPrefix: '/blog-details/',
        publicPath: blog.slug ? '/blog-details/' + blog.slug : '',
        published: !!(blog.id && blog.status !== 'draft'),
        labels: BLOG_LABELS,
        seoNote: 'This article\'s own title and description. Leave them empty and the site keeps '
            + 'doing what it does today: the headline plus "| Neotia Bhagirathi Hospital Blog" for '
            + 'the title, and the short summary for the description.'
    });
}

/** Read both panels off a blog form, keeping the typed values when something is refused. */
function blogFromForm(req, stored) {
    const { patch, errors } = seoFields.readPanels('blog', req.body, stored || {}, BLOG_LABELS);
    const body = { ...req.body };
    // Strip the panels' own control names: only the mapped patch may reach the document.
    for (const key of Object.keys(body)) {
        if (/^(seo|hero)_/.test(key) || key === 'robotsIndex' || key === 'robotsFollow') delete body[key];
    }
    return { data: { ...body, ...patch }, errors };
}

app.get('/admin/blogs/new', requireAdmin, (req, res) => {
    const panels = blogPanels({});
    renderAdmin(res, 'blog-form', {
        activeTab: 'blogs',
        pageHeading: 'Write New Health Article',
        isEdit: false,
        blog: {},
        seo: panels.seo,
        hero: panels.hero,
        errors: []
    });
});

app.post('/admin/blogs/new', requireAdmin, (req, res) => {
    const { data, errors } = blogFromForm(req, {});
    if (errors.length) {
        const panels = blogPanels(data);
        return renderAdmin(res, 'blog-form', {
            activeTab: 'blogs', pageHeading: 'Write New Health Article',
            isEdit: false, blog: data, seo: panels.seo, hero: panels.hero, errors
        });
    }
    db.saveBlog(data);
    res.redirect('/admin/blogs');
});

app.get('/admin/blogs/:id/edit', requireAdmin, (req, res) => {
    const blog = db.getBlogs({ includeDrafts: true }).find(b => b.id == req.params.id);
    if (!blog) return res.redirect('/admin/blogs');
    const panels = blogPanels(blog);
    renderAdmin(res, 'blog-form', {
        activeTab: 'blogs',
        pageHeading: 'Edit Article: ' + blog.title,
        isEdit: true,
        blog,
        seo: panels.seo,
        hero: panels.hero,
        errors: []
    });
});

app.post('/admin/blogs/:id/edit', requireAdmin, (req, res) => {
    const stored = db.getBlogs({ includeDrafts: true }).find(b => b.id == req.params.id);
    if (!stored) return res.redirect('/admin/blogs');
    const { data, errors } = blogFromForm(req, stored);
    if (errors.length) {
        const merged = { ...stored, ...data, id: stored.id };
        const panels = blogPanels(merged);
        return renderAdmin(res, 'blog-form', {
            activeTab: 'blogs', pageHeading: 'Edit Article: ' + stored.title,
            isEdit: true, blog: merged, seo: panels.seo, hero: panels.hero, errors
        });
    }
    db.saveBlog({ id: req.params.id, ...data });
    res.redirect('/admin/blogs');
});

app.post('/admin/blogs/:id/delete', requireAdmin, (req, res) => {
    db.deleteBlog(req.params.id);
    res.redirect('/admin/blogs');
});

// Campaigns (homepage hero slides + /events): add, edit, schedule, activate. Read-only in preview mode.
// Awards (homepage "Awards" section): add, edit, show / hide, reorder, delete. Array order = display order.
app.get('/admin/awards', requireAdmin, (req, res) => {
    renderAdmin(res, 'awards', { activeTab: 'awards', pageHeading: 'Awards', awards: db.getAwards(), saved: req.query.saved === '1' });
});
app.get('/admin/awards/new', requireAdmin, (req, res) => {
    renderAdmin(res, 'award-form', { activeTab: 'awards', pageHeading: 'Add Award', isEdit: false, award: { active: true, icon: 'award' }, icons: db.constructor.AWARD_ICONS });
});
// An uploaded photo goes through the CMS image pipeline (optimiseUpload: size cap + WebP twin
// of the original) and is then built into the card's 400w / 800w AVIF, WebP and JPEG.
async function awardImageFields(req) {
    if (!req.file) return {};
    try { await optimiseUpload(req.file.path); }
    catch (e) { console.error('[Upload] award image optimisation failed (original kept):', e.message); }
    const slug = path.basename(req.file.filename, path.extname(req.file.filename));
    return awardImages.build(req.file.path, awardUploadDir, '/upload/awards', slug + '-card');
}
app.post('/admin/awards/new', requireAdmin, awardUpload.single('imageUpload'), async (req, res) => {
    try { db.saveAward({ ...req.body, ...(await awardImageFields(req)) }); }
    catch (e) { console.error('[Awards] save failed:', e.message); }
    res.redirect('/admin/awards?saved=1');
});
app.get('/admin/awards/:id/edit', requireAdmin, (req, res) => {
    const award = db.getAwardById(req.params.id);
    if (!award) return res.redirect('/admin/awards');
    renderAdmin(res, 'award-form', { activeTab: 'awards', pageHeading: 'Edit Award: ' + award.name, isEdit: true, award, icons: db.constructor.AWARD_ICONS });
});
app.post('/admin/awards/:id/edit', requireAdmin, awardUpload.single('imageUpload'), async (req, res) => {
    try { db.saveAward({ ...req.body, ...(await awardImageFields(req)), id: req.params.id }); }
    catch (e) { console.error('[Awards] save failed:', e.message); }
    res.redirect('/admin/awards?saved=1');
});
app.post('/admin/awards/:id/toggle', requireAdmin, (req, res) => {
    const a = db.getAwardById(req.params.id);
    if (a) db.setAwardActive(a.id, !a.active);
    res.redirect('/admin/awards?saved=1');
});
app.post('/admin/awards/:id/move', requireAdmin, (req, res) => {
    db.moveAward(req.params.id, req.body.dir === 'up' ? -1 : 1);
    res.redirect('/admin/awards?saved=1');
});
app.post('/admin/awards/:id/delete', requireAdmin, (req, res) => {
    db.deleteAward(req.params.id);
    res.redirect('/admin/awards');
});

app.get('/admin/campaigns', requireAdmin, (req, res) => {
    renderAdmin(res, 'campaigns', {
        activeTab: 'campaigns',
        pageHeading: 'Campaigns & Events',
        campaigns: campaignsWithState(),
        saved: req.query.saved === '1'
    });
});

app.get('/admin/campaigns/new', requireAdmin, (req, res) => {
    renderAdmin(res, 'campaign-form', { activeTab: 'campaigns', pageHeading: 'Add Campaign', isEdit: false, campaign: { active: true } });
});

app.post('/admin/campaigns/new', requireAdmin, (req, res) => {
    db.saveCampaign(req.body);
    res.redirect('/admin/campaigns?saved=1');
});

app.get('/admin/campaigns/:id/edit', requireAdmin, (req, res) => {
    const campaign = db.getCampaignById(req.params.id);
    if (!campaign) return res.redirect('/admin/campaigns');
    renderAdmin(res, 'campaign-form', { activeTab: 'campaigns', pageHeading: 'Edit Campaign: ' + campaign.title, isEdit: true, campaign });
});

app.post('/admin/campaigns/:id/edit', requireAdmin, (req, res) => {
    db.saveCampaign({ ...req.body, id: req.params.id });
    res.redirect('/admin/campaigns?saved=1');
});

app.post('/admin/campaigns/:id/delete', requireAdmin, (req, res) => {
    db.deleteCampaign(req.params.id);
    res.redirect('/admin/campaigns');
});

// Global Site Settings
/* ------------------------------------------------------------------ CONTENT HISTORY (Phase 1B)
 * Every save writes a version row, so the team can see what changed and put any of it back.
 * Super Admin only: a restore rewrites the whole site's content in one click.
 */
const HISTORY_PAGE_SIZE = 25;

app.get('/admin/history', requireSuperAdmin, async (req, res) => {
    if (!contentStore.isPostgres()) {
        return renderAdmin(res, 'history', {
            activeTab: 'history', pageHeading: 'Content History',
            unavailable: true, versions: [], live: null, total: 0, page: 1, pages: 1,
            protectedKeys: contentStore.RESTORE_PROTECTED, restored: null, error: '',
            formatIST: contentDiff.formatIST, relativeTime: contentDiff.relativeTime
        });
    }
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const [versions, total, live] = await Promise.all([
            contentStore.listVersions({ limit: HISTORY_PAGE_SIZE, offset: (page - 1) * HISTORY_PAGE_SIZE }),
            contentStore.countVersions(),
            contentStore.load()
        ]);
        renderAdmin(res, 'history', {
            activeTab: 'history',
            pageHeading: 'Content History',
            unavailable: false,
            formatIST: contentDiff.formatIST,
            relativeTime: contentDiff.relativeTime,
            versions,
            live: live ? live.version : null,
            total,
            page,
            pages: Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE)),
            protectedKeys: contentStore.RESTORE_PROTECTED,
            restored: req.query.restored ? parseInt(req.query.restored, 10) : null,
            error: req.query.error || ''
        });
    } catch (err) {
        console.error('[History] could not list versions:', err.message);
        res.status(500).send('Could not load the content history: ' + err.message);
    }
});

// The stored document for one version, for a developer checking exactly what it holds.
app.get('/admin/history/:version.json', requireSuperAdmin, async (req, res) => {
    if (!contentStore.isPostgres()) return res.status(404).json({ error: 'No content history in file mode.' });
    const version = parseInt(req.params.version, 10);
    if (!Number.isInteger(version) || version < 1) return res.status(400).json({ error: 'Bad version.' });
    try {
        const row = await contentStore.getVersion(version);
        if (!row) return res.status(404).json({ error: 'No such version.' });
        res.type('application/json').send(JSON.stringify(row.doc, null, 2));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/admin/history/restore/:version', requireSuperAdmin, async (req, res) => {
    if (db.isPreview()) return res.status(403).send('Preview mode is read-only.');
    if (!contentStore.isPostgres()) return res.status(404).send('No content history in file mode.');
    const version = parseInt(req.params.version, 10);
    if (!Number.isInteger(version) || version < 1) return res.status(400).send('Bad version.');

    // Typed confirmation from the form: a mis-click must not replace the whole site's content.
    if (String(req.body.confirm || '').trim().toUpperCase() !== 'RESTORE') {
        return res.redirect('/admin/history?error=' + encodeURIComponent('Type RESTORE in the box to confirm.'));
    }

    try {
        const user = req.session.adminUser;
        const result = await contentStore.restoreVersion(version, {
            by: (user && (user.name || user.username)) || 'admin'
        });
        db.reload ? await db.reload() : null;
        console.log(`[History] ${(user && user.username) || 'admin'} restored version ${version} as version ${result.version}`);
        res.redirect('/admin/history?restored=' + version);
    } catch (err) {
        if (err.name === 'ContentConflict') {
            return res.redirect('/admin/history?error=' + encodeURIComponent(
                'This page was changed by someone else. Reload and try again.'));
        }
        console.error('[History] restore failed:', err.message);
        res.redirect('/admin/history?error=' + encodeURIComponent(err.message));
    }
});

app.get('/admin/settings', requireAdmin, (req, res) => {
    renderAdmin(res, 'settings', {
        activeTab: 'settings',
        pageHeading: 'Hospital Global Settings',
        success: req.query.saved === '1'
    });
});

app.post('/admin/settings', requireAdmin, (req, res) => {
    const body = req.body;
    // Round 21: homepage "Ongoing Campaigns" (3 slots). Fields not on the form
    // (image alt/side/width/height) carry over from the stored item. A POST that
    // carries no campaign fields leaves homeCampaigns exactly as stored.
    const hasCampaignFields = Object.keys(body).some(k => k === 'campaignsHeading' || /^camp[0-2]_/.test(k));
    const prevCampaigns = ((db.getSiteInfo().homeCampaigns || {}).items) || [];
    const campaignPatch = !hasCampaignFields ? {} : {
        homeCampaigns: {
            heading: (body.campaignsHeading || 'Ongoing Campaigns').trim() || 'Ongoing Campaigns',
            items: [0, 1, 2].map(i => ({
                ...(prevCampaigns[i] || {}),
                active: body['camp' + i + '_active'] === 'on' || body['camp' + i + '_active'] === 'true',
                eyebrow: (body['camp' + i + '_eyebrow'] || '').trim(),
                title: (body['camp' + i + '_title'] || '').trim(),
                text: (body['camp' + i + '_text'] || '').trim(),
                image: (body['camp' + i + '_image'] || '').trim(),
                buttonLabel: (body['camp' + i + '_buttonLabel'] || '').trim(),
                // the campaign link is used exactly as entered (it may carry UTM parameters)
                buttonUrl: (body['camp' + i + '_buttonUrl'] || '').trim()
            }))
        }
    };
    // Dec 2026: the two partial-lead-capture switches, both shipped OFF. A POST that carries none
    // of these fields leaves leadCapture exactly as stored (the same rule as the campaigns above),
    // so another admin screen or an older form can never silently switch them.
    const hasLeadCaptureFields = Object.keys(body).some(k => /^leadCapture_/.test(k));
    const prevLeadCapture = db.getSiteInfo().leadCapture || {};
    const leadCapturePatch = !hasLeadCaptureFields ? {} : {
        leadCapture: {
            ...prevLeadCapture,
            consentNoticeEnabled: body.leadCapture_consentNoticeEnabled === 'on' || body.leadCapture_consentNoticeEnabled === 'true',
            consentNoticeEn: String(body.leadCapture_consentNoticeEn || '').trim().slice(0, 400),
            consentNoticeHi: String(body.leadCapture_consentNoticeHi || '').trim().slice(0, 400),
            // Only a same-site path, so a saved setting can never point the consent link off-site.
            privacyUrl: (v => /^\/[A-Za-z0-9/_\-]*$/.test(v) ? v : '')(String(body.leadCapture_privacyUrl || '').trim().slice(0, 300)),
            partialDataLayerEvent: body.leadCapture_partialDataLayerEvent === 'on' || body.leadCapture_partialDataLayerEvent === 'true'
        }
    };
    db.updateSiteInfo({
        ...campaignPatch,
        ...leadCapturePatch,
        hospitalName: body.hospitalName,
        email: body.email,
        address: body.address,
        hospitalCentre: body.hospitalCentre,
        siteUrl: body.siteUrl,
        mapEmbedUrl: body.mapEmbedUrl,
        appointmentNumberDisplay: body.appointmentNumberDisplay,
        emergencyNumbers: [body.emergency1, body.emergency2],
        appointmentNumber: body.appointmentNumber,
        opdEnquiriesNumber: body.opdEnquiriesNumber,
        diagnosticsNumber: body.diagnosticsNumber || '',
        whatsappNumber: body.whatsappNumber,
        socialLinks: {
            instagram: body.instagram,
            facebook: body.facebook,
            linkedin: body.linkedin,
            youtube: body.youtube,
            twitter: body.twitter || ''
        }
    });
    res.redirect('/admin/settings?saved=1');
});

// ==========================================
// WEBSITE PAGE MANAGEMENT & CONTENT OPTIMIZATION CMS
// ==========================================

// 1. Pages Inventory List (Search, Filter, Pagination, Stats)
app.get('/admin/pages', requireAdmin, (req, res) => {
    const { search, category, type, status, sort, page: pageNum, limit: limitNum } = req.query;
    const page = parseInt(pageNum, 10) || 1;
    const limit = parseInt(limitNum, 10) || 15;

    // Fetch filtered list
    const allFiltered = db.getPages({
        search,
        category,
        type,
        status: status || 'active',
        sort: sort || 'modified_desc'
    });

    const totalFilteredCount = allFiltered.length;
    const totalPages = Math.ceil(totalFilteredCount / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedPages = allFiltered.slice(startIndex, startIndex + limit);

    renderAdmin(res, 'pages', {
        activeTab: 'pages',
        pageHeading: 'Website Page Management & Content Optimization',
        pages: paginatedPages,
        stats: db.getPageStats(),
        categories: db.getCategories(),
        currentFilters: { search, category, type, status, sort },
        totalFilteredCount,
        pagination: {
            page,
            limit,
            totalPages
        },
        message: req.query.saved ? 'Page saved and updated successfully.' : (req.query.bulk ? `Bulk operation applied to ${req.query.bulk} page(s).` : null),
        messageType: 'success'
    });
});

// 2. New Page Form
/*
 * Phase 3: Website Pages move onto the two shared panels.
 *
 * This editor already had a meta title, meta description, canonical and robots field of its own,
 * and a hero image and alt text. They are the same fields the panel offers, bound to the same
 * record keys, so the panel REPLACES them -- the brief's "no duplicate fields for the same
 * thing". Every stored value still appears, in the same tab, and the sharing fields, the
 * character counters and the Google preview come with it.
 *
 * The route still accepts the old field names (seoTitle, metaDescription, canonicalUrl,
 * indexing, heroImage, altText, heading, subheading). The publish/unpublish toggle on the list
 * posts a narrow body, and so does anything written against this endpoint before today.
 */
const PAGE_LABELS = {
    image: 'Hero image',
    imageMobile: 'Mobile hero image',
    alt: 'Hero image alt text',
    heading: 'Page heading (H1)',
    subheading: 'Subheading'
};

function pagePanels(page) {
    return seoFields.panels('page', page || {}, {
        labels: PAGE_LABELS,
        siteUrl: (process.env.SITE_URL || db.getSiteInfo().siteUrl || '').replace(/\/+$/, ''),
        urlPrefix: '/',
        published: !!(page && page.status !== 'draft' && page.id),
        publicPath: (page && page.url) || '',
        heroNote: 'The picture in the coloured band at the top of the page, with the heading and '
            + 'subheading that sit on it. To put a new picture here, use "Upload a new picture '
            + 'from your computer" just above -- an upload is used instead of the path below.',
        seoNote: ''
    });
}

function renderPageEditor(res, req, { page, isEdit, heading, errors }) {
    renderAdmin(res, 'page-editor', {
        activeTab: 'pages',
        pageHeading: heading,
        isEdit,
        page,
        errors: errors || [],
        panels: pagePanels(page),
        categories: db.getCategories(),
        query: req.query
    });
}

app.get('/admin/pages/new', requireAdmin, (req, res) => {
    renderPageEditor(res, req, { page: {}, isEdit: false, heading: 'Create New Website Page' });
});

// 3. Edit Page Form
app.get('/admin/pages/edit/:id', requireAdmin, (req, res) => {
    const page = db.getPageById(req.params.id);
    if (!page) return res.redirect('/admin/pages');
    renderPageEditor(res, req, { page, isEdit: true, heading: 'Edit Page: ' + page.title });
});

// Round 16: every CMS image upload is optimised in place — capped at 1920px wide,
// re-encoded, and given 1200px + WebP twins (webpFor() then serves the WebP
// automatically). sharp is required lazily so normal page routes never load it.
async function optimiseUpload(filePath) {
    const sharp = require('sharp');
    const base = filePath.replace(/\.[a-z0-9]+$/i, '');
    const img = sharp(filePath, { failOn: 'none' });
    const meta = await img.metadata();
    if ((meta.width || 0) > 1920) {
        const tmp = filePath + '.tmp';
        await sharp(filePath).resize({ width: 1920 }).toFile(tmp);
        fs.renameSync(tmp, filePath);
    }
    await sharp(filePath).webp({ quality: 80 }).toFile(base + '.webp');
    if ((meta.width || 0) > 1200) {
        await sharp(filePath).resize({ width: 1200 }).toFile(base + '-1200' + (filePath.match(/\.[a-z0-9]+$/i) || [''])[0]);
        await sharp(filePath).resize({ width: 1200 }).webp({ quality: 80 }).toFile(base + '-1200.webp');
    }
}

// 4. Save / Update Page
app.post('/admin/pages/save', requireAdmin, pageUpload.single('heroUpload'), async (req, res) => {
    const body = req.body;
    let heroImageUrl = body.heroImage;
    if (req.file) {
        heroImageUrl = `/upload/pages/${req.file.filename}`;
        try { await optimiseUpload(req.file.path); }
        catch (e) { console.error('[Upload] image optimisation failed (original kept):', e.message); }
    }

    const stored = body.id ? (db.getPageById(body.id) || {}) : {};

    // H1: the canonical field used to be <input type="url"> holding a path like /experience,
    // which browser validation refused to submit, so no Website Page could be saved at all.
    // It is a text input now, so the server is where a bad value has to be caught.
    const canonical = canonicalUrlOrNull(body.canonicalUrl);
    const panel = seoFields.readPanels('page', body, stored, PAGE_LABELS);
    if (canonical === false) panel.errors.unshift(PAGE_LABELS.canonical || 'Canonical URL is not valid. '
        + 'Use a path that starts with "/" (for example /experience), a full https:// address, or leave it empty.');

    if (panel.errors.length) {
        /*
         * Nothing is written. 400 is kept because that is the status this endpoint has always
         * answered a bad canonical with (tests/test_page_seo_fields.js pins it), but the body is
         * the editor itself now, with the errors at the top and everything the person typed still
         * in the boxes -- rather than a bare HTML page that threw the work away.
         */
        res.status(400);
        return renderPageEditor(res, req, {
            page: { ...stored, ...body, ...panel.patch, id: body.id },
            isEdit: !!body.id,
            heading: body.id
                ? 'Edit Page: ' + (stored.title || body.title || '')
                : 'Create New Website Page',
            errors: panel.errors
        });
    }

    // The picture that ends up on the page: an upload beats a typed path, from either field set.
    const finalHero = req.file ? heroImageUrl
        : (panel.patch.heroImage !== undefined ? panel.patch.heroImage : heroImageUrl);

    const saved = db.savePage({
        id: body.id,
        title: body.title,
        slug: body.slug,
        url: body.url,
        category: body.category,
        type: body.type,
        status: body.status || 'published',
        // An empty thumbnail has always fallen back to the hero picture; it still does.
        thumbnail: body.thumbnail || finalHero,
        heading: body.heading,
        subheading: body.subheading,
        content: body.content,
        ctaText: body.ctaText,
        ctaLink: body.ctaLink,
        altText: body.altText,
        seoTitle: body.seoTitle,
        metaDescription: body.metaDescription,
        canonicalUrl: canonical,
        indexing: body.indexing,
        // The panel's values go on last, so a form that carries the panel wins over the old field
        // names, and a narrow post that carries neither still changes nothing (savePage drops
        // undefined -- finding C2).
        ...panel.patch,
        heroImage: finalHero,
        lastModifiedBy: req.session.adminUser ? req.session.adminUser.name : 'Hospital Administrator',
        changeNote: body.changeNote || (body.id ? 'Updated via page editor' : 'New page created')
    });

    if (body.id) {
        res.redirect(`/admin/pages/edit/${body.id}?saved=1`);
    } else {
        res.redirect(`/admin/pages?saved=1`);
    }
});

/*
 * 4b. Publish / Unpublish from the Website Pages list.
 *
 * C2 (21 Dec 2026): the toggle used to post {id, status} to /admin/pages/save, whose handler
 * then rebuilt every other field as `undefined` and wiped the page's entire SEO record. It gets
 * its own route that touches `status` and nothing else. savePage() now ignores undefined keys
 * too, so both halves of the fix are independent.
 */
app.post('/admin/pages/status/:id', requireAdmin, (req, res) => {
    const wanted = req.body.status === 'draft' ? 'draft' : 'published';
    const page = db.getPageById(req.params.id);
    if (!page) return res.status(404).send('No such page.');
    db.savePage({
        id: page.id,
        status: wanted,
        lastModifiedBy: req.session.adminUser ? req.session.adminUser.name : 'Hospital Administrator',
        changeNote: wanted === 'draft' ? 'Unpublished from the pages list' : 'Published from the pages list'
    });
    res.redirect(backTo(req, '/admin/pages'));
});

// 5. Soft-Trash Page
app.post('/admin/pages/trash/:id', requireAdmin, (req, res) => {
    db.trashPage(req.params.id);
    // H5: Express 5 removed res.redirect('back'), which sent the browser to a literal /back and
    // showed the 404 page after an action that had actually succeeded.
    res.redirect(backTo(req, '/admin/pages'));
});

// 6. Restore Page from Trash
app.post('/admin/pages/restore/:id', requireAdmin, (req, res) => {
    db.restorePage(req.params.id);
    res.redirect(backTo(req, '/admin/pages'));
});

// 7. Delete Permanently
app.post('/admin/pages/delete/:id', requireAdmin, (req, res) => {
    db.deletePagePermanent(req.params.id);
    res.redirect('/admin/pages?status=trashed');
});

// 8. Clone Page into Draft
app.post('/admin/pages/clone/:id', requireAdmin, (req, res) => {
    const clone = db.clonePage(req.params.id);
    if (clone) {
        res.redirect(`/admin/pages/edit/${clone.id}?cloned=1`);
    } else {
        res.redirect('/admin/pages');
    }
});

// 9. Rewrite & Republish Workspace
app.get('/admin/pages/rewrite/:id', requireAdmin, (req, res) => {
    const page = db.getPageById(req.params.id);
    if (!page) return res.redirect('/admin/pages');
    renderAdmin(res, 'page-rewrite', {
        activeTab: 'pages',
        pageHeading: 'Rewrite & Republish: ' + page.title,
        page
    });
});

app.post('/admin/pages/rewrite/:id', requireAdmin, (req, res) => {
    const page = db.rewriteRepublishPage(req.params.id, {
        title: req.body.title,
        heading: req.body.heading,
        content: req.body.content,
        seoTitle: req.body.seoTitle,
        metaDescription: req.body.metaDescription,
        altText: req.body.altText,
        ctaText: req.body.ctaText,
        ctaLink: req.body.ctaLink,
        status: req.body.status || 'published',
        note: req.body.note || 'Optimized via Rewrite & Republish workspace'
    });
    res.redirect(`/admin/pages/edit/${req.params.id}?saved=1`);
});

// 10. Bulk Actions
app.post('/admin/pages/bulk', requireAdmin, (req, res) => {
    const { action, ids, category } = req.body;
    const pageIds = Array.isArray(ids) ? ids : (ids ? [ids] : []);
    const count = db.bulkUpdatePages(pageIds, action, { category });
    res.redirect(`/admin/pages?bulk=${count}`);
});

// 11. Export Inventory (CSV or JSON)
app.get('/admin/pages/export', requireAdmin, (req, res) => {
    const format = req.query.format || 'json';
    const pages = db.getPages({ status: 'all' });

    if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="neotia_pages_inventory.csv"');
        let csv = 'ID,Title,URL,Slug,Category,Type,Status,SEO Title,Meta Description,Last Modified,Last Modified By\n';
        pages.forEach(p => {
            const clean = str => `"${(str || '').replace(/"/g, '""')}"`;
            csv += [
                p.id,
                clean(p.title),
                clean(p.url),
                clean(p.slug),
                clean(p.category),
                clean(p.type),
                clean(p.status),
                clean(p.seoTitle),
                clean(p.metaDescription),
                clean(p.lastModified),
                clean(p.lastModifiedBy)
            ].join(',') + '\n';
        });
        return res.send(csv);
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="neotia_pages_inventory.json"');
    res.send(JSON.stringify(pages, null, 2));
});

// 12. Add Category API
app.post('/admin/pages/api/category', requireAdmin, (req, res) => {
    const { name } = req.body;
    const added = db.addCategory(name);
    res.json({ success: added });
});

// Dynamic speciality route (e.g. /obstetrics-gynaecology). Hidden specialities 404.
// All visible specialities render the shared template (views/speciality.ejs + views/partials/speciality/*),
// with the page content in departments[] (overview, careFor, journey, media, faqs, heroImage, heroImageSide).
app.get('/:serviceSlug', (req, res, next) => {
    if (isHiddenDepartment(req.params.serviceSlug)) {
        return res.status(404).render('404');
    }
    const dept = visibleDepartmentBySlug(req.params.serviceSlug);
    if (!dept) {
        return next();
    }
    const locals = specialityLocals(dept);

    // Hidden sub-specialities still have their own legacy views; they are used only if republished
    const specificView = path.join(__dirname, '..', 'frontend', 'views', `${req.params.serviceSlug}.ejs`);
    if (fs.existsSync(specificView)) {
        return res.render(req.params.serviceSlug, locals);
    }
    res.render('speciality', locals);
});

// Dynamic CMS page handler for custom created/cloned pages that don't have dedicated routes
app.get('/:slug', (req, res, next) => {
    const page = db.getPageBySlug(req.params.slug);
    if (!page) {
        return next();
    }
    // Check publication status
    const isAdmin = req.session && req.session.adminUser;
    const isPreview = req.query.preview === 'admin' || req.query.preview === '1';
    if (page.status === 'trashed') {
        return res.status(404).render('404');
    }
    if (page.status === 'draft' && (!isAdmin || !isPreview)) {
        return res.status(404).render('404');
    }

    // Check if view with this slug exists
    const viewFile = path.join(__dirname, '..', 'frontend', 'views', `${page.slug}.ejs`);
    if (fs.existsSync(viewFile)) {
        return res.render(page.slug, { page });
    }
    // Otherwise render standard dynamic page view
    res.render('service-detail', {
        page,
        department: {
            name: page.title,
            slug: page.slug,
            description: page.content,
            overview: page.content,
            highlights: []
        },
        specialityDoctors: []
    });
});

// 404 Fallback
app.use((req, res) => {
    res.status(404).render('404');
});

// Error handler: full details go to the server log only, visitors get a plain 500 page
app.use((err, req, res, next) => {
    console.error(`[Error] ${req.method} ${req.originalUrl}`, err);
    if (res.headersSent) {
        return next(err);
    }
    res.status(err.status || 500);
    // Errors raised before the locals middleware (e.g. a malformed request body) still need the layout data
    try {
        res.locals.siteInfo = res.locals.siteInfo || db.getSiteInfo();
        res.locals.departments = res.locals.departments || visibleDepartments();
        res.locals.doctors = res.locals.doctors || publicDoctors();
        res.locals.contact = res.locals.contact || contactInfo(res.locals.siteInfo);
        res.locals.tel = res.locals.tel || telHref;
        res.locals.asset = res.locals.asset || assetUrl;
        res.locals.waLink = res.locals.waLink || '';
    } catch (localsErr) {
        console.error('[Error] could not load layout data for the error page', localsErr);
    }
    res.locals.currentLang = res.locals.currentLang || 'en';
    res.locals.currentPath = res.locals.currentPath || req.path;
    res.render('500', (renderErr, html) => {
        if (renderErr) {
            console.error('[Error] 500 page failed to render', renderErr);
            return res.type('text').send('Something went wrong. Please try again later.');
        }
        res.send(html);
    });
});

// Round 6: deliveries are attempted straight after the response is sent; the cron worker
// (every minute) is the retry safety net. Never in preview mode.
if (!PREVIEW_MODE && leadDb.isConfigured()) {
    const deliverNow = uuid => deliveryWorker.runOnce({ leadUuid: uuid, limit: 5 })
        .catch(e => console.error('[LeadPipeline] immediate delivery failed (worker will retry):', e.message));
    leadPipeline.onLeadStored = deliverNow;
    // Dec 2026: a completed partial has new delivery work too (the sheet row to update, the
    // notification to release). Same immediate attempt, same cron worker as the safety net.
    leadPipeline.onLeadCompleted = deliverNow;
}

/*
 * Start the server locally. On Vercel the platform imports the exported app instead.
 *
 * Phase 1: the content document is loaded (and pending content migrations applied) BEFORE the
 * listener opens, so no request can be served against an unloaded document. If the content
 * store is unreachable or unmigrated this exits non-zero rather than starting and serving the
 * seed as though it were live content: Render then keeps the previous deploy running, which is
 * the safe outcome. Serving substituted content without saying so is the failure Phase 1 exists
 * to end, so failing closed here is deliberate.
 */
function startListening() {
    const server = app.listen(PORT, () => {
        console.log(`Neotia Bhagirathi Hospital Server running live at: http://localhost:${PORT}`);
        warnAboutTbc();
        console.log(`Admin CMS Portal: http://localhost:${PORT}/admin (log in with ADMIN_USERNAME / ADMIN_PASSWORD from .env)`);
        if (PREVIEW_MODE) console.log('Preview mode is ON: read-only, nothing is saved, pages are noindex.');
        if (!PREVIEW_MODE && leadDb.isConfigured()) {
            deliveryWorker.start();
            console.log('[Round 6] Lead backend: PostgreSQL configured, delivery worker scheduled every minute.');
            // Phase 1C: say out loud if a second instance is running — with the content held in
            // memory, two instances serve different content and fight over every save.
            instanceGuard.start();
            contentSnapshot.start();
        } else if (!PREVIEW_MODE) {
            console.warn('[Round 6] DATABASE_URL is not set: forms run in preview behaviour (logged, not stored).');
        }
    });

    // Graceful shutdown: stop the scheduler, drain the pool, close the listener
    const shutdown = signal => {
        console.log(`[Shutdown] ${signal} received, closing…`);
        deliveryWorker.stop();
        contentSnapshot.stop();
        server.close(() => { /* stop accepting new connections */ });

        /*
         * Clean up on the signal itself, not in server.close()'s callback: that callback waits
         * for every open connection to drain, which with keep-alive can take longer than the
         * process is given, and then none of this runs. Order matters — the content flush and the
         * heartbeat delete both need a live connection, so the pool closes last.
         */
        db.flush()
            .catch(e => console.error('[Shutdown] final content flush failed:', e.message))
            .then(() => instanceGuard.stop().catch(() => {}))
            .then(() => leadDb.close().catch(() => {}))
            .finally(() => process.exit(0));

        setTimeout(() => process.exit(0), 5000).unref();
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (!process.env.VERCEL) {
    db.load()
        .then(() => contentMigrations.runPending({ db }))
        .then(applied => {
            if (applied && applied.length) {
                console.log(`[Content] applied ${applied.length} content migration(s): ${applied.join(', ')}`);
            }
            startListening();
        })
        .catch(err => {
            console.error('[Database] content load failed, not starting:', err.message);
            process.exit(1);
        });
}

module.exports = app;
