/*
 * Round 6: data-retention purge — `npm run db:purge-leads`.
 * Deletes leads (and their delivery rows, via ON DELETE CASCADE) older than
 * LEAD_RETENTION_MONTHS (.env, default 24). Audit entries for purged leads keep their
 * row but lose the lead link. NOT scheduled anywhere yet — run by hand, by decision
 * (reports/security.md). Prints what it would do and asks for --yes to actually delete.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });

async function main() {
    const db = require('./client');
    if (!db.isConfigured()) {
        console.error('DATABASE_URL is not set.');
        process.exit(1);
    }
    const months = Math.max(parseInt(process.env.LEAD_RETENTION_MONTHS, 10) || 24, 1);
    const confirm = process.argv.includes('--yes');

    const { rows } = await db.query(
        `SELECT count(*)::int AS n, min(created_at) AS oldest
         FROM leads.leads WHERE created_at < now() - make_interval(months => $1)`, [months]);
    const { n, oldest } = rows[0];
    console.log(`Retention: ${months} months. Leads older than that: ${n}${oldest ? ` (oldest ${oldest.toISOString()})` : ''}.`);
    if (!n) { await db.close(); return; }
    if (!confirm) {
        console.log('Dry run only. Re-run with --yes to delete them.');
        await db.close();
        return;
    }
    const del = await db.query(
        `DELETE FROM leads.leads WHERE created_at < now() - make_interval(months => $1)`, [months]);
    await db.query(
        `INSERT INTO leads.audit_log (actor, actor_role, action, detail)
         VALUES ('system', '', 'retention_purge', $1)`, [JSON.stringify({ months, deleted: del.rowCount })]);
    console.log(`Deleted ${del.rowCount} leads (delivery rows removed by cascade). Audit entry written.`);
    await db.close();
}

main().catch(e => { console.error('Purge failed:', e.message); process.exit(1); });
