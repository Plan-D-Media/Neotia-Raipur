/*
 * 30 Dec 2026 (client audit, point 5): the three main service pages compete with each other in
 * search, and their H1s name the department rather than what a patient is looking for.
 *
 * The client supplied the exact wording, including its spelling: "Gynecologist" with an e in the
 * Gynaecology title and "Pediatrician" in the Paediatrics one, because that is how people in
 * Raipur type them, while the H1s keep the British spelling the rest of the site uses. That is
 * deliberate and must not be "corrected".
 *
 * Two separate fields, and that is the point of the change:
 *   seoTitle      the <title>, which the page renders exactly as stored, with no suffix
 *   content.h1    the visible H1 of a version-4 / version-5 speciality page
 * departments[].name is NOT touched. It is the department's name everywhere else on the site —
 * navigation, footer, the homepage tabs, /specialities, the booking form and find-a-doctor — so
 * renaming it to a search phrase would rename the hospital's own department list.
 *
 * URLs, slugs, meta descriptions and the Hindi SEO fields are left exactly as they are.
 *
 * Each field is guarded by ctx.expect against the value the live page was serving on 30 Dec 2026.
 * If the SEO team has edited one since, that one field is skipped with a warning and the rest of
 * the migration still applies.
 */
const CHANGES = [
    {
        slug: 'gynaecology',
        titleWas: 'Gynaecologist in Raipur | Laparoscopy, PCOS & Fibroid Care | Neotia Bhagirathi',
        title: 'Gynecologist in Raipur | PCOS & Fibroids | Neotia Bhagirathi',
        h1Was: 'Gynaecology',
        h1: 'Gynaecologists in Raipur'
    },
    {
        slug: 'maternity-and-obstetrics',
        titleWas: 'Maternity Hospital in Raipur | Pregnancy & Delivery Care | Neotia Bhagirathi',
        title: 'Maternity Hospital in Raipur | Neotia Bhagirathi',
        h1Was: 'Maternity & Obstetrics',
        h1: 'Maternity and delivery care in Raipur'
    },
    {
        slug: 'paediatrics-and-neonatology',
        titleWas: 'Child Specialist & NICU in Raipur | Paediatrics & Neonatology | Neotia Bhagirathi',
        title: 'Pediatrician & NICU in Raipur | Neotia Bhagirathi',
        h1Was: 'Paediatrics & Neonatology',
        h1: 'Paediatricians and newborn care in Raipur'
    }
];

module.exports = {
    summary: 'Gynaecology, Maternity and Paediatrics: the client\u2019s SEO titles and page H1s, leaving department names, slugs and descriptions alone (developer wins, guarded by expect)',
    up(doc, ctx) {
        for (const c of CHANGES) {
            const dept = (doc.departments || []).find(d => d.slug === c.slug);
            if (!dept) { ctx.warn(`no department ${c.slug}, skipped`); continue; }

            if (ctx.expect(dept, 'seoTitle', c.titleWas)) dept.seoTitle = c.title;

            if (!dept.content) {
                ctx.warn(`${c.slug} has no content block, H1 skipped`);
                continue;
            }
            // content.h1 is what the v4/v5 hero renders; an older page has none and falls back to
            // the department name, which is exactly the case this change exists to fix.
            if (ctx.expect(dept.content, 'h1', c.h1Was)) dept.content.h1 = c.h1;
        }
    }
};
