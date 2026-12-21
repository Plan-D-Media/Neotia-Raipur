-- Phase 1, Checkpoint B (21 Dec 2026): plain-English history.
--
-- content.document_versions.changed holds top-level key names ("pages", "siteInfo"), which is
-- enough for a developer and useless to the SEO team reading /admin/history. summary holds the
-- same change described in words ("Homepage: SEO title changed"), computed at write time by
-- backend/lib/content-diff.js, where both the old and the new document are already in hand.
--
-- Computed at write time rather than at read time on purpose: describing a save needs the
-- version before it, so rendering a 20-row history on demand would mean loading 21 documents of
-- ~333 KB each on every page view. Writing it once costs nothing.
--
-- Additive and safe to apply before the code deploy: rows written by Checkpoint A have NULL here
-- and the screen falls back to the key names for them.
-- Lives in crm/db/migrations/ for now because that is where the migration runner looks; the
-- folder moves to db/ in Phase 4 (decision D4).

ALTER TABLE content.document_versions
    ADD COLUMN IF NOT EXISTS summary text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN content.document_versions.summary IS
    'What changed, in words a non-technical person can read. Written by backend/lib/content-diff.js.';
