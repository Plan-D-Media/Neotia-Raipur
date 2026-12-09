-- Round 22: a delivery may be parked as 'held'.
--
-- Live delivery now needs an explicit opt-in (LIVE_DELIVERY=true, set only in the production
-- environment). Without it a lead is still saved, but its deliveries are written as 'held'
-- instead of 'pending'. 'held' is never claimed by the delivery worker, so a held lead is never
-- delivered and never retried later, on any machine that is not opted in.
--
-- Safe to run on a live database: it only widens the allowed values, so every existing row stays
-- valid and nothing is rewritten.

ALTER TABLE leads.lead_deliveries
    DROP CONSTRAINT IF EXISTS lead_deliveries_status_check;

ALTER TABLE leads.lead_deliveries
    ADD CONSTRAINT lead_deliveries_status_check
    CHECK (status IN ('pending', 'delivered', 'failed', 'dead', 'skipped', 'held'));
