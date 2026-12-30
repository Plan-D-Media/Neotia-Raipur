/*
 * 30 Dec 2026 (client audit, point 6): the maternity blog post was competing with the maternity
 * service page for the same search.
 *
 * Its stored seoTitle was "Maternity Hospital in Raipur | Pregnancy & Delivery Care" — all but
 * identical to the service page's title — and its H1 opened with the same phrase. Both now read
 * as what the article actually is: advice on how to choose, not the hospital's own service page.
 *
 * The URL and slug do not change, so no redirect is needed and nothing linking to the article
 * breaks. The blog's H1 is rendered from blogs[].title.
 *
 * It also gains one link to the service page, anchor "maternity care in Raipur", at the end of
 * the paragraph that already introduces the hospital's own care — the natural place for a reader
 * who has decided they want to look at it. The sentence is added; no existing wording is reworded.
 */
const BLOG_SLUG = 'maternity-hospital-in-raipur-pregnancy-delivery-care';

// The paragraph the link is appended to, matched on its closing words so a reword elsewhere in
// the article cannot put the link in the wrong place.
const ANCHOR_AFTER = 'they listen, explain and support mothers and newborns in a calm, attentive setting.';
const LINK_SENTENCE = ' Read more about our ' +
    '<a href="/maternity-and-obstetrics">maternity care in Raipur</a>, including our doctors and facilities.';

module.exports = {
    summary: 'Maternity blog post: its own title and H1 instead of the service page\u2019s, plus one in-body link to /maternity-and-obstetrics (developer wins, guarded by expect)',
    up(doc, ctx) {
        const blog = (doc.blogs || []).find(b => b.slug === BLOG_SLUG);
        if (!blog) { ctx.warn(`no blog post ${BLOG_SLUG}, skipped`); return; }

        if (ctx.expect(blog, 'seoTitle', 'Maternity Hospital in Raipur | Pregnancy & Delivery Care')) {
            blog.seoTitle = 'Choosing a Maternity Hospital: Questions to Ask | Neotia';
        }
        if (ctx.expect(blog, 'title', 'Maternity Hospital in Raipur: Choosing the Right Care for Pregnancy and Delivery')) {
            blog.title = 'How to choose a maternity hospital';
        }

        const body = String(blog.content || '');
        if (body.includes('/maternity-and-obstetrics')) {
            ctx.warn('the maternity blog already links to /maternity-and-obstetrics, link not added');
        } else if (!body.includes(ANCHOR_AFTER)) {
            ctx.warn('the paragraph the link belongs in has been reworded, link not added');
        } else {
            blog.content = body.replace(ANCHOR_AFTER, ANCHOR_AFTER + LINK_SENTENCE);
        }
    }
};
