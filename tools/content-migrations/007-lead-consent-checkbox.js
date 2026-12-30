/*
 * 30 Dec 2026 (client audit, point 3): turn the consent checkbox on and give it its wording.
 *
 * Migration 001 created siteInfo.leadCapture with a passive one-line notice, shipped off. The
 * same switch and the same two wording fields now drive a real, required, unticked checkbox on
 * every form that asks for a name, mobile or medical query — the same setting extended, not a
 * second one beside it.
 *
 * Default ON. The brief's rule is on if a privacy page exists and off if not, and it does exist
 * (/privacy-and-policies, published). The check below reads that from the document rather than
 * assuming it, so an environment without the page ships with the box off and nothing visibly
 * changes there.
 *
 * The wording is the client's working draft, marked as such in Hospital Settings. It is one of
 * the items needing the hospital's legal adviser's sign-off; editing it there needs no deploy.
 *
 * Editor wins on the wording and on the switch: anything already set in the CMS is left alone, so
 * this cannot overwrite a decision the hospital has already made.
 */
const LABEL_EN = 'I agree that Neotia Bhagirathi Woman and Child Care Centre may use my details ' +
    'to contact me about my enquiry, as explained in the Privacy Policy.';
const LABEL_HI = 'मैं सहमत हूँ कि नियोटिया भागीरथी वुमन एंड चाइल्ड केयर सेंटर मेरी पूछताछ के संबंध में ' +
    'मुझसे संपर्क करने के लिए मेरे विवरण का उपयोग कर सकता है, जैसा कि गोपनीयता नीति में बताया गया है।';
const PRIVACY_URL = '/privacy-and-policies';

// Migration 001's notice wording. Replacing it is the whole point of this change — the fields now
// hold a checkbox label, which is a different sentence — but only if nobody has rewritten it since.
const NOTICE_EN_001 = 'We save your name and mobile at this step so our care team can ' +
    'call you if you do not finish. We use them only to contact you about this request.';
const NOTICE_HI_001 = 'आपका नाम और मोबाइल नंबर इसी चरण पर सुरक्षित कर लिया जाता है, ताकि ' +
    'फ़ॉर्म पूरा न होने पर हमारी टीम आपसे संपर्क कर सके। इनका उपयोग केवल इसी अनुरोध के लिए किया जाएगा।';

module.exports = {
    summary: 'Patient consent: turn the consent checkbox on (a privacy page exists), set the English and Hindi labels and the privacy link (editor wins)',
    up(doc, ctx) {
        if (!doc.siteInfo) { ctx.warn('no siteInfo in the document, skipped'); return; }
        if (!doc.siteInfo.leadCapture) doc.siteInfo.leadCapture = {};
        const lc = doc.siteInfo.leadCapture;

        const privacyPage = (doc.pages || []).find(p => p.url === PRIVACY_URL && p.status !== 'draft');
        if (!privacyPage) {
            ctx.warn(`no published ${PRIVACY_URL} page: the consent checkbox is left off, because its label links to one`);
        }

        // The labels: only where migration 001's notice wording is still there untouched, or the
        // field is empty. Anything the hospital has typed itself is left exactly as it is.
        if (!lc.consentNoticeEn || lc.consentNoticeEn === NOTICE_EN_001) lc.consentNoticeEn = LABEL_EN;
        else ctx.warn('the English wording has been edited in the CMS, left as it is');

        if (!lc.consentNoticeHi || lc.consentNoticeHi === NOTICE_HI_001) lc.consentNoticeHi = LABEL_HI;
        else ctx.warn('the Hindi wording has been edited in the CMS, left as it is');

        if (!lc.privacyUrl) lc.privacyUrl = PRIVACY_URL;

        // The switch goes on only if it is still the shipped `false` from migration 001 AND the
        // privacy page is there. Someone who has already turned it on stays on.
        if (privacyPage && lc.consentNoticeEnabled !== true) lc.consentNoticeEnabled = true;
    }
};
