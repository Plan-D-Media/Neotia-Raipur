/*
 * Phase 1 (21 Dec 2026): the three bugs that stopped the SEO team using the CMS at all.
 *
 *   C2  the one-click Publish/Unpublish button in Website Pages wiped that page's entire SEO
 *       record — seoTitle, metaDescription, canonicalUrl, indexing, title, slug and content.
 *   H1  the Canonical URL field was <input type="url"> holding a path like /experience, which
 *       browsers refuse to submit, so NO Website Page edit could be saved at all.
 *   H5  Trash and Restore used res.redirect('back'), removed in Express 5, so a successful
 *       action landed the user on the 404 page.
 *
 * Each has a test that fails if the bug comes back. The exact field list in the first group is
 * the one the audit proved was being destroyed.
 *
 * Needs TEST_DATABASE_URL. Never touches the dev database.
 */
const {
    migrateAndWipeTestDb, readContentDocument, adminSession, startServer, makeChecker
} = require('./helpers/test-harness');

const PORT = 3221;
const { check, summary } = makeChecker();

const SEO_FIELDS = ['seoTitle', 'metaDescription', 'canonicalUrl', 'indexing', 'title', 'slug', 'content'];

const form = obj => new URLSearchParams(obj).toString();
const POST = { 'Content-Type': 'application/x-www-form-urlencoded' };

/** The stored page, straight from the database rather than from the page it renders. */
async function storedPage(db, id) {
    const { doc } = await readContentDocument(db);
    return doc.pages.find(p => String(p.id) === String(id));
}

(async () => {
    console.log('PAGE SEO FIELDS + THE THREE BLOCKING BUGS (Phase 1, 21 Dec 2026)\n');
    const db = await migrateAndWipeTestDb();
    const server = startServer({ port: PORT });
    await server.ready;
    const session = await adminSession(server.base);

    try {
        // Work on a page that is not the homepage, because savePage() special-cases id 1 and
        // would have preserved its slug and url by accident rather than by the fix.
        const { doc } = await readContentDocument(db);
        const target = doc.pages.find(p => String(p.id) !== '1' && p.seoTitle && p.slug);
        if (!target) throw new Error('no seeded page with an seoTitle to test against');
        const id = target.id;
        console.log(`  using page ${id} (${target.url})\n`);

        // ------------------------------------------------------------------- C2, the real bug
        {
            const before = await storedPage(db, id);
            const res = await session(`/admin/pages/status/${id}`, {
                method: 'POST', headers: POST, body: form({ status: 'draft' })
            });
            check('C2: the publish toggle is accepted', res.status === 302, 'status ' + res.status);

            const after = await storedPage(db, id);
            check('C2: the toggle changed the status', after.status === 'draft', after.status);

            const lost = SEO_FIELDS.filter(f => JSON.stringify(before[f]) !== JSON.stringify(after[f]));
            check('C2: unpublishing preserves every SEO field',
                lost.length === 0, lost.length ? 'lost: ' + lost.join(', ') : '');

            // and back again
            await session(`/admin/pages/status/${id}`, {
                method: 'POST', headers: POST, body: form({ status: 'published' })
            });
            const republished = await storedPage(db, id);
            check('C2: republishing preserves them too',
                SEO_FIELDS.every(f => JSON.stringify(republished[f]) === JSON.stringify(before[f]))
                && republished.status === 'published',
                SEO_FIELDS.filter(f => JSON.stringify(republished[f]) !== JSON.stringify(before[f])).join(', '));
        }

        // ------------------------------- C2 again, through the route the old toggle posted to
        {
            // savePage() must ignore keys the caller did not supply, whichever route calls it.
            const before = await storedPage(db, id);
            await session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({ id: String(id), status: 'draft' })
            });
            const after = await storedPage(db, id);
            const lost = SEO_FIELDS.filter(f => JSON.stringify(before[f]) !== JSON.stringify(after[f]));
            check('C2: a partial post to /admin/pages/save no longer wipes anything',
                lost.length === 0, lost.length ? 'lost: ' + lost.join(', ') : '');
            await session(`/admin/pages/status/${id}`, {
                method: 'POST', headers: POST, body: form({ status: 'published' })
            });
        }

        // ------------------------------------- C2 inverse: clearing a field must still clear it
        {
            await session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({
                    id: String(id), title: target.title, slug: target.slug, url: target.url,
                    status: 'published', seoTitle: '', metaDescription: 'still here',
                    canonicalUrl: '', indexing: 'index, follow'
                })
            });
            const after = await storedPage(db, id);
            check('C2 inverse: an empty value from the editor DOES clear the field',
                after.seoTitle === '', JSON.stringify(after.seoTitle));
            check('C2 inverse: and the field beside it still saved',
                after.metaDescription === 'still here', after.metaDescription);

            // put the original title back for the rest of the suite
            await session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({
                    id: String(id), title: target.title, slug: target.slug, url: target.url,
                    status: 'published', seoTitle: target.seoTitle,
                    metaDescription: target.metaDescription || '', canonicalUrl: target.canonicalUrl || '',
                    indexing: target.indexing || 'index, follow'
                })
            });
        }

        // --------------------------------------------------------------------------- H1
        {
            const save = (canonicalUrl) => session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({
                    id: String(id), title: target.title, slug: target.slug, url: target.url,
                    status: 'published', seoTitle: target.seoTitle, metaDescription: 'H1 check',
                    canonicalUrl, indexing: 'index, follow'
                })
            });

            let res = await save('/experience');
            check('H1: a root-relative path is accepted', res.status === 302, 'status ' + res.status);
            check('H1: and stored exactly as typed',
                (await storedPage(db, id)).canonicalUrl === '/experience',
                (await storedPage(db, id)).canonicalUrl);

            res = await save('https://raipur.neotiahospital.com/experience');
            check('H1: an absolute https URL is accepted', res.status === 302, 'status ' + res.status);

            const good = (await storedPage(db, id)).canonicalUrl;
            res = await save('javascript:alert(1)');
            check('H1: a javascript: URL is refused', res.status === 400, 'status ' + res.status);
            check('H1: and nothing was stored from the refused save',
                (await storedPage(db, id)).canonicalUrl === good,
                (await storedPage(db, id)).canonicalUrl);

            res = await save('not a url at all');
            check('H1: a value that is neither a path nor a URL is refused',
                res.status === 400, 'status ' + res.status);

            res = await save('');
            check('H1: an empty canonical is accepted', res.status === 302, 'status ' + res.status);
            check('H1: and stored as empty', (await storedPage(db, id)).canonicalUrl === '',
                JSON.stringify((await storedPage(db, id)).canonicalUrl));

            /*
             * The editor must no longer carry the input type that blocked every submit.
             *
             * Phase 3 moved this field into the shared SEO panel, so it posts as `seo_canonical`
             * now (the route still accepts the old `canonicalUrl` name, which the checks above
             * use). What matters for H1 is unchanged and still checked here: it is a text input,
             * never type="url", because every stored value is a path like /experience and a url
             * input refuses to submit one.
             */
            const editor = await (await session(`/admin/pages/edit/${id}`)).text();
            const field = (editor.match(/<input[^>]*name="seo_canonical"[^>]*>/) || [''])[0];
            check('H1: the canonical field is on the form', !!field, 'not found');
            check('H1: the canonical field is not type="url" any more',
                field && !/type="url"/.test(field), field.slice(0, 80));
            check('H1: it is a text input',
                /type="text"/.test(field), field.slice(0, 120));
            check('H1: and there is no second canonical input beside it',
                (editor.match(/name="canonicalUrl"/g) || []).length === 0,
                String((editor.match(/name="canonicalUrl"/g) || []).length));
        }

        // --------------------------------------------------------------------------- H5
        {
            const referer = server.base + '/admin/pages?status=all';
            let res = await session(`/admin/pages/trash/${id}`, {
                method: 'POST', headers: { ...POST, Referer: referer }, body: ''
            });
            check('H5: trash redirects (302), it does not 404',
                res.status === 302, 'status ' + res.status);
            check('H5: trash returns to the page it came from',
                res.headers.get('location') === '/admin/pages?status=all',
                res.headers.get('location'));
            check('H5: and the page really was trashed',
                (await storedPage(db, id)).status === 'trashed',
                (await storedPage(db, id)).status);

            res = await session(`/admin/pages/restore/${id}`, {
                method: 'POST', headers: { ...POST, Referer: referer }, body: ''
            });
            check('H5: restore redirects back as well',
                res.status === 302 && res.headers.get('location') === '/admin/pages?status=all',
                `${res.status} ${res.headers.get('location')}`);

            res = await session(`/admin/pages/trash/${id}`, { method: 'POST', headers: POST, body: '' });
            check('H5: with no Referer it falls back to the pages list',
                res.headers.get('location') === '/admin/pages', res.headers.get('location'));

            res = await session(`/admin/pages/restore/${id}`, {
                method: 'POST',
                headers: { ...POST, Referer: 'https://evil.example.com/admin/pages' },
                body: ''
            });
            check('H5: an off-site Referer is ignored, not followed',
                res.headers.get('location') === '/admin/pages', res.headers.get('location'));
        }

        // -------------------------------- a full editor round trip keeps all four SEO fields
        {
            await session('/admin/pages/save', {
                method: 'POST', headers: POST, body: form({
                    id: String(id), title: target.title, slug: target.slug, url: target.url,
                    status: 'published',
                    seoTitle: 'Round trip title', metaDescription: 'Round trip description',
                    canonicalUrl: '/round-trip', indexing: 'noindex, nofollow'
                })
            });
            const after = await storedPage(db, id);
            check('a full editor save stores all four SEO fields',
                after.seoTitle === 'Round trip title'
                && after.metaDescription === 'Round trip description'
                && after.canonicalUrl === '/round-trip'
                && after.indexing === 'noindex, nofollow',
                JSON.stringify({ t: after.seoTitle, d: after.metaDescription, c: after.canonicalUrl, i: after.indexing }));

            const editor = await (await session(`/admin/pages/edit/${id}`)).text();
            check('and the editor shows them back',
                editor.includes('Round trip title') && editor.includes('/round-trip'));
        }
    } finally {
        await server.stop();
    }

    summary('PAGE SEO FIELDS');
    process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
