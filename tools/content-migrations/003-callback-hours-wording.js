/*
 * 30 Dec 2026 (client audit, point 4): drop the "15 minutes" callback promise from CMS copy.
 *
 * The promise appeared in two places. The one on every page — the Request A Callback pop-up —
 * is UI copy and was changed in the code (frontend/views/partials/callback-modal.ejs, with the
 * sentence itself in backend/server.js so it can be shown in Hindi too). This migration handles
 * the other one: the callback confirmation page's stored body text.
 *
 * The replacement is not the pop-up's exact sentence, because the pop-up asks for details that
 * this page is thanking the visitor for having already given — "Leave your details…" would be
 * nonsense here. What matters is the same: no minute count, OPD hours instead.
 *
 * Guarded by ctx.expect, so an SEO edit since is warned about and left alone.
 */
module.exports = {
    summary: 'Callback confirmation page: replace the "within 15 minutes" promise with OPD hours (developer wins, guarded by expect)',
    up(doc, ctx) {
        const page = (doc.pages || []).find(p => p.url === '/thank-you-for-enquiry');
        if (!page) { ctx.warn('no /thank-you-for-enquiry page in the document, skipped'); return; }
        const was = 'Our patient helpdesk has logged your callback request and will connect with you within 15 minutes during OPD hours.';
        if (ctx.expect(page, 'content', was)) {
            page.content = 'Our patient helpdesk has logged your callback request and will connect with you during OPD hours.';
        }
    }
};
