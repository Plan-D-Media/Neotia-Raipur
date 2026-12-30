/*
 * 30 Dec 2026 (client audit, point 1): the About page's two "Book An Appointment" buttons
 * pointed at /book, which has never been a page and returned 404.
 *
 * The buttons live in the About page's redesign block — the hero CTA and the CTA band at the
 * bottom — and both now point at /book-an-appointment, the real booking page. Checked against
 * the live page first: it renders exactly these two /book links and five correct ones.
 *
 * A permanent redirect for /book was added in the same change (backend/server.js), so an old
 * bookmark or an external link still arrives; this fixes the links the site itself publishes.
 *
 * Developer wins, but guarded: ctx.expect refuses to touch a value the SEO team has changed
 * since. A mismatch warns and skips that one field; the deploy is not affected.
 */
module.exports = {
    summary: 'About page: point the two "Book An Appointment" buttons at /book-an-appointment instead of the 404 /book (developer wins, guarded by expect)',
    up(doc, ctx) {
        const about = (doc.pages || []).find(p => p.url === '/about');
        if (!about) { ctx.warn('no /about page in the document, skipped'); return; }
        const rd = about.redesign;
        if (!rd) { ctx.warn('/about has no redesign block, skipped'); return; }

        const heroButton = rd.hero && Array.isArray(rd.hero.buttons) ? rd.hero.buttons[0] : null;
        if (!heroButton) {
            ctx.warn('/about redesign.hero.buttons[0] is missing, skipped');
        } else if (ctx.expect(heroButton, 'href', '/book')) {
            heroButton.href = '/book-an-appointment';
        }

        const ctaButton = rd.cta && rd.cta.button ? rd.cta.button : null;
        if (!ctaButton) {
            ctx.warn('/about redesign.cta.button is missing, skipped');
        } else if (ctx.expect(ctaButton, 'href', '/book')) {
            ctaButton.href = '/book-an-appointment';
        }
    }
};
