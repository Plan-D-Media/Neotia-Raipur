/*
 * Round 6: admin authentication.
 * - argon2id password hashing. Existing accounts still hold the legacy SHA-256+salt hash;
 *   the first successful login verifies against it and transparently re-hashes with
 *   argon2id (the legacy hash is removed). New accounts get argon2id from the start.
 * - Login rate limiting lives in lib/security.js (5 failures -> 15 minutes locked out).
 * - Roles: 'SuperAdmin' (everything) and 'Moderator' (view and update leads only).
 */
const crypto = require('crypto');

// argon2 is a native module (prebuilt binaries resolved by node-gyp-build at require
// time). Load it lazily, on the first login attempt, so that a host where the binary
// is missing or blocked (e.g. a serverless preview) serves every public page fine and
// only admin login fails — loudly, in the log, not with a crashed process at boot.
let _argon2 = null;
function argon2() {
    if (!_argon2) _argon2 = require('argon2');
    return _argon2;
}

const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 }; // + type: argon2id at the call sites

function legacyHash(password) {
    return crypto.createHash('sha256').update(password + (process.env.PASSWORD_SALT || '')).digest('hex');
}

/**
 * authenticate(db, username, password) -> admin object or null.
 * db is the JSON content database (admins stay there; only leads moved to PostgreSQL).
 * Migrates a legacy SHA-256 hash to argon2id on the first successful login.
 */
async function authenticate(db, username, password) {
    const admin = (db.data.admins || []).find(a => a.username === username);
    if (!admin) {
        // burn comparable time so a missing user is indistinguishable from a wrong password
        try {
            const a = argon2();
            await a.verify(await a.hash('timing-equaliser', { type: a.argon2id, ...ARGON2_OPTIONS }), String(password));
        } catch (e) { /* argon2 unavailable: nothing to time-equalise against */ }
        return null;
    }
    if (admin.argon2Hash) {
        let ok = false;
        try {
            ok = await argon2().verify(admin.argon2Hash, String(password));
        } catch (e) {
            console.error('[AdminAuth] argon2 unavailable, login refused:', e.message);
        }
        return ok ? admin : null;
    }
    // legacy path: SHA-256(password + PASSWORD_SALT)
    const given = Buffer.from(legacyHash(password));
    const stored = Buffer.from(String(admin.passwordHash || ''));
    const ok = given.length === stored.length && crypto.timingSafeEqual(given, stored);
    if (!ok) return null;
    // migrate to argon2id now that the password is known to be right
    try {
        const a = argon2();
        admin.argon2Hash = await a.hash(String(password), { type: a.argon2id, ...ARGON2_OPTIONS });
        delete admin.passwordHash;
        db.save();
        console.log(`[AdminAuth] migrated "${admin.username}" to argon2id`);
    } catch (e) {
        console.error('[AdminAuth] argon2 migration failed (login still accepted):', e.message);
    }
    return admin;
}

function isSuperAdmin(user) {
    if (!user) return false;
    const role = String(user.role || '').toLowerCase().replace(/[^a-z]/g, '');
    return role === 'superadmin';
}

/** Paths a Moderator may use: leads (view/update), dashboard, logout. */
const MODERATOR_ALLOWED = [
    /^\/$/,                           // dashboard ("/admin" mounts give path "/")
    /^\/appointments/, /^\/callbacks/, /^\/enquiries/, /^\/leads/,
    /^\/login/, /^\/logout/
];

function moderatorAllowed(path) {
    return MODERATOR_ALLOWED.some(rx => rx.test(path));
}

module.exports = { authenticate, isSuperAdmin, moderatorAllowed, ARGON2_OPTIONS };
