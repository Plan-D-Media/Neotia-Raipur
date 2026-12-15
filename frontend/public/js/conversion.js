/*
 * Google Ads conversion for the forms that confirm in place — the contact page form, the
 * Find a Doctor "Request a callback" modal, the doctor appointment popup and the "Book a
 * consultation" band on the speciality pages. They never reach a thank-you page, so the
 * conversion cannot be rendered into the HTML for them.
 *
 * It is the SAME conversion as the one on the thank-you pages (frontend/views/partials/
 * tracking.ejs, section D) — same send_to, value and currency. Keep the two in step.
 *
 * Fired once per server-confirmed save: the server mints a token only when a lead is really
 * stored (not on a validation error, not for a duplicate of a lead it already has, and only on
 * the live host), hands it back in the success response, and this file remembers every token it
 * has already sent. So a submit handler that runs twice, a retry or a re-render sends nothing
 * more, and a refresh or a direct visit sends nothing at all.
 *
 * No form data is passed in or sent on: the token is an opaque id and never leaves the browser.
 *
 * Loaded only by partials/tracking.ejs, i.e. only on the live site, never on /admin, never in
 * preview mode — gtag() does not exist anywhere else.
 */
(function () {
    var fired = {};
    window.nbrConversion = function (id) {
        if (!id || fired[id] || typeof gtag !== 'function') return;
        fired[id] = true;
        gtag('event', 'conversion', {
            'send_to': 'AW-18624421511/5n0aCLub1MsdEIe96LBF',
            'value': 1.0,
            'currency': 'INR'
        });
    };
})();
