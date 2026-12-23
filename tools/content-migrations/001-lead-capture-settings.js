/*
 * Partial lead capture (Dec 2026): give the two Hospital Settings switches their starting values.
 *
 * Both ship OFF, so nothing changes on the site: the capture itself is silent, exactly as it is on
 * newtown.neotiahospital.com. This only puts the fields in the document so that /admin/settings has
 * something to show and the wording is ready for the hospital to turn on when it chooses.
 *
 * Editor wins throughout: every value is filled only when it is missing, so if someone has already
 * turned the notice on or rewritten the wording in the CMS, this leaves it exactly as they left it.
 */
module.exports = {
    summary: 'Partial lead capture: add the consent-notice and GTM-event switches to Hospital Settings, both off, with default English and Hindi wording (editor wins)',
    up(doc, ctx) {
        if (!doc.siteInfo) { ctx.warn('no siteInfo in the document, skipped'); return; }
        // the container is created only if it is genuinely absent — never reassigned over an
        // existing one (tools/content-migrations/README.md, rule 1)
        if (!doc.siteInfo.leadCapture) doc.siteInfo.leadCapture = {};
        const lc = doc.siteInfo.leadCapture;

        // Switches: off unless somebody has already set them.
        if (lc.consentNoticeEnabled === undefined) lc.consentNoticeEnabled = false;
        if (lc.partialDataLayerEvent === undefined) lc.partialDataLayerEvent = false;

        // Wording: stored but not shown while the switch above is off.
        if (!lc.consentNoticeEn) {
            lc.consentNoticeEn = 'We save your name and mobile at this step so our care team can ' +
                'call you if you do not finish. We use them only to contact you about this request.';
        }
        if (!lc.consentNoticeHi) {
            lc.consentNoticeHi = 'आपका नाम और मोबाइल नंबर इसी चरण पर सुरक्षित कर लिया जाता है, ताकि ' +
                'फ़ॉर्म पूरा न होने पर हमारी टीम आपसे संपर्क कर सके। इनका उपयोग केवल इसी अनुरोध के लिए किया जाएगा।';
        }
    }
};
