/*
 * Hard lock: an automated test must never reach a real delivery target.
 *
 * Round 8 bug: `npm run test:routes` submitted an enquiry to the developer's own server on :3000.
 * PostgreSQL was down, so lead-pipeline took its fallback path and wrote two real records
 * (NBR-F-ROUTESMX7L) into the client's live Google Sheet. Nothing in the code stopped it, because
 * that server was started from .env with a live APPS_SCRIPT_URL and knew nothing about the test.
 *
 * The lock works like the existing preview-mode lock in apps-script-client.js: it is checked
 * inside the channel, at the moment of the call, so it holds no matter which code path got there
 * — pipeline, delivery worker, fallback, or a direct require from a test process.
 *
 * NBR_TEST_MODE=true turns it on. tests/helpers/test-harness.js sets it on every server it spawns
 * and it cannot be switched off from .env: the spawn environment wins, because dotenv never
 * overwrites a variable that is already set. Under the lock only a loopback target is allowed, so
 * tests/helpers/mock-apps-script.js still works and anything on the internet does not.
 *
 * tests/test_delivery_isolation.js proves all of this, and fails the build if it stops being true.
 */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

function isTestMode() {
    return String(process.env.NBR_TEST_MODE || '').trim().toLowerCase() === 'true';
}

function isLoopback(target) {
    try {
        return LOOPBACK.has(new URL(String(target)).hostname.replace(/^\[|\]$/g, ''));
    } catch (e) {
        return false; // unparseable is never treated as safe
    }
}

/**
 * Throw unless `target` is safe to call right now.
 * Outside test mode this does nothing, so production behaviour is unchanged.
 */
function assertNotLive(channel, target) {
    if (!isTestMode() || isLoopback(target)) return;
    let host;
    try {
        host = new URL(String(target)).host;
    } catch (e) {
        host = '(unparseable URL)';
    }
    throw new Error(
        `[test-guard] ${channel}: refusing to call the live target ${host} while NBR_TEST_MODE=true. ` +
        'Automated tests must point at the loopback mock (tests/helpers/mock-apps-script.js) or run with delivery off.'
    );
}

module.exports = { isTestMode, isLoopback, assertNotLive };
