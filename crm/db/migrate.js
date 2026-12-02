/*
 * Round 6: SQL migration runner — `npm run db:migrate`.
 * Applies db/migrations/*.sql in filename order, each inside a transaction, and records
 * applied files in leads.schema_migrations so running it twice is a no-op (the files
 * themselves are also written to be idempotent, as a second layer of safety).
 *
 * Target database: DATABASE_URL from .env, or MIGRATE_DATABASE_URL when set
 * (the test harness points that at TEST_DATABASE_URL).
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function migrate(connectionString, { log = console.log } = {}) {
    if (!connectionString) {
        throw new Error('No database URL: set DATABASE_URL in .env (or MIGRATE_DATABASE_URL).');
    }
    const ssl = /sslmode=(require|verify)/i.test(connectionString) ? { rejectUnauthorized: false } : false;
    const client = new Client({ connectionString, ssl });
    await client.connect();
    const applied = [];
    try {
        await client.query('CREATE SCHEMA IF NOT EXISTS leads');
        await client.query(`CREATE TABLE IF NOT EXISTS leads.schema_migrations (
            name text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
        )`);
        // One session at a time may migrate (safe if two deploys race)
        await client.query('SELECT pg_advisory_lock(728391)');
        const done = new Set((await client.query('SELECT name FROM leads.schema_migrations')).rows.map(r => r.name));
        const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort();
        for (const file of files) {
            if (done.has(file)) {
                log(`  = ${file} (already applied)`);
                continue;
            }
            const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
            await client.query('BEGIN');
            try {
                await client.query(sql);
                await client.query('INSERT INTO leads.schema_migrations (name) VALUES ($1)', [file]);
                await client.query('COMMIT');
                applied.push(file);
                log(`  + ${file} applied`);
            } catch (e) {
                await client.query('ROLLBACK');
                throw new Error(`${file}: ${e.message}`);
            }
        }
    } finally {
        try { await client.query('SELECT pg_advisory_unlock(728391)'); } catch (_) { /* session is closing anyway */ }
        await client.end();
    }
    return applied;
}

if (require.main === module) {
    const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
    migrate(url)
        .then(applied => {
            console.log(applied.length ? `Migrations complete: ${applied.length} applied.` : 'Migrations complete: nothing new to apply.');
            process.exit(0);
        })
        .catch(err => {
            console.error('Migration failed:', err.message);
            process.exit(1);
        });
}

module.exports = { migrate };
