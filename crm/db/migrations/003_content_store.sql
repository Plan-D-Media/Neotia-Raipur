-- Phase 1 (21 Dec 2026): site content moves out of data/database.json into PostgreSQL,
-- so that a CMS edit survives a Render restart or redeploy (audit finding C1).
--
-- This file lives under crm/db/migrations/ because crm/db/migrate.js is the project's only
-- migration runner and it is generic (reads this directory in filename order, one transaction
-- per file, recorded in leads.schema_migrations). Site content is not CRM; the folder is a
-- known wart, to be fixed by moving crm/db/ up to a shared db/ in Phase 4. Do not duplicate
-- the runner to avoid it.
--
-- ADDITIVE ONLY: this creates a new schema and three tables and changes nothing that exists.
-- Application code that predates Phase 1 ignores it completely, so it is safe to apply to a
-- live database BEFORE the new code is deployed — which is the required deploy order, because
-- the new code refuses to boot if these tables are missing.
--
-- Safe to run twice: every statement is IF NOT EXISTS, and migrate.js records applied files.

CREATE SCHEMA IF NOT EXISTS content;

-- ---------------------------------------------------------------------------
-- The live content document. One row, key = 'site', holding exactly the object
-- backend/database.js keeps in memory (~333 KB compact, against a 1 GB jsonb limit).
--
-- `version` is an optimistic-concurrency guard, not a history counter: every write is
--   UPDATE ... WHERE key = $1 AND version = $2
-- so a save made against a document another process has since changed affects 0 rows and is
-- rejected rather than silently overwriting the other person's work.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS content.documents (
    key         text PRIMARY KEY,
    doc         jsonb  NOT NULL,
    version     bigint NOT NULL DEFAULT 1,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    updated_by  text NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------
-- Every version ever saved: the audit trail ("who changed what, when") and the source for
-- one-click restore. Full documents rather than diffs, so a restore is a single statement;
-- Postgres TOAST-compresses the jsonb to roughly 60-100 KB a row. Pruned on a schedule.
--
-- `changed` lists the top-level keys whose content differs from the previous version, so the
-- history screen can say "pages, siteInfo" without reading two whole documents.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS content.document_versions (
    id          bigserial PRIMARY KEY,
    key         text   NOT NULL,
    version     bigint NOT NULL,
    doc         jsonb  NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    updated_by  text NOT NULL DEFAULT '',
    note        text NOT NULL DEFAULT '',
    changed     text[] NOT NULL DEFAULT '{}',
    UNIQUE (key, version)
);

CREATE INDEX IF NOT EXISTS document_versions_key_version_idx
    ON content.document_versions (key, version DESC);

-- ---------------------------------------------------------------------------
-- Ledger for developer CONTENT migrations (tools/content-migrations/).
--
-- Deliberately separate from leads.schema_migrations: that one tracks STRUCTURE changes to
-- the database, this one tracks DATA changes to the content document. Different lifecycle,
-- different authors, and conflating them would make "re-run the schema" mean "re-apply every
-- content edit a developer has ever shipped", which would undo CMS edits on every boot.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS content.content_migrations (
    name        text PRIMARY KEY,
    applied_at  timestamptz NOT NULL DEFAULT now(),
    applied_by  text NOT NULL DEFAULT '',
    summary     text NOT NULL DEFAULT ''
);
