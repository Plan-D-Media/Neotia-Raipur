/**
 * Round 20: extract the main body content of the saved Guwahati About Us page,
 * in reading order, as markdown. Headings keep their levels; the feature-card
 * grids keep their items. Header, nav, footer, forms, scripts, styles, hidden
 * elements and the booking/callback widgets are excluded. The Guwahati
 * contact-number boxes at the end of the body are extracted but marked
 * "[Contact band]" because none of their details may be copied.
 *
 * Usage: node tools/round20/extract.js
 * Reads  import/round20/guwahati-about.html
 * Writes import/round20/guwahati-about-extracted.md
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'import', 'round20', 'guwahati-about.html');
const OUT = path.join(ROOT, 'import', 'round20', 'guwahati-about-extracted.md');

const $ = cheerio.load(fs.readFileSync(SRC, 'utf8'));

// Strip everything that is not body copy
$('header, nav, footer, script, style, noscript, form, iframe, svg').remove();
$('[style*="display:none"], [style*="display: none"], [hidden], .d-none').remove();
$('.modal, .popup, .cookie, .breadcrumb, .whatsapp-float, .go-top').remove();

const clean = t => t.replace(/\s+/g, ' ').trim();
const lines = [];
const seen = new Set();
const push = s => { if (s) { lines.push(s); } };

$('body section').each((_, sec) => {
    $(sec).find('h1,h2,h3,h4,h5,h6,p,li,a').each((_, el) => {
        const $el = $(el);
        if (el.tagName === 'p' && $el.closest('li').length) return;
        const text = clean($el.clone().children('ul,ol').remove().end().text());
        if (!text) return;
        const key = el.tagName + '|' + text;
        if (seen.has(key)) return;
        seen.add(key);
        const inContactBox = $el.closest('.call_number_box, .call_number_box1').length > 0;
        const inCard = $el.closest('.feature-card').length > 0;
        if (inContactBox) {
            push(`[Contact band — Guwahati details, never copied] ${text}`);
        } else if (el.tagName === 'a') {
            // skip the contact-box anchors (handled above); the rest are CTA buttons
            if ($el.closest('.col-md-3, .col-md-4').length && /\+91|Address/.test(text)) {
                push(`[Contact band — Guwahati details, never copied] ${text}`);
            } else {
                push(`\n[CTA button] ${text}\n`);
            }
        } else if (/^h[1-6]$/.test(el.tagName)) {
            // card titles (h2 inside feature cards) stay with the card
            if (inCard) push(`- **${text}**`);
            else push(`\n${'#'.repeat(Number(el.tagName[1]))} ${text}\n`);
        } else if (el.tagName === 'li' || inCard) {
            push(`${inCard && $el.prev('h2,h3').length ? '  ' : '- '}${text}`);
        } else {
            push(`${text}\n`);
        }
    });
});

const md = `# Guwahati About Us page — extracted body content (Round 20)\n\nSource: https://guwahati.neotiahospital.com/about-us (saved copy, import/round20/guwahati-about.html)\n\n---\n${lines.join('\n')}\n`;
fs.writeFileSync(OUT, md);
console.log('written:', OUT, md.length, 'chars,', lines.length, 'blocks');
