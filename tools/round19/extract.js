/**
 * Round 19: extract the main body content of the saved Guwahati IVF page,
 * in reading order, as markdown. Headings keep their levels; lists keep their
 * items; FAQ question/answer pairs are paired. Header, nav, footer, forms,
 * scripts, styles and hidden elements are excluded.
 *
 * Usage: node tools/round19/extract.js
 * Reads  import/round19/guwahati-ivf.html
 * Writes import/round19/guwahati-ivf-extracted.md
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'import', 'round19', 'guwahati-ivf.html');
const OUT = path.join(ROOT, 'import', 'round19', 'guwahati-ivf-extracted.md');

const $ = cheerio.load(fs.readFileSync(SRC, 'utf8'));

// Strip everything that is not body copy
$('header, nav, footer, script, style, noscript, form, iframe, svg').remove();
$('[style*="display:none"], [style*="display: none"], [hidden], .d-none').remove();
$('.modal, .popup, .cookie, .breadcrumb, .whatsapp-float, .go-top').remove();

const clean = t => t.replace(/\s+/g, ' ').trim();
const lines = [];
const seen = new Set();
const push = s => { if (s) { lines.push(s); } };

// Walk the content sections in document order
$('body section').each((_, sec) => {
    const $sec = $(sec);
    const secClass = $sec.attr('class') || '';

    // FAQ section: the page's own accordion markup (.faq-item / .faq-text / .faq-answer)
    if (/faq/i.test(secClass)) {
        const h = clean($sec.find('h2').first().text());
        if (h) push(`\n## ${h}\n`);
        $sec.find('.faq-item').each((_, item) => {
            const q = clean($(item).find('.faq-text').first().text());
            const a = clean($(item).find('.faq-answer').first().text());
            if (q) push(`**Q: ${q}**\n\nA: ${a}\n`);
        });
        return;
    }

    // Everything else: headings, paragraphs, card-grid items, list items, CTA links
    $sec.find('h1,h2,h3,h4,h5,h6,p,li,a.book-maternity1').each((_, el) => {
        const $el = $(el);
        // skip elements that live inside a nested li>p (would double-count)
        if (el.tagName === 'p' && $el.closest('li').length) return;
        // skip li that only wraps sub-lists (its own text comes from children)
        const text = clean($el.clone().children('ul,ol').remove().end().text());
        if (!text) return;
        const key = el.tagName + '|' + text;
        if (seen.has(key)) return; // sliders/carousels repeat slides
        seen.add(key);
        const inCard = $el.closest('.feature-card').length > 0;
        if (el.tagName === 'a') {
            push(`\n[CTA button] ${text}\n`);
        } else if (/^h[1-6]$/.test(el.tagName)) {
            // card-step titles (h2.pead_text inside feature cards) stay with the card
            if (inCard) push(`- **${text}**`);
            else { push(`\n${'#'.repeat(Number(el.tagName[1]))} ${text}\n`); }
        } else if (el.tagName === 'li' || inCard) {
            // the page builds its lists as .feature-card > p card grids
            push(`${inCard && $el.prev('h2,h3').length ? '  ' : '- '}${text}`);
        } else {
            push(`${text}\n`);
        }
    });
});

const md = `# Guwahati IVF page — extracted body content (Round 19)\n\nSource: https://guwahati.neotiahospital.com/ivf-and-reproductive-medicine (saved copy, import/round19/guwahati-ivf.html)\n\n---\n${lines.join('\n')}\n`;
fs.writeFileSync(OUT, md);
console.log('written:', OUT, md.length, 'chars,', lines.length, 'blocks');
