/*
 * Post-deploy checks (tools/checks/post-deploy.js): the helpers behind the homepage-title check.
 *
 * The title check used to compare the page's HTML-escaped <title> ("Maternity &amp; Child …")
 * with the stored document's plain text ("Maternity & Child …") and reported a false FAIL.
 * Pure functions only: no database, no network, no server.
 */
const { decodeEntities, sameText } = require('../tools/checks/post-deploy');

let passed = 0, failures = 0;
function check(name, ok, detail) {
    if (ok) { passed++; console.log('  ok   ' + name); }
    else { failures++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); }
}

console.log('Post-deploy check helpers\n');
const stored = 'Maternity & Child Hospital in Raipur | Neotia Bhagirathi';
const page = 'Maternity &amp; Child Hospital in Raipur | Neotia Bhagirathi';
check('the escaped page title equals the stored title once decoded',
    sameText(decodeEntities(page), stored), decodeEntities(page));
check('without decoding they differ (the old false FAIL)', !sameText(page, stored));
check('a genuinely different title still fails',
    !sameText(decodeEntities('Gynaecology &amp; IVF | Neotia Bhagirathi'), stored));
check('&lt; &gt; &quot; and both apostrophe forms decode',
    decodeEntities('&lt;b&gt; &quot;x&quot; &#39;y&#39; &#x27;z&#x27; &apos;w&apos;') === '<b> "x" \'y\' \'z\' \'w\'');
check('numeric entities decode (en dash)', decodeEntities('A &#8211; B &#x2013; C') === 'A \u2013 B \u2013 C');
check('an unknown entity is left as it is', decodeEntities('a &bogus; b') === 'a &bogus; b');
check('&amp;amp; decodes one level only', decodeEntities('&amp;amp;') === '&amp;');
check('whitespace differences do not fail the check', sameText('  A  &  B\n', 'A & B'));

console.log(`\nPOST-DEPLOY HELPERS: ${passed} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
