# Lead database (PostgreSQL) — operations guide

Round 6 moved the website **leads** (appointments, callbacks, enquiries) into PostgreSQL.
Site content (pages, doctors, settings…) stays in `data/database.json`.

- Connection: `DATABASE_URL` in `.env` (tests use `TEST_DATABASE_URL`).
- Schema: everything lives in the `leads` schema — tables `leads`, `lead_deliveries`,
  `audit_log`, `lead_id_days`, `rate_limits`, `worker_state`, `schema_migrations`.
- Migrations: `npm run db:migrate` (idempotent; applies `crm/db/migrations/*.sql` in order and
  records them in `leads.schema_migrations`).
- One-off JSON import: `npm run db:import-leads` (idempotent; never re-sends old leads).
- Retention purge (manual for now, see reports/security.md): `npm run db:purge-leads`.

All timestamps are stored in UTC (`timestamptz`); the admin and the Google Sheet show IST.

## Backup (pg_dump)

Back up **only the leads schema** (content is in git / the JSON file):

```bash
pg_dump "$DATABASE_URL" --schema=leads --format=custom --file=leads-$(date +%Y%m%d-%H%M).dump
```

Windows (PowerShell):

```powershell
pg_dump $env:DATABASE_URL --schema=leads --format=custom --file="leads-$(Get-Date -Format yyyyMMdd-HHmm).dump"
```

`--format=custom` makes a compressed archive that `pg_restore` can restore selectively.

## Restore (pg_restore)

Into an empty or fresh database:

```bash
pg_restore --dbname="$DATABASE_URL" --clean --if-exists --schema=leads leads-20261201-0900.dump
```

- `--clean --if-exists` drops the existing leads tables first (content tables are not touched —
  the dump only contains the `leads` schema).
- To restore a single table: add `--table=leads.leads` (repeatable).
- Verify afterwards: `psql "$DATABASE_URL" -c "SELECT count(*) FROM leads.leads;"`

## Nightly backup on the future production server

Linux cron (02:30 IST daily, keep 30 days):

```cron
30 2 * * * pg_dump "$DATABASE_URL" --schema=leads --format=custom \
  --file=/var/backups/neotia/leads-$(date +\%Y\%m\%d).dump \
  && find /var/backups/neotia -name 'leads-*.dump' -mtime +30 -delete
```

Windows Task Scheduler equivalent: run the PowerShell command above from a `.ps1` nightly
and prune old files with `Get-ChildItem ... | Where-Object LastWriteTime -lt (Get-Date).AddDays(-30) | Remove-Item`.

Store the backups on a **different machine or bucket** than the database server, and do a test
restore once a month. If the provider is managed Postgres (Neon/Supabase/RDS), turn on its
point-in-time recovery as well; pg_dump remains the provider-independent safety net.

## The disposable development instance (this machine)

A local scratch instance was provisioned for Round 6 development (no `.env` with database URLs
existed in this folder):

- Binaries: `E:\Database\bin` (PostgreSQL 19), data dir `..\.pgdev-round6\data` (sibling of the
  repo, not inside it), port **5433**, trust auth on localhost, not a Windows service.
- Start: `& 'E:\Database\bin\pg_ctl.exe' -D 'D:\Desktop_App\PlanD Media\Neotia-Raipur\.pgdev-round6\data' -o "-p 5433" -l 'D:\Desktop_App\PlanD Media\Neotia-Raipur\.pgdev-round6\pg.log' start`
- Stop: same command with `stop`.
- Databases: `neotia_leads_dev` (DATABASE_URL), `neotia_leads_test` (TEST_DATABASE_URL).

**Replace `DATABASE_URL` with the real server before go-live**, run `npm run db:migrate`, then
`npm run db:import-leads` if the JSON file holds leads by then.
