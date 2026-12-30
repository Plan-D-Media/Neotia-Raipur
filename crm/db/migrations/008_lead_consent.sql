-- 008_lead_consent.sql
--
-- 30 Dec 2026 (client audit, point 3): record a ticked consent checkbox with every lead.
--
-- leads.leads already carried consent_text, consent_version and consent_at from Round 6, when the
-- forms showed no checkbox and what was stored described an implicit, voluntary submission. The
-- one thing missing is whether the visitor actually ticked a box, so that is all this adds.
--
-- consent_given  false on every existing row, which is correct: no checkbox existed when they were
--                captured, and their consent_text already says so.
-- consent_text   unchanged in shape. From now on, when consent_given is true it holds the exact
--                label that was on screen, because the wording is editable in Hospital Settings and
--                a version string alone could not show what a given patient agreed to.
-- consent_at     unchanged. It was already set on every lead; with a ticked box it is the moment
--                the form was submitted with the box ticked.
--
-- Safe to re-run.

ALTER TABLE leads.leads
    ADD COLUMN IF NOT EXISTS consent_given boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN leads.leads.consent_given IS
    'True when the visitor ticked the consent checkbox (Hospital Settings -> patient consent). '
    'False on leads captured before the checkbox existed, or while the setting is off.';

-- Finding the leads that carry an explicit consent is a reporting question, not a hot path, so a
-- partial index on the true rows is enough and costs almost nothing.
CREATE INDEX IF NOT EXISTS leads_consent_given_idx
    ON leads.leads (created_at DESC)
    WHERE consent_given;
