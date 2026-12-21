-- Phase 1, Checkpoint C (21 Dec 2026): detect a second instance.
--
-- The content document is loaded once at boot and held in memory. One instance is therefore a
-- requirement, not a preference: with two, each would serve its own copy, a CMS edit would appear
-- on roughly half of page loads, and the version guard would reject the other instance's saves as
-- conflicts. (Seen for real while writing the Checkpoint B tests: a row written straight to the
-- database was invisible to the running server until it rebooted.)
--
-- Render cannot be asked "how many instances are you running", so each instance records a
-- heartbeat here and the others can count it. This only reports the problem; it does not fix it.
-- Scaling is a dashboard setting and the runbook says to leave it at 1.

CREATE TABLE IF NOT EXISTS content.instances (
    id          text PRIMARY KEY,
    host        text NOT NULL DEFAULT '',
    started_at  timestamptz NOT NULL DEFAULT now(),
    last_seen   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS instances_last_seen_idx ON content.instances (last_seen DESC);

COMMENT ON TABLE content.instances IS
    'One row per running app instance, heartbeated. Used only to warn that more than one is running; see backend/lib/instance-guard.js.';
