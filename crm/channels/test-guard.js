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
 *
 * Round 22 addition: test mode alone was not enough. The pipeline saves first and delivers
 * asynchronously, so a server started in test mode refuses the call, and then any OTHER process
 * on the same database — a plain `npm start`, a separate worker — picks the delivery up and sends
 * it for real. That is how 18 test leads reached the client's live Sheet and mailbox on
 * 2026-12-10 (reports/round-22.md).
 *
 * So live delivery is now opt-in, not opt-out: a real target may only be called when
 * LIVE_DELIVERY=true, which is set in the production environment and never in .env.example or a
 * local .env. Loopback is always allowed, so the test mock still works. The check sits here, in
 * the channel, at the moment of the call, so it holds for every code path and every process.
 */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

function isTestMode() {
    return String(process.env.NBR_TEST_MODE || '').trim().toLowerCase() === 'true';
}

/**
 * True only where the operator has deliberately opted in to real delivery.
 * Set LIVE_DELIVERY=true in the production environment; never locally.
 */
function isLiveDeliveryEnabled() {
    return String(process.env.LIVE_DELIVERY || '').trim().toLowerCase() === 'true';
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

/**
 * Non-throwing twin of assertDeliveryAllowed, for code that needs to decide whether to queue a
 * delivery at all. A loopback target (the test mock) is always allowed, which is what keeps the
 * delivery suites working; a real target needs the opt-in and must not be in test mode.
 */
function isDeliveryAllowed(target) {
    if (isLoopback(target)) return true;
    return isLiveDeliveryEnabled() && !isTestMode();
}

/**
 * The one call every channel makes before it talks to a real target.
 *
 * Refuses unless BOTH hold:
 *   - live delivery is opted in (LIVE_DELIVERY=true), and
 *   - we are not in test mode.
 * A loopback target is always allowed, so the test mock is unaffected.
 */
function assertDeliveryAllowed(channel, target) {
    if (isLoopback(target)) return;
    if (!isLiveDeliveryEnabled()) {
        let host;
        try { host = new URL(String(target)).host; } catch (e) { host = '(unparseable URL)'; }
        throw new Error(
            `[test-guard] ${channel}: refusing to deliver to ${host} because LIVE_DELIVERY is not set. ` +
            'Real delivery is opt-in: LIVE_DELIVERY=true belongs in the production environment only. ' +
            'Leads are saved and held; see reports/round-22.md.'
        );
    }
    assertNotLive(channel, target);
}

module.exports = {
    isTestMode, isLiveDeliveryEnabled, isLoopback, isDeliveryAllowed,
    assertNotLive, assertDeliveryAllowed
};
