-- Round 6: lead backend schema. Everything lives in the dedicated "leads" schema;
-- site content stays in data/database.json. Safe to run twice: every statement is
-- IF NOT EXISTS / idempotent, and db/migrate.js records applied files as well.

CREATE SCHEMA IF NOT EXISTS leads;

-- ---------------------------------------------------------------------------
-- The master copy of every website lead (appointment | callback | enquiry).
-- Timestamps are stored in UTC (timestamptz); shown in IST by the application.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads.leads (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id          text NOT NULL UNIQUE,  -- human id NBR-YYYYMMDD-0001 (day in IST)
    lead_type        text NOT NULL CHECK (lead_type IN ('appointment', 'callback', 'enquiry')),

    -- form fields
    name             text NOT NULL DEFAULT '',
    phone_e164       text NOT NULL DEFAULT '',  -- +91XXXXXXXXXX
    email            text NOT NULL DEFAULT '',
    concern          text NOT NULL DEFAULT '',  -- speciality plus any message
    duration         text NOT NULL DEFAULT '',  -- "how long": no form asks it yet, stays blank
    preferred_doctor text NOT NULL DEFAULT '',
    department       text NOT NULL DEFAULT '',
    appointment_date date,
    appointment_time text NOT NULL DEFAULT '',
    message          text NOT NULL DEFAULT '',
    form_location    text NOT NULL DEFAULT '',  -- form name + page path
    page_path        text NOT NULL DEFAULT '',

    -- attribution (last-touch flattened for the Sheet/admin; both touches kept whole)
    source           text NOT NULL DEFAULT 'direct',
    medium           text NOT NULL DEFAULT 'none',
    campaign         text NOT NULL DEFAULT '',
    utm_term         text NOT NULL DEFAULT '',
    utm_content      text NOT NULL DEFAULT '',
    gclid            text NOT NULL DEFAULT '',
    fbclid           text NOT NULL DEFAULT '',
    landing_page     text NOT NULL DEFAULT '',
    referrer         text NOT NULL DEFAULT '',
    first_touch      jsonb NOT NULL DEFAULT '{}'::jsonb,
    last_touch       jsonb NOT NULL DEFAULT '{}'::jsonb,
    device           text NOT NULL DEFAULT '',  -- mobile | tablet | desktop

    -- consent
    consent_text     text NOT NULL DEFAULT '',
    consent_version  text NOT NULL DEFAULT '',
    consent_at       timestamptz,

    -- request metadata (privacy: hashed IP only, never the raw address)
    ip_hash          text NOT NULL DEFAULT '',  -- SHA-256(ip + IP_HASH_PEPPER)
    user_agent       text NOT NULL DEFAULT '',

    idempotency_key  text NOT NULL UNIQUE,
    priority         text NOT NULL DEFAULT 'Normal'
                     CHECK (priority IN ('High', 'Normal', 'Low', 'Check – possible spam')),
    spam_reasons     text NOT NULL DEFAULT '',  -- why it was marked Check – possible spam
    status           text NOT NULL DEFAULT 'New',
    notes            text NOT NULL DEFAULT '',
    imported_from    text NOT NULL DEFAULT '',  -- '' | 'database.json' | 'fallback-tab'
    created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS leads_created_at_idx ON leads.leads (created_at DESC);
CREATE INDEX IF NOT EXISTS leads_type_idx       ON leads.leads (lead_type);
CREATE INDEX IF NOT EXISTS leads_priority_idx   ON leads.leads (priority);
CREATE INDEX IF NOT EXISTS leads_status_idx     ON leads.leads (status);
CREATE INDEX IF NOT EXISTS leads_source_idx     ON leads.leads (source);
CREATE INDEX IF NOT EXISTS leads_phone_idx      ON leads.leads (phone_e164);
CREATE INDEX IF NOT EXISTS leads_name_idx       ON leads.leads (lower(name));

-- ---------------------------------------------------------------------------
-- Per-day sequence behind the human lead id. UPSERT-increment is atomic, so two
-- simultaneous submissions can never draw the same number.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads.lead_id_days (
    day  date PRIMARY KEY,   -- the IST date in the lead id
    last integer NOT NULL
);

-- ---------------------------------------------------------------------------
-- One row per lead per channel. The worker drives pending/failed rows to
-- delivered (or dead after 10 attempts — never silently dropped).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads.lead_deliveries (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lead_uuid     uuid NOT NULL REFERENCES leads.leads(id) ON DELETE CASCADE,
    channel       text NOT NULL CHECK (channel IN ('sheet', 'email', 'crm')),
    status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'delivered', 'failed', 'dead', 'skipped')),
    attempts      integer NOT NULL DEFAULT 0,
    last_error    text NOT NULL DEFAULT '',   -- technical only, never personal data
    next_retry_at timestamptz NOT NULL DEFAULT now(),
    delivered_at  timestamptz,
    external_ref  text NOT NULL DEFAULT '',   -- e.g. sheet row number
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (lead_uuid, channel)
);

CREATE INDEX IF NOT EXISTS lead_deliveries_due_idx
    ON leads.lead_deliveries (next_retry_at)
    WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS lead_deliveries_lead_idx ON leads.lead_deliveries (lead_uuid);

-- ---------------------------------------------------------------------------
-- Who did what and when (admin views, exports, status changes, retries).
-- detail is technical context only — never names, phones or lead bodies.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads.audit_log (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor      text NOT NULL,              -- admin username, or 'system'
    actor_role text NOT NULL DEFAULT '',
    action     text NOT NULL,              -- view_list | view_lead | export_csv | status_change | retry | …
    lead_uuid  uuid,
    detail     jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_created_idx ON leads.audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_lead_idx    ON leads.audit_log (lead_uuid);

-- ---------------------------------------------------------------------------
-- Fixed-window rate limiting (form submissions per IP hash, admin login attempts).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads.rate_limits (
    key          text NOT NULL,            -- e.g. 'submit:<ip_hash>' or 'login:<username>'
    window_start timestamptz NOT NULL,
    count        integer NOT NULL DEFAULT 1,
    PRIMARY KEY (key, window_start)
);

-- ---------------------------------------------------------------------------
-- Operational state the worker needs to persist (e.g. remaining email quota).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leads.worker_state (
    key        text PRIMARY KEY,
    value      jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);
