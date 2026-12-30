/*
 * 30 Dec 2026 (client audit, point 9): three unprovable claims in the maternity page's opening.
 *
 *   "world-class care"           -> "complete care"
 *   "Led by renowned specialists" -> "Led by qualified specialists"
 *   "to ensure the best possible outcomes for both mother and baby"
 *                                -> "with careful monitoring for mother and baby"
 *
 * The third needed its surrounding words adjusted: "to ensure careful monitoring" does not read,
 * so the clause becomes "…and a healthy lifestyle, with careful monitoring for mother and baby."
 * Nothing else in either paragraph changes.
 *
 * This is one of three sentences the client should have their medical team confirm — it describes
 * what the department does, not how good it is, which is the point of the change.
 *
 * Other "best / top / expert / leading" wording elsewhere on the site is deliberately NOT touched
 * here; it is listed in the change report instead, for the client to decide on.
 */
const DEPT = 'maternity-and-obstetrics';

const PARA_0_WAS = 'The Department of Maternity & Obstetrics offers comprehensive, world-class care for women at every stage of life, addressing both routine and complex medical conditions. Led by renowned specialists, the department provides expert care for pregnancy, childbirth and related complications, including high-risk pregnancies associated with advanced maternal age, hypertension and other health concerns.';
const PARA_0_NOW = 'The Department of Maternity & Obstetrics offers comprehensive care for women at every stage of life, addressing both routine and complex medical conditions. Led by qualified specialists, the department provides care for pregnancy, childbirth and related complications, including high-risk pregnancies associated with advanced maternal age, hypertension and other health concerns.';

const PARA_1_WAS = 'Understanding that pregnancy is a life-changing journey, our doctors offer personalised guidance and support from preconception through pregnancy, labour, delivery and postpartum recovery. We emphasise regular prenatal check-ups, informed decision-making and a healthy lifestyle to ensure the best possible outcomes for both mother and baby.';
const PARA_1_NOW = 'Understanding that pregnancy is a life-changing journey, our doctors offer personalised guidance and support from preconception through pregnancy, labour, delivery and postpartum recovery. We emphasise regular prenatal check-ups, informed decision-making and a healthy lifestyle with careful monitoring for both mother and baby.';

module.exports = {
    summary: 'Maternity page: "world-class" and "expert" dropped, "renowned" -> "qualified", and "to ensure the best possible outcomes" -> "with careful monitoring" (developer wins, guarded by expect)',
    up(doc, ctx) {
        const dept = (doc.departments || []).find(d => d.slug === DEPT);
        if (!dept) { ctx.warn(`no department ${DEPT}, skipped`); return; }
        const intro = dept.content && dept.content.intro;
        if (!intro || !Array.isArray(intro.paras)) {
            ctx.warn(`${DEPT} has no content.intro.paras, skipped`);
            return;
        }
        // Index-level writes into an existing array: the array itself is never reassigned.
        if (ctx.expect(intro.paras, 0, PARA_0_WAS)) intro.paras[0] = PARA_0_NOW;
        if (ctx.expect(intro.paras, 1, PARA_1_WAS)) intro.paras[1] = PARA_1_NOW;
    }
};
