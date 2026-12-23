/*
 * Round 6: security middleware and startup checks.
 *
 * - applySecurity(app): helmet with a CSP restricted to the domains the site actually uses
 *   (jsdelivr, cdnjs, Google Fonts, hugeicons, the Google Maps embed, reCAPTCHA),
 *   frame-ancestors 'none', nosniff, Referrer-Policy, Permissions-Policy, HSTS in production.
 *   Inline scripts exist throughout the legacy templates, so script-src keeps 'unsafe-inline'
 *   (recorded as an open item in reports/security.md) — foreign script origins are still blocked.
 * - csrfSeed(app): double-submit cookie. Every page gets a nbr_csrf cookie; the browser echoes
 *   it back in the X-NBR-CSRF header (AJAX) or the csrf_token field (plain form posts).
 * - formProtection(): the gate in front of every lead endpoint — same-origin check, CSRF,
 *   20 KB body cap, hard per-IP flood block (30+/min), and soft spam signals (honeypot,
 *   time-to-submit, submission rate) that mark the lead "Check – possible spam" but NEVER drop it.
 * - startupChecks(): refuse to start in production with missing/placeholder secrets; refuse
 *   live targets in preview mode / on Vercel.
 */
const crypto = require('crypto');
const helmet = require('helmet');
const db = require('../../crm/db/client');
const store = require('../../crm/pipeline/lead-store');
const pipeline = require('../../crm/pipeline/lead-pipeline');

const env = name => (process.env[name] || '').trim();

// --- headers ----------------------------------------------------------------

function applySecurity(app, { isProduction = false } = {}) {
    app.use(helmet({
        contentSecurityPolicy: {
            useDefaults: false,
            directives: {
                'default-src': ["'self'"],
                // legacy templates rely on inline <script>; foreign origins stay blocked.
                // The Google Translate widget (the Hindi fallback, loaded by i18n.js) needs:
                // its loader on translate.google.com, its main script and XHR API on
                // translate.googleapis.com / translate-pa.googleapis.com, and its stylesheet
                // on www.gstatic.com. Its images are covered by img-src https:.
                'script-src': ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com', 'https://www.google.com', 'https://www.gstatic.com', 'https://translate.google.com', 'https://translate.googleapis.com', 'https://translate-pa.googleapis.com',
                    // tracking codes (partials/tracking.ejs, live domain only): two GTM containers
                    // (GA4 loads through them), Google Ads and the Meta Pixel
                    'https://*.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googleadservices.com', 'https://*.doubleclick.net', 'https://connect.facebook.net', 'https://www.facebook.com'],
                'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com', 'https://www.gstatic.com', 'https://translate.googleapis.com'],
                'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com'],
                // scheme-less translate.google.com: the widget's gen204 logging beacon follows the
                // page scheme, so plain-http dev would otherwise log a CSP error (https: covers production)
                // https: already covers every tracking image beacon (Meta's /tr pixel, the GA4 and
                // Google Ads collect endpoints, doubleclick): nothing to add for them here
                'img-src': ["'self'", 'data:', 'https:', 'translate.google.com'],
                'connect-src': ["'self'", 'https://www.google.com', 'https://translate.googleapis.com', 'https://translate-pa.googleapis.com', 'https://translate.google.com',
                    'https://*.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googleadservices.com', 'https://*.doubleclick.net', 'https://connect.facebook.net', 'https://www.facebook.com'],
                // 'self': the Translate widget frames the page itself while translating.
                // maps.google.com: the /contact map embed (www.google.com/maps redirects there)
                'frame-src': ["'self'", 'https://www.google.com', 'https://maps.google.com', 'https://www.youtube.com', 'https://www.youtube-nocookie.com', 'https://challenges.cloudflare.com', 'https://translate.google.com', 'https://translate.googleapis.com',
                    'https://*.googletagmanager.com', 'https://*.doubleclick.net', 'https://www.facebook.com'],
                'frame-ancestors': ["'none'"],
                'object-src': ["'none'"],
                'base-uri': ["'self'"],
                'form-action': ["'self'"]
            }
        },
        hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
        crossOriginEmbedderPolicy: false, // would break the maps/fonts CDNs
        crossOriginResourcePolicy: { policy: 'cross-origin' } // public assets stay embeddable
    }));
    app.use((req, res, next) => {
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
        next();
    });
}

// --- CSRF (double-submit cookie) ---------------------------------------------

/*
 * Dec 2026: the cookie lives for 30 days, not 12 hours.
 *
 * Partial lead capture means step 2 of a booking form may be submitted days after step 1, from a
 * tab that was never reloaded. The cookie used to expire after 12 hours, so that submission was
 * refused with "Your session expired" and the visitor's details were lost.
 *
 * Lengthening it weakens nothing. nbr_csrf is a double-submit NONCE, not a credential: its only
 * job is to prove that the script sending the request can read a cookie for this origin, which a
 * cross-site attacker cannot do at any age. It authenticates nobody and authorises nothing, and
 * the admin session cookie (12 hours, SameSite=Strict) is untouched. GET /api/form-token lets a
 * long-open tab pick up a current token just before it posts.
 */
const CSRF_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

function csrfSeed() {
    return (req, res, next) => {
        let token = req.cookies && req.cookies.nbr_csrf;
        if (!token || !/^[a-f0-9]{48}$/.test(token)) {
            token = crypto.randomBytes(24).toString('hex');
            res.cookie('nbr_csrf', token, { sameSite: 'lax', httpOnly: false, secure: req.secure, maxAge: CSRF_COOKIE_MAX_AGE });
        }
        res.locals.csrfToken = token;
        next();
    };
}

function csrfOk(req) {
    const cookie = req.cookies && req.cookies.nbr_csrf;
    const given = req.get('x-nbr-csrf') || (req.body && req.body.csrf_token) || '';
    if (!cookie || !given) return false;
    const a = Buffer.from(String(cookie));
    const b = Buffer.from(String(given));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sameOrigin(req) {
    const host = req.get('host');
    for (const header of ['origin', 'referer']) {
        const value = req.get(header);
        if (!value) continue;
        try {
            return new URL(value).host === host;
        } catch (e) {
            return false;
        }
    }
    // No Origin and no Referer at all: old browsers / privacy tools. The CSRF token still applies.
    return true;
}

// --- spam signals (save, never drop) -----------------------------------------

const MIN_SECONDS_TO_SUBMIT = 3;
const SOFT_LIMIT = { windowSeconds: 600, max: 5 };   // >5 per 10 min per IP -> suspicious
const HARD_LIMIT = { windowSeconds: 60, max: 30 };   // >=30 per minute per IP -> clear abuse, blocked
const PARTIAL_LIMIT = { windowSeconds: 600, max: 10 }; // >10 unfinished step 1s per 10 min -> suspicious

/**
 * Returns { block, reasons }. block=true only for clear abuse (logged);
 * reasons mark the lead "Check – possible spam" but it is always saved and delivered.
 *
 * Dec 2026 options:
 *   completion:true  this post finishes a lead that step 1 already counted. The hard flood block
 *                    still applies, but the SOFT per-IP counter is not incremented — a booking is
 *                    two posts now, and counting both would have halved the real limit from about
 *                    five bookings per ten minutes to two.
 *   partial:true     this post is a step 1. It counts towards the soft limit as any submission
 *                    does, and towards a separate partial counter: a flood of unfinished step 1s
 *                    is the shape abuse of partial capture would take.
 */
async function spamSignals(req, { completion = false, partial = false } = {}) {
    const reasons = [];
    const body = req.body || {};

    // Preview mode is read-only: never write rate-limit rows to the database.
    // RATE_LIMIT_DISABLED is a test hook only (200-concurrent suite); never honoured in production.
    const isPreview = !!process.env.VERCEL || process.env.PREVIEW_MODE === 'true';
    const rateLimitsOff = isPreview ||
        (process.env.RATE_LIMIT_DISABLED === 'true' && process.env.NODE_ENV !== 'production');

    // honeypot: a visually hidden field no human fills ("website")
    if (String(body.website || '').trim() !== '') reasons.push('honeypot filled');

    // time-to-submit: the browser sends ms since the form was loaded
    const tts = parseInt(body.nbr_tts, 10);
    if (Number.isFinite(tts) && tts >= 0 && tts < MIN_SECONDS_TO_SUBMIT * 1000) {
        reasons.push(`submitted in ${(tts / 1000).toFixed(1)}s`);
    }

    // per-IP rate, stored in PostgreSQL (skipped silently when no DB is configured)
    if (db.isConfigured() && !rateLimitsOff) {
        const ipHash = pipeline.hashIp(req.ip).slice(0, 32) || 'noip';
        try {
            const hard = await store.rateLimitHit(`submit-hard:${ipHash}`, HARD_LIMIT.windowSeconds);
            if (hard > HARD_LIMIT.max) {
                console.warn(`[Security] BLOCKED flood: ${hard} submissions this minute from one IP (hash ${ipHash.slice(0, 8)}…)`);
                return { block: true, reasons: ['flood'] };
            }
            if (!completion) {
                const soft = await store.rateLimitHit(`submit:${ipHash}`, SOFT_LIMIT.windowSeconds);
                if (soft > SOFT_LIMIT.max) reasons.push(`${soft} submissions in 10 min from this IP`);
            }
            if (partial) {
                const partials = await store.rateLimitHit(`partial:${ipHash}`, PARTIAL_LIMIT.windowSeconds);
                if (partials > PARTIAL_LIMIT.max) reasons.push(`${partials} unfinished forms in 10 min from this IP`);
            }
        } catch (e) {
            // rate limiting must never lose a lead
            console.error('[Security] rate-limit check unavailable:', e.message.slice(0, 120));
        }
    }
    return { block: false, reasons };
}

// --- the gate in front of every lead endpoint --------------------------------

const MAX_FORM_BYTES = 20 * 1024;

/** Origin + CSRF + size gate (used on every lead endpoint, including step 1 of the 2-step form). */
function formGate() {
    return (req, res, next) => {
        const jsonError = (status, message) => res.status(status).json({ rettype: 'error', status: 'error', retmessage: message });

        const length = parseInt(req.get('content-length') || '0', 10);
        if (length > MAX_FORM_BYTES) return jsonError(413, 'Request too large.');

        if (!sameOrigin(req)) {
            console.warn('[Security] cross-origin form post refused:', req.get('origin') || req.get('referer'));
            return jsonError(403, 'Cross-origin form posts are not accepted.');
        }
        if (!csrfOk(req)) {
            return jsonError(403, 'Your session expired. Please reload the page and try again.');
        }
        next();
    };
}

/** Full protection: the gate plus spam rating (lead-creating endpoints). */
function formProtection() {
    const gate = formGate();
    return (req, res, next) => gate(req, res, async () => {
        const spam = await spamSignals(req);
        if (spam.block) {
            return res.status(429).json({ rettype: 'error', status: 'error', retmessage: 'Too many requests. Please call us instead.' });
        }
        req.spamReasons = spam.reasons;
        next();
    });
}

// --- login rate limiting ------------------------------------------------------

const LOGIN_LIMIT = { windowSeconds: 900, max: 5 }; // 5 failures -> locked out 15 minutes
const loginFailures = new Map(); // in-memory fallback when no DB (preview)

async function loginLockedOut(username) {
    const key = `login:${String(username || '').toLowerCase().slice(0, 50)}`;
    if (db.isConfigured()) {
        try {
            const { rows } = await db.query(
                `SELECT coalesce(sum(count), 0)::int AS n FROM leads.rate_limits
                 WHERE key = $1 AND window_start > now() - make_interval(secs => $2)`,
                [key, LOGIN_LIMIT.windowSeconds]);
            return rows[0].n >= LOGIN_LIMIT.max;
        } catch (e) { /* fall through to memory */ }
    }
    const entry = loginFailures.get(key);
    return !!entry && entry.count >= LOGIN_LIMIT.max && (Date.now() - entry.first) < LOGIN_LIMIT.windowSeconds * 1000;
}

async function recordLoginFailure(username) {
    const key = `login:${String(username || '').toLowerCase().slice(0, 50)}`;
    if (db.isConfigured()) {
        try {
            await store.rateLimitHit(key, LOGIN_LIMIT.windowSeconds);
            return;
        } catch (e) { /* fall through */ }
    }
    const entry = loginFailures.get(key) || { count: 0, first: Date.now() };
    if (Date.now() - entry.first > LOGIN_LIMIT.windowSeconds * 1000) { entry.count = 0; entry.first = Date.now(); }
    entry.count++;
    loginFailures.set(key, entry);
}

// --- startup checks ------------------------------------------------------------

const PLACEHOLDER = /change-me|choose-a|your-|placeholder|xxxx/i;

/**
 * Production refuses to start with missing or placeholder secrets.
 * Preview mode / Vercel refuses live targets: the review link must never write to the real
 * Sheet, email or CRM (the pipeline also never calls channels in preview — double lock).
 */
function startupChecks({ isProduction, isPreview }) {
    const problems = [];
    if (isProduction && !isPreview) {
        const required = ['SESSION_SECRET', 'PASSWORD_SALT', 'ADMIN_PASSWORD', 'DATABASE_URL',
            'APPS_SCRIPT_URL', 'APPS_SCRIPT_SECRET', 'DELIVERY_SECRET', 'IP_HASH_PEPPER'];
        for (const name of required) {
            if (!env(name)) problems.push(`${name} is not set`);
            else if (PLACEHOLDER.test(env(name))) problems.push(`${name} still holds a placeholder value`);
        }
    }
    if (isPreview) {
        // live targets are ignored in preview: make that loud and unmistakable
        for (const name of ['APPS_SCRIPT_URL', 'CRM_URL']) {
            if (env(name)) console.warn(`[Security] Preview mode: ${name} is set but will NOT be called — preview never touches live targets.`);
        }
        if (env('CRM_ENABLED') === 'true') console.warn('[Security] Preview mode: CRM_ENABLED=true is ignored.');
    }
    return problems;
}

module.exports = {
    applySecurity, csrfSeed, csrfOk, sameOrigin, formGate, formProtection, spamSignals,
    loginLockedOut, recordLoginFailure, startupChecks, MAX_FORM_BYTES, CSRF_COOKIE_MAX_AGE
};
