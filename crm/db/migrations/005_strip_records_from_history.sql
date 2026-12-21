-- Phase 1, Checkpoint C (21 Dec 2026): keep records and credentials out of the history.
--
-- Until now every row in content.document_versions held the WHOLE content document, which also
-- carries appointments, enquiries and the admins array (a password hash). The live row needs the
-- admin account so the site can log people in; a history row never does. Copying a hash, or a
-- patient's name and phone number, into every history row — and then into a nightly backup that
-- nobody prunes — is a data spill that would only be noticed much later.
--
-- From now on backend/lib/content-store.js writes contentOnly(doc) to this table (the same key
-- list a restore refuses to roll back). This migration cleans the rows written before that.
--
-- Safe: restore reads only content keys from a version row and always takes appointments,
-- enquiries and admins from the LIVE document, so removing them here changes no behaviour.
-- In production there is nothing to clean, since Phase 1 has not been deployed; this exists for
-- the development and test databases, and to close the window if a build ever ran before it.

UPDATE content.document_versions
   SET doc = doc - 'appointments' - 'enquiries' - 'admins'
 WHERE doc ?| array['appointments', 'enquiries', 'admins'];

COMMENT ON COLUMN content.document_versions.doc IS
    'Content keys only. appointments, enquiries and admins are never stored here: see contentOnly() in backend/lib/content-store.js.';
